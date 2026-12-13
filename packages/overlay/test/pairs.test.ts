import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { TimelineSchema, type SnapshotFrame } from '@redline/protocol'
import { comparisonPair } from '../src/timemachine/pairs.js'

const viewport = { width: 960, height: 600, scrollX: 0, scrollY: 12.5, dpr: 2 }
const pageUrl = 'https://example.test/demo?lang=zh#pricing'
function frame(parent?: SnapshotFrame, changes?: Partial<SnapshotFrame>): SnapshotFrame {
  const id = randomUUID()
  return {
    id, parentId: parent?.id ?? null, label: '修改后', promptSummary: '', backend: 'git',
    timestamp: '2026-01-01T00:00:00Z', treeHash: 'a'.repeat(40), layoutBoxes: [],
    visualCaptured: true, pageUrl, viewport, capture: 'dom', imageScale: 2,
    screenshotPath: 'screenshots/' + id + '.png', ...changes,
  }
}

function timeline(frames: SnapshotFrame[], current = frames.at(-1)) {
  return TimelineSchema.parse({ version: 1, currentId: current?.id ?? null, frames })
}

describe('one-click snapshot comparison', () => {
  const root = frame()
  const before = frame(root)
  const codeOnly = frame(before, {
    visualCaptured: false, pageUrl: null, viewport: null, capture: null, imageScale: null, screenshotPath: null,
  })
  const after = frame(codeOnly, { capture: 'fallback', imageScale: 1 })

  it('skips code-only ancestors and compares the closest compatible pair in A → B order', () => {
    const history = timeline([root, before, codeOnly, after])
    expect(comparisonPair(history)).toEqual([before.id, after.id])
  })

  it('starts at the restored head or an explicit linked frame, never the most recent sibling', () => {
    const backup = frame(before)
    const fork = frame(root)
    const history = timeline([root, before, backup, fork], before)
    expect(comparisonPair(history)).toEqual([root.id, before.id])
    expect(comparisonPair(history, fork.id)).toEqual([root.id, fork.id])
    expect(comparisonPair(history, backup.id)).toEqual([before.id, backup.id])
  })

  it.each([
    { pageUrl: pageUrl.replace('demo', 'other') },
    { pageUrl: pageUrl.replace('zh', 'en') },
    { pageUrl: pageUrl.replace('#pricing', '#support') },
    { viewport: { ...viewport, width: 961 } },
    { viewport: { ...viewport, height: 601 } },
    { viewport: { ...viewport, dpr: 3 } },
    { viewport: { ...viewport, scrollX: 1 } },
    { viewport: { ...viewport, scrollY: 12 } },
  ])('skips an ancestor with different page or viewport %o', (changes) => {
    const other = frame(before, changes)
    const target = frame(other)
    const history = timeline([root, before, other, target])
    expect(comparisonPair(history, other.id)).toBeUndefined()
    expect(comparisonPair(history)).toEqual([before.id, target.id])
  })

  it('does not quietly substitute a different target for an empty, missing, initial or code-only frame', () => {
    const history = timeline([root, before, codeOnly, after])
    expect(comparisonPair(timeline([]))).toBeUndefined()
    expect(comparisonPair(history, randomUUID())).toBeUndefined()
    expect(comparisonPair(history, root.id)).toBeUndefined()
    expect(comparisonPair(history, codeOnly.id)).toBeUndefined()
    expect(comparisonPair(timeline([root, before, codeOnly]))).toBeUndefined()
  })
})
