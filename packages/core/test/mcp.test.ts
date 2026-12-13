import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  AcknowledgeOutputSchema, AnnotationIndexSchema, AnnotationRecordSchema, CaptureOutputSchema,
  ListSnapshotsOutputSchema, PendingOutputSchema, RollbackOutputSchema, TimelineSchema, WsMessageSchema,
} from '@redline/protocol'
import { describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { annotation, project } from './annotation-fixtures.js'
import { proxyFor } from './servers.js'

const names = ['get_pending_annotations', 'acknowledge_annotation', 'capture_visual_snapshot',
  'list_visual_snapshots', 'rollback_visual_snapshot']
const post = (base: string, value: unknown) => fetch(base + '/__redline/api/annotations', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
})
const stdio = (root: string) => new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('../dist/mcp/stdio.js', import.meta.url)), '--root', root],
})

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
  return result.structuredContent
}
async function read(client: Client, uri: string) {
  const result = await client.readResource({ uri })
  const entry = result.contents[0]!
  expect(entry.uri).toBe(uri)
  expect(entry.mimeType).toBe('application/json')
  if (!('text' in entry)) throw new Error('Expected JSON resource')
  return JSON.parse(entry.text) as unknown
}

describe.each(['stdio', 'http'])('official MCP client over %s', (transport) => {
  it('discovers exactly five tools, calls them, reads both resources and rejects invalid input', async () => {
    const root = await project()
    const proxy = await proxyFor('http://127.0.0.1:1', { root })
    const data = annotation()
    const vector = { from_selector: 'button.go', delta_x_px: 1, delta_y_px: 0 }
    data.strokes.push({ type: 'note', anchor: { x: 0, y: 0 }, rect: data.crop, text: '改成居中' },
      { type: 'arrow', from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, arrow_vector: vector })
    const record = AnnotationRecordSchema.parse(await (await post(proxy.url, data)).json())
    const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws')
    await once(ws, 'message')
    const client = new Client({ name: 'integration', version: '1' })
    try {
      await client.connect(transport === 'stdio' ? stdio(root)
        : new StreamableHTTPClientTransport(new URL('/__redline/mcp', proxy.url)))
      const tools = (await client.listTools()).tools
      expect(tools.map((tool) => tool.name).sort()).toEqual([...names].sort())
      for (const tool of tools) {
        expect(tool.inputSchema.type).toBe('object')
        expect(tool.outputSchema?.type).toBe('object')
      }
      const pending = PendingOutputSchema.parse(await call(client, names[0]!))
      expect(pending.annotations).toEqual([{
        annotation_id: record.id, user_note: '改成居中', arrow_vector: vector,
        target_elements: record.targets, instruction_guardrail: record.instruction_guardrail,
        annotated_crop_image_base64: data.png.split(',')[1],
        annotated_crop_image_path: expect.stringContaining(record.cropFile),
      }])
      const crop = await readFile(pending.annotations[0]!.annotated_crop_image_path)
      expect(crop.toString('base64')).toBe(data.png.split(',')[1])
      const annotationUri = 'redline://annotation/' + record.id
      expect((await client.listResources()).resources.map((r) => r.uri).sort())
        .toEqual([annotationUri, 'redline://timeline'].sort())
      expect((await client.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate))
        .toEqual(['redline://annotation/{id}'])
      expect(AnnotationRecordSchema.parse(await read(client, annotationUri))).toEqual(record)
      expect(TimelineSchema.parse(await read(client, 'redline://timeline')).frames).toHaveLength(0)
      for (const [i, args] of [
        { extra: true }, { annotation_id: record.id, summary: '  ' }, { label: '', path: 'unused' },
        { limit: 0 }, { snapshot_id: '../outside' },
      ].entries()) {
        const invalid = await client.callTool({ name: names[i]!, arguments: args })
        expect(invalid.isError).toBe(true)
      }
      const original = await readFile(join(root, 'Panel.tsx'), 'utf8')
      const first = CaptureOutputSchema.parse(await call(client, names[2]!, { label: '原版', prompt_summary: 'baseline' }))
      expect(first).toMatchObject({ visual_captured: false, layout_regressions: { count: 0, issues: [] } })
      await writeFile(join(root, 'Panel.tsx'), 'updated')
      const next = CaptureOutputSchema.parse(await call(client, names[2]!, { label: '调整' }))
      const latest = ListSnapshotsOutputSchema.parse(await call(client, names[3]!, { limit: 1 }))
      expect(latest.snapshots).toMatchObject([{ snapshot_id: next.snapshot_id, current: true, parent_id: first.snapshot_id }])
      const ack = { annotation_id: record.id, summary: '已居中', snapshot_id: next.snapshot_id }
      expect((await client.callTool({ name: names[1]!, arguments: { ...ack, snapshot_id: randomUUID() } })).isError).toBe(true)
      const notification = once(ws, 'message')
      expect(AcknowledgeOutputSchema.parse(await call(client, names[1]!, ack))).toEqual({ ...ack, status: 'resolved' })
      expect(WsMessageSchema.parse(JSON.parse(String((await notification)[0])))).toMatchObject({
        type: 'annotation:resolved', payload: { id: record.id, summary: '已居中', snapshotId: next.snapshot_id },
      })
      expect(AnnotationRecordSchema.parse(await read(client, annotationUri))).toMatchObject({
        status: 'resolved', resolution: { summary: '已居中', snapshotId: next.snapshot_id },
      })
      expect(AnnotationIndexSchema.parse(JSON.parse(await readFile(join(root, '.redline/annotations/index.json'), 'utf8')))[0]?.status)
        .toBe('resolved')
      expect(await call(client, names[0]!)).toEqual({ annotations: [] })
      const rolled = RollbackOutputSchema.parse(await call(client, names[4]!, { snapshot_id: first.snapshot_id }))
      expect(rolled).toMatchObject({ restored_snapshot_id: first.snapshot_id, changed_files_count: 1 })
      expect(await readFile(join(root, 'Panel.tsx'), 'utf8')).toBe(original)
      const tree = TimelineSchema.parse(await read(client, 'redline://timeline'))
      expect(tree.currentId).toBe(first.snapshot_id)
      expect(tree.frames.at(-1)).toMatchObject({ id: rolled.backup_snapshot_id, parentId: next.snapshot_id })
    } finally {
      ws.terminate()
      await client.close()
    }
  }, 20_000)
})

it('can run stdio with no proxy and without creating a Git repository', async () => {
  const root = await project()
  const client = new Client({ name: 'standalone', version: '1' })
  try {
    await client.connect(stdio(root))
    const frame = CaptureOutputSchema.parse(await call(client, 'capture_visual_snapshot', { label: 'offline' }))
    expect(frame.visual_captured).toBe(false)
    const timeline = TimelineSchema.parse(await read(client, 'redline://timeline'))
    expect(timeline.frames[0]).toMatchObject({ id: frame.snapshot_id, backend: 'blobs', screenshotPath: null })
  } finally { await client.close() }
})
