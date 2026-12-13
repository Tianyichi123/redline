import { promisify } from 'node:util'
import { brotliDecompress, gunzip, inflate, inflateRaw } from 'node:zlib'
import type { IncomingHttpHeaders } from 'node:http'

const unzip = promisify(gunzip)
const unbrotli = promisify(brotliDecompress)
const decompress = promisify(inflate)
const decompressRaw = promisify(inflateRaw)

export const OVERLAY_SCRIPT = '<script src="/__redline/overlay.js" defer></script>'

export function injectOverlay(html: string): string {
  if (html.includes(OVERLAY_SCRIPT)) return html
  const end = html.matchAll(/<\/body\s*>/gi)
  let at = html.length
  for (const match of end) at = match.index
  return html.slice(0, at) + OVERLAY_SCRIPT + html.slice(at)
}

export async function decodeHtml(raw: Buffer, encoding = ''): Promise<Buffer> {
  let bytes = raw
  for (const part of encoding.toLowerCase().split(',').reverse()) {
    switch (part.trim()) {
      case '': case 'identity': break
      case 'gzip': case 'x-gzip': bytes = await unzip(bytes); break
      case 'br': bytes = await unbrotli(bytes); break
      case 'deflate': bytes = await decompress(bytes).catch(() => decompressRaw(bytes)); break
      default: throw new Error('Unsupported content encoding')
    }
  }
  return bytes
}

// Keep independent policies independent. Only edit directives that already
// constrain the overlay (including implicit default-src fallbacks).
export function relaxCsp(header: string, proxyPort: number): string {
  return header.split(',').map((policy) => {
    const directives = policy.split(';').map((s) => s.trim().split(/\s+/)).filter(([key]) => key)
    const find = (name: string) => directives.find(([key]) => key?.toLowerCase() === name)
    const add = (name: string, sources: string[], fallback?: string[]) => {
      const old = find(name)
      const base = old ?? fallback
      if (!base) return
      const keep = base.slice(1).filter((s) => s.toLowerCase() !== "'none'")
      // strict-dynamic ignores host/self allowlists for parser-inserted scripts.
      const allowed = name.startsWith('script-src')
        ? keep.filter((s) => s.toLowerCase() !== "'strict-dynamic'") : keep
      const updated = [name, ...new Set([...allowed, ...sources])]
      if (old) old.splice(0, old.length, ...updated)
      else directives.push(updated)
    }
    const defaults = find('default-src')
    if (find('script-src-elem')) add('script-src-elem', ["'self'"])
    else add('script-src', ["'self'"], defaults)
    add('connect-src', [
      "'self'", `ws://127.0.0.1:${proxyPort}/__redline/ws`, `ws://localhost:${proxyPort}/__redline/ws`,
    ], defaults)
    return directives.map((tokens) => tokens.join(' ')).join('; ')
  }).join(', ')
}

export async function transformHtml(raw: Buffer, original: IncomingHttpHeaders, port: number) {
  const decoded = await decodeHtml(raw, original['content-encoding'])
  // Latin-1 round-trips every byte, including legacy pages. The new tag is ASCII.
  const body = Buffer.from(injectOverlay(decoded.toString('latin1')), 'latin1')
  const headers = { ...original }
  for (const stale of [
    'content-encoding', 'transfer-encoding', 'etag', 'last-modified', 'content-md5',
    'content-digest', 'repr-digest', 'digest', 'accept-ranges', 'trailer',
  ]) delete headers[stale]
  headers['content-length'] = String(body.length)
  headers['cache-control'] = 'no-store'
  const csp = headers['content-security-policy']
  if (typeof csp === 'string') headers['content-security-policy'] = relaxCsp(csp, port)
  return { body, headers }
}
