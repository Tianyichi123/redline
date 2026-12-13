import type { ArrowVector, Point, Rect, Stroke } from '@redline/protocol'

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function arrowVector(from: Point, to: Point, selector: string | null): ArrowVector {
  return { from_selector: selector, delta_x_px: to.x - from.x, delta_y_px: to.y - from.y }
}

export function arrowHead(from: Point, to: Point) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const length = clamp(Math.hypot(to.x - from.x, to.y - from.y) * .22, 9, 20)
  const wing = (theta: number, size = length) => ({
    x: to.x - size * Math.cos(theta), y: to.y - size * Math.sin(theta),
  })
  return { left: wing(angle - .43), right: wing(angle + .43), notch: wing(angle, length * .72) }
}

export function inkBounds(strokes: Stroke[]): Rect {
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  function include(p: Point, radius = 0) {
    x = Math.min(x, p.x - radius)
    y = Math.min(y, p.y - radius)
    right = Math.max(right, p.x + radius)
    bottom = Math.max(bottom, p.y + radius)
  }
  for (const stroke of strokes) {
    if (stroke.type === 'pen') {
      for (const p of stroke.points) include(p, p.width / 2)
    } else if (stroke.type === 'note') {
      const r = stroke.rect
      include(stroke.anchor, 5)
      include(r)
      include({ x: r.x + r.width, y: r.y + r.height })
    } else {
      include(stroke.from, 2)
      include(stroke.to, 2)
      if (stroke.type === 'arrow') {
        const { left, right } = arrowHead(stroke.from, stroke.to)
        include(left)
        include(right)
      }
    }
  }
  if (!strokes.length) throw new Error('No strokes')
  return { x, y, width: right - x, height: bottom - y }
}

// All coordinates remain CSS pixels until the final PNG rasterization.
export function cropRect(bounds: Rect, viewport: { width: number, height: number }): Rect {
  const { width, height } = viewport
  const x = clamp(Math.floor(bounds.x - 120), 0, width)
  const y = clamp(Math.floor(bounds.y - 120), 0, height)
  const w = clamp(Math.ceil(bounds.x + bounds.width + 120), 0, width) - x
  const h = clamp(Math.ceil(bounds.y + bounds.height + 120), 0, height) - y
  return w * h > width * height * .7 || w <= 0 || h <= 0
    ? { x: 0, y: 0, width, height }
    : { x, y, width: w, height: h }
}
