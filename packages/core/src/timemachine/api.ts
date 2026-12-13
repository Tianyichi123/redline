import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  AcknowledgeInputSchema, CaptureInputSchema, CreateFreezeZoneInputSchema, DiffRequestSchema,
  FreezeZoneIdSchema, RollbackInputSchema, SessionStatusSchema, SnapshotIdSchema,
  VisualReceiptSchema, VisualReplySchema,
} from '@redline/protocol'
import { body, fail, json } from '../annotations/index.js'
import { SubmissionConflict } from '../annotations/store.js'
import { readPng } from '../annotations/png.js'
import { handleMcp } from '../mcp/server.js'
import { UnknownFreezeZone } from '../shield/index.js'
import { UnknownSnapshot } from './shadow-git.js'
import type { Studio } from './studio.js'

export function studioApi(studio: Studio, sessionId: string) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const { origin, host } = req.headers
    const { pathname, searchParams } = new URL(req.url!, 'http://localhost')
    const local = req.headers['x-redline-session']
    if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)
      || (origin && origin !== 'http://' + host) || req.headers['sec-fetch-site'] === 'cross-site'
      || (local !== undefined && local !== sessionId)) return fail(res, 403, 'Local requests only')
    if (pathname === '/__redline/mcp') return handleMcp(req, res, studio)
    const route = pathname.slice('/__redline/api/'.length)
    const invalid = () => fail(res, 400, 'Invalid Redline request')
    const method = (allow: string) => {
      res.setHeader('allow', allow)
      return fail(res, 405, 'Unsupported method')
    }
    try {
      if (route === 'session' || route === 'annotations/ack') {
        if (local !== sessionId || origin) return fail(res, 403, 'Private local session')
        if (route === 'session') {
          if (req.method !== 'GET') return method('GET')
          return json(res, 200, SessionStatusSchema.parse({ id: sessionId, visual: !!studio.hub?.available }))
        }
      }
      if (route === 'snapshots' && req.method === 'GET') {
        if (searchParams.size) return invalid()
        return json(res, 200, await studio.machine.timeline())
      }
      if (route === 'snapshots/diff') {
        if (req.method !== 'GET') return method('GET')
        const ids = DiffRequestSchema.safeParse(Object.fromEntries(searchParams))
        if (!ids.success || searchParams.size !== 2) return invalid()
        return json(res, 200, await studio.machine.diff(ids.data.from, ids.data.to))
      }
      const image = route.match(/^snapshots\/([^/]+)\/image$/)
      if (image) {
        if (req.method !== 'GET') return method('GET')
        const id = SnapshotIdSchema.safeParse(image[1])
        if (!id.success) return invalid()
        const png = await studio.machine.image(id.data)
        res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length,
          'cache-control': 'private, max-age=3600, immutable', 'x-content-type-options': 'nosniff' })
        return res.end(png)
      }
      if (route === 'shields') {
        if (searchParams.size) return invalid()
        if (req.method === 'GET') return json(res, 200, await studio.listFreezeZones())
        if (req.method !== 'POST') return method('GET, POST')
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
          return fail(res, 415, 'Expected application/json')
        }
        const raw = await body(req, 512 * 1024)
        if (raw === undefined) { req.resume(); return fail(res, 413, 'Request too large') }
        const parsed = CreateFreezeZoneInputSchema.safeParse(raw)
        if (!parsed.success) return invalid()
        return json(res, 201, await studio.createFreezeZone(parsed.data))
      }
      const shieldMatch = route.match(/^shields\/([^/]+)(?:\/(accept|restore))?$/)
      if (shieldMatch) {
        if (searchParams.size) return invalid()
        const id = FreezeZoneIdSchema.safeParse(shieldMatch[1])
        if (!id.success) return invalid()
        const action = shieldMatch[2]
        if (!action) {
          if (req.method !== 'DELETE') return method('DELETE')
          return json(res, 200, await studio.removeFreezeZone(id.data))
        }
        if (req.method !== 'POST') return method('POST')
        if (action === 'accept') return json(res, 200, await studio.acceptFreezeZone(id.data))
        return json(res, 200, await studio.restoreFreezeZoneFiles({ zone_id: id.data }))
      }
      if (!['snapshots', 'snapshots/restore', 'snapshots/visual', 'annotations/ack'].includes(route)) {
        return fail(res, 404, 'Unknown endpoint')
      }
      if (req.method !== 'POST') return method(route === 'snapshots' ? 'GET, POST' : 'POST')
      if (searchParams.size) return invalid()
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
        return fail(res, 415, 'Expected application/json')
      }
      const raw = await body(req, route === 'snapshots/visual' ? 30 * 1024 * 1024 : 32 * 1024)
      if (raw === undefined) { req.resume(); return fail(res, 413, 'Request too large') }
      if (route === 'snapshots') {
        const input = CaptureInputSchema.safeParse(raw)
        if (!input.success) return invalid()
        return json(res, 201, await studio.capture(input.data))
      }
      if (route === 'snapshots/restore') {
        const input = RollbackInputSchema.safeParse(raw)
        if (!input.success) return invalid()
        return json(res, 200, await studio.rollback(input.data))
      }
      if (route === 'annotations/ack') {
        const input = AcknowledgeInputSchema.safeParse(raw)
        if (!input.success) return invalid()
        return json(res, 200, await studio.acknowledge(input.data))
      }
      const reply = VisualReplySchema.safeParse(raw)
      if (!reply.success) return invalid()
      if (!studio.hub?.expects(reply.data.requestId)) {
        return json(res, 409, VisualReceiptSchema.parse({ accepted: false }))
      }
      const { visual } = reply.data
      if (visual && !await readPng({ ...visual, crop: visual.viewport })) return invalid()
      const accepted = studio.hub.accept(reply.data)
      return json(res, accepted ? 200 : 409, VisualReceiptSchema.parse({ accepted }))
    } catch (error) {
      if (error instanceof UnknownSnapshot || error instanceof UnknownFreezeZone) return fail(res, 404, error.message)
      if (error instanceof SubmissionConflict) return fail(res, 409, error.message)
      console.error('Redline workspace operation failed:', error instanceof Error ? error.message : 'Unknown error')
      return fail(res, 500, 'Cannot complete local workspace operation')
    }
  }
}
export type StudioApi = ReturnType<typeof studioApi>
