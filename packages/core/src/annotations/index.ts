import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  AnnotationIdSchema, AnnotationListSchema, AnnotationQuerySchema, AnnotationRequestSchema, ApiErrorSchema,
  DomFingerprintSchema, LocateResponseSchema, PriorityUpdateSchema, WsMessageSchema, type WsMessage,
} from '@redline/protocol'
import { locateTargets } from '../locator/index.js'
import { enrichStyleScrub } from '../scrubber/index.js'
import { annotationStore, SubmissionConflict } from './store.js'
import { readPng } from './png.js'

const maxBytes = 26 * 1024 * 1024
export function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}
export function fail(res: ServerResponse, status: number, error: string) {
  json(res, status, ApiErrorSchema.parse({ error }))
}

export async function body(req: IncomingMessage, limit: number) {
  if (Number(req.headers['content-length']) > limit) return undefined
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length
    if (size > limit) return undefined
    buffers.push(chunk as Buffer)
  }
  try { return JSON.parse(Buffer.concat(buffers).toString()) as unknown }
  catch { return null }
}

export function annotationApi(root: string, notify: (event: WsMessage) => void) {
  const store = annotationStore(root)
  return async (req: IncomingMessage, res: ServerResponse, locate: boolean) => {
    const { origin, host } = req.headers
    if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)
      || (origin && origin !== 'http://' + host) || req.headers['sec-fetch-site'] === 'cross-site') {
      return fail(res, 403, 'Only local same-origin requests are allowed')
    }
    try {
      const route = req.url!.split('?')[0]!
      let priorityId: string | undefined
      if (route.endsWith('/crop') || route.endsWith('/priority')) {
        const allowed = route.endsWith('/crop') ? 'GET' : 'PATCH'
        if (req.method !== allowed) {
          res.setHeader('allow', allowed)
          return fail(res, 405, 'Unsupported method')
        }
        const id = AnnotationIdSchema.safeParse(route.match(/^\/__redline\/api\/annotations\/([^/]+)\/(crop|priority)$/)?.[1])
        if (!id.success || req.url !== route) return fail(res, 400, 'Invalid annotation ID')
        if (allowed === 'GET') {
          const record = await store.get(id.data).catch(() => null)
          if (!record) return fail(res, 404, 'Unknown annotation')
          const bytes = Buffer.from((await store.crop(record)).base64, 'base64')
          res.writeHead(200, {
            'content-type': 'image/png', 'content-length': bytes.length, 'cache-control': 'no-store',
            'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
          })
          return res.end(bytes)
        }
        priorityId = id.data
      }
      if (!locate && req.method === 'GET') {
        const params = new URL(req.url!, 'http://localhost').searchParams
        const query = AnnotationQuerySchema.safeParse(Object.fromEntries(params))
        if (!query.success || params.getAll('status').length > 1) return fail(res, 400, 'Invalid status')
        return json(res, 200, AnnotationListSchema.parse({ annotations: await store.list(query.data.status) }))
      }
      if (!priorityId && req.method !== 'POST') {
        res.setHeader('allow', locate ? 'POST' : 'GET, POST')
        return fail(res, 405, 'Unsupported method')
      }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
        return fail(res, 415, 'Expected application/json')
      }
      const input = await body(req, priorityId ? 1024 : locate ? 128 * 1024 : maxBytes)
      if (input === undefined) {
        req.resume()
        return fail(res, 413, 'Request too large')
      }
      if (priorityId) {
        const update = PriorityUpdateSchema.safeParse(input)
        if (!update.success) return fail(res, 400, 'Invalid annotation priority')
        const { priority } = update.data
        const result = await store.setPriority(priorityId, priority)
        if (!result) return fail(res, 404, 'Unknown annotation')
        if (result.changed) {
          notify(WsMessageSchema.parse({ type: 'annotation:priority', payload: { id: priorityId, priority } }))
        }
        return json(res, 200, result.record)
      }
      if (locate) {
        const target = DomFingerprintSchema.safeParse(input)
        if (!target.success) return fail(res, 400, 'Invalid fingerprint')
        const [hit] = await locateTargets(root, [target.data])
        return json(res, 200, LocateResponseSchema.parse({ source: hit?.source ?? null }))
      }
      const parse = AnnotationRequestSchema.safeParse(input)
      if (!parse.success) return fail(res, 400, 'Invalid annotation')
      const bytes = await readPng(parse.data)
      if (!bytes) return fail(res, 400, 'Invalid PNG or crop dimensions')
      const { png: _png, ...annotation } = parse.data
      // Fingerprint the original validated request before a source edit can
      // change the result of heuristic lookup on a subsequent retry.
      const requestHash = annotation.requestId
        ? createHash('sha256').update(JSON.stringify(annotation)).update(bytes).digest('hex')
        : undefined
      annotation.targets = await locateTargets(root, annotation.targets)
      if (annotation.kind === 'style_scrub' && annotation.style_scrub) {
        annotation.style_scrub = await enrichStyleScrub(root, annotation.style_scrub, annotation.targets)
      }
      const { record, created } = await store.create(annotation, bytes, requestHash)
      if (!created) return json(res, 200, record)
      const { id, createdAt, status, pageUrl } = record
      notify(WsMessageSchema.parse({ type: 'annotation:created', payload: {
        id, createdAt, status, pageUrl, priority: record.priority,
        ...(record.kind ? { kind: record.kind } : {}),
        ...(record.style_scrub ? { style_scrub: record.style_scrub } : {}),
        selector: record.style_scrub?.selector ?? record.targets[0]?.selector,
      } }))
      return json(res, 201, record)
    } catch (error) {
      if (error instanceof SubmissionConflict) return fail(res, 409, error.message)
      console.error('Redline local annotation failed', error instanceof Error ? error.message : 'Unknown error')
      return fail(res, 500, 'Cannot access local annotations')
    }
  }
}
export type AnnotationApi = ReturnType<typeof annotationApi>
