import { request, type Server } from 'node:http'
import { request as secureRequest } from 'node:https'
import { once } from 'node:events'
import type { ProxyConfig } from '@redline/protocol'

export const HOST = '127.0.0.1'
export const TARGET_PORTS = [5173, 3000, 3001, 4321, 8080, 8000] as const

// Bind directly, so a second process cannot take a port between a check and listen().
export async function listen(server: Server, config: ProxyConfig): Promise<number> {
  const origin = config.target && new URL(config.target)
  const local = origin && ['127.0.0.1', 'localhost', '0.0.0.0', '[::ffff:7f00:1]'].includes(origin.hostname)
  const reserved = local && origin ? Number(origin.port || (origin.protocol === 'https:' ? 443 : 80)) : null
  let port = config.proxyPort
  for (;;) {
    // Do not occupy the explicit target port while its dev server is offline.
    if (port === reserved) {
      if (!config.autoIncrement || port === 65_535) throw new Error('Target and proxy must use different ports')
      port++
      continue
    }
    try {
      server.listen({ port, host: HOST })
      await once(server, 'listening')
      return port
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EADDRINUSE')
        || !config.autoIncrement || port === 65_535) throw error
      port++
    }
  }
}

function servesHttp(origin: string, ready = false): Promise<boolean> {
  return new Promise((resolve) => {
    const send = origin.startsWith('https:') ? secureRequest : request
    const probe = send(origin, { path: '/__redline/api/health', method: 'HEAD', agent: false }, (res) => {
      res.resume()
      // Don't chain another copy of Redline if it occupies a candidate port.
      resolve(!res.headers['x-redline-proxy'] && (!ready || (res.statusCode ?? 500) < 500))
    })
    const timer = setTimeout(() => probe.destroy(new Error('Probe timed out')), 500)
    probe.once('error', () => resolve(false))
    probe.once('close', () => clearTimeout(timer))
    probe.end()
  })
}

export async function detectTarget(
  proxyPort: number,
  candidates: readonly number[] = TARGET_PORTS,
): Promise<string | null> {
  for (const port of candidates) {
    const origin = `http://localhost:${port}`
    if (port !== proxyPort && await servesHttp(origin)) return origin
  }
  return null
}

// Keep a live target stable across navigation, HTTP and Upgrade. Rediscover on
// connection failure. Concurrent requests share just one sequential probe.
export function createResolver(config: ProxyConfig, proxyPort: number) {
  let target = config.target ?? null
  let pending: Promise<string | null> | undefined
  return {
    get current() { return target },
    resolve() {
      if (target) return Promise.resolve(target)
      pending ??= detectTarget(proxyPort)
        .then((found) => (target = found))
        .finally(() => { pending = undefined })
      return pending
    },
    async ready() {
      const origin = await this.resolve()
      if (!origin) return false
      const up = await servesHttp(origin, true)
      if (!up) this.failed(origin)
      return up
    },
    failed(origin: string) {
      if (!config.target && target === origin) target = null
    },
  }
}

export type TargetResolver = ReturnType<typeof createResolver>
