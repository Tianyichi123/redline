import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { stripVTControlCharacters } from 'node:util'
import { inspectWorkspaceProxy } from '@redline/core'
import { ProxyConfigSchema, ProxyHealthSchema } from '@redline/protocol'
import { hosts, planInit, type Host } from './init.js'
import { VERSION } from './version.js'

type Options = { root: string, cli: string, adapters: string, port: number, exactPort?: boolean, plugin?: boolean }
type HostCheck = {
  name: Host
  status: 'matched' | 'available' | 'missing' | 'manual' | 'conflict'
  changes: number | null
  detail: string
}
type ProxyCheck = {
  requestedPort: number
  port: number
  url: string
  status: 'online' | 'offline' | 'unexpected'
  workspace: 'matched' | 'unknown'
  visual: boolean | null
  target: string | null
  frontend: 'ready' | 'offline' | 'unknown'
}
export type Diagnosis = { root: string, hosts: HostCheck[], proxy: ProxyCheck }

const titles = { dsh: 'DSH', antigravity: 'Antigravity', codex: 'Codex' }
const clean = (value: string) => stripVTControlCharacters(value).replace(/\p{Cc}/gu, ' ')

async function checkHost(options: Options, name: Host, home: string, env: NodeJS.ProcessEnv): Promise<HostCheck> {
  try {
    // A conflict in one host should not prevent checking the other two. Do
    // not return the actual plan: it may contain unrelated private settings.
    const settings = { ...options, host: name, dryRun: true }
    const plan = await planInit(settings, home, env).catch(error => {
      if (options.plugin) throw error
      return planInit({ ...settings, plugin: true }, home, env).catch(async problem => {
        const cli = await realpath(join(home, '.redline-plugin', VERSION, 'index.js')).catch(() => undefined)
        if (!cli || cli === settings.cli) throw problem
        return planInit({ ...settings, cli, plugin: true }, home, env)
      })
    })
    const changes = plan.changes.length
    const integration = plan.integrations[0]!
    if (!integration.detected) {
      return { name, changes, status: 'missing', detail: '未检测到宿主配置目录' }
    }
    if (integration.manual) {
      const detail = changes ? 'DSH 配置尚未初始化，接入后需手动加载插件' : '插件目录已就绪，需在 DSH 中手动加载'
      return { name, changes, status: 'manual', detail }
    }
    if (changes) {
      return { name, changes, status: 'available', detail: '可接入，预计新增或更新 ' + changes + ' 项' }
    }
    return { name, changes, status: 'matched', detail: '本地配置与当前项目匹配' }
  } catch (error: unknown) {
    const reason = error instanceof Error ? clean(error.message) : '请检查配置文件'
    return { name, changes: null, status: 'conflict', detail: '配置冲突或读取失败 · ' + reason }
  }
}

async function readHealth(url: string, port: number) {
  const res = await fetch(url + '/__redline/api/health', { redirect: 'manual', signal: AbortSignal.timeout(1200) })
  // A busy port may belong to the developer's app. Don't parse its page or
  // follow redirects. The proxy always sends a content length on this route.
  const size = Number(res.headers.get('content-length'))
  if (res.status !== 200 || res.headers.get('x-redline-proxy') !== '1' || !(size > 0 && size < 16_384)) {
    await res.body?.cancel()
    return
  }
  const health = ProxyHealthSchema.safeParse(await res.json().catch(() => null))
  if (health.success && health.data.proxyPort === port) return health.data
}

async function checkProxy(options: Options): Promise<ProxyCheck> {
  // Only the session handshake binds a port to a project. The public health
  // endpoint alone can also be served by a different Redline workspace.
  const session = await inspectWorkspaceProxy(options.root).catch(() => undefined)
  const port = options.exactPort ? options.port : session?.port ?? options.port
  const url = 'http://127.0.0.1:' + port
  const result: ProxyCheck = {
    requestedPort: options.port, port, url, status: 'offline', workspace: 'unknown',
    visual: null, target: null, frontend: 'unknown',
  }
  const health = await readHealth(url, port).catch(() => null)
  if (health === null) return result
  if (!health) return { ...result, status: 'unexpected' }
  result.status = 'online'
  result.target = health.target
  if (session?.port === port) {
    result.workspace = 'matched'
    result.visual = session.visual
  }
  // A configured target is not evidence that the upstream server is ready.
  const ready = await fetch(url + '/__redline/ready', {
    method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000),
  }).catch(() => undefined)
  if (ready?.status === 204) {
    result.frontend = 'ready'
    // HEAD may discover a dev server started after the proxy.
    if (!result.target) result.target = (await readHealth(url, port).catch(() => undefined))?.target ?? null
  } else if (ready?.status === 503) {
    result.frontend = 'offline'
  }
  return result
}

export async function diagnose(options: Options, home = homedir(), env = process.env): Promise<Diagnosis> {
  ProxyConfigSchema.parse({ proxyPort: options.port })
  const root = await realpath(options.root)
  const proxy = await checkProxy({ ...options, root })
  const context = { ...options, root, port: proxy.port }
  const checks = await Promise.all(hosts.map(name => checkHost(context, name, home, env)))
  return { root, proxy, hosts: checks }
}

export function formatDiagnosis(report: Diagnosis): string {
  const { proxy } = report
  const status = { online: '在线', offline: '无法连接', unexpected: '端口响应与 Redline 不符' }
  const frontend = { ready: '可访问', offline: '服务暂不可用', unknown: '尚未确认' }
  const lines = [
    '', '  ╱ Redline    连接自检', '', '  项目      ' + clean(report.root),
    '  代理      ' + proxy.url + '  ·  ' + status[proxy.status],
  ]
  if (proxy.port !== proxy.requestedPort) lines.push('            已自动找到当前项目使用的端口 ' + proxy.port)
  if (proxy.status === 'online') {
    lines.push('  前端      ' + (proxy.target ?? '自动探测') + '  ·  ' + frontend[proxy.frontend])
    if (proxy.workspace === 'matched') {
      lines.push('  项目会话  已匹配  ·  ' + (proxy.visual ? '预览可见，可拍摄画面' : '请打开代理页并保持可见'))
    } else {
      lines.push('  项目会话  无法确认归属，请核对启动目录与端口')
    }
  } else {
    lines.push('            请在项目根目录启动代理或用 --port 指定实际端口')
  }
  lines.push('', '  宿主接入配置')
  for (const host of report.hosts) lines.push('  ' + titles[host.name].padEnd(14) + host.detail)
  lines.push('', '  宿主中的启用状态和 MCP 连接请在对应编辑器内确认。', '')
  return lines.join('\n') + '\n'
}
