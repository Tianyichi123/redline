import {
  DomFingerprintSchema, LocateResponseSchema, STYLE_KEYS, SourceLocationSchema,
  type DomFingerprint, type Point, type SourceLocation, type Stroke,
} from '@redline/protocol'
import { inkBounds } from './geometry.js'

type Component = { name?: string, displayName?: string, render?: { name?: string }, __file?: string }
interface Fiber {
  type?: Component | string
  _debugSource?: { fileName?: string, lineNumber?: number, columnNumber?: number }
  _debugOwner?: Fiber
  return?: Fiber
}
type FiberKey = `__reactFiber$${string}` | `__reactInternalInstance$${string}`
type HostNode = Element & {
  __vueParentComponent?: { type?: Component }
  [key: FiberKey]: Fiber
}

function nameOf(type?: Component | string) {
  if (!type || typeof type === 'string') return undefined
  return type.displayName || type.name || type.render?.name
}

function fromAttribute(value: string | null) {
  const match = value?.trim().match(/^(.+?)(?::(\d+)(?::(\d+))?)?$/)
  if (!match) return undefined
  return SourceLocationSchema.safeParse({
    fileName: match[1], lineNumber: match[2] ? Number(match[2]) : undefined,
    columnNumber: match[3] ? Number(match[3]) : undefined, source_confidence: 'exact_attr',
  }).data
}

