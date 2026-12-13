import { crc32, createInflate } from 'node:zlib'
import { MAX_PNG_PIXELS, type AnnotationRequest } from '@redline/protocol'

// Accept the non-interlaced PNGs produced by canvas. Check geometry, chunk
// boundaries, checksums and decompressed scanline length before creating files.
export async function readPng({ png, crop, viewport, imageScale = viewport.dpr }:
  Pick<AnnotationRequest, 'png' | 'viewport' | 'imageScale'> & { crop: { width: number, height: number } }) {
  const data = Buffer.from(png.slice(png.indexOf(',') + 1), 'base64')
  if (data.length < 57 || data.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null
  if (data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') return null
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20)
  if (!w || !h || w * h > MAX_PNG_PIXELS || w !== Math.round(crop.width * imageScale)
    || h !== Math.round(crop.height * imageScale)) return null
  const channels = [1, 0, 3, 1, 2, 0, 4][data[25]!]
  if (!channels || data[24] !== 8 || data[26] || data[27] || data[28]) return null
  const blocks: Buffer[] = []
  let done = false
  for (let at = 8; at + 12 <= data.length;) {
    const end = at + 8 + data.readUInt32BE(at)
    if (end + 4 > data.length || crc32(data.subarray(at + 4, end)) !== data.readUInt32BE(end)) return null
    const name = data.toString('ascii', at + 4, at + 8)
    if (name === 'IDAT') blocks.push(data.subarray(at + 8, end))
    if (name === 'IEND') {
      done = end === at + 8 && end + 4 === data.length
      break
    }
    at = end + 4
  }
  if (!done || !blocks.length) return null
  const expected = h * (1 + channels * w)
  let length = 0
  try {
    const decoder = createInflate()
    decoder.end(Buffer.concat(blocks))
    for await (const bytes of decoder) {
      length += (bytes as Buffer).length
      if (length > expected) return null
    }
  } catch { return null }
  return length === expected ? data : null
}
