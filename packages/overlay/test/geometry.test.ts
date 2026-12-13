import { describe, expect, it } from 'vitest'
import { arrowHead, arrowVector, cropRect, inkBounds, snapPoint } from '../src/geometry.js'
import { exportScale } from '../src/capture.js'
import { nib } from '../src/draw.js'

describe('annotation geometry in CSS pixels', () => {
  const viewport = { width: 1000, height: 800 }
  it('keeps native DPR for ordinary crops and caps oversized 4K rasters', () => {
    const crop = { x: 0, y: 0, ...viewport }
    expect(exportScale(crop, 2)).toBe(2)
    const scale = exportScale({ ...crop, width: 3840, height: 2160 }, 2)
    expect(scale).toBeGreaterThan(1.9)
    expect(Math.round(3840 * scale) * Math.round(2160 * scale)).toBeLessThanOrEqual(32_000_000)
  })
  it('adds exactly 120px on each side, rounding outwards', () => {
    expect(cropRect({ x: 200, y: 300, width: 150, height: 90 }, viewport))
      .toEqual({ x: 80, y: 180, width: 390, height: 330 })
    expect(cropRect({ x: 200.75, y: 300.2, width: 150, height: 90 }, viewport))
      .toEqual({ x: 80, y: 180, width: 391, height: 331 })
  })
  it('clips independently at all four viewport edges', () => {
    expect(cropRect({ x: -5, y: 0, width: 100, height: 60 }, viewport))
      .toEqual({ x: 0, y: 0, width: 215, height: 180 })
    expect(cropRect({ x: 900, y: 730, width: 80, height: 72 }, viewport))
      .toEqual({ x: 780, y: 610, width: 220, height: 190 })
  })
  it('keeps exactly 70% and expands only the larger padded crop', () => {
    const bounds = { x: 120, y: 120, width: 760, height: 320 }
    expect(cropRect(bounds, viewport)).toEqual({ x: 0, y: 0, width: 1000, height: 560 })
    expect(cropRect({ ...bounds, height: 321 }, viewport)).toEqual({ x: 0, y: 0, ...viewport })
  })
  it('unions reversed boxes, note rects, pins and variable-width ink', () => {
    expect(inkBounds([
      { type: 'box', from: { x: 310, y: 42 }, to: { x: 115, y: 10 } },
      { type: 'pen', points: [{ x: 20, y: 90, width: 6 }] },
      { type: 'note', anchor: { x: 115, y: 100 }, rect: { x: 250, y: 80, width: 100, height: 60 }, text: 'OK' },
    ])).toEqual({ x: 17, y: 8, width: 333, height: 132 })
    expect(() => inkBounds([])).toThrow()
  })
  it.each([
    [250, 300, 550, 460], [550, 460, 250, 300],
    [250, 460, 550, 300], [550, 300, 250, 460],
  ])('keeps all four edges when dragging a box from (%i, %i) to (%i, %i)', (x, y, endX, endY) => {
    const bounds = inkBounds([{ type: 'box', from: { x, y }, to: { x: endX, y: endY } }])
    expect(bounds).toEqual({ x: 248, y: 298, width: 304, height: 164 })
    expect(cropRect(bounds, viewport)).toEqual({ x: 128, y: 178, width: 544, height: 404 })
  })
  it('includes the arrowhead even on a horizontal segment', () => {
    const from = { x: 10, y: 20 }, to = { x: 200, y: 20 }
    const bounds = inkBounds([{ type: 'arrow', from, to, arrow_vector: arrowVector(from, to, '#a') }])
    expect(bounds.height).toBeGreaterThan(15)
    const { left, right } = arrowHead(from, to)
    expect(left.x).toEqual(right.x)
    expect(left.y + right.y).toBeCloseTo(40)
  })
  it('keeps signed subpixel deltas and the origin selector, including missing hits', () => {
    const from = { x: 100.5, y: 49.25 }, to = { x: 40.25, y: 125 }
    expect(arrowVector(from, to, 'button.pro')).toEqual({
      from_selector: 'button.pro', delta_x_px: -60.25, delta_y_px: 75.75,
    })
    expect(arrowVector(from, from, null)).toEqual({ from_selector: null, delta_x_px: 0, delta_y_px: 0 })
  })
  it('gives a slower movement a wider nib and bounds zero-duration samples', () => {
    const start = { x: 0, y: 0, width: 4 }
    const end = { x: 10, y: 0 }
    expect(nib(start, end, 100).width).toBeGreaterThan(nib(start, end, 2).width)
    expect(nib(start, end, 0).width).toBeGreaterThan(1)
  })
  it('snaps Shift-constrained arrows to 45°, pen to axis, and box to 1:1 square', () => {
    const from = { x: 100, y: 100 }
    const penH = snapPoint(from, { x: 200, y: 112 }, 'pen')
    expect(penH.y).toBeCloseTo(100)
    expect(penH.x).toBeGreaterThan(200)
    const arrow45 = snapPoint(from, { x: 170, y: 162 }, 'arrow')
    expect(arrow45.x - from.x).toBeCloseTo(arrow45.y - from.y)
    expect(snapPoint(from, { x: 160, y: 130 }, 'box')).toEqual({ x: 160, y: 160 })
    expect(snapPoint(from, { x: 70, y: 40 }, 'box')).toEqual({ x: 40, y: 40 })
  })
})
