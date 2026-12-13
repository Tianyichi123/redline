import type { Point, SourceLocation } from '@redline/protocol'
import { clamp } from './geometry.js'
import { elementAt, fingerprint, lookup, runtimeLocation } from './locator.js'

export class Inspector {
  private current: Element | null = null
  private timer = 0
  private frame = 0
  private pending?: AbortController
  private readonly label: HTMLElement
  private readonly size: HTMLElement
  private readonly source: HTMLElement
  constructor(private border: HTMLElement, private badge: HTMLElement) {
    this.label = badge.querySelector('b')!
    this.size = badge.querySelector('span')!
    this.source = badge.querySelector('code')!
  }

  hide() {
    this.current = null
    this.border.hidden = this.badge.hidden = true
    cancelAnimationFrame(this.frame)
    window.clearTimeout(this.timer)
    this.pending?.abort()
  }

  move(point: Point) {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => {
      const el = elementAt(point)
      if (!el) return this.hide()
      if (el !== this.current) {
        this.hide()
        this.current = el
        this.label.textContent = [el.localName, ...el.classList].slice(0, 3).join('.')
        const { source, componentName } = runtimeLocation(el)
        if (source) this.showSource(source)
        else this.source.textContent = componentName ?? ''
        if (!source || source.viaAncestor) {
          this.timer = window.setTimeout(async () => {
            this.pending = new AbortController()
            try {
              const target = fingerprint(el)
              if (!target) return
              const hit = await lookup(target, this.pending.signal)
              if (this.current === el && hit) {
                this.showSource(hit)
                this.place(el)
              }
            } catch { /* Offline or changed hover. Keep the DOM label. */ }
          }, 280)
        }
      }
      this.place(el)
    })
  }

  private showSource(src: SourceLocation) {
    const name = src.fileName.split(/[\\/]/).pop()
    const inferred = src.source_confidence === 'heuristic_search' || src.viaAncestor
    this.source.textContent = (inferred ? '≈ ' : '') + name + (src.lineNumber ? ':' + src.lineNumber : '')
  }

  private place(el: Element) {
    const r = el.getBoundingClientRect()
    this.border.hidden = this.badge.hidden = false
    Object.assign(this.border.style, {
      left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px',
    })
    this.size.textContent = Math.round(r.width) + ' × ' + Math.round(r.height)
    const { offsetWidth: w, offsetHeight: h } = this.badge
    const y = r.top > h + 12 ? r.top - h - 7 : r.bottom + 7
    this.badge.style.left = clamp(r.x, 6, innerWidth - w - 6) + 'px'
    this.badge.style.top = clamp(y, 6, innerHeight - h - 6) + 'px'
  }
}
