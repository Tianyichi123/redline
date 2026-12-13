#!/usr/bin/env node
import { readFile, realpath, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { startProxy, startStdio } from '@redline/core'
import { ProxyConfigSchema } from '@redline/protocol'
import { diagnose, formatDiagnosis } from './doctor.js'
import { demo } from './demo.js'
import { checkProject, pluginPreview } from './preview.js'
import { setup } from './setup.js'
import { wizard } from './wizard.js'
import { initialize } from './init.js'
import { display, onShutdown } from './terminal.js'
import { VERSION } from './version.js'

const help = `
  ╱ Redline  ${VERSION}     Visual time machine & red pen

  redline setup [dir] [--update] [--yes]   一键接入或升级已检测宿主
  redline demo [--no-open]                 打开独立演示，Shift+D 切换修复
  redline wizard                           中文安装向导，选择宿主后启动预览
  redline doctor [--root <dir>] [--port <num>] [--json]

  redline [start] [--target <url>] [--port <num>] [--root <dir>] [--no-open]
  redline [start] --plugin [--root <dir>]  MCP + 按需打开预览
  redline [start] --mcp-only [--root <dir>]
  redline init [--host dsh|antigravity|codex|all] [--update] [--dry-run] [--root <dir>] [--port <num>]

  --target      HTTP(S) origin. Auto-probe 5173, 3000, 3001, 4321, 8080, 8000
  --port        Loopback port, default 4399. Start tries the next free port
                With init, set the DSH preview port to the actual bound port
  --root        Project directory. Defaults to the current directory
  --update, -u  Upgrade an older Redline entry or switch its bound project
  --yes, -y     Skip interactive confirmation in setup
  --mcp-only    MCP over stdio, no proxy or browser
  --no-open     Print the preview URL without launching a browser
  --host        Configure one integration or all three. Default detects hosts
  --dry-run     Validate and show additions without writing files
  -h, --help    Show help                               -v, --version

  Alt+R  Red pen   Alt+Q  Inbox   Alt+T  Time machine   Space  Browse   Ctrl+C  Stop
`

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      root: { type: 'string' }, port: { type: 'string' }, target: { type: 'string' },
      host: { type: 'string' }, 'dry-run': { type: 'boolean' }, json: { type: 'boolean' },
      update: { type: 'boolean', short: 'u' }, yes: { type: 'boolean', short: 'y' },
      plugin: { type: 'boolean' }, 'mcp-only': { type: 'boolean' }, 'no-open': { type: 'boolean' },
    },
  })
  if (values.help) return process.stdout.write(help + '\n')
  if (values.version) return process.stdout.write(VERSION + '\n')
  const command = positionals[0] ?? 'start'
  const extra = positionals[1]
  if ((positionals.length > 2 || (positionals.length === 2 && command !== 'setup'))
    || !['init', 'start', 'doctor', 'wizard', 'demo', 'setup'].includes(command)) {
    throw new Error('Expected start, setup, demo, init, doctor or wizard')
  }
  const overlay = new URL('./overlay.js', import.meta.url)
  const playground = new URL('./playground/', import.meta.url)
  if (command === 'demo') {
    if (Object.keys(values).some(k => k !== 'no-open')) throw new Error('demo accepts only --no-open')
    return demo(playground, overlay, !values['no-open'])
  }
  if (values.plugin && (command !== 'start' || values['mcp-only'] || values.target || values['no-open'])) {
    throw new Error('--plugin accepts only --root and --port')
  }
  if (values.json && command !== 'doctor') throw new Error('--json requires doctor')
  if (values.yes && command !== 'setup') throw new Error('--yes requires setup')
  if (values.update && command !== 'setup' && command !== 'init') throw new Error('--update requires setup or init')
  if (command === 'wizard' && Object.keys(values).length) throw new Error('Run redline wizard without options')
  if (values.port !== undefined && !/^\d+$/.test(values.port)) throw new Error('Expected an integer port')
  const parsed = ProxyConfigSchema.safeParse({
    target: values.target, root: values.root ?? extra, proxyPort: values.port === undefined ? undefined : Number(values.port),
  })
  if (!parsed.success) throw new Error('Check --target (HTTP/S origin), --root and --port (1–65535)')
  const root = await realpath(parsed.data.root ?? process.cwd())
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a directory for --root')
  const adapters = new URL('./adapters/', import.meta.url)
  const location = { cli: fileURLToPath(import.meta.url), adapters: fileURLToPath(adapters), port: parsed.data.proxyPort }
  if (command === 'setup') {
    if (Object.keys(values).some(k => !['host', 'dry-run', 'root', 'update', 'yes'].includes(k))) {
      throw new Error('setup accepts [dir], --root, --host, --update, --yes and --dry-run')
    }
    return setup(location, values.root ?? extra, values.host, !!values['dry-run'], !!values.update, !!values.yes)
  }
  if (command === 'wizard') return wizard(location, overlay, playground)
  if (command === 'doctor') {
    if (values['mcp-only'] || values.target || values['no-open'] || values['dry-run'] || values.host !== undefined) {
      throw new Error('doctor accepts --root, --port and --json')
    }
    const report = await diagnose({ ...location, root, exactPort: values.port !== undefined })
    process.stdout.write((values.json ? JSON.stringify(report, null, 2) : formatDiagnosis(report)) + '\n')
    return
  }
  if (command === 'init') {
    if (values['mcp-only'] || values.target || values['no-open']) throw new Error('Unexpected start options for init')
    await initialize({
      ...location, host: values.host, dryRun: !!values['dry-run'], root, replace: !!values.update,
    })
    return
  }
  if (values.host !== undefined || values['dry-run']) throw new Error('--host and --dry-run require init')
  if (values.plugin) {
    await checkProject(root, new URL('./', import.meta.url))
    return startStdio(root, () => readFile(new URL('antigravity/mcp-app/index.html', adapters), 'utf8'),
      pluginPreview(root, overlay, parsed.data.proxyPort))
  }
  if (values['mcp-only']) {
    if (values.target || values.port !== undefined) throw new Error('--mcp-only does not start a proxy')
    await startStdio(root, () => readFile(new URL('antigravity/mcp-app/index.html', adapters), 'utf8'))
    return
  }
  const proxy = await startProxy({ ...parsed.data, root }, new URL('./overlay.js', import.meta.url))
  onShutdown(proxy.close)
  display(proxy, !values['no-open'])
}

main().catch((error: unknown) => {
  process.stderr.write('Redline · ' + (error instanceof Error ? error.message : String(error)) + '\n')
  process.exitCode = 1
})
