import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { WebSocket, type RawData } from 'ws'
import {
  AnnotationListSchema, AnnotationRecordSchema, AnnotationRequestSchema, ProxyHealthSchema,
  STYLE_KEYS, WsMessageSchema,
} from '@redline/protocol'
import { root, startPlayground } from './servers.ts'

const report = (line: string) => process.stdout.write(line + '\n')

type Packet = Record<string, unknown>

function waitFor(ws: WebSocket, type: string, matches = (_packet: Packet) => true) {
  return new Promise<Packet>((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error(`Timed out waiting for ${type}`)), 10_000)
    function cleanup() {
      clearTimeout(timer)
      ws.off('message', receive).off('error', fail).off('close', closed)
    }
    function fail(error: Error) { cleanup(); reject(error) }
    function closed() { fail(new Error(`Connection closed before ${type}`)) }
    function receive(raw: RawData) {
      const packet: Packet = JSON.parse(raw.toString())
      if (packet.type === type && matches(packet)) {
        cleanup()
        resolve(packet)
      }
    }
    ws.on('message', receive).on('error', fail).on('close', closed)
  })
}

const workspace = await mkdtemp(join(tmpdir(), 'redline-smoke-'))
const app = await startPlayground(workspace).catch(async (error: unknown) => {
  await rm(workspace, { recursive: true, force: true })
  throw error
})
const { vite, proxy, target } = app
const sockets: WebSocket[] = []
const name = 'redline-smoke-' + randomUUID() + '.css'
const cssFile = join(root, name)
let created = false
const get = (path: string) => fetch(proxy.url + path, { signal: AbortSignal.timeout(10_000) })