export function runtimeLocation(element: Element) {
  const el = element as HostNode
  let componentName: string | undefined
  let source: SourceLocation | undefined
  const key = Object.getOwnPropertyNames(el).find((k): k is FiberKey =>
    k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
  let fiber: Fiber | undefined = key ? el[key] : undefined
  const visited = new Set<Fiber>()
  while (fiber && !visited.has(fiber) && visited.size < 80) {
    visited.add(fiber)
    componentName ??= nameOf(fiber.type) || nameOf(fiber._debugOwner?.type)
    if (!source && fiber._debugSource?.fileName && fiber._debugSource.lineNumber) {
      const { fileName, lineNumber, columnNumber } = fiber._debugSource
      source = SourceLocationSchema.safeParse({ fileName, lineNumber, columnNumber,
        source_confidence: 'exact_fiber' }).data
      if (source && visited.size > 1) source.viaAncestor = true
    }
    if (source && componentName) break
    fiber = fiber.return ?? fiber._debugOwner
  }
  const vue = el.__vueParentComponent?.type
  componentName ??= nameOf(vue)
  const attr = fromAttribute(el.getAttribute('data-redline-loc')) ?? fromAttribute(el.getAttribute('data-source-loc'))
  source = attr ?? source
  if (!source && vue?.__file) {
    source = SourceLocationSchema.safeParse({ fileName: vue.__file, source_confidence: 'exact_vue' }).data
  }
  if (componentName) componentName = componentName.slice(0, 256)
  if (source && componentName) source.componentName = componentName
  return { source, componentName }
}

const interactive = 'button,a[href],input,select,textarea,label,summary,[role=button],[role=link],[contenteditable=true]'
const semantic = 'h1,h2,h3,h4,h5,h6,p,li,pre,code,img,figure,figcaption,td,th,small,strong,video,canvas,[role]'

export function elementAt({ x, y }: Point) {
  const hit = document.elementsFromPoint(x, y).find((el) =>
    el.localName !== 'redline-studio' && el !== document.body && el !== document.documentElement)
  if (!hit) return null
  const meaningful = hit.closest(interactive) ?? hit.closest(semantic) ?? hit.closest('svg')
  if (meaningful) return meaningful
  const r = hit.getBoundingClientRect()
  if (r.width >= innerWidth * .98 && r.height >= innerHeight * .95) return null
  return hit
}

export function uniqueSelector(el: Element) {
  let path = ''
  const unique = (css: string) => document.querySelectorAll(css).length === 1 && document.querySelector(css) === el
  for (let node: Element | null = el; node; node = node.parentElement) {
    const tag = CSS.escape(node.localName)
    const tail = path ? ' > ' + path : ''
    if (node.id && node.id.length < 256 && unique('#' + CSS.escape(node.id) + tail)) return '#' + CSS.escape(node.id) + tail
    const classes = [...node.classList].filter((c) => c.length < 140).slice(0, 3).map((c) => '.' + CSS.escape(c)).join('')
    path = tag + classes + tail
    if (unique(path)) return path
    const siblings = [...(node.parentElement?.children ?? [])].filter((s) => s.localName === node?.localName)
    if (siblings.length > 1) {
      const nth = tag + ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')' + tail
      if (unique(nth)) return nth
      if (siblings.filter((s) => s.matches(tag + classes)).length > 1) path = nth
    }
  }
  return path
}

function identity(el: Element) {
  return { tag: el.localName, classList: [...el.classList] }
}

export function fingerprint(el: Element): DomFingerprint | undefined {
  const parents = []
  for (let p = el.parentElement; p && parents.length < 3; p = p.parentElement) parents.push(identity(p))
  const { x, y, width, height } = el.getBoundingClientRect()
  const css = getComputedStyle(el)
  const styles = Object.fromEntries(STYLE_KEYS.map((key) => [key, css[key].slice(0, 2048)]))
  const visible = el instanceof HTMLElement ? el.innerText : el.textContent ?? ''
  return DomFingerprintSchema.safeParse({
    ...identity(el), selector: uniqueSelector(el), parents,
    text: Array.from(visible.trim().replace(/\s+/g, ' ')).slice(0, 40).join(''),
    rect: { x, y, width, height }, styles, ...runtimeLocation(el),
  }).data
}

export function collectTargets(stroke: Stroke, first: DomFingerprint | undefined) {
  if (stroke.type === 'note') return first ? [first] : []
  const elements = new Set<Element>()
  const sample = (point: Point) => {
    const el = elementAt(point)
    if (el) elements.add(el)
  }
  if (stroke.type === 'arrow') {
    const end = elementAt(stroke.to)
    const last = end ? fingerprint(end) : undefined
    const hits = first ? [first] : []
    if (last && first?.selector !== last.selector) hits.push(last)
    return hits
  }
  const start = first && document.querySelector(first.selector)
  if (start) elements.add(start)
  const b = inkBounds([stroke])
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  let enclosed = true
  if (stroke.type === 'pen') {
    const path = stroke.points
    const a = path[0]!, z = path.at(-1)!
    enclosed = path.length > 3 && Math.hypot(a.x - z.x, a.y - z.y) < Math.max(b.width, b.height) * .55
    for (let i = 0; i < path.length; i += Math.ceil(path.length / 24)) sample(path[i]!)
    sample(z)
  }
  if (enclosed) {
    sample(center)
    // Small controls can fall between grid samples, especially on 4K displays.
    // Hit-test their centers to avoid collecting occluded or offscreen nodes.
    const controls = document.querySelectorAll(interactive + ',' + semantic)
    let tested = 0
    for (const el of controls) {
      if (tested >= 96 || elements.size >= 96) break
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
      if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) continue
      tested++
      sample({ x, y })
    }
    const cols = Math.min(7, Math.ceil(b.width / 30))
    const rows = Math.min(7, Math.ceil(b.height / 20))
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      sample({ x: b.x + b.width * (i + .5) / cols, y: b.y + b.height * (j + .5) / rows })
    }
  }
  const hits = [...elements]
  const priority = (el: Element) => el.matches(interactive) ? 2 : el.matches(semantic) ? 1 : 0
  return hits.filter((el) => !hits.some((inner) => inner !== el && el.contains(inner)))
    .sort((a, b) => priority(b) - priority(a)).slice(0, 16)
    .map((el) => el === start ? first : fingerprint(el)).filter((hit) => hit !== undefined)
}

export async function lookup(target: DomFingerprint, signal: AbortSignal) {
  const response = await fetch('/__redline/api/locate', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DomFingerprintSchema.parse(target)),
  })
  if (!response.ok) return null
  return LocateResponseSchema.parse(await response.json()).source
}
