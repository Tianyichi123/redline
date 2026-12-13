import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import {
  AnnotationRecordSchema, CaptureOutputSchema, DiffResponseSchema, RollbackOutputSchema, TimelineSchema,
  VisualInputSchema, VisualReceiptSchema, WsMessageSchema, type WsMessage,
} from '@redline/protocol'
import { project, annotation } from './annotation-fixtures.js'
import { proxyFor } from './servers.js'

const post = (url: string, value: unknown, headers: Record<string,string> = {}) => fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(value),
})
async function setup() {
  const root = await project()
  const proxy = await proxyFor('http://127.0.0.1:1', { root })
  const base = proxy.url + '/__redline/api/'
  const url = base + 'snapshots'
  return {
    root, proxy, base, url,
    timeline: async () => TimelineSchema.parse(await (await fetch(url)).json()),
    shoot: async (label: string) => CaptureOutputSchema.parse(await (await post(url, { label })).json()),
  }
}

function visual(url: string, x: number) {
  const { viewport, capture, png } = annotation()
  return VisualInputSchema.parse({
    pageUrl: url, viewport, capture, png, imageScale: 1,
    layoutBoxes: [{ selector: '.title', parent: 'main', key: true, rect: { x, y: 0, width: 1, height: 1 } }],
  })
}
async function overlay(base: string) {
  const ws = new WebSocket(base.replace('http:', 'ws:') + '/__redline/ws')
  const events: WsMessage[] = []
  ws.on('message', (bytes) => events.push(WsMessageSchema.parse(JSON.parse(bytes.toString()))))
  await once(ws, 'message')
  const visible = async (value: boolean) => {
    ws.send(JSON.stringify(WsMessageSchema.parse({ type: 'visual:ready', visible: value })))
    ws.send(JSON.stringify({ type: 'ping' }))
    await once(ws, 'message')
  }
  await visible(true)
  return { ws, events, visible }
}

it('matches a visual request to the active overlay, stores a real PNG, computes regressions, falls back offline', async () => {
  const { proxy, url, base, shoot, timeline } = await setup()
  const a = await overlay(proxy.url)
  const b = await overlay(proxy.url)
  try {
    const created = AnnotationRecordSchema.parse(await (await post(base + 'annotations', annotation())).json())
    expect(created.status).toBe('pending')
    const capture = async (x: number) => {
      const waiting = once(b.ws, 'message')
      const result = shoot('frame ' + x)
      const request = WsMessageSchema.parse(JSON.parse(String((await waiting)[0])))
      if (request.type !== 'visual:request') throw new Error('Unexpected WS message')
      expect(request.selectors).toEqual(['button.go'])
      const reply = { requestId: request.requestId, visual: visual(proxy.url, x) }
      const invalid = { ...reply, visual: { ...reply.visual, viewport: { ...reply.visual.viewport, width: 3 } } }
      expect((await post(url + '/visual', invalid)).status).toBe(400)
      expect(VisualReceiptSchema.parse(await (await post(url + '/visual', reply)).json()).accepted).toBe(true)
      expect((await post(url + '/visual', reply)).status).toBe(409)
      const frame = await result
      await vi.waitFor(() => expect(b.events).toContainEqual({
        type: 'snapshot:created', id: frame.snapshot_id, visualCaptured: true,
      }))
      return frame
    }
    const first = await capture(0)
    const second = await capture(52)
    expect(a.events.some((event) => event.type === 'visual:request')).toBe(false)
    expect(second.layout_regressions.issues.map((i) => i.type)).toEqual(['overflow', 'shift'])
    expect((await timeline()).frames.map((f) => f.visualCaptured)).toEqual([true, true])
    const image = await fetch(url + '/' + first.snapshot_id + '/image')
    expect(image.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await image.arrayBuffer())).toEqual(Buffer.from(annotation().png.split(',')[1]!, 'base64'))
    const diff = await fetch(url + '/diff?from=' + first.snapshot_id + '&to=' + second.snapshot_id)
    expect(DiffResponseSchema.parse(await diff.json()).issues).toEqual(second.layout_regressions.issues)
    await a.visible(false)
    await b.visible(false)
    const offline = await shoot('offline')
    expect(offline.visual_captured).toBe(false)
    expect(offline.layout_regressions.count).toBe(0)
    expect((await fetch(url + '/' + offline.snapshot_id + '/image')).status).toBe(404)
  } finally { a.ws.terminate(); b.ws.terminate() }
})

