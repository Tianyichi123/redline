import { WebSocket as NodeWebSocket } from 'ws'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connect } from '../src/socket.js'
import { proxyFor, upstream } from '../../core/test/servers.js'

const cleanups: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  vi.unstubAllGlobals()
})

describe('overlay socket recovery', () => {
  it('reconnects after the proxy actually stops and restarts', async () => {
    const origin = await upstream((_req, res) => res.end('ready'))
    const proxy = await proxyFor(origin.url, { proxyPort: origin.port })

    const doc = new EventTarget() as Document
    Object.defineProperty(doc, 'hidden', { value: false })
    const win = new EventTarget() as Window
    Object.assign(win, {
      setInterval: globalThis.setInterval.bind(globalThis), clearInterval: globalThis.clearInterval.bind(globalThis),
      setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
    })
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', win)
    vi.stubGlobal('location', { protocol: 'http:', host: `127.0.0.1:${proxy.proxyPort}` })
    vi.stubGlobal('WebSocket', NodeWebSocket)

    const states: boolean[] = []
    const controller = new AbortController()
    cleanups.push(async () => controller.abort())
    connect(controller.signal, (ready) => states.push(ready), () => {})
    await vi.waitFor(() => expect(states.at(-1)).toBe(true), { timeout: 2000 })

    const port = proxy.proxyPort
    await proxy.close()
    await vi.waitFor(() => expect(states.at(-1)).toBe(false), { timeout: 2000 })
    await proxyFor(origin.url, { proxyPort: port, autoIncrement: false })
    await vi.waitFor(() => expect(states.at(-1)).toBe(true), { timeout: 4000 })
    expect(states.filter(Boolean)).toHaveLength(2)
  })
})
