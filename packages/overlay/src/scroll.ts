// Ink lives in viewport coordinates. Keep only the scroll containers involved
// in this draft pinned, and release them whenever annotation mode is hidden.
export class DraftScroll {
  private page = { x: 0, y: 0 }
  private containers = new Map<Element, { x: number, y: number }>()
  reset() {
    this.page = { x: scrollX, y: scrollY }
    this.containers.clear()
  }
  remember(hit: Element | null) {
    for (let node = hit; node && node !== document.scrollingElement; node = node.parentElement) {
      if (this.containers.has(node)) break
      if (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) {
        this.containers.set(node, { x: node.scrollLeft, y: node.scrollTop })
      }
    }
  }
  restore() {
    if (scrollX !== this.page.x || scrollY !== this.page.y) {
      window.scrollTo({ left: this.page.x, top: this.page.y, behavior: 'instant' })
    }
    for (const [el, point] of this.containers) {
      if (el.isConnected && (el.scrollLeft !== point.x || el.scrollTop !== point.y)) {
        el.scrollTo({ left: point.x, top: point.y, behavior: 'instant' })
      }
    }
  }
}
