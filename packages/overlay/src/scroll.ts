// Draft ink tracks the page and nested scroll containers instead of locking scroll.
// Users can freely scroll before and after drawing, while strokes glide with the content.
export type ContainerScroll = { el: Element, x: number, y: number }
export type ScrollOrigin = {
  x: number
  y: number
  fixed: boolean
  containers: ContainerScroll[]
}

const scrollable = (value: string) => value === 'auto' || value === 'scroll' || value === 'overlay'

export function isFixedElement(hit: Element | null): boolean {
  for (let node: Element | null = hit; node && node !== document.documentElement; node = node.parentElement) {
    if (getComputedStyle(node).position === 'fixed') return true
  }
  return false
}

export function captureOrigin(hit: Element | null): ScrollOrigin {
  const fixed = isFixedElement(hit)
  const containers: ContainerScroll[] = []
  const root = document.scrollingElement
  for (let node = hit; node && node !== root && node !== document.documentElement; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.position === 'fixed') break
    if ((node.scrollHeight > node.clientHeight && scrollable(style.overflowY))
      || (node.scrollWidth > node.clientWidth && scrollable(style.overflowX))) {
      containers.push({ el: node, x: node.scrollLeft, y: node.scrollTop })
    }
  }
  return { x: scrollX, y: scrollY, fixed, containers }
}

export function scrollDelta(origin: ScrollOrigin, current = { x: scrollX, y: scrollY }) {
  let dx = origin.fixed ? 0 : origin.x - current.x
  let dy = origin.fixed ? 0 : origin.y - current.y
  for (const { el, x, y } of origin.containers) {
    if (!el.isConnected) continue
    dx += x - el.scrollLeft
    dy += y - el.scrollTop
  }
  return { dx, dy }
}

export function restoreContainers(origins: ScrollOrigin[]) {
  const seen = new Set<Element>()
  for (const origin of origins) {
    for (const { el, x, y } of origin.containers) {
      if (seen.has(el) || !el.isConnected) continue
      seen.add(el)
      if (el.scrollLeft !== x || el.scrollTop !== y) {
        el.scrollTo({ left: x, top: y, behavior: 'instant' })
      }
    }
  }
}

export function maxDocumentScroll() {
  const root = document.scrollingElement ?? document.documentElement
  return {
    x: Math.max(0, root.scrollWidth - innerWidth),
    y: Math.max(0, root.scrollHeight - innerHeight),
  }
}

// Wheel events over the full-screen canvas scroll the document natively when
// not prevented. For nested scrollable panels beneath the pointer, forward the
// wheel delta so dashboard panes and modals scroll just as smoothly.
export function forwardNestedWheel(e: WheelEvent) {
  if (e.ctrlKey) return
  const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1
  const dx = e.deltaX * scale
  const dy = e.deltaY * scale
  if (!dx && !dy) return
  const root = document.scrollingElement ?? document.documentElement
  const hits = document.elementsFromPoint(e.clientX, e.clientY)
  const hit = hits.find((el) => el.localName !== 'redline-studio')
  for (let node: Element | null = hit ?? null; node && node !== root && node !== document.documentElement; node = node.parentElement) {
    const style = getComputedStyle(node)
    const canY = dy !== 0 && scrollable(style.overflowY) && node.scrollHeight > node.clientHeight + 1
      && (dy > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0)
    const canX = dx !== 0 && scrollable(style.overflowX) && node.scrollWidth > node.clientWidth + 1
      && (dx > 0 ? node.scrollLeft + node.clientWidth < node.scrollWidth - 1 : node.scrollLeft > 0)
    if (canY || canX) {
      node.scrollBy({ left: canX ? dx : 0, top: canY ? dy : 0, behavior: 'instant' })
      e.preventDefault()
      return
    }
  }
}
