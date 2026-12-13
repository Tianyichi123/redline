import { ResourceTemplate, type McpServer, type RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js'
import { AnnotationIdSchema, ReviewQueueSchema, SnapshotIdSchema } from '@redline/protocol'
import type { Studio } from '../timemachine/studio.js'

const resourceUri = 'ui://redline/review.html'
const mimeType = 'text/html;profile=mcp-app'

/** App hosts declare supported MIME types during the stdio handshake.
 * Keep regular clients' tool and resource lists unchanged. */
export function negotiateView(server: McpServer, studio: Studio, view: () => Promise<string>, tools: RegisteredTool[]) {
  let ready = false
  server.server.oninitialized = () => {
    const extension = server.server.getClientCapabilities()?.extensions?.['io.modelcontextprotocol/ui']
    if (ready || !extension || !('mimeTypes' in extension) ||
      !Array.isArray(extension.mimeTypes) || !extension.mimeTypes.includes(mimeType)) return
    ready = true
    const _meta = { ui: { csp: { connectDomains: [], resourceDomains: [] } } }
    server.registerResource('Redline review', resourceUri, { mimeType, _meta }, async (uri) => ({
      contents: [{ uri: uri.href, mimeType, _meta, text: await view() }],
    }))
    // Inline hosts can truncate stored tool results (including the base64
    // crops). Fetch a fresh index and only the chosen PNG on each mount.
    const json = 'application/json'
    server.registerResource('Red-pen queue', 'redline://pending', { mimeType: json }, async (uri) => {
      const records = await studio.annotations.list('pending')
      const queue = ReviewQueueSchema.parse({ annotations: records.map(item => ({
        annotation_id: item.id, user_note: item.strokes.filter(s => s.type === 'note').map(s => s.text).join('\n'),
        priority: item.priority, target_elements: item.targets.slice(0, 1),
      })) })
      return { contents: [{ uri: uri.href, mimeType: json, text: JSON.stringify(queue) }] }
    })
    server.registerResource('crop', new ResourceTemplate('redline://crop/{id}', { list: undefined }),
      { mimeType: 'image/png' }, async (uri, vars) => {
        const record = await studio.annotations.get(AnnotationIdSchema.parse(vars.id))
        const { base64 } = await studio.annotations.crop(record)
        return { contents: [{ uri: uri.href, mimeType: 'image/png', blob: base64 }] }
      })
    // Images stay out of the model's snapshot list. The view requests only
    // the two selected images through the host's MCP bridge.
    server.registerResource('frame', new ResourceTemplate('redline://frame/{id}', { list: undefined }),
      { mimeType: 'image/png' }, async (uri, vars) => {
        const bytes = await studio.machine.image(SnapshotIdSchema.parse(vars.id))
        return { contents: [{ uri: uri.href, mimeType: 'image/png', blob: bytes.toString('base64') }] }
      })
    for (const tool of tools) tool.update({ _meta: { ui: { resourceUri } } })
  }
}
