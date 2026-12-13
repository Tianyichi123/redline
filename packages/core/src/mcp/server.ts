import type { IncomingMessage, ServerResponse } from 'node:http'
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  PendingInputSchema, PendingOutputSchema, AcknowledgeInputSchema, AcknowledgeOutputSchema,
  CaptureInputSchema, CaptureOutputSchema, ListSnapshotsInputSchema, ListSnapshotsOutputSchema,
  RollbackInputSchema, RollbackOutputSchema, AnnotationRecordSchema, TimelineSchema,
} from '@redline/protocol'
import type { Studio } from '../timemachine/studio.js'
import { negotiateView } from './view.js'
import type { Mutations } from './session.js'

function result(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
}
const json = { mimeType: 'application/json' }
function resource(uri: URL, data: unknown) {
  return { contents: [{ uri: uri.href, ...json, text: JSON.stringify(data) }] }
}

export function createMcpServer(studio: Studio, actions: Mutations = studio, reviewView?: () => Promise<string>) {
  const server = new McpServer({ name: 'redline', version: '0.1.0' })
  const pending = server.registerTool('get_pending_annotations', {
    description: 'Read pending red-pen notes, crop PNGs, vectors, source candidates and editing guardrails.',
    inputSchema: PendingInputSchema, outputSchema: PendingOutputSchema, annotations: { readOnlyHint: true },
  }, async () => result(await studio.pending()))

  server.registerTool('acknowledge_annotation', {
    description: 'Resolve a red-pen note after verifying the edit. Optionally link a captured snapshot.',
    inputSchema: AcknowledgeInputSchema, outputSchema: AcknowledgeOutputSchema,
    annotations: { destructiveHint: false, idempotentHint: true },
  }, async (input) => result(await actions.acknowledge(AcknowledgeInputSchema.parse(input))))

  const capture = server.registerTool('capture_visual_snapshot', {
    description: 'Snapshot local code and the active overlay viewport. Reports regressions or visual_captured=false when offline.',
    inputSchema: CaptureInputSchema, outputSchema: CaptureOutputSchema, annotations: { destructiveHint: false },
  }, async (input) => result(await actions.capture(CaptureInputSchema.parse(input))))

  const list = server.registerTool('list_visual_snapshots', {
    description: 'List visual and code-only snapshots newest first, including branches and the current frame.',
    inputSchema: ListSnapshotsInputSchema, outputSchema: ListSnapshotsOutputSchema, annotations: { readOnlyHint: true },
  }, async (input) => result(await studio.list(ListSnapshotsInputSchema.parse(input))))

  server.registerTool('rollback_visual_snapshot', {
    description: 'Back up the current workspace, then restore files from the requested snapshot and refresh the page.',
    inputSchema: RollbackInputSchema, outputSchema: RollbackOutputSchema, annotations: { destructiveHint: true },
  }, async (input) => result(await actions.rollback(RollbackInputSchema.parse(input))))

  server.registerResource('timeline', 'redline://timeline', json, async (uri) =>
    resource(uri, TimelineSchema.parse(await studio.machine.timeline())))
  server.registerResource('annotation', new ResourceTemplate('redline://annotation/{id}', {
    list: async () => ({
      resources: (await studio.annotations.list()).map((item) => ({
        uri: 'redline://annotation/' + item.id, name: 'Annotation ' + item.id, ...json,
      })),
    }),
  }), json, async (uri, vars) => {
    if (typeof vars.id !== 'string') throw new Error('Invalid annotation ID')
    return resource(uri, AnnotationRecordSchema.parse(await studio.annotations.get(vars.id)))
  })
  if (reviewView) negotiateView(server, studio, reviewView, [pending, list, capture])
  return server
}

// A stateless transport is single-use. State (including the active viewport)
// belongs to the workspace, never to an individual JSON-RPC request.
export async function handleMcp(req: IncomingMessage, res: ServerResponse, studio: Studio) {
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' })
    return res.end()
  }
  const server = createMcpServer(studio)
  const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true })
  res.once('close', () => { void server.close().catch(() => {}) })
  await server.connect(transport)
  await transport.handleRequest(req, res)
}
