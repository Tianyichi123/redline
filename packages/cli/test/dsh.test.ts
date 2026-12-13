import { once } from 'node:events'
import { readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { startProxy } from '@redline/core'
import {
  TimelineSchema, VisualReceiptSchema, VisualReplySchema, WsMessageSchema, type WsMessage,
} from '@redline/protocol'
import { annotation, project } from '../../core/test/annotation-fixtures.js'

type Observer = (call: { name: string, host?: string }, result: { isError: boolean, value?: unknown }) => void

type Cordis = {
  logger: { warn: (message: string) => void }
  on(event: string, listener: Observer): void
  effect(install: () => () => void): void
}
type Plugin = { apply(context: Cordis, options: { root: string, bridge: string }): void }

// Simulate only Cordis event registration and cleanup. Use the installed
// adapter's actual bridge and its normal workspace-based proxy discovery.
async function mount(root: string) {
  const plugin: Plugin = await import(new URL('../../../adapters/dsh/index.js', import.meta.url).href)
  let observe!: Observer
  let dispose!: () => void
  const warn = vi.fn()
  plugin.apply({
    logger: { warn },
    on(event, listener) {
      expect(event).toBe('tools/result')
      observe = listener
    },
    effect(install) { dispose = install() },
  }, { root, bridge: fileURLToPath(new URL('../dist/bridge.js', import.meta.url)) })
  return { observe, dispose, warn }
}

it('captures local DSH writes and edits without a running proxy, grouping rapid edits', async () => {
  const root = await realpath(await project())
  const { observe, dispose, warn } = await mount(root)
  const path = join(root, 'Panel.tsx')
  const frames = async () => TimelineSchema.parse(JSON.parse(
    await readFile(join(root, '.redline/manifest.json'), 'utf8'),
  )).frames
  try {
    observe({ name: 'write' }, { isError: false, value: { path } })
    await vi.waitFor(async () => expect(await frames()).toHaveLength(1), { timeout: 4000 })
    await writeFile(path, 'export const Panel = () => null')
    observe({ name: 'write' }, { isError: false, value: { path } })
    observe({ name: 'edit' }, { isError: false, value: { path } })
    await vi.waitFor(async () => expect(await frames()).toHaveLength(2), { timeout: 4000 })
    const saved = await frames()
    expect(saved.map(frame => frame.label)).toEqual(['DSH · write', 'DSH · edit'])
    expect(saved[1]).toMatchObject({ parentId: saved[0]!.id, visualCaptured: false })
    expect(saved[1]!.treeHash).not.toBe(saved[0]!.treeHash)
    expect(warn).not.toHaveBeenCalled()
  } finally { dispose() }
})

it('ignores failed, cancelled, remote, outside and unrelated tools and cancels work on disposal', async () => {
  const root = await realpath(await project())
  const { observe, dispose, warn } = await mount(root)
  const path = join(root, 'Panel.tsx')
  const written = { isError: false, value: { path } }
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    observe({ name: 'write' }, { isError: true, value: { path } })
    observe({ name: 'edit', host: 'remote' }, written)
    observe({ name: 'read' }, written)
    observe({ name: 'capture_visual_snapshot' }, written)
    observe({ name: 'apply_patch' }, { isError: false, value: { cancelled: true, affectedPaths: [path] } })
    observe({ name: 'apply_patch' }, { isError: false, value: { affectedPaths: [] } })
    observe({ name: 'apply_patch' }, { isError: false, value: {
      operations: [{ status: 'completed' }, { status: 'failed' }], affectedPaths: [path],
    } })
    observe({ name: 'edit' }, { isError: false, value: { path: root + '-other/Panel.tsx' } })
    observe({ name: 'edit' }, { isError: false, value: { path: '../Panel.tsx' } })
    expect(vi.getTimerCount()).toBe(0)
    observe({ name: 'edit' }, written)
    expect(vi.getTimerCount()).toBe(1)
    dispose()
    observe({ name: 'edit' }, written)
    expect(vi.getTimerCount()).toBe(0)
    expect(warn).not.toHaveBeenCalled()
    expect(await readdir(root)).not.toContain('.redline')
  } finally { dispose(); vi.useRealTimers() }
})

it('routes a DSH patch to the matching live proxy, stores the visual frame and notifies the filmstrip', async () => {
  const root = await realpath(await project())
  const { observe, dispose, warn } = await mount(root)
  const proxy = await startProxy({ root, target: 'http://127.0.0.1:1', proxyPort: 44221 })
  const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws')
  const events: WsMessage[] = []
  ws.on('message', data => events.push(WsMessageSchema.parse(JSON.parse(data.toString()))))
  try {
    await once(ws, 'message')
    ws.send(JSON.stringify(WsMessageSchema.parse({ type: 'visual:ready', visible: true })))
    const affectedPaths = [root + '-other/file', join(root, 'Panel.tsx')]
    observe({ name: 'apply_patch' }, { isError: false, value: {
      phase: 'commit', cancelled: false, operations: [{ status: 'completed' }], affectedPaths,
    } })
    const request = await vi.waitFor(() => {
      const event = events.find(item => item.type === 'visual:request')
      if (!event) throw new Error('No visual request. ' + warn.mock.calls.join(' '))
      return event
    }, { timeout: 4000 })
    const { viewport, capture, png } = annotation()
    const payload = VisualReplySchema.parse({
      requestId: request.requestId,
      visual: { pageUrl: proxy.url, viewport, capture, png, imageScale: 1, layoutBoxes: [] },
    })
    const url = proxy.url + '/__redline/api/snapshots'
    const receipt = await fetch(url + '/visual', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    })
    expect(VisualReceiptSchema.parse(await receipt.json()).accepted).toBe(true)
    await vi.waitFor(() => expect(events.some(item => item.type === 'snapshot:created')).toBe(true))
    const { frames, currentId } = TimelineSchema.parse(await (await fetch(url)).json())
    expect(frames).toHaveLength(1)
    expect(frames[0]).toMatchObject({ id: currentId, label: 'DSH · apply_patch', visualCaptured: true })
    expect(events).toContainEqual({ type: 'snapshot:created', id: currentId, visualCaptured: true })
    expect((await readFile(join(root, '.redline', frames[0]!.screenshotPath!))).toString('base64')).toBe(png.split(',')[1])
    expect(warn).not.toHaveBeenCalled()
  } finally {
    dispose()
    ws.terminate()
    await proxy.close()
  }
})
