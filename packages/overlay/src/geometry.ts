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

export function shiftStroke(stroke: Stroke, dx: number, dy: number): Stroke {
  if (!dx && !dy) return stroke
  const move = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy })
  if (stroke.type === 'pen') {
    return { type: 'pen', points: stroke.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
  }
  if (stroke.type === 'note') {
    return {
      ...stroke, anchor: move(stroke.anchor),
      rect: { ...stroke.rect, x: stroke.rect.x + dx, y: stroke.rect.y + dy },
    }
  }
  return { ...stroke, from: move(stroke.from), to: move(stroke.to) }
}

export function frameViewport(
  docBounds: Rect,
  viewport: { width: number, height: number, scrollX: number, scrollY: number },
  maxScroll: { x: number, y: number },
) {
  const { width, height, scrollX, scrollY } = viewport
  if (docBounds.width > width || docBounds.height > height) {
    return { scrollX, scrollY, fits: false, moved: false }
  }
  const margin = 48
  const axis = (start: number, span: number, view: number, current: number, limit: number) => {
    const end = start + span
    if (start >= current && end <= current + view) return current
    const pad = Math.min(margin, Math.max(0, (view - span) / 2))
    const target = start < current ? start - pad : end + pad - view
    return Math.round(clamp(target, 0, Math.max(0, limit)))
  }
  const nextX = axis(docBounds.x, docBounds.width, width, scrollX, maxScroll.x)
  const nextY = axis(docBounds.y, docBounds.height, height, scrollY, maxScroll.y)
  const fits = docBounds.x >= nextX && docBounds.x + docBounds.width <= nextX + width
    && docBounds.y >= nextY && docBounds.y + docBounds.height <= nextY + height
  return { scrollX: nextX, scrollY: nextY, fits, moved: nextX !== scrollX || nextY !== scrollY }
}

export function snapPoint(from: Point, to: Point, mode: 'arrow' | 'box' | 'pen'): Point {
  const dx = to.x - from.x, dy = to.y - from.y
  if (mode === 'box') {
    const side = Math.max(Math.abs(dx), Math.abs(dy))
    return { x: from.x + Math.sign(dx || 1) * side, y: from.y + Math.sign(dy || 1) * side }
  }
  const len = Math.hypot(dx, dy)
  if (!len) return to
  const step = mode === 'pen' ? Math.PI / 2 : Math.PI / 4
  const angle = Math.round(Math.atan2(dy, dx) / step) * step
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len }
}
