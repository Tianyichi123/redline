import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TimelineSchema, WsMessageSchema } from '@redline/protocol'
import { expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { annotation } from '../../core/test/annotation-fixtures.js'

it('runs the packaged demo offline, captures both CSS states, restores, and cleans up', async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'redline standalone-')))
  const project = join(home, 'empty project')
  await mkdir(project)
  await cp(new URL('../dist/', import.meta.url), join(home, 'dist'), { recursive: true })
  await cp(new URL('../package.json', import.meta.url), join(home, 'package.json'))
  const child = spawn(process.execPath, [join(home, 'dist/index.js'), 'demo', '--no-open'], {
    cwd: project, env: { HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home, PATH: '' },
  })
  const closed = once(child, 'close')
  let stdout = '', stderr = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  let socket: WebSocket | undefined
  try {
    await vi.waitFor(() => expect(stdout, stderr).toContain('Shift+D'), { timeout: 4000 })
    const base = stdout.match(/Preview\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    if (!base) throw new Error('Missing preview URL')
    const roots = async () => (await readdir(home)).filter(name => name.startsWith('redline-demo-'))
    expect(await roots()).toHaveLength(1)
    const html = await (await fetch(base)).text()
    expect(html).toContain('Shift+D')
    expect(html).toContain('/__redline/overlay.js')
    expect(html).not.toContain('/@vite/client')
    for (const pattern of [/\/assets\/[\w.-]+\.css/, /\/assets\/[\w.-]+\.js/, /\/strata\.svg/]) {
      const file = html.match(pattern)?.[0]
      expect(file).toBeDefined()
      expect((await fetch(base + file)).status).toBe(200)
    }
    expect((await fetch(base + '/.redline/manifest.json')).status).toBe(404)

    const css = base + '/__redline/demo.css'
    const snapshots = base + '/__redline/api/snapshots'
    const timeline = async () => TimelineSchema.parse(await (await fetch(snapshots)).json())
    const read = async () => (await fetch(css)).text()
    const toggle = (origin = base) => fetch(css, {
      method: 'POST', headers: { origin, 'x-redline-demo': 'toggle' },
    })
    const original = await read()
    expect(original).toContain('flex-start')
    expect((await toggle('https://example.org')).status).toBe(403)
    expect((await timeline()).frames).toHaveLength(0)
    expect((await toggle()).status).toBe(409)
    expect(await read()).toBe(original)

    // Stand in for the visible overlay. Check the CSS as each real capture is requested.
    const ws = socket = new WebSocket(base.replace('http:', 'ws:') + '/__redline/ws')
    const requests: string[] = []
    ws.on('message', raw => {
      const event = WsMessageSchema.parse(JSON.parse(raw.toString()))
      if (event.type === 'visual:request') requests.push(event.requestId)
    })
    await once(ws, 'message')
    ws.send(JSON.stringify({ type: 'visual:ready', visible: true }))
    ws.send(JSON.stringify({ type: 'ping' }))
    await once(ws, 'message')
    const post = (path: string, data: unknown) => fetch(snapshots + path, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    })
    const reply = async (expected: string) => {
      await vi.waitFor(() => expect(requests).toHaveLength(1), { timeout: 3500 })
      expect(await read()).toBe(expected)
      const { viewport, capture, png } = annotation()
      const visual = { viewport, capture, png, imageScale: 1, pageUrl: base, layoutBoxes: [] }
      expect((await post('/visual', { requestId: requests.shift(), visual })).ok).toBe(true)
    }
    const pending = toggle()
    await reply(original)
    const result = await pending
    expect(result.status).toBe(200)
    const fixed = await result.text()
    expect(fixed).toContain('align-self: center')
    const before = result.headers.get('x-redline-before')
    await reply(fixed)
    await vi.waitFor(async () => expect((await timeline()).frames.at(-1)).toMatchObject({
      parentId: before, label: '自动拍帧', visualCaptured: true,
    }))
    expect((await timeline()).frames.at(-2)).toMatchObject({ id: before, visualCaptured: true })
    const restore = post('/restore', { snapshot_id: before })
    await reply(fixed)
    expect((await restore).status).toBe(200)
    expect(await read()).toBe(original)
    expect((await timeline()).currentId).toBe(before)
    expect(await readdir(project)).toEqual([])

    // On Windows child.kill terminates the process without delivering POSIX signals.
    if (process.platform !== 'win32') {
      child.kill('SIGINT')
      await vi.waitFor(() => expect(child.exitCode, stderr).toBe(0), { timeout: 3500 })
      expect(await roots()).toEqual([])
    }
    expect(stderr).toBe('')
  } finally {
    socket?.terminate()
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await closed
    await rm(home, { recursive: true, force: true })
  }
}, 15_000)
