import { AnnotationListSchema, type AnnotationRecord } from '@redline/protocol'
import { drawStroke, resizeCanvas } from './draw.js'

type Sent = Pick<AnnotationRecord, 'id' | 'pageUrl' | 'viewport' | 'strokes'>
// Sent ink is separate from the editable undo stack. A delayed acknowledgement
// can remove only the corresponding ID, even during a new submission.
export class PendingInk {
  private records = new Map<string, Sent>()
  private resolved = new Set<string>()
  private revision = 0
  private frame = 0
  private active = false
  constructor(private canvas: HTMLCanvasElement) {}

  async sync() {
    const version = ++this.revision
    try {
      const response = await fetch('/__redline/api/annotations?status=pending')
      if (!response.ok) return
      const { annotations } = AnnotationListSchema.parse(await response.json())
      if (version !== this.revision) return
      this.records.clear()
      for (const item of annotations) if (item.pageUrl === location.href && !this.resolved.has(item.id)) this.records.set(item.id, item)
      this.paint()
    } catch { /* Keep local ink until reconnection. */ }
  }

  submitted(item: AnnotationRecord) {
    this.revision++
    if (item.status === 'pending' && !this.resolved.has(item.id)) this.records.set(item.id, item)
    this.paint()
  }

  private visible(item: Sent) {
    const v = item.viewport
    return this.active && item.pageUrl === location.href && v.width === innerWidth && v.height === innerHeight
      && Math.abs(v.scrollX - scrollX) < 2 && Math.abs(v.scrollY - scrollY) < 2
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
        if (this.visible(item)) for (const stroke of item.strokes) drawStroke(ctx, stroke)
      }
      this.canvas.hidden = false
    })
  }

  resolve(id: string) {
    this.revision++
    this.resolved.add(id)
    if (this.resolved.size > 256) this.resolved.delete(this.resolved.values().next().value!)
    const item = this.records.get(id)
    if (!item) return
    this.records.delete(id)
    this.paint()
    if (!this.visible(item) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const layer = document.createElement('canvas')
    layer.className = 'resolved-ink'
    this.canvas.after(layer)
    const ctx = resizeCanvas(layer, innerWidth, innerHeight, devicePixelRatio)
    for (const stroke of item.strokes) drawStroke(ctx, stroke)
    const done = layer.animate([
      { opacity: .65 }, { opacity: 1, filter: 'brightness(1.55)', offset: .25 },
      { opacity: 0, filter: 'blur(4px)', transform: 'translateY(-6px)' },
    ], { duration: 560, easing: 'ease-out', fill: 'forwards' })
    done.onfinish = done.oncancel = () => layer.remove()
  }
}
