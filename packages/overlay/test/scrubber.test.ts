import { describe, expect, it } from 'vitest'
import {
  PendingScrubRegistry, ScrubSession, formatScrubSummary, normalizeColorHex,
  type ScrubStyleTarget,
} from '../src/scrubber/session.js'

class FakeStyleElement implements ScrubStyleTarget {
  private attrs = new Map<string, string>()
  private props = new Map<string, string>()
  className: string

  constructor(className: string, initialStyle?: string) {
    this.className = className
    if (initialStyle !== undefined) {
      this.attrs.set('style', initialStyle)
      this.syncPropsFromAttr(initialStyle)
    }
  }

  private syncPropsFromAttr(raw: string) {
    this.props.clear()
    for (const part of raw.split(';')) {
      const idx = part.indexOf(':')
      if (idx <= 0) continue
      const key = part.slice(0, idx).trim()
      const val = part.slice(idx + 1).trim()
      if (key) this.props.set(key, val)
    }
  }

  private writeAttrFromProps() {
    const serialized = [...this.props.entries()].map(([k, v]) => `${k}: ${v}`).join('; ')
    this.attrs.set('style', serialized)
  }

  readonly style = {
    setProperty: (property: string, value: string) => {
      this.props.set(property, value)
      this.writeAttrFromProps()
    },
    removeProperty: (property: string) => {
      const prev = this.props.get(property) ?? ''
      this.props.delete(property)
      this.writeAttrFromProps()
      return prev
    },
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name)
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value)
    if (name === 'style') this.syncPropsFromAttr(value)
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name)
    if (name === 'style') this.props.clear()
  }

  prop(name: string): string | undefined {
    return this.props.get(name)
  }
}

const baseComputed = {
  padding: '8px',
  margin: '0px',
  gap: '12px',
  borderRadius: '4px',
  fontSize: '14px',
  lineHeight: '21px',
  opacity: '1',
  color: 'rgb(17, 24, 39)',
  backgroundColor: 'rgba(0, 0, 0, 0)',
}

describe('ScrubSession diff extraction & lossless reset', () => {
  it('extracts minimal before -> after CSS diffs and drops properties returned to baseline', () => {
    const el = new FakeStyleElement('card primary')
    const session = new ScrubSession(el, baseComputed)

    session.set('padding', '16px', true)
    session.set('borderRadius', '8px', true)
    session.set('lineHeight', '1.6', true)
    session.set('color', '#ff453a', true)
    session.set('margin', '0px', true) // unchanged from baseline

    expect(el.className).toBe('card primary')
    expect(el.prop('padding')).toBe('16px')
    expect(el.prop('border-radius')).toBe('8px')
    expect(el.prop('color')).toBe('#ff453a')

    expect(session.diff()).toEqual([
      { property: 'padding', before: '8px', after: '16px' },
      { property: 'borderRadius', before: '4px', after: '8px' },
      { property: 'lineHeight', before: '1.5', after: '1.6' },
      { property: 'color', before: '#111827', after: '#ff453a' },
    ])
    expect(formatScrubSummary(session.diff())).toContain('padding 8px -> 16px')

    // Returning padding to baseline removes it from the diff
    session.set('padding', '8px', true)
    expect(session.diff().map((c) => c.property)).toEqual(['borderRadius', 'lineHeight', 'color'])
  })

  it('removes style attribute completely on Reset when element originally had no inline style', () => {
    const el = new FakeStyleElement('hero-btn')
    expect(el.hasAttribute('style')).toBe(false)

    const session = new ScrubSession(el, baseComputed)
    session.set('gap', '20px', true)
    session.set('opacity', '0.8', true)
    expect(el.hasAttribute('style')).toBe(true)

    session.reset()
    expect(el.hasAttribute('style')).toBe(false)
    expect(el.getAttribute('style')).toBeNull()
    expect(el.className).toBe('hero-btn')
    expect(session.diff()).toEqual([])
  })

  it('restores original inline style byte-for-byte on Reset when element already had style attribute', () => {
    const original = 'display: grid; z-index: 3'
    const el = new FakeStyleElement('grid-box', original)
    const session = new ScrubSession(el, baseComputed)

    session.set('borderRadius', '12px', true)
    session.set('backgroundColor', 'rgb(59, 130, 246)', true)
    expect(el.getAttribute('style')).toContain('border-radius: 12px')
    expect(normalizeColorHex('rgb(59, 130, 246)')).toBe('#3b82f6')

    session.reset()
    expect(el.hasAttribute('style')).toBe(true)
    expect(el.getAttribute('style')).toBe(original)
    expect(el.className).toBe('grid-box')
  })

  it('clears temporary inline preview cleanly upon annotation acknowledgement', () => {
    const el = new FakeStyleElement('badge')
    const registry = new PendingScrubRegistry()
    const first = new ScrubSession(el, baseComputed)
    first.set('padding', '12px', true)
    registry.track('ann-1', first)
    expect(el.hasAttribute('style')).toBe(true)

    // Back-to-back scrub on same element inherits the pre-scrub origin snapshot
    const second = new ScrubSession(el, { ...baseComputed, padding: '12px' }, registry.originFor(el))
    second.set('borderRadius', '16px', true)
    registry.track('ann-2', second)

    // Acknowledging first keeps preview while second is still pending
    expect(registry.acknowledge('ann-1')).toBe(true)
    expect(el.hasAttribute('style')).toBe(true)

    // Acknowledging second removes temporary style attribute completely
    expect(registry.acknowledge('ann-2')).toBe(true)
    expect(el.hasAttribute('style')).toBe(false)
    expect(el.className).toBe('badge')
  })
})
