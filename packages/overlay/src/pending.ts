import { AnnotationListSchema, type AnnotationRecord } from '@redline/protocol'
import { drawStroke, resizeCanvas } from './draw.js'

type Sent = Pick<AnnotationRecord, 'id' | 'pageUrl' | 'viewport' | 'strokes'>
// Sent ink is separate from the editable undo stack. A delayed acknowledgement
// can remove only the corresponding ID, even during a new submission.
export class PendingInk {
  private records = new Map<string, Sent>()
  private totalPending = 0
  private resolved = new Set<string>()
  private revision = 0
  private frame = 0
  private active = false
  constructor(private canvas: HTMLCanvasElement, private onCount?: (count: number) => void) {}

  private notify() { this.onCount?.(this.totalPending) }

  async sync() {
    const version = ++this.revision
    try {
      const response = await fetch('/__redline/api/annotations?status=pending')
      if (!response.ok) return
      const { annotations } = AnnotationListSchema.parse(await response.json())
      if (version !== this.revision) return
      this.records.clear()
      const active = annotations.filter((item) => !this.resolved.has(item.id))
      this.totalPending = active.length
      for (const item of active) if (item.pageUrl === location.href) this.records.set(item.id, item)
      this.notify()
      this.paint()
    } catch { /* Keep local ink until reconnection. */ }
  }

  submitted(item: AnnotationRecord) {
    this.revision++
    if (item.status === 'pending' && !this.resolved.has(item.id)) {
      if (!this.records.has(item.id)) this.totalPending++
      this.records.set(item.id, item)
      this.notify()
    }
    this.paint()
  }

  private matchesViewport(item: Sent) {
    const v = item.viewport
    return this.active && item.pageUrl === location.href && v.width === innerWidth && v.height === innerHeight
  }

  private drawItem(ctx: CanvasRenderingContext2D, item: Sent) {
    const dx = item.viewport.scrollX - scrollX
    const dy = item.viewport.scrollY - scrollY
    ctx.save()
    ctx.translate(dx, dy)
    for (const stroke of item.strokes) drawStroke(ctx, stroke)
    ctx.restore()
  }

  paint(active = this.active) {
    this.active = active
    cancelAnimationFrame(this.frame)
    if (!active || !this.records.size) {
      this.canvas.hidden = true
      this.canvas.width = 1
      return
    }
    this.frame = requestAnimationFrame(() => {
      const ctx = resizeCanvas(this.canvas, innerWidth, innerHeight, devicePixelRatio)
      for (const item of this.records.values()) {
        if (this.matchesViewport(item)) this.drawItem(ctx, item)
      }
      this.canvas.hidden = false
    })
  }

  resolve(id: string) {
    this.revision++
    const fresh = !this.resolved.has(id)
    this.resolved.add(id)
    if (this.resolved.size > 256) this.resolved.delete(this.resolved.values().next().value!)
    if (fresh && this.totalPending > 0) {
      this.totalPending--
      this.notify()
    }
    const item = this.records.get(id)
    if (!item) return
    this.records.delete(id)
    this.paint()
    if (!this.matchesViewport(item) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const layer = document.createElement('canvas')
    layer.className = 'resolved-ink'
    this.canvas.after(layer)
    const ctx = resizeCanvas(layer, innerWidth, innerHeight, devicePixelRatio)
    this.drawItem(ctx, item)
    const done = layer.animate([
      { opacity: .6 }, { opacity: .9, offset: .2 },
      { opacity: 0, transform: 'translateY(-4px)' },
    ], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' })
    done.onfinish = done.oncancel = () => layer.remove()
  }
}
