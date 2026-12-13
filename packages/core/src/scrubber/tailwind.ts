import type { StylePropertyChange } from '@redline/protocol'

const SPACING_SCALE: Readonly<Record<string, string>> = {
  '0': '0', '0px': '0', '1px': 'px', '2px': '0.5', '4px': '1', '6px': '1.5',
  '8px': '2', '10px': '2.5', '12px': '3', '14px': '3.5', '16px': '4',
  '20px': '5', '24px': '6', '28px': '7', '32px': '8', '36px': '9',
  '40px': '10', '44px': '11', '48px': '12', '56px': '14', '64px': '16',
  '80px': '20', '96px': '24', '112px': '28', '128px': '32',
}

const RADIUS_SCALE: Readonly<Record<string, string>> = {
  '0': 'rounded-none', '0px': 'rounded-none', '2px': 'rounded-sm',
  '4px': 'rounded', '6px': 'rounded-md', '8px': 'rounded-lg',
  '12px': 'rounded-xl', '16px': 'rounded-2xl', '24px': 'rounded-3xl',
  '9999px': 'rounded-full', '50%': 'rounded-full',
}

const FONT_SIZE_SCALE: Readonly<Record<string, string>> = {
  '12px': 'text-xs', '14px': 'text-sm', '16px': 'text-base',
  '18px': 'text-lg', '20px': 'text-xl', '24px': 'text-2xl',
  '30px': 'text-3xl', '36px': 'text-4xl', '48px': 'text-5xl', '60px': 'text-6xl',
}

const LINE_HEIGHT_UNITLESS: Readonly<Record<string, string>> = {
  '1': 'leading-none', '1.25': 'leading-tight', '1.375': 'leading-snug',
  '1.5': 'leading-normal', '1.625': 'leading-relaxed', '2': 'leading-loose',
}

const LINE_HEIGHT_PX: Readonly<Record<string, string>> = {
  '12px': 'leading-3', '16px': 'leading-4', '20px': 'leading-5', '24px': 'leading-6',
  '28px': 'leading-7', '32px': 'leading-8', '36px': 'leading-9', '40px': 'leading-10',
}

const SPACING_PREFIX: Readonly<Record<string, string>> = {
  padding: 'p', paddingtop: 'pt', paddingright: 'pr', paddingbottom: 'pb', paddingleft: 'pl',
  margin: 'm', margintop: 'mt', marginright: 'mr', marginbottom: 'mb', marginleft: 'ml',
  gap: 'gap', rowgap: 'gap-y', columngap: 'gap-x',
}

function normalizeProp(property: string): string {
  return property.trim().replace(/-/g, '').toLowerCase()
}

function normalizePx(token: string): string {
  const trimmed = token.trim().toLowerCase()
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)px$/)
  if (!match) return trimmed
  const num = Number(match[1])
  if (!Number.isFinite(num)) return trimmed
  if (Math.abs(num) < 1e-6) return '0px'
  return (Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)))) + 'px'
}

function spacingToken(prefix: string, rawToken: string): string {
  const norm = normalizePx(rawToken)
  const negative = norm.startsWith('-')
  const unsigned = negative ? norm.slice(1) : norm
  const sign = negative ? '-' : ''
  const hit = SPACING_SCALE[unsigned]
  if (hit !== undefined) return (hit === '0' ? '' : sign) + `${prefix}-${hit}`
  return `${sign}${prefix}-[${unsigned}]`
}

