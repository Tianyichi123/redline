import {
  SCRUB_PROPERTIES,
  type ScrubProperty, type StylePropertyChange,
} from '@redline/protocol'

export type ScrubStyleTarget = {
  style: {
    setProperty(property: string, value: string): void
    removeProperty(property: string): string
  }
  hasAttribute(name: string): boolean
  getAttribute(name: string): string | null
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}

export type ComputedStyleSource = Partial<Record<ScrubProperty, string>>

export type NumericSpec = {
  property: Exclude<ScrubProperty, 'color' | 'backgroundColor'>
  kind: 'px' | 'unitless' | 'opacity'
  min: number
  max: number
  step: number
  group: 'spacing' | 'shape'
}

export const NUMERIC_SPECS: readonly NumericSpec[] = [
  { property: 'padding', kind: 'px', min: 0, max: 96, step: 1, group: 'spacing' },
  { property: 'margin', kind: 'px', min: -32, max: 96, step: 1, group: 'spacing' },
  { property: 'gap', kind: 'px', min: 0, max: 64, step: 1, group: 'spacing' },
  { property: 'borderRadius', kind: 'px', min: 0, max: 48, step: 1, group: 'shape' },
  { property: 'fontSize', kind: 'px', min: 10, max: 72, step: 1, group: 'shape' },
  { property: 'lineHeight', kind: 'unitless', min: 0.9, max: 2.5, step: 0.05, group: 'shape' },
  { property: 'opacity', kind: 'opacity', min: 0, max: 1, step: 0.05, group: 'shape' },
]

export const COLOR_PROPERTIES: readonly ('color' | 'backgroundColor')[] = ['color', 'backgroundColor']

const KEBAB: Readonly<Record<ScrubProperty, string>> = {
  padding: 'padding',
  margin: 'margin',
  gap: 'gap',
  borderRadius: 'border-radius',
  fontSize: 'font-size',
  lineHeight: 'line-height',
  opacity: 'opacity',
  color: 'color',
  backgroundColor: 'background-color',
}

export function toKebabProperty(property: ScrubProperty): string {
  return KEBAB[property]
}

export function parsePx(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback
  const first = raw.trim().split(/\s+/)[0] ?? ''
  const match = first.match(/^(-?\d+(?:\.\d+)?)px$/i)
  if (!match) return fallback
  const num = Number(match[1])
  return Number.isFinite(num) ? Math.round(num) : fallback
}

export function parseLineHeight(raw: string | undefined, fontSizeRaw: string | undefined): number {
  if (!raw || raw.trim() === 'normal') return 1.4
  const trimmed = raw.trim()
  const pxMatch = trimmed.match(/^(\d+(?:\.\d+)?)px$/i)
  if (pxMatch) {
    const px = Number(pxMatch[1])
    const fontPx = Math.max(8, parsePx(fontSizeRaw, 16))
    return Number((px / fontPx).toFixed(2))
  }
  const num = Number(trimmed)
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : 1.4
}

export function parseOpacity(raw: string | undefined): number {
  if (!raw) return 1
  const num = Number(raw.trim())
  if (!Number.isFinite(num)) return 1
  return Number(Math.max(0, Math.min(1, num)).toFixed(2))
}

export function normalizeColorHex(raw: string | undefined): string {
  if (!raw) return 'transparent'
  const value = raw.trim().toLowerCase()
  if (!value || value === 'transparent') return 'transparent'
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const d = hex[1]!
    return d.length === 3 ? '#' + d[0]! + d[0]! + d[1]! + d[1]! + d[2]! + d[2]! : '#' + d
  }
  const rgb = value.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/)
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4])
    if (alpha <= 0) return 'transparent'
    const parts = [rgb[1], rgb[2], rgb[3]].map((n) =>
      Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0'),
    )
    return '#' + parts.join('')
  }
  return value
}

export function normalizeScrubValue(property: ScrubProperty, raw: string | undefined, fontSizeRaw?: string): string {
  if (property === 'color' || property === 'backgroundColor') return normalizeColorHex(raw)
  if (property === 'lineHeight') return String(parseLineHeight(raw, fontSizeRaw))
  if (property === 'opacity') return String(parseOpacity(raw))
  return `${parsePx(raw, property === 'fontSize' ? 16 : 0)}px`
}

export function formatScrubSummary(changes: readonly StylePropertyChange[]): string {
  return 'Style scrub: ' + changes.map((c) => `${c.property} ${c.before || 'unset'} -> ${c.after}`).join(', ')
}

