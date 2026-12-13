import type { Timeline } from '@redline/protocol'

/** Compare the requested frame only with an ancestor from the same view.
 * TimelineSchema guarantees that parents precede children, even after a restore. */
export function comparisonPair(timeline: Timeline, id?: string): [string, string] | undefined {
  const { frames, currentId } = timeline
  const index = frames.findIndex(frame => frame.id === (id ?? currentId))
  const target = frames[index]
  if (!target?.visualCaptured || !target.viewport || !target.pageUrl) return

  const view = target.viewport
  let parent = target.parentId
  for (let i = index - 1; i >= 0 && parent; i--) {
    const candidate = frames[i]!
    if (candidate.id !== parent) continue
    const prior = candidate.viewport
    if (candidate.visualCaptured && prior && candidate.pageUrl === target.pageUrl
      && prior.width === view.width && prior.height === view.height && prior.dpr === view.dpr
      && prior.scrollX === view.scrollX && prior.scrollY === view.scrollY) {
      return [candidate.id, target.id]
    }
    parent = candidate.parentId
  }
}
