import type { LayoutBox, LayoutIssue, Rect, Viewport } from '@redline/protocol'

type Snapshot = { viewport: Viewport | null, layoutBoxes: LayoutBox[] }
const EPSILON = 1
const SHIFT_MIN = 24
function right(r: Rect) { return r.x + r.width }
function bottom(r: Rect) { return r.y + r.height }
function intersects(a: Rect, b: Rect) {
  return Math.min(right(a), right(b)) - Math.max(a.x, b.x) > EPSILON
    && Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > EPSILON
}
const overflow = (r: Rect, width: number) => Math.max(0, -r.x, right(r) - width)

/** Geometry and warning coordinates are CSS pixels relative to the second frame. */
export function layoutDiff(before: Snapshot, after: Snapshot): LayoutIssue[] {
  const start = before.viewport, end = after.viewport
  if (!start || !end) return []
  const adjusted = (box: LayoutBox): Rect => box.fixed ? box.rect : ({
    ...box.rect, x: box.rect.x + start.scrollX - end.scrollX, y: box.rect.y + start.scrollY - end.scrollY,
  })
  const prior = new Map(before.layoutBoxes.map((box) => [box.selector, box]))
  const current = new Set(after.layoutBoxes.map((box) => box.selector))
  const siblings = new Map<string, LayoutBox[]>()
  const issues: LayoutIssue[] = []
  const shifts = new Map<string, { dx: number, dy: number, box: LayoutBox }>()
  for (const box of after.layoutBoxes) {
    const { selector, rect, parent } = box
    const old = prior.get(selector)
    const original = old && adjusted(old)
    const excess = overflow(rect, end.width)
    if (excess - (old ? overflow(old.rect, start.width) : 0) > EPSILON) {
      issues.push({ type: 'overflow', selector, rect, message: '新增水平溢出 ' + Math.ceil(excess) + ' px' })
    }
    if (old?.key && original && box.key && !old.target && !box.target) {
      const dx = Math.round(rect.x - original.x), dy = Math.round(rect.y - original.y)
      if (Math.hypot(dx, dy) >= SHIFT_MIN) {
        shifts.set(selector, { dx, dy, box })
      }
    }
    if (parent) {
      const group = siblings.get(parent) ?? []
      group.push(box)
      siblings.set(parent, group)
    }
  }
  // One displaced parent can move dozens of children. Keep only one box
  // unless a child has an independent displacement.
  for (const [selector, { dx, dy, box }] of shifts) {
    const inherited = [...shifts].some(([other, move]) => other !== selector
      && (box.parent === other || selector.startsWith(other + ' > '))
      && Math.abs(dx - move.dx) <= EPSILON && Math.abs(dy - move.dy) <= EPSILON)
    if (!inherited) issues.push({ type: 'shift', selector, rect: box.rect, message: '关键容器位移 ' + dx + ' × ' + dy + ' px' })
  }
  for (const box of before.layoutBoxes) {
    if (!box.key || box.target || current.has(box.selector)) continue
    const rect = adjusted(box)
    if (rect.width * rect.height >= 400 && intersects(rect, { x: 0, y: 0, width: end.width, height: end.height })) {
      issues.push({ type: 'disappeared', selector: box.selector, rect, message: '关键容器消失' })
    }
  }
  for (const group of siblings.values()) {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i]!, b = group[j]!
      if ((a.target && b.target) || !intersects(a.rect, b.rect)) continue
      const oldA = prior.get(a.selector), oldB = prior.get(b.selector)
      if (oldA && oldB && oldA.parent === oldB.parent && intersects(oldA.rect, oldB.rect)) continue
      // A deliberate resize can obscure a sibling outside the annotation.
      // Place the warning on that sibling regardless of DOM order.
      const [affected, other] = a.target ? [b, a] : [a, b]
      issues.push({ type: 'overlap', selector: affected.selector, relatedSelector: other.selector,
        rect: affected.rect, message: '新增同级重叠 · ' + other.selector })
      // Bound the output even if hundreds of siblings collapse onto one point.
      if (issues.length >= 400) return issues
    }
  }
  return issues
}
