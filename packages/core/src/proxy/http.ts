import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import https from 'node:https'
import { readFile } from 'node:fs/promises'
import { buffer } from 'node:stream/consumers'
import { pipeline } from 'node:stream'
import type { AnnotationApi } from '../annotations/index.js'
import type { StudioApi } from '../timemachine/api.js'
import { ProxyHealthSchema } from '@redline/protocol'
import { transformHtml } from './html.js'
import { offlinePage } from './offline.js'
import type { TargetResolver } from './target.js'

function reply(res: ServerResponse, status: number, type: string, data: string | Buffer) {
  if (res.destroyed || res.writableEnded) return
  if (res.headersSent) return res.destroy()
  res.writeHead(status, {
    'content-type': type + '; charset=utf-8',
    'content-length': Buffer.byteLength(data), 'cache-control': 'no-store',
  })
  res.end(data)
}

async function forwardResponse(
  upstream: IncomingMessage, res: ServerResponse, port: number,
) {
  const status = upstream.statusCode ?? 502
  const headers = upstream.headers
  const isHtml = /^\s*text\/html(?:\s*;|\s*$)/i.test(headers['content-type'] ?? '')
  if (!isHtml || [204, 205, 206, 304].includes(status) || res.req.method === 'HEAD') {
    res.writeHead(status, headers)
    pipeline(upstream, res, () => {})
    return
  }
  const raw = await buffer(upstream)
  if (res.destroyed) return
  try {
    const modified = await transformHtml(raw, headers, port)
    res.writeHead(status, modified.headers)
    res.end(modified.body)
  } catch {
    // Unknown or invalid encodings must never be served as uncompressed text.
    res.writeHead(status, headers)
    res.end(raw)
  }
}

export async function handleHttp(
  req: IncomingMessage, res: ServerResponse, resolver: TargetResolver, port: number, annotations: AnnotationApi,
  studio: StudioApi, overlay?: URL,
) {
  const path = req.url?.split('?')[0]
  if (path === '/__redline/api/annotations' || (path?.startsWith('/__redline/api/annotations/')
    && (path.endsWith('/crop') || path.endsWith('/priority')))) {
    return annotations(req, res, false)
  }
  if (path === '/__redline/api/locate') return annotations(req, res, true)
  if (path === '/__redline/mcp' || path === '/__redline/api/session'
    || path === '/__redline/api/annotations/ack' || path?.startsWith('/__redline/api/snapshots')
    || path === '/__redline/api/shields' || path?.startsWith('/__redline/api/shields/')) {
    return studio(req, res)
  }
  if (path === '/__redline/api/health') {
    const origin = req.headers.origin
    if (origin && (origin === 'dsh-app://app' || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin))) {
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'origin')
    }
    res.setHeader('x-redline-proxy', '1')
    const health = ProxyHealthSchema.parse({ status: 'ok', target: resolver.current, proxyPort: port })
    return reply(res, 200, 'application/json', JSON.stringify(health))
  }
  if (path === '/__redline/ready') {
    if (req.method !== 'HEAD') return reply(res, 405, 'text/plain', 'Method not allowed')
    const ready = await resolver.ready()
    if (!res.destroyed) res.writeHead(ready ? 204 : 503, { 'cache-control': 'no-store' }).end()
    return
  }
  if (path === '/__redline/overlay.js') {
    const bundle = await readFile(overlay ?? new URL(import.meta.resolve('@redline/overlay/bundle')))
    return reply(res, 200, 'text/javascript', bundle)
  }
  if (path === '/__redline/shield.js') {
    const target = overlay ? new URL('./shield.js', overlay) : new URL(import.meta.resolve('@redline/overlay/shield'))
    const bundle = await readFile(target)
    return reply(res, 200, 'text/javascript', bundle)
  }
  if (path === '/__redline/scrubber.js') {
    const target = overlay ? new URL('./scrubber.js', overlay) : new URL(import.meta.resolve('@redline/overlay/scrubber'))
    const bundle = await readFile(target)
    return reply(res, 200, 'text/javascript', bundle)
  }
  if (path === '/__redline/ws') return reply(res, 426, 'text/plain', 'WebSocket upgrade required')

  const origin = await resolver.resolve()
  const offline = () => reply(res, 503, 'text/html', offlinePage(origin, req.method === 'GET'))
  if (!origin) return offline()
  if (res.destroyed) return
  const target = new URL(origin)
  const transport = target.protocol === 'https:' ? https : http
  const headers = { ...req.headers, host: target.host }
  // Avoid negotiating an HTML encoding that the injector cannot unpack.
  if (headers.accept?.includes('text/html') && headers['accept-encoding']) {
    headers['accept-encoding'] = headers['accept-encoding'].split(',')
      .filter((s) => !/^\s*(?:zstd|\*)(?:\s*;|\s*$)/i.test(s)).join(',') || 'identity'
  }

  const outgoing = transport.request(target, {
    path: req.url ?? '/', method: req.method ?? 'GET', headers,
  }, (response) => {
    res.once('close', () => { if (!res.writableFinished) response.destroy() })
    void forwardResponse(response, res, port).catch(() => res.destroy())
  })
  // Limit a failed connect, but leave long-lived streams and slow builds alone.
  outgoing.once('socket', (socket) => {
    if (!socket.connecting) return
    const timer = setTimeout(() => outgoing.destroy(new Error('Target connect timeout')), 5000)
    socket.once('connect', () => clearTimeout(timer))
    socket.once('close', () => clearTimeout(timer))
  })
  outgoing.once('error', () => {
    if (res.destroyed) return
    resolver.failed(origin)
    offline()
  })
  req.once('error', () => outgoing.destroy())
  res.once('close', () => { if (!res.writableFinished) outgoing.destroy() })
  req.pipe(outgoing)
}
