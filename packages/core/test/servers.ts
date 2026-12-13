import { once } from 'node:events'
import { createServer, type RequestListener } from 'node:http'
import { afterEach } from 'vitest'
import { startProxy } from '../src/index.js'
import type { ProxyOptions } from '@redline/protocol'

const pending = new Set<() => Promise<void>>()
afterEach(async () => {
  for (const close of [...pending].reverse()) await close()
  pending.clear()
})

export async function upstream(handler?: RequestListener, port = 0) {
  const server = createServer(handler)
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing upstream address')
  const close = async () => {
    if (!server.listening) return
    server.close()
    server.closeAllConnections()
    await once(server, 'close')
  }
  pending.add(close)
  return { server, port: address.port, url: `http://127.0.0.1:${address.port}`, close }
}

export async function proxyFor(target: string, options: ProxyOptions = {}) {
  const proxy = await startProxy({ target, ...options })
  pending.add(proxy.close)
  return proxy
}
