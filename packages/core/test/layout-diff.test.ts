import { describe, expect, it } from 'vitest'
import type { LayoutBox, Viewport } from '@redline/protocol'
import { layoutDiff } from '../src/timemachine/layout-diff.js'

const viewport: Viewport = { width: 800, height: 600, dpr: 1, scrollX: 0, scrollY: 0 }
const box = (selector: string, rect: LayoutBox['rect'], options: Partial<LayoutBox> = {}): LayoutBox => ({
  selector, parent: null, rect, key: false, ...options,
})
const snap = (...layoutBoxes: LayoutBox[]) => ({ viewport, layoutBoxes })

describe('layoutDiff', () => {
  it('reports newly introduced overflow in after viewport coordinates', () => {
    const issues = layoutDiff(snap(box('.card', { x: 740, y: 20, width: 60, height: 40 })),
      snap(box('.card', { x: 740, y: 20, width: 100, height: 40 })))
    expect(issues).toMatchObject([{ type: 'overflow', selector: '.card', rect: { x: 740 }, message: expect.stringContaining('溢出') }])
  })

  it('ignores existing overflow and subpixel geometry noise', () => {
    const a = snap(box('.card', { x: 790, y: 0, width: 30, height: 40 }))
    expect(layoutDiff(a, snap(box('.card', { x: 790.4, y: .3, width: 30, height: 40 })))).toEqual([])
  })

  it('detects left overflow, new siblings, sticky content and out-of-view scrolling', () => {
    const before = snap(box('.left', { x: 0, y: 0, width: 50, height: 40 }, { parent: '.row', key: true }),
      box('.sticky', { x: 10, y: 0, width: 700, height: 50 }, { key: true, fixed: true }))
    const after = snap(box('.left', { x: -4, y: 0, width: 50, height: 40 }, { parent: '.row', key: true }),
      box('.new', { x: 35, y: 5, width: 30, height: 30 }, { parent: '.row' }), before.layoutBoxes[1]!)
    expect(layoutDiff(before, after).map((i) => i.type)).toEqual(['overflow', 'overlap'])
    expect(layoutDiff(before, { viewport: { ...viewport, scrollY: 100 }, layoutBoxes: [before.layoutBoxes[1]!] })).toEqual([])
    expect(layoutDiff(before, { viewport: null, layoutBoxes: [] })).toEqual([])
  })

  it('detects a new intersection only between same-parent siblings', () => {
    const before = snap(box('.a', { x: 0, y: 0, width: 40, height: 40 }, { parent: '.row' }),
      box('.b', { x: 50, y: 0, width: 40, height: 40 }, { parent: '.row' }))
    const after = snap(box('.a', { x: 0, y: 0, width: 60, height: 40 }, { parent: '.row' }),
      box('.b', { x: 50, y: 0, width: 40, height: 40 }, { parent: '.row' }))
    expect(layoutDiff(before, after)).toMatchObject([{ type: 'overlap', relatedSelector: '.b' }])
    expect(layoutDiff(before, { ...after, layoutBoxes: after.layoutBoxes.map((b) => ({ ...b, target: true })) })).toEqual([])
  })

  it('marks an unselected sibling newly covered by the annotated element, in either DOM order', () => {
    const settings = box('.settings', { x: 110, y: 0, width: 70, height: 40 }, { parent: 'header' })
    const cta = (width: number) => box('.cta', { x: 0, y: 0, width, height: 40 }, { parent: 'header', target: true })
    const before = snap(cta(90), settings)
    const expected = [{ type: 'overlap', selector: '.settings', relatedSelector: '.cta', rect: settings.rect }]
    expect(layoutDiff(before, snap(cta(140), settings))).toMatchObject(expected)
    expect(layoutDiff(before, snap(settings, cta(140)))).toMatchObject(expected)
    expect(layoutDiff(snap(cta(120), settings), snap(cta(140), settings))).toEqual([])
    expect(layoutDiff(before, snap(cta(140), { ...settings, parent: 'footer' }))).toEqual([])
  })

  it('flags large movement and disappearance of non-target key containers', () => {
    const before = snap(box('.main', { x: 10, y: 20, width: 500, height: 300 }, { key: true }),
      box('.aside', { x: 550, y: 20, width: 200, height: 100 }, { key: true }))
    const after = snap(box('.main', { x: 10, y: 60, width: 500, height: 300 }, { key: true }))
    expect(layoutDiff(before, after).map((i) => i.type)).toEqual(['shift', 'disappeared'])
  })

  it('groups inherited shifts but retains an independently displaced child', () => {
    const fixture = (parent: number, child: number) => snap(
      box('#plan', { x: 0, y: parent, width: 200, height: 400 }, { key: true }),
      box('#title', { x: 12, y: child, width: 150, height: 40 }, { key: true, parent: '#plan' }),
    )
    expect(layoutDiff(fixture(0, 12), fixture(40, 52)).map((i) => i.selector)).toEqual(['#plan'])
    expect(layoutDiff(fixture(0, 12), fixture(40, 88)).map((i) => i.selector)).toEqual(['#plan', '#title'])
  })

  it('filters target containers and accounts for scroll when comparing positions', () => {
    const before = snap(box('.main', { x: 10, y: 20, width: 500, height: 300 }, { key: true, target: true }))
    expect(layoutDiff(before, snap())).toEqual([])
    const scrolled = { viewport: { ...viewport, scrollY: 40 }, layoutBoxes: [box('.main', { x: 10, y: -20, width: 500, height: 300 }, { key: true })] }
    const original = snap(box('.main', { x: 10, y: 20, width: 500, height: 300 }, { key: true }))
    expect(layoutDiff(original, scrolled)).toEqual([])
  })
})