try {
  const health = await get('/__redline/api/health')
  assert.equal(health.status, 200)
  const info = ProxyHealthSchema.parse(await health.json())
  assert.deepEqual(info, { status: 'ok', target, proxyPort: proxy.proxyPort })
  report('PASS health 200 ' + JSON.stringify(info))

  const page = await get('/')
  assert.equal(page.status, 200)
  const html = await page.text()
  const tag = '<script src="/__redline/overlay.js" defer></script>'
  assert.ok(html.includes(tag + '</body>'))
  assert.equal(html.split(tag).length, 2)
  assert.ok(html.includes('/@vite/client'))
  assert.ok(!(await (await fetch(target)).text()).includes('/__redline/'))
  report('PASS / 200 · one deferred script, original HTML untouched')

  // Load the client graph like a browser. On a cold install this also waits for
  // Vite to finish dependency pre-bundling before we tear the server down.
  const entry = await get('/src/main.tsx')
  assert.equal(entry.status, 200)
  const entrySource = await entry.text()
  assert.ok(!entrySource.includes(tag))
  const dependency = entrySource.match(/["'](\/[^"']*\/react-dom_client\.js[^"']*)["']/)?.[1]
  assert.ok(dependency, 'React DOM client import missing')
  const react = await get(dependency)
  assert.equal(react.status, 200)
  assert.match(react.headers.get('content-type') ?? '', /javascript/)
  await react.arrayBuffer()
  await vite.waitForRequestsIdle()
  report('PASS React entry + optimized React DOM client 200')

  const js = await get('/__redline/overlay.js')
  assert.equal(js.status, 200)
  assert.match(js.headers.get('content-type') ?? '', /javascript/)
  const bundle = Buffer.from(await js.arrayBuffer())
  assert.ok(bundle.includes('redline-studio'))
  const compressed = gzipSync(bundle).length
  assert.ok(bundle.length > 0 && compressed <= 60 * 1024)
  report(`PASS overlay.js 200 · ${bundle.length} bytes · ${compressed} gzip (limit 61440)`)

  const wsUrl = proxy.url.replace(/^http/, 'ws')
  const overlay = new WebSocket(wsUrl + '/__redline/ws', { origin: proxy.url })
  sockets.push(overlay)
  WsMessageSchema.parse(await waitFor(overlay, 'overlay:ready'))
  const pong = waitFor(overlay, 'pong')
  overlay.send(JSON.stringify(WsMessageSchema.parse({ type: 'ping', timestamp: 123 })))
  assert.deepEqual(WsMessageSchema.parse(await pong), { type: 'pong', timestamp: 123 })
  report('PASS Redline WS · overlay:ready + ping/pong')

  const hmr = new WebSocket(`${wsUrl}/?token=${vite.config.webSocketToken}`, 'vite-hmr', { origin: proxy.url })
  sockets.push(hmr)
  await waitFor(hmr, 'connected')
  assert.equal(hmr.protocol, 'vite-hmr')
  vite.ws.on('redline:probe', (data: unknown, client) => client.send('redline:ack', data))
  const ack = waitFor(hmr, 'custom', (packet) => packet.event === 'redline:ack')
  hmr.send(JSON.stringify({ type: 'custom', event: 'redline:probe', data: name }))
  assert.equal((await ack).data, name)
  report('PASS Vite WS · vite-hmr connected + bidirectional event echo')

  // Exercise the real route and broadcast while Vite is connected. Keep all
  // annotations and source lookups inside an isolated, disposable workspace.
  const code = await readFile(join(root, 'src/App.tsx'), 'utf8')
  await writeFile(join(workspace, 'App.tsx'), code)
  const path = '/__redline/api/annotations'
  const request = AnnotationRequestSchema.parse({
    pageUrl: proxy.url, requestId: randomUUID(), capture: 'dom',
    viewport: { width: 1, height: 1, dpr: 1, scrollX: 0, scrollY: 0 },
    crop: { x: 0, y: 0, width: 1, height: 1 },
    strokes: [{ type: 'pen', points: [{ x: 0, y: 0, width: 3 }] }],
    targets: [{
      tag: 'button', selector: 'article.featured > button.cta', classList: ['cta'], text: '立即开始',
      parents: [{ tag: 'article', classList: ['plan', 'featured'] }],
      rect: { x: 0, y: 0, width: 1, height: 1 },
      styles: Object.fromEntries(STYLE_KEYS.map((key) => [key, key === 'borderRadius' ? '24px' : ''])),
    }],
    png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  })
  const announced = waitFor(overlay, 'annotation:created')
  const response = await fetch(proxy.url + path, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: proxy.url }, body: JSON.stringify(request),
  })
  assert.equal(response.status, 201)
  const record = AnnotationRecordSchema.parse(await response.json())
  const event = WsMessageSchema.parse(await announced)
  assert.ok(event.type === 'annotation:created' && event.payload.id === record.id)
  const source = record.targets[0]?.source
  assert.ok(source?.lineNumber && source.fileName === 'App.tsx')
  assert.ok(code.split('\n')[source.lineNumber - 1]?.includes('className="cta" data-bug'))
  const pending = AnnotationListSchema.parse(await (await get(path + '?status=pending')).json())
  assert.deepEqual(pending.annotations, [record])
  const crop = await readFile(join(workspace, '.redline', 'annotations', record.cropFile))
  assert.equal(crop.toString('base64'), request.png.split(',')[1])
  report('PASS annotations · POST 201 + pending GET + PNG + WS · App.tsx:' + source.lineNumber)

  await writeFile(cssFile, 'body { --probe: 0 }', { flag: 'wx' })
  created = true
  const style = await get('/' + name + '?direct')
  assert.equal(style.status, 200)
  assert.match(await style.text(), /--probe: 0/)
  const update = waitFor(hmr, 'update', ({ updates }) =>
    Array.isArray(updates) && updates.some((item: Packet) =>
      item.type === 'css-update' && String(item.path).includes(name)))
  await writeFile(cssFile, 'body { --probe: 1 }')
  await update
  assert.match(await (await get('/' + name + '?direct')).text(), /--probe: 1/)
  assert.equal(overlay.readyState, WebSocket.OPEN)
  report('PASS Vite HMR · real CSS edit → css-update, Redline still connected')
} finally {
  for (const socket of sockets) socket.terminate()
  try {
    if (created) await unlink(cssFile)
  } finally {
    try { await app.close() } finally { await rm(workspace, { recursive: true, force: true }) }
  }
}
