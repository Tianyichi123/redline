import { parseArgs } from 'node:util'
import { startProxy } from './index.js'

async function main() {
  const { values } = parseArgs({
    options: {
      root: { type: 'string' },
      target: { type: 'string' },
      port: { type: 'string' },
      'no-auto-increment': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    process.stdout.write('pnpm start [--target http://localhost:5173] [--root /path/to/project] [--port 4399] [--no-auto-increment]\n')
    return
  }
  const proxy = await startProxy({
    target: values.target, root: values.root,
    proxyPort: values.port === undefined ? undefined : Number(values.port),
    autoIncrement: !values['no-auto-increment'],
  })
  process.stdout.write(`Redline   ${proxy.url} → ${proxy.target ?? 'waiting for a dev server'}\nWorkspace ${proxy.root}\n`)
  const stop = () => { void proxy.close() }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