export type StyleOriginSnapshot = {
  readonly hadStyleAttr: boolean
  readonly originalStyleAttr: string | null
}

/** Tracks live 60fps inline preview mutations for a single target element with lossless reset. */
export class ScrubSession {
  readonly origin: StyleOriginSnapshot
  readonly baseline: Record<ScrubProperty, string>
  private readonly current: Record<ScrubProperty, string>
  private readonly dirty = new Set<ScrubProperty>()
  private readonly pendingWrite = new Map<ScrubProperty, string>()
  private raf = 0

  constructor(
    readonly target: ScrubStyleTarget,
    computed: ComputedStyleSource,
    originOverride?: StyleOriginSnapshot,
  ) {
    this.origin = originOverride ?? {
      hadStyleAttr: target.hasAttribute('style'),
      originalStyleAttr: target.getAttribute('style'),
    }
    const fontSize = computed.fontSize
    const baseline = {} as Record<ScrubProperty, string>
    for (const prop of SCRUB_PROPERTIES) {
      baseline[prop] = normalizeScrubValue(prop, computed[prop], fontSize)
    }
    this.baseline = baseline
    this.current = { ...baseline }
  }

  valueOf(property: ScrubProperty): string {
    return this.current[property]
  }

  get changedCount(): number {
    return this.dirty.size
  }

  /** Apply a live preview value via requestAnimationFrame (or synchronously when immediate=true). */
  set(property: ScrubProperty, rawValue: string, immediate = false): void {
    const value = normalizeScrubValue(property, rawValue, this.current.fontSize)
    this.current[property] = value
    if (value === this.baseline[property]) this.dirty.delete(property)
    else this.dirty.add(property)

    if (immediate || typeof requestAnimationFrame !== 'function') {
      this.flushSingle(property, value)
      return
    }
    this.pendingWrite.set(property, value)
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      for (const [prop, val] of this.pendingWrite) this.flushSingle(prop, val)
      this.pendingWrite.clear()
    })
  }

  private flushSingle(property: ScrubProperty, value: string): void {
    this.target.style.setProperty(toKebabProperty(property), value)
  }

  /** Flush any queued rAF style writes immediately (e.g. before screenshot capture). */
  flush(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    for (const [prop, val] of this.pendingWrite) this.flushSingle(prop, val)
    this.pendingWrite.clear()
  }

  /** Extract minimal before -> after diff list for changed properties only. */
  diff(): StylePropertyChange[] {
    const changes: StylePropertyChange[] = []
    for (const property of SCRUB_PROPERTIES) {
      if (!this.dirty.has(property)) continue
      const before = this.baseline[property]
      const after = this.current[property]
      if (before !== after) changes.push({ property, before, after })
    }
    return changes
  }

  /** Restore the element's exact pre-scrub inline style state without leaving dirty style="". */
  reset(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    this.pendingWrite.clear()
    this.dirty.clear()
    for (const prop of SCRUB_PROPERTIES) this.current[prop] = this.baseline[prop]
    if (this.origin.hadStyleAttr) {
      this.target.setAttribute('style', this.origin.originalStyleAttr ?? '')
    } else {
      this.target.removeAttribute('style')
    }
  }
}

/** Keeps applied preview sessions until WS annotation:acknowledged clears temporary inline styles. */
export class PendingScrubRegistry {
  private readonly byId = new Map<string, ScrubSession>()

  originFor(target: ScrubStyleTarget): StyleOriginSnapshot | undefined {
    for (const session of this.byId.values()) {
      if (session.target === target) return session.origin
    }
    return undefined
  }

  track(annotationId: string, session: ScrubSession): void {
    this.byId.set(annotationId, session)
  }

  acknowledge(annotationId: string): boolean {
    const session = this.byId.get(annotationId)
    if (!session) return false
    this.byId.delete(annotationId)
    // Only reset the element if no newer pending scrub session still owns it.
    const stillOwned = [...this.byId.values()].some((other) => other.target === session.target)
    if (!stillOwned) session.reset()
    return true
  }

  clearAll(): void {
    const targets = new Set<ScrubStyleTarget>()
    for (const session of this.byId.values()) {
      if (!targets.has(session.target)) {
        targets.add(session.target)
        session.reset()
      }
    }
    this.byId.clear()
  }

  get size(): number {
    return this.byId.size
  }
}
