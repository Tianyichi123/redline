#!/usr/bin/env node
import { readFile, realpath, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { startProxy, startStdio } from '@redline/core'
import { ProxyConfigSchema } from '@redline/protocol'
import { initialize } from './init.js'
import { display, onShutdown } from './terminal.js'

const help = `
  ╱ Redline  0.1.0     Visual time machine & red pen

  redline [start] [--target <url>] [--port <num>] [--root <dir>] [--no-open]
  redline [start] --mcp-only [--root <dir>]
  redline init [--host dsh|antigravity|codex|all] [--dry-run] [--root <dir>] [--port <num>]

  --target      HTTP(S) origin. Auto-probe 5173, 3000, 3001, 4321, 8080, 8000
  --port        Loopback port, default 4399. Start tries the next free port
                With init, set the DSH preview port to the actual bound port
  --root        Project directory. Defaults to the current directory
  --mcp-only    MCP over stdio, no proxy or browser
  --no-open     Print the preview URL without launching a browser
  --host        Configure one integration or all three. Default detects hosts
  --dry-run     Validate and show additions without writing files
  -h, --help    Show help                               -v, --version

  Alt+R  Red pen     Alt+T  Time machine     Ctrl+C  Stop
`

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      root: { type: 'string' }, port: { type: 'string' }, target: { type: 'string' },
      host: { type: 'string' }, 'dry-run': { type: 'boolean' },
      'mcp-only': { type: 'boolean' }, 'no-open': { type: 'boolean' },
    },
  })
  if (values.help) return process.stdout.write(help + '\n')
  if (values.version) return process.stdout.write('0.1.0\n')
  const command = positionals[0] ?? 'start'
  if (positionals.length > 1 || !['init', 'start'].includes(command)) throw new Error('Expected start or init')
  if (values.port !== undefined && !/^\d+$/.test(values.port)) throw new Error('Expected an integer port')
  const parsed = ProxyConfigSchema.safeParse({
    target: values.target, root: values.root, proxyPort: values.port === undefined ? undefined : Number(values.port),
  })
  if (!parsed.success) throw new Error('Check --target (HTTP/S origin), --root and --port (1–65535)')
  const root = await realpath(parsed.data.root ?? process.cwd())
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a directory for --root')
  const adapters = new URL('./adapters/', import.meta.url)
  if (command === 'init') {
    if (values['mcp-only'] || values.target || values['no-open']) throw new Error('Unexpected start options for init')
    await initialize({
      host: values.host, dryRun: !!values['dry-run'], root, port: parsed.data.proxyPort,
      adapters: fileURLToPath(adapters), cli: fileURLToPath(import.meta.url),
    })
    return
  }
  if (values.host !== undefined || values['dry-run']) throw new Error('--host and --dry-run require init')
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
