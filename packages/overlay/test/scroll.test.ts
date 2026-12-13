import { describe, expect, it } from 'vitest'
import type { Stroke } from '@redline/protocol'
import { arrowVector, frameViewport, shiftStroke } from '../src/geometry.js'
import { scrollDelta, type ScrollOrigin } from '../src/scroll.js'

describe('scroll-following draft ink', () => {
  it('shifts pen, arrow, box and note strokes while preserving arrow vectors', () => {
    const strokes: Stroke[] = [
      { type: 'pen', points: [{ x: 10, y: 20, width: 3 }, { x: 40, y: 60, width: 4 }] },
      { type: 'arrow', from: { x: 10, y: 20 }, to: { x: 90, y: 50 }, arrow_vector: arrowVector({ x: 10, y: 20 }, { x: 90, y: 50 }, 'button.cta') },
      { type: 'box', from: { x: 15, y: 25 }, to: { x: 85, y: 75 } },
      { type: 'note', anchor: { x: 30, y: 40 }, rect: { x: 48, y: 54, width: 120, height: 44 }, text: '对齐' },
    ]
    const shifted = strokes.map((s) => shiftStroke(s, -10, -200))
    expect(shifted[0]).toEqual({ type: 'pen', points: [{ x: 0, y: -180, width: 3 }, { x: 30, y: -140, width: 4 }] })
    expect(shifted[1]).toEqual({
      type: 'arrow', from: { x: 0, y: -180 }, to: { x: 80, y: -150 },
      arrow_vector: { from_selector: 'button.cta', delta_x_px: 80, delta_y_px: 30 },
    })
    expect(shifted[2]).toEqual({ type: 'box', from: { x: 5, y: -175 }, to: { x: 75, y: -125 } })
    expect(shifted[3]).toEqual({
      type: 'note', anchor: { x: 20, y: -160 }, rect: { x: 38, y: -146, width: 120, height: 44 }, text: '对齐',
    })
    expect(shiftStroke(strokes[0]!, 0, 0)).toBe(strokes[0])
  })

  it('keeps viewport still when strokes are already visible and frames scrolled-off strokes', () => {
    const view = { width: 1200, height: 800, scrollX: 0, scrollY: 600 }
    const max = { x: 0, y: 2400 }
    expect(frameViewport({ x: 100, y: 700, width: 200, height: 120 }, view, max))
      .toEqual({ scrollX: 0, scrollY: 600, fits: true, moved: false })

    const scrolledUp = frameViewport({ x: 100, y: 120, width: 200, height: 100 }, view, max)
    expect(scrolledUp.fits).toBe(true)
    expect(scrolledUp.moved).toBe(true)
    expect(scrolledUp.scrollY).toBe(72)

    const scrolledDown = frameViewport({ x: 100, y: 1500, width: 200, height: 100 }, view, max)
    expect(scrolledDown.fits).toBe(true)
    expect(scrolledDown.moved).toBe(true)
    expect(scrolledDown.scrollY).toBe(848)

    const tooTall = frameViewport({ x: 100, y: 100, width: 200, height: 950 }, view, max)
    expect(tooTall.fits).toBe(false)
    expect(tooTall.moved).toBe(false)
  })

  it('computes scroll offsets for normal, fixed and nested scrollable origins', () => {
    const normal: ScrollOrigin = { x: 0, y: 100, fixed: false, containers: [] }
    expect(scrollDelta(normal, { x: 20, y: 350 })).toEqual({ dx: -20, dy: -250 })

    const fixed: ScrollOrigin = { x: 0, y: 100, fixed: true, containers: [] }
    expect(scrollDelta(fixed, { x: 20, y: 350 })).toEqual({ dx: 0, dy: 0 })

    const container = { isConnected: true, scrollLeft: 30, scrollTop: 140 } as unknown as Element
    const nested: ScrollOrigin = { x: 0, y: 100, fixed: false, containers: [{ el: container, x: 10, y: 40 }] }
    expect(scrollDelta(nested, { x: 0, y: 150 })).toEqual({ dx: -20, dy: -150 })
  })
})
