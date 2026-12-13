import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { upstream } from '../../core/test/servers.js'

let home: string
let project: string
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'redline lifecycle-')))
  project = join(home, 'example app')
  await mkdir(project)
  // Run only the installed package contents, with no workspace dependency links.
  await cp(new URL('../package.json', import.meta.url), join(home, 'package.json'))
  await cp(new URL('../dist/', import.meta.url), join(home, 'dist'), { recursive: true })
})
afterEach(async () => { await rm(home, { recursive: true, force: true }) })

async function exercise(args: string[], check: (app: ReturnType<typeof launch>) => Promise<void>) {
  const app = launch([join(home, 'dist/index.js'), ...args], project)
  try { await check(app) }
  finally {
    if (app.child.exitCode === null && app.child.signalCode === null) app.child.kill('SIGKILL')
    await app.closed
  }
  expect(app.stderr()).toBe('')
  expect(await readdir(project)).toEqual([])
}

function launch(args: string[], cwd: string | URL) {
  const child = spawn(process.execPath, args, {
    cwd, env: { HOME: home, USERPROFILE: home, TMPDIR: home, PATH: process.env.PATH },
  })
  let stdout = '', stderr = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  const closed = once(child, 'close')
  return {
    child, closed, stderr: () => stderr, stdout: () => stdout,
    async stop(by: NodeJS.Signals | 'EOF') {
      if (by === 'EOF') child.stdin.end()
      else expect(child.kill(by)).toBe(true)
      await vi.waitFor(() => expect(child.exitCode, stderr).toBe(0), { timeout: 3500 })
      expect(await closed).toEqual([0, null])
    },
  }
}

// child.kill on Windows forcibly terminates a process instead of delivering POSIX signals.
const signals = process.platform === 'win32' ? [] : (['SIGINT', 'SIGTERM'] as const)
it.each(signals)('starts a standalone proxy on a free port and drains live connections on %s', async signal => {
  const occupied = () => upstream((_req, res) => res.end('busy'))
  let busy = await occupied()
  while (busy.port > 65_530) busy = await occupied()
  const origin = await upstream((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<body>test</body>'))
  const command = signal === 'SIGINT' ? [] : ['start']
  await exercise([...command, '--no-open', '--port', String(busy.port), '--target', origin.url], async app => {
    await vi.waitFor(() => expect(app.stdout(), app.stderr()).toContain('Ctrl+C'), { timeout: 3500 })
    const base = app.stdout().match(/Preview\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    if (!base) throw new Error('Missing preview URL')
    const port = Number(new URL(base).port)
    expect(port).toBeGreaterThan(busy.port)
    for (const item of [origin.url, project, base + '/__redline/mcp', 'Alt+R', 'Alt+T']) expect(app.stdout()).toContain(item)
    expect(await (await fetch(busy.url)).text()).toBe('busy')
    expect(await (await fetch(base + '/__redline/api/health')).json())
      .toEqual({ status: 'ok', target: origin.url, proxyPort: port })
    expect(await (await fetch(base)).text()).toContain('/__redline/overlay.js')
    const overlay = await fetch(base + '/__redline/overlay.js')
    expect(overlay.status).toBe(200)
    expect(await overlay.text()).toContain('redline-studio')
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/__redline/ws')
    try {
      const [ready] = await once(ws, 'message') as [Buffer]
      expect(JSON.parse(ready.toString())).toEqual({ type: 'overlay:ready' })
      const disconnected = once(ws, 'close')
      await app.stop(signal)
      await disconnected
    } finally { ws.terminate() }
  })
})

it.each([...signals, 'EOF'] as const)('keeps stdio protocol-only and exits cleanly on %s', async end => {
  await exercise(['--mcp-only'], async app => {
    app.child.stdin.write(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
    }) + '\n')
    await vi.waitFor(() => expect(app.stdout(), app.stderr()).toContain('\n'), { timeout: 3500 })
    await app.stop(end)
    // Parsing the entire stream catches banners and shutdown diagnostics on stdout.
    expect(JSON.parse(app.stdout())).toMatchObject({
      jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'redline' } },
    })
  })
})

it.skipIf(process.platform === 'win32')('removes the temporary demo even when Vite handles SIGTERM', async () => {
  const demo = launch(['--import', 'tsx', 'scripts/demo.ts', '--no-open'], new URL('../../../', import.meta.url))
  const workspaces = async () => (await readdir(home)).filter(name => name.startsWith('redline-demo-'))
  try {
    await vi.waitFor(() => expect(demo.stdout(), demo.stderr()).toContain('Shift+D'), { timeout: 5000 })
    expect(await workspaces()).toHaveLength(1)
    expect(demo.child.kill('SIGTERM')).toBe(true)
    // Vite sets 128 + SIGTERM when it owns the final exit.
    await vi.waitFor(() => expect([0, 143]).toContain(demo.child.exitCode), { timeout: 3500 })
    await demo.closed
    expect(await workspaces()).toEqual([])
  } finally {
    if (demo.child.exitCode === null && demo.child.signalCode === null) demo.child.kill('SIGKILL')
    await demo.closed
  }
})
