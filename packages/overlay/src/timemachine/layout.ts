import type { LayoutBox } from '@redline/protocol'
const CANDIDATES = [
  'button,a[href],input,select,textarea,[role="button"],[role="link"],[contenteditable="true"]',
  'h1,h2,h3,h4,h5,h6,p,li,summary,label,td,th,img,video,canvas,svg',
  'main,article,section,aside,nav,header,footer,[role="main"],[role="region"],[data-testid],div',
].join(',')
const LIMIT = 400
const NODE_LIMIT = 8000

function stableSelector(el: Element) {
  const parts: string[] = []
  for (let node: Element | null = el; node && node !== document.documentElement; node = node.parentElement) {
    const tag = CSS.escape(node.localName)
    const id = node.id && node.id.length <= 128 ? `#${CSS.escape(node.id)}` : ''
    const testId = node.getAttribute('data-testid')
    if (id) { parts.unshift(tag + id); break }
    if (testId && testId.length <= 128) { parts.unshift(`${tag}[data-testid="${CSS.escape(testId)}"]`); break }
    const siblings = [...(node.parentElement?.children ?? [])].filter((sibling) => sibling.localName === node?.localName)
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})` : tag)
  }
  return parts.join(' > ')
}

function visible(el: Element, rect: DOMRect, style: CSSStyleDeclaration) {
  if (!rect.width || !rect.height || style.display === 'none' || style.visibility === 'hidden'
    || style.visibility === 'collapse' || Number(style.opacity) === 0) return false
  const vw = document.documentElement.clientWidth || innerWidth
  const vh = document.documentElement.clientHeight || innerHeight
  if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh) return false
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const ps = getComputedStyle(parent)
    if (Number(ps.opacity) === 0) return false
    if (!/(hidden|clip|scroll|auto)/.test(ps.overflow + ps.overflowX + ps.overflowY)) continue
    const pr = parent.getBoundingClientRect()
    if (rect.right <= pr.left || rect.left >= pr.right || rect.bottom <= pr.top || rect.top >= pr.bottom) return false
  }
  return true
}

/** Capture a bounded set of visible page geometry in CSS viewport coordinates. */
export function collectLayoutBoxes(selectors: string[] = []): LayoutBox[] {
  const root = document.documentElement
  if (!root) return []
  const selected: LayoutBox[] = []
  const targets = new Set<Element>()
  for (const selector of selectors) {
    try {
      const el = document.querySelector(selector)
      if (el) targets.add(el)
    } catch { /* A page may no longer match a selector saved in a previous session. */ }
  }
  const seen = new Set<string>()
  const parents = new Map<Element, string>()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  let visited = 0
  while (visited++ < NODE_LIMIT && walker.nextNode() && selected.length < LIMIT) {
    const el = walker.currentNode as Element
    if (!el.matches(CANDIDATES)) continue
    if (el.closest('redline-studio,[data-redline-ui]')) continue
    const style = getComputedStyle(el)
    const container = el.localName === 'div' && /grid|flex/.test(style.display)
    if (el.localName === 'div' && !container && !el.matches('[role],[data-testid]') && !targets.has(el)) continue
    const rect = el.getBoundingClientRect()
    if (!visible(el, rect, style)) continue
    const tag = el.localName
    const semantic = container || /^h[1-6]$/.test(tag) || /^(main|article|section|nav|header|footer|aside)$/.test(tag)
      || el.hasAttribute('role') || el.hasAttribute('data-testid')
    const interactive = el.matches('button,a[href],input,select,textarea,[role="button"],[role="link"],[contenteditable="true"]')
    const selector = stableSelector(el)
    if (!selector || selector.length > 4096 || seen.has(selector)) continue
    seen.add(selector)
    const p = el.parentElement
    const parent = p && (parents.get(p) ?? stableSelector(p))
    if (p && parent) parents.set(p, parent)
    selected.push({
      selector, parent: parent && parent.length <= 4096 ? parent : null,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, key: semantic && !interactive,
      ...([...targets].some((target) => target.contains(el)) ? { target: true } : {}),
      ...(style.position === 'fixed' || style.position === 'sticky' ? { fixed: true } : {}),
    })
  }
  return selected
}
