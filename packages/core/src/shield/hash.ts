import { inflateSync } from 'node:zlib'
import type { Rect } from '@redline/protocol'

function paeth(a: number, b: number, c: number) {
  const p = a + b - c
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

type DecodedPng = { width: number, height: number, channels: number, pixels: Uint8Array }

function decodePng(data: Buffer): DecodedPng | null {
  if (data.length < 57 || data.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null
  if (data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') return null
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20)
  const channels = [1, 0, 3, 1, 2, 0, 4][data[25]!] ?? 0
  if (!width || !height || !channels || data[24] !== 8 || data[26] || data[27] || data[28]) return null
  const chunks: Buffer[] = []
  for (let at = 8; at + 12 <= data.length;) {
    const len = data.readUInt32BE(at)
    const name = data.toString('ascii', at + 4, at + 8)
    const end = at + 8 + len
    if (end + 4 > data.length) return null
    if (name === 'IDAT') chunks.push(data.subarray(at + 8, end))
    if (name === 'IEND') break
    at = end + 4
  }
  if (!chunks.length) return null
  let raw: Buffer
  try { raw = inflateSync(Buffer.concat(chunks)) } catch { return null }
  const stride = width * channels
  if (raw.length !== height * (stride + 1)) return null
  const pixels = new Uint8Array(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!
    const srcOff = y * (stride + 1) + 1
    const dstOff = y * stride
    for (let i = 0; i < stride; i++) {
      const byte = raw[srcOff + i]!
      const left = i >= channels ? pixels[dstOff + i - channels]! : 0
      const up = y > 0 ? pixels[dstOff - stride + i]! : 0
      const upLeft = y > 0 && i >= channels ? pixels[dstOff - stride + i - channels]! : 0
      let value = byte
      if (filter === 1) value = byte + left
      else if (filter === 2) value = byte + up
      else if (filter === 3) value = byte + ((left + up) >> 1)
      else if (filter === 4) value = byte + paeth(left, up, upLeft)
      pixels[dstOff + i] = value & 0xff
    }
  }
  return { width, height, channels, pixels }
}

/**
 * Compute a deterministic 48-hex visual fingerprint (4x4 cell quantized RGB)
 * for a CSS-pixel region within a snapshot PNG. Detects both layout/text shifts
 * and flat color changes while tolerating single-level subpixel rounding.
 */
export function regionHash(png: Buffer, rect: Rect, scale = 1): string | null {
  const img = decodePng(png)
  if (!img) return null
  const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
  const x0 = clamp(Math.floor(rect.x * scale), 0, img.width - 1)
  const y0 = clamp(Math.floor(rect.y * scale), 0, img.height - 1)
  const x1 = clamp(Math.ceil((rect.x + rect.width) * scale), x0 + 1, img.width)
  const y1 = clamp(Math.ceil((rect.y + rect.height) * scale), y0 + 1, img.height)
  const grid = 4
  const cw = (x1 - x0) / grid
  const ch = (y1 - y0) / grid
  const nibbles: string[] = []
  for (let gy = 0; gy < grid; gy++) {
    const sy0 = Math.floor(y0 + gy * ch)
    const sy1 = Math.max(sy0 + 1, Math.floor(y0 + (gy + 1) * ch))
    for (let gx = 0; gx < grid; gx++) {
      const sx0 = Math.floor(x0 + gx * cw)
      const sx1 = Math.max(sx0 + 1, Math.floor(x0 + (gx + 1) * cw))
      const stepY = Math.max(1, Math.floor((sy1 - sy0) / 8))
      const stepX = Math.max(1, Math.floor((sx1 - sx0) / 8))
      let r = 0, g = 0, b = 0, count = 0
      for (let y = sy0; y < sy1; y += stepY) {
        const row = y * img.width * img.channels
        for (let x = sx0; x < sx1; x += stepX) {
          const at = row + x * img.channels
          const pr = img.pixels[at]!
          r += pr
          g += img.channels >= 3 ? img.pixels[at + 1]! : pr
          b += img.channels >= 3 ? img.pixels[at + 2]! : pr
          count++
        }
      }
      const q = (sum: number) => Math.min(15, Math.round((sum / Math.max(1, count)) / 17)).toString(16)
      nibbles.push(q(r), q(g), q(b))
    }
  }
  return nibbles.join('')
}

/** Count quantized channel deltas exceeding 1 step (0 = visually identical). */
export function regionDistance(a: string, b: string): number {
  if (a.length !== b.length) return Math.max(a.length, b.length)
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(parseInt(a[i]!, 16) - parseInt(b[i]!, 16))
    if (d >= 2) diff += d - 1
  }
  return diff
}
