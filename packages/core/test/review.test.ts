import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { expect, it } from 'vitest'
import { ReviewQueueSchema, VisualInputSchema } from '@redline/protocol'
import { annotationStore } from '../src/annotations/store.js'
import { ShadowGit } from '../src/timemachine/shadow-git.js'
import { annotation, project } from './annotation-fixtures.js'

const cli = fileURLToPath(new URL('../../cli/dist/index.js', import.meta.url))
const mime = 'text/html;profile=mcp-app'
it.each([[mime, true], ['text/plain', false]] as const)('negotiates review only for the correct MIME type (%s)', async (type, enabled) => {
  const root = await project()
  const { png, ...item } = annotation()
  const { pageUrl, viewport, capture } = item
  const store = annotationStore(root)
  item.strokes.push({ type: 'note', anchor: { x: 0, y: 0 }, rect: item.crop, text: 'Align the button' })
  const { record } = await store.create(item, Buffer.from(png.split(',')[1]!, 'base64'), undefined)
  const cropUri = 'redline://crop/' + record.id
  const queueUri = 'redline://pending'
  const machine = new ShadowGit(root, async () => VisualInputSchema.parse({
    pageUrl, viewport, capture, png, imageScale: 1, layoutBoxes: [],
  }))
  const frame = await machine.createSnapshot('Before')
  const client = new Client({ name: 'inline-review', version: '1' }, {
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [type] } } },
  })
  const transport = new StdioClientTransport({ command: process.execPath, args: [cli, '--mcp-only', '--root', root], stderr: 'pipe' })
  const errors: Error[] = []
  let stderr = ''
  transport.stderr?.on('data', bytes => { stderr += String(bytes) })
  client.onerror = error => errors.push(error)
  try {
    await client.connect(transport)
    const tools = (await client.listTools()).tools
    const uri = 'ui://redline/review.html'
    expect(tools).toHaveLength(5)
    const ids = tools.filter(tool => tool._meta?.ui).map(tool => tool.name)
    expect(ids.sort()).toEqual(enabled ? ['capture_visual_snapshot', 'get_pending_annotations', 'list_visual_snapshots'] : [])
    expect((await client.listResources()).resources.some(item => item.uri === uri)).toBe(enabled)
    const frames = 'redline://frame/'
    if (enabled) {
      expect(tools.find(t => t.name === 'get_pending_annotations')?._meta?.ui).toEqual({ resourceUri: uri })
      const html = (await client.readResource({ uri })).contents[0]!
      expect(html.mimeType).toBe(mime)
      expect('text' in html && html.text).toContain('ui/initialize')
      const image = (await client.readResource({ uri: frames + frame.id })).contents[0]!
      expect(image.mimeType).toBe('image/png')
      expect('blob' in image && image.blob).toBe(png.split(',')[1])
      await expect(client.readResource({ uri: frames + 'invalid' })).rejects.toThrow()
      const queue = async () => {
        const content = (await client.readResource({ uri: queueUri })).contents[0]!
        if (!('text' in content)) throw new Error('Expected a JSON resource')
        return ReviewQueueSchema.parse(JSON.parse(content.text))
      }
      expect((await queue()).annotations).toEqual([
        { annotation_id: record.id, user_note: 'Align the button', target_elements: record.targets },
      ])
      const crop = (await client.readResource({ uri: cropUri })).contents[0]!
      expect(crop.mimeType).toBe('image/png')
      expect('blob' in crop && crop.blob).toBe(png.split(',')[1])
      await expect(client.readResource({ uri: 'redline://crop/invalid' })).rejects.toThrow()
      await store.resolve({ annotation_id: record.id, summary: 'done' })
      expect((await queue()).annotations).toEqual([])
    } else {
      await expect(client.readResource({ uri })).rejects.toThrow()
      await expect(client.readResource({ uri: frames + frame.id })).rejects.toThrow()
      await expect(client.readResource({ uri: queueUri })).rejects.toThrow()
      await expect(client.readResource({ uri: cropUri })).rejects.toThrow()
    }
    const call = await client.callTool({ name: 'list_visual_snapshots', arguments: {} })
    expect(call.structuredContent).toMatchObject({ snapshots: [{ label: 'Before', visual_captured: true }] })
    expect(stderr).toBe('')
    expect(errors).toEqual([])
  } finally { await client.close() }
})
