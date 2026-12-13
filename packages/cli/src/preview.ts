import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { parse, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectWorkspaceProxy, startProxy } from '@redline/core'
import { ProxyConfigSchema, ProxyHealthSchema, type OpenPreviewInput, type OpenPreviewOutput } from '@redline/protocol'
import { openPreview } from './terminal.js'

export async function checkProject(root: string, runtime: URL) {
  const parent = await realpath(fileURLToPath(runtime))
  if (root === parse(root).root || root === await realpath(homedir()) || root === parent || root.startsWith(parent + sep)) {
    throw new Error('请在具体的前端项目中打开 Redline，不能使用磁盘根目录、主目录或运行时目录。')
  }
}

// No background daemon. Start only on explicit tool use, and release only
// the proxy owned by this MCP transport. The studio can be shared by peers.
export function pluginPreview(root: string, overlay: URL, proxyPort = 4399) {
  let owned: Awaited<ReturnType<typeof startProxy>> | undefined
  let closing = false
  let queue = Promise.resolve()
  async function launch(input: OpenPreviewInput): Promise<OpenPreviewOutput> {
    if (closing) throw new Error('Redline is shutting down')
    const config = ProxyConfigSchema.parse({ root, proxyPort, target: input.target })
    const peer = await inspectWorkspaceProxy(root)
    let reused = !!peer
    let url = peer ? 'http://127.0.0.1:' + peer.port : ''
    const options = { redirect: 'error', signal: AbortSignal.timeout(5000) } as const
    if (peer && config.target) {
      const health = ProxyHealthSchema.parse(await (await fetch(url + '/__redline/api/health', options)).json())
      if (health.target !== config.target) {
        if (owned?.proxyPort !== peer.port) throw new Error('此项目的其他预览已连接不同的目标，请先关闭原预览。')
        await owned.close()
        owned = undefined
        reused = false
      }
    }
    if (!reused) {
      owned ??= await startProxy(config, overlay)
      url = owned.url
    }
    const ready = await fetch(url + '/__redline/ready', {
      method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    const health = ProxyHealthSchema.parse(await (await fetch(url + '/__redline/api/health', {
      redirect: 'error', signal: AbortSignal.timeout(2000),
    })).json())
    if (input.open_browser !== false && !closing) openPreview(url)
    return {
      preview_url: url, project: root, reused, target: health.target, frontend_ready: ready.status === 204,
      instructions: ready.status === 204
        ? '请核对项目与目标地址。Alt+R 圈改，Alt+Q 批注中心，Alt+T 时光机。'
        : '预览已就绪。请启动此项目的前端开发服务，页面会自动重试。若端口特殊，可指定本地 target。',
    }
  }
  return {
    launch(input: OpenPreviewInput) {
      const call = queue.then(() => launch(input))
      queue = call.then(() => {}, () => {})
      return call
    },
    async close() {
      closing = true
      await queue
      await owned?.close()
    },
  }
}
