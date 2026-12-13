import type { IncomingMessage } from 'node:http'
import { connect, isIP } from 'node:net'
import type { Duplex } from 'node:stream'
import { connect as connectTls } from 'node:tls'
import { WebSocketServer, type WebSocket } from 'ws'
import { WsMessageSchema, type WsMessage } from '@redline/protocol'
import type { TargetResolver } from './target.js'

export function createOverlaySocket(visibility?: (client: WebSocket, visible: boolean) => void) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: false })
  wss.on('connection', (ws) => {
    const send = (message: WsMessage) => ws.send(JSON.stringify(WsMessageSchema.parse(message)))
    ws.on('error', () => ws.terminate())
    ws.on('close', () => visibility?.(ws, false))
    ws.on('message', (data, binary) => {
      if (binary) return
      let input: unknown
      try { input = JSON.parse(data.toString()) } catch { return }
      const parsed = WsMessageSchema.safeParse(input)
      if (!parsed.success) return
      const message = parsed.data
      if (message.type === 'ping') send({ type: 'pong', timestamp: message.timestamp })
      if (message.type === 'overlay:ready') send({ type: 'overlay:ready' })
      if (message.type === 'visual:ready') visibility?.(ws, message.visible)
    })
    send({ type: 'overlay:ready' })
  })
  return wss
}

function unavailable(socket: Duplex) {
  if (!socket.destroyed) socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
}

export async function upgrade(
  req: IncomingMessage, client: Duplex, head: Buffer,
  wss: WebSocketServer, resolver: TargetResolver,
) {
  client.on('error', () => client.destroy())
  if (req.url?.split('?')[0] === '/__redline/ws') {
    const origin = req.headers.origin
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? '')
      || (origin && origin !== `http://${req.headers.host}`)) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, client, head, (ws) => wss.emit('connection', ws, req))
    return
  }

  // The host owns every other protocol, including vite-hmr and vite-ping.
  // No frame parsing or handshake regeneration. Node has already read "head".
  const origin = await resolver.resolve()
  if (!origin || client.destroyed) return unavailable(client)
  const target = new URL(origin)
  const secure = target.protocol === 'https:'
  const host = target.hostname.replace(/^\[|\]$/g, '')
  const port = Number(target.port || (secure ? 443 : 80))
  const upstream = secure
    ? connectTls({ host, port, ...(isIP(host) ? {} : { servername: host }) })
    : connect({ host, port })

  let linked = false
  const timeout = setTimeout(() => upstream.destroy(new Error('Upgrade timeout')), 5000)
  client.once('close', () => upstream.destroy())
  upstream.once('error', () => {
    if (linked) return client.destroy()
    resolver.failed(origin)
    unavailable(client)
  })
  upstream.once('close', () => {
    clearTimeout(timeout)
    if (linked && !client.writableEnded) client.destroy()
  })
  upstream.once(secure ? 'secureConnect' : 'connect', () => {
    clearTimeout(timeout)
    linked = true
    let preamble = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      preamble += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`
    }
    upstream.write(preamble + '\r\n', 'latin1')
    if (head.length) upstream.write(head)
    upstream.pipe(client)
    client.pipe(upstream)
  })
}