function mapSpacing(prefix: string, rawValue: string): string {
  const tokens = rawValue.trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return `${prefix}-[${rawValue.trim()}]`
  if (tokens.length === 1) return spacingToken(prefix, tokens[0]!)
  if (tokens.length === 2 && (prefix === 'p' || prefix === 'm')) {
    if (normalizePx(tokens[0]!) === normalizePx(tokens[1]!)) return spacingToken(prefix, tokens[0]!)
    return `${spacingToken(prefix + 'y', tokens[0]!)} ${spacingToken(prefix + 'x', tokens[1]!)}`
  }
  if (tokens.length === 4 && (prefix === 'p' || prefix === 'm')) {
    const [t, r, b, l] = tokens.map(normalizePx)
    if (t === r && r === b && b === l) return spacingToken(prefix, t!)
    if (t === b && r === l) return `${spacingToken(prefix + 'y', t!)} ${spacingToken(prefix + 'x', r!)}`
    return [
      spacingToken(prefix + 't', t!),
      spacingToken(prefix + 'r', r!),
      spacingToken(prefix + 'b', b!),
      spacingToken(prefix + 'l', l!),
    ].join(' ')
  }
  return `${prefix}-[${tokens.join('_')}]`
}

function mapColor(prefix: 'text' | 'bg', rawValue: string): string | undefined {
  const value = rawValue.trim().toLowerCase()
  if (!value) return undefined
  if (value === 'transparent') return `${prefix}-transparent`
  const hexMatch = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hexMatch) {
    const digits = hexMatch[1]!
    const full = digits.length === 3
      ? '#' + digits[0]! + digits[0]! + digits[1]! + digits[1]! + digits[2]! + digits[2]!
      : '#' + digits
    if (full === '#ffffff') return `${prefix}-white`
    if (full === '#000000') return `${prefix}-black`
    return `${prefix}-[${full}]`
  }
  const rgbMatch = value.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/)
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))))
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))))
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))))
    const a = rgbMatch[4] === undefined ? 1 : Number(rgbMatch[4])
    if (a <= 0) return `${prefix}-transparent`
    if (a >= 0.999) {
      const hex = '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')
      if (hex === '#ffffff') return `${prefix}-white`
      if (hex === '#000000') return `${prefix}-black`
      return `${prefix}-[${hex}]`
    }
    return `${prefix}-[rgba(${r},${g},${b},${Number(a.toFixed(2))})]`
  }
  return `${prefix}-[${value.replace(/\s+/g, '_')}]`
}

/** Map a CSS property/value pair to a concise Tailwind utility hint (standard scale or arbitrary syntax). */
export function toTailwindHint(property: string, rawValue: string): string | undefined {
  const value = rawValue.trim()
  if (!value) return undefined
  const key = normalizeProp(property)

  const spacingPrefix = SPACING_PREFIX[key]
  if (spacingPrefix) return mapSpacing(spacingPrefix, value)

  if (key === 'borderradius') {
    const norm = normalizePx(value)
    return RADIUS_SCALE[norm] ?? `rounded-[${norm.replace(/\s+/g, '_')}]`
  }

  if (key === 'fontsize') {
    const norm = normalizePx(value)
    return FONT_SIZE_SCALE[norm] ?? `text-[${norm}]`
  }

  if (key === 'lineheight') {
    const norm = normalizePx(value)
    if (norm.endsWith('px')) return LINE_HEIGHT_PX[norm] ?? `leading-[${norm}]`
    const num = Number(norm)
    if (Number.isFinite(num)) {
      const canonical = String(Number(num.toFixed(3)))
      return LINE_HEIGHT_UNITLESS[canonical] ?? `leading-[${canonical}]`
    }
    return `leading-[${norm}]`
  }

  if (key === 'opacity') {
    const num = Number(value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : value)
    if (!Number.isFinite(num)) return `opacity-[${value}]`
    const pct = Math.round(Math.max(0, Math.min(1, num)) * 100)
    if (Math.abs(num * 100 - pct) < 1e-4 && pct % 5 === 0) return `opacity-${pct}`
    return `opacity-[${Number(num.toFixed(2))}]`
  }

  if (key === 'color') return mapColor('text', value)
  if (key === 'backgroundcolor') return mapColor('bg', value)
  return undefined
}

export function enrichTailwindHints(changes: readonly StylePropertyChange[]): StylePropertyChange[] {
  return changes.map((change) => {
    if (change.tailwindHint) return change
    const hint = toTailwindHint(change.property, change.after)
    return hint ? { ...change, tailwindHint: hint } : change
  })
}
