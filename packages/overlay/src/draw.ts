import type { InkPoint, Point, Stroke } from '@redline/protocol'
import { arrowHead, clamp } from './geometry.js'

type Context = CanvasRenderingContext2D
type Note = Extract<Stroke, { type: 'note' }>
const red = '#FF3B30'
const font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

export function resizeCanvas(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

function wrap(ctx: Context, text: string, width: number) {
  ctx.font = font
  const lines = []
  let line = ''
  for (const ch of text) {
    if (ch === '\n' || ctx.measureText(line + ch).width > width) {
      lines.push(line)
      line = ''
    }
    if (ch !== '\n') line += ch
  }
  lines.push(line)
  return lines
}

export function makeNote(ctx: Context, anchor: Point, text: string): Note {
  const max = Math.min(230, innerWidth - 60)
  const lines = wrap(ctx, text, max)
  const width = 30 + Math.min(max, Math.max(54, ...lines.map((line) => Math.ceil(ctx.measureText(line).width))))
  const height = Math.min(22 + lines.length * 21, innerHeight - 30, 232)
  const left = anchor.x + width + 25 > innerWidth ? anchor.x - width - 18 : anchor.x + 18
  const top = anchor.y + height + 24 > innerHeight ? anchor.y - height - 14 : anchor.y + 14
  const x = clamp(left, 8, innerWidth - width - 8)
  const y = clamp(top, 8, innerHeight - height - 8)
  return { type: 'note', anchor, text, rect: { x, y, width, height } }
}

function drawNote(ctx: Context, note: Note) {
  const { x, y, width, height } = note.rect
  const pin = note.anchor
  ctx.beginPath()
  ctx.moveTo(pin.x, pin.y)
  ctx.lineTo(clamp(pin.x, x + 10, x + width - 10), clamp(pin.y, y + 8, y + height - 8))
  ctx.lineWidth = 1.8
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(pin.x, pin.y, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffe8e5'
  ctx.lineWidth = 1.25
  ctx.stroke()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 11)
  ctx.shadowColor = '#0006'
  ctx.shadowBlur = 16
  ctx.fillStyle = 'rgba(20,21,27,.96)'
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.lineWidth = 1
  ctx.strokeStyle = '#ff7069cc'
  ctx.stroke()
  ctx.fillStyle = '#fff7f5'
  ctx.textBaseline = 'middle'
  const lines = wrap(ctx, note.text, width - 30)
  const count = Math.min(lines.length, Math.floor((height - 18) / 21))
  for (let i = 0; i < count; i++) {
    const line = lines[i]!
    const display = i === count - 1 && count < lines.length ? line.slice(0, -1) + '…' : line
    ctx.fillText(display, x + 15, y + 22 + i * 21, width - 27)
  }
}

export function nib(previous: InkPoint, next: Point, elapsed: number): InkPoint {
  const speed = Math.hypot(next.x - previous.x, next.y - previous.y) / Math.max(1, elapsed)
  const width = previous.width * .62 + .38 * (2 + 3.2 / (1 + speed * 1.8))
  return { ...next, width: Math.round(width * 100) / 100 }
}

function ink(ctx: Context) {
  ctx.strokeStyle = ctx.fillStyle = red
  ctx.shadowColor = '#ff302b70'
  ctx.shadowBlur = 4 * ctx.getTransform().a
  ctx.lineJoin = ctx.lineCap = 'round'
}

export function drawSegment(ctx: Context, a: InkPoint, b: InkPoint) {
  ctx.save()
  ink(ctx)
  ctx.lineWidth = (a.width + b.width) / 2
  ctx.beginPath()
  if (a.x === b.x && a.y === b.y) {
    ctx.arc(a.x, a.y, ctx.lineWidth / 2, 0, 2 * Math.PI)
    ctx.fill()
  } else {
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  ctx.restore()
}

export function drawStroke(ctx: Context, s: Stroke) {
  if (s.type === 'pen') {
    s.points.forEach((p, i) => drawSegment(ctx, s.points[i - 1] ?? p, p))
    return
  }
  ctx.save()
  ink(ctx)
  ctx.lineWidth = 3
  if (s.type === 'note') drawNote(ctx, s)
  else if (s.type === 'box') {
    ctx.strokeRect(s.from.x, s.from.y, s.to.x - s.from.x, s.to.y - s.from.y)
  } else {
    const { left, right, notch } = arrowHead(s.from, s.to)
    ctx.beginPath()
    ctx.moveTo(s.from.x, s.from.y)
    ctx.lineTo(notch.x, notch.y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(s.to.x, s.to.y)
    ctx.lineTo(left.x, left.y)
    ctx.lineTo(notch.x, notch.y)
    ctx.lineTo(right.x, right.y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}
