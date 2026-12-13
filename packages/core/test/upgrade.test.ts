import { once } from 'node:events'
import { connect } from 'node:net'
import { WebSocket, WebSocketServer } from 'ws'
import { describe, it, expect } from 'vitest'
import { proxyFor, upstream } from './servers.js'

describe('Upgrade routing', () => {
  it('owns the exact Redline endpoint without requiring a live target', async () => {
    const proxy = await proxyFor('http://localhost:1')
    const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws?view=1')
    try {
      const [ready] = await once(ws, 'message') as [Buffer]
      expect(JSON.parse(ready.toString())).toEqual({ type: 'overlay:ready' })
      const pong = once(ws, 'message')
      ws.send('malformed')
      ws.send(JSON.stringify({ type: 'ping', timestamp: 321 }))
      const [data] = await pong as [Buffer]
      expect(JSON.parse(data.toString())).toEqual({ type: 'pong', timestamp: 321 })
    } finally {
      ws.terminate()
    }
  })

  it('preserves a lookalike upstream WS path, subprotocol, query, headers and binary frames', async () => {
    const origin = await upstream()
    const server = new WebSocketServer({ server: origin.server })
    const request = new Promise<{ url?: string | undefined, token?: string | undefined }>((resolve) => {
      server.on('connection', (ws, req) => {
        resolve({ url: req.url, token: req.headers['x-token']?.toString() })
        ws.on('message', (bytes, binary) => ws.send(bytes, { binary }))
      })
    })
    const proxy = await proxyFor(origin.url)
    const path = '/__redline/ws/host?token=1%2B2'
    const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + path, 'vite-hmr', {
      headers: { 'x-token': 'from-browser' },
    })
    try {
      await once(ws, 'open')
      expect(ws.protocol).toBe('vite-hmr')
      expect(await request).toEqual({ url: path, token: 'from-browser' })
      const bytes = Buffer.from([0, 1, 127, 128, 255])
      const echo = once(ws, 'message')
      ws.send(bytes)
      expect(await echo).toEqual([bytes, true])
      const closed = once(ws, 'close')
      ws.close(1000, 'done')
      expect(await closed).toEqual([1000, Buffer.from('done')])
    } finally {
      ws.terminate()
      for (const peer of server.clients) peer.terminate()
      server.close()
    }
  })

  it('tunnels non-WebSocket protocols including bytes sent with the HTTP handshake', async () => {
    const origin = await upstream()
    origin.server.on('upgrade', (_req, duplex, head) => {
      duplex.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: sample\r\n\r\n')
      if (head.length) duplex.write(head)
      duplex.pipe(duplex)
    })
    const proxy = await proxyFor(origin.url)
    const client = connect(proxy.proxyPort, '127.0.0.1')
    const command = [
      'GET /events HTTP/1.1', 'Host: localhost', 'Connection: Upgrade', 'Upgrade: sample', '', 'first-packet',
    ].join('\r\n')
    const received = new Promise<string>((resolve, reject) => {
      let response = ''
      client.on('data', (chunk: Buffer) => {
        response += chunk.toString()
        if (response.endsWith('first-packet')) client.write('-second-packet')
        if (response.endsWith('second-packet')) resolve(response)
      })
      client.on('error', reject)
      client.setTimeout(2000, () => reject(new Error('Tunnel did not echo both packets')))
    })
    client.write(command)
    try {
      const response = await received
      expect(response).toMatch(/^HTTP\/1.1 101 /)
      expect(response.split('\r\n\r\n')[1]).toBe('first-packet-second-packet')
    } finally {
      client.destroy()
    }
  })
})
