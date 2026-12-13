import { brotliCompressSync, deflateRawSync, deflateSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { injectOverlay, OVERLAY_SCRIPT, relaxCsp, transformHtml } from '../src/proxy/html.js'

describe('HTML injection', () => {
  it('injects once before the last case-insensitive closing body', () => {
    const html = '<body><script>const tag = "</body>"</script></BODY >\n</html>'
    const result = injectOverlay(html)
    expect(result).toBe(html.replace('</BODY >', OVERLAY_SCRIPT + '</BODY >'))
    expect(injectOverlay(result)).toBe(result)
  })

  it('appends at EOF for fragments', () => {
    expect(injectOverlay('<main>测试</main>')).toBe('<main>测试</main>' + OVERLAY_SCRIPT)
  })

  const page = Buffer.from('<body>你好，Redline 🖍</body>')
  it.each([
    ['identity', page], ['gzip', gzipSync(page)], ['br', brotliCompressSync(page)],
    ['deflate', deflateSync(page)], ['deflate', deflateRawSync(page)],
    ['gzip, br', brotliCompressSync(gzipSync(page))],
  ] as const)('decodes %s and writes the correct byte length', async (coding, raw) => {
    const { body, headers } = await transformHtml(raw, {
      'content-type': 'text/html; charset=UTF-8',
      'content-encoding': coding, 'content-length': String(raw.length),
      'transfer-encoding': 'chunked', etag: 'old',
    }, 4400)
    expect(body.toString()).toBe('<body>你好，Redline 🖍' + OVERLAY_SCRIPT + '</body>')
    expect(headers['content-encoding']).toBeUndefined()
    expect(headers['transfer-encoding']).toBeUndefined()
    expect(headers.etag).toBeUndefined()
    expect(headers['content-length']).toBe(String(body.length))
  })

  it('preserves non-UTF8 bytes outside the injected ASCII tag', async () => {
    const fragment = Buffer.from([0x80, 0x91, 0xc0, 0xfe])
    const result = await transformHtml(fragment, {}, 4399)
    expect(result.body).toEqual(Buffer.concat([fragment, Buffer.from(OVERLAY_SCRIPT)]))
  })
})

describe('local CSP', () => {
  it('respects fallback rules and preserves unrelated directives', () => {
    const value = relaxCsp("default-src 'none'; img-src data:; object-src 'none'", 4402)
    expect(value).toContain("default-src 'none'; img-src data:; object-src 'none'")
    expect(value).toContain("script-src 'self'")
    expect(value).toContain("connect-src 'self' ws://127.0.0.1:4402/__redline/ws ws://localhost:4402/__redline/ws")
    expect(value).not.toContain('unsafe-inline')
    expect(value).not.toContain('*')
  })

  it('handles element-specific rules, strict-dynamic, nonces and multiple policies', () => {
    const header = "script-src-elem 'strict-dynamic' 'nonce-abc'; connect-src https://api.test, default-src 'self'"
    const value = relaxCsp(header, 4399)
    expect(value).toContain("script-src-elem 'nonce-abc' 'self'")
    expect(value).toContain("connect-src https://api.test 'self'")
    expect(value.match(/ws:\/\/localhost:4399/g)).toHaveLength(2)
    expect(relaxCsp(value, 4399)).toBe(value)
  })

  it('does not constrain previously unrestricted directives', () => {
    expect(relaxCsp("frame-ancestors 'none'", 4399)).toEqual("frame-ancestors 'none'")
  })
})
