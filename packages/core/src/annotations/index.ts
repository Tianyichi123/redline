import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  AnnotationListSchema, AnnotationQuerySchema, AnnotationRequestSchema, ApiErrorSchema,
  DomFingerprintSchema, LocateResponseSchema, WsMessageSchema, type WsMessage,
} from '@redline/protocol'
import { locateTargets } from '../locator/index.js'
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
      if (!locate && req.method === 'GET') {
        const params = new URL(req.url!, 'http://localhost').searchParams
        const query = AnnotationQuerySchema.safeParse(Object.fromEntries(params))
        if (!query.success || params.getAll('status').length > 1) return fail(res, 400, 'Invalid status')
        return json(res, 200, AnnotationListSchema.parse({ annotations: await store.list(query.data.status) }))
      }
      if (req.method !== 'POST') {
        res.setHeader('allow', locate ? 'POST' : 'GET, POST')
        return fail(res, 405, 'Unsupported method')
      }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
        return fail(res, 415, 'Expected application/json')
      }
      const input = await body(req, locate ? 128 * 1024 : maxBytes)
      if (input === undefined) {
        req.resume()
        return fail(res, 413, 'Request too large')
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
      const { record, created } = await store.create(annotation, bytes, requestHash)
      if (!created) return json(res, 200, record)
      const { id, createdAt, status, pageUrl } = record
      notify(WsMessageSchema.parse({ type: 'annotation:created', payload: {
        id, createdAt, status, pageUrl, selector: record.targets[0]?.selector,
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
