import { get } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { detectTarget, TARGET_PORTS } from '../src/index.js'
import { OVERLAY_SCRIPT } from '../src/proxy/html.js'
import { proxyFor, upstream } from './servers.js'

describe('listener and discovery', () => {
  it('automatically increments an occupied port and reports the actual binding', async () => {
    const busy = await upstream((_req, res) => res.end('busy'))
    const proxy = await proxyFor('http://localhost:1', { proxyPort: busy.port })
    expect(proxy.proxyPort).toBeGreaterThan(busy.port)
    const health = await fetch(proxy.url + '/__redline/api/health')
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ status: 'ok', target: proxy.target, proxyPort: proxy.proxyPort })
    expect(await (await fetch(busy.url)).text()).toBe('busy')
  })

  it('rejects collisions if autoIncrement is disabled', async () => {
    const busy = await upstream()
    await expect(proxyFor('http://localhost:1', { proxyPort: busy.port, autoIncrement: false }))
      .rejects.toMatchObject({ code: 'EADDRINUSE' })
  })

  it('probes in declared order and skips its own listener', async () => {
    expect(TARGET_PORTS).toEqual([5173, 3000, 3001, 4321, 8080, 8000])
    const one = await upstream((_req, res) => { res.writeHead(404).end() })
    const two = await upstream((_req, res) => res.end())
    expect(await detectTarget(0, [one.port, two.port])).toBe(`http://localhost:${one.port}`)
    expect(await detectTarget(one.port, [one.port, two.port])).toBe(`http://localhost:${two.port}`)
    await one.close()
    expect(await detectTarget(two.port, [one.port, two.port])).toBeNull()
  })

  it('skips other Redline listeners even when they respond with 200', async () => {
    const other = await proxyFor('http://localhost:1')
    expect(await detectTarget(0, [other.proxyPort])).toBeNull()
  })

  it('serves a retry page while offline and recovers at the same path', async () => {
    const stopped = await upstream()
    await stopped.close()
    const proxy = await proxyFor(stopped.url, { proxyPort: stopped.port })
    expect(proxy.proxyPort).toBeGreaterThan(stopped.port)
    const url = proxy.url + '/pricing?ref=test'
    const offline = await fetch(url)
    expect(offline.status).toBe(503)
    expect(offline.headers.get('content-type')).toMatch(/^text\/html/)
    const html = await offline.text()
    expect(html).toContain('pnpm dev')
    expect(html).toContain(stopped.url)
    expect(html).toContain('重新检测')
    expect(html).toContain("method: 'HEAD'")
    expect(html).toContain('/__redline/ready')
    expect(html).not.toContain(OVERLAY_SCRIPT)
    await upstream((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end(req.url)
    }, stopped.port)
    expect((await fetch(proxy.url + '/__redline/ready', { method: 'HEAD' })).status).toBe(204)
    expect(await (await fetch(url)).text()).toBe('/pricing?ref=test' + OVERLAY_SCRIPT)
  })

  it('limits automatic recovery markup to GET offline navigation and probes via HEAD', async () => {
    const stopped = await upstream()
    await stopped.close()
    const proxy = await proxyFor(stopped.url)
    const post = await fetch(proxy.url + '/form', { method: 'POST', body: 'once' })
    expect(post.status).toBe(503)
    expect(await post.text()).not.toContain('/__redline/ready')
    expect((await fetch(proxy.url + '/__redline/ready')).status).toBe(405)
    expect((await fetch(proxy.url + '/__redline/ready', { method: 'HEAD' })).status).toBe(503)
  })
})

describe('HTTP forwarding', () => {
  it('injects real compressed HTML, preserves cookies and relaxes the upstream CSP', async () => {
    const bytes = gzipSync('<html><body>代理</body></html>')
    const origin = await upstream((_req, res) => {
      res.writeHead(200, {
        'content-type': 'Text/HTML; charset=utf-8', 'content-encoding': 'gzip',
        'content-length': bytes.length, 'set-cookie': ['a=1', 'b=2'],
        'content-security-policy': "default-src 'none'; connect-src 'none'",
      })
      res.end(bytes)
    })
    const proxy = await proxyFor(origin.url)
    const response = await fetch(proxy.url)
    const text = await response.text()
    expect(text).toBe('<html><body>代理' + OVERLAY_SCRIPT + '</body></html>')
    expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength(text)))
    expect(response.headers.get('content-encoding')).toBeNull()
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self'")
    expect(response.headers.get('content-security-policy')).toContain(`ws://localhost:${proxy.proxyPort}/__redline/ws`)
  })

  it('passes gzip-compressed binary bodies unmodified, even with a closing body string', async () => {
    const raw = gzipSync(Buffer.concat([Buffer.from([0, 255, 2]), Buffer.from('</body>')]))
    const origin = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-encoding': 'gzip' }).end(raw)
    })
    const proxy = await proxyFor(origin.url)
    const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) =>
      get(proxy.url, resolve).once('error', reject))
    expect(response.headers['content-encoding']).toBe('gzip')
    expect(response.headers['x-redline-proxy']).toBeUndefined()
    expect(await buffer(response)).toEqual(raw)
  })

  it('falls back to the original bytes for an unknown HTML content coding', async () => {
    const origin = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'custom' }).end('opaque')
    })
    const proxy = await proxyFor(origin.url)
    const response = await fetch(proxy.url)
    expect(response.headers.get('content-encoding')).toBe('custom')
    expect(await response.text()).toBe('opaque')
  })

  it('forwards POST bodies, query strings, status and application headers', async () => {
    const origin = await upstream(async (req, res) => {
      res.writeHead(201, { 'content-type': 'application/json', 'x-echo': req.headers['x-echo'] })
      res.end(JSON.stringify({ method: req.method, url: req.url, body: (await buffer(req)).toString() }))
    })
    const proxy = await proxyFor(origin.url)
    const path = '/__redline/other?foo=a%20b&foo=b'
    const res = await fetch(proxy.url + path, { method: 'POST', headers: { 'x-echo': 'ok' }, body: '</body>' })
    expect(res.status).toBe(201)
    expect(res.headers.get('x-echo')).toBe('ok')
    expect(await res.json()).toEqual({ method: 'POST', url: path, body: '</body>' })
  })

  it('respects HEAD and partial responses', async () => {
    const origin = await upstream((req, res) => {
      res.writeHead(req.method === 'HEAD' ? 200 : 206, {
        'content-type': 'text/html', 'content-length': 4,
      }).end('part')
    })
    const proxy = await proxyFor(origin.url)
    const head = await fetch(proxy.url, { method: 'HEAD' })
    expect(head.headers.get('content-length')).toBe('4')
    expect(await head.text()).toBe('')
    const part = await fetch(proxy.url, { headers: { range: 'bytes=0-3' } })
    expect(part.status).toBe(206)
    expect(await part.text()).toBe('part')
  })

  it('streams the first event before the upstream finishes', async () => {
    const origin = await upstream((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: hello\n\n')
    })
    const proxy = await proxyFor(origin.url)
    const res = await fetch(proxy.url, { signal: AbortSignal.timeout(2000) })
    const reader = res.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('data: hello\n\n')
    await reader.cancel()
  })
})