it('coalesces source edits with 800ms debounce and ignores generated files, restores and shutdown', async () => {
  const { root, url, proxy, shoot, timeline } = await setup()
  const file = join(root, 'Panel.tsx')
  const original = await readFile(file)
  const first = await shoot('base')
  for (const name of ['node_modules', 'dist', '.redline']) {
    await mkdir(join(root, name), { recursive: true })
    await writeFile(join(root, name, 'ignored.ts'), 'generated')
  }
  await delay(980)
  expect((await timeline()).frames).toHaveLength(1)
  await writeFile(file, 'edit 1')
  await delay(300)
  await writeFile(file, 'edit 2')
  await delay(560)
  expect((await timeline()).frames).toHaveLength(1)
  await vi.waitFor(async () => expect((await timeline()).frames).toHaveLength(2), { timeout: 4000 })
  expect((await timeline()).frames[1]).toMatchObject({ parentId: first.snapshot_id, label: '自动拍帧', visualCaptured: false })
  const result = RollbackOutputSchema.parse(await (await post(url + '/restore', { snapshot_id: first.snapshot_id })).json())
  expect(result.changed_files_count).toBe(1)
  expect(await readFile(file)).toEqual(original)
  await delay(1150)
  const tree = await timeline()
  expect(tree.frames).toHaveLength(3)
  expect(tree.currentId).toBe(first.snapshot_id)
  expect(tree.frames.at(-1)?.id).toBe(result.backup_snapshot_id)
  await writeFile(file, 'shutdown')
  await proxy.close()
  await delay(910)
  expect(TimelineSchema.parse(JSON.parse(await readFile(join(root, '.redline/manifest.json'), 'utf8')))).toEqual(tree)
}, 15_000)

it('rejects invalid snapshots, invalid origins, stale session tokens and unknown IDs without writes', async () => {
  const { root, base, url, proxy, timeline } = await setup()
  expect((await timeline()).frames).toEqual([])
  for (const data of [{ label: ' ' }, { label: 'x', root: 'untrusted' }, { png: 'x' }, { label: 'x'.repeat(161) }]) {
    expect((await post(url, data)).status).toBe(400)
  }
  expect((await post(url, { label: 'x' }, { origin: 'https://example.org' })).status).toBe(403)
  expect((await post(proxy.url + '/__redline/mcp', {}, { origin: 'https://example.org' })).status).toBe(403)
  expect((await post(url, { label: 'x' }, { 'x-redline-session': randomUUID() })).status).toBe(403)
  expect((await post(url, {}, { 'content-type': 'text/plain' })).status).toBe(415)
  expect((await fetch(base + 'session')).status).toBe(403)
  expect((await post(base + 'annotations/ack', {})).status).toBe(403)
  expect((await post(url + '/restore', { snapshot_id: 'bogus' })).status).toBe(400)
  expect((await fetch(url + '/bad/image')).status).toBe(400)
  expect((await fetch(url + '/diff?to=bogus')).status).toBe(400)
  expect((await fetch(url + '/restore')).status).toBe(405)
  expect(await readdir(root)).toEqual(['Panel.tsx'])
  expect((await post(url + '/restore', { snapshot_id: randomUUID() })).status).toBe(404)
  expect(await readdir(join(root, '.redline'))).toHaveLength(0)
})
