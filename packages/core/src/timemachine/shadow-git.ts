import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  CaptureInputSchema, DiffRequestSchema, DiffResponseSchema, RollbackOutputSchema, SnapshotFrameSchema,
  SnapshotIdSchema, TimelineSchema, VisualInputSchema, type CaptureInput, type FreezeViolation,
  type SnapshotFrame, type Timeline, type VisualInput,
} from '@redline/protocol'
import { excludeLocalData } from '../annotations/git.js'
import { exclusive } from '../annotations/lock.js'
import { readPng } from '../annotations/png.js'
import { restoreCodeTree, restoreSelectedFiles, saveCodeTree, type CodeTree } from './code-tree.js'
import { directory, inspect, readRegular, replaceFile, writeOnce } from './files.js'
import { layoutDiff } from './layout-diff.js'

export class UnknownSnapshot extends Error {
  constructor() { super('Unknown snapshot') }
}
export function findFrame(timeline: Timeline, id: string) {
  const frame = timeline.frames.find((item) => item.id === id)
  if (!frame) throw new UnknownSnapshot()
  return frame
}

export class ShadowGit {
  readonly root: string
  private readonly base: string
  private readonly manifest: string
  constructor(root: string, private readonly visual?: () => Promise<VisualInput | null>) {
    this.root = resolve(root)
    this.base = join(this.root, '.redline')
    this.manifest = join(this.base, 'manifest.json')
  }

  async timeline(): Promise<Timeline> {
    const dir = await inspect(this.base)
    const empty: Timeline = { version: 1, currentId: null, frames: [] }
    if (!dir) return empty
    if (!dir.isDirectory()) throw new Error('Unsafe Redline directory')
    if (!await inspect(this.manifest)) return empty
    return TimelineSchema.parse(JSON.parse((await readRegular(this.manifest)).toString()))
  }

  private async transaction<T>(work: (timeline: Timeline) => Promise<T>) {
    await excludeLocalData(this.root)
    await directory(this.base)
    return exclusive(join(this.base, 'timeline.lock'), async () => work(await this.timeline()), 90_000)
  }

  private async persist(timeline: Timeline) {
    await replaceFile(this.manifest, JSON.stringify(TimelineSchema.parse(timeline)) + '\n')
  }

  private async append(timeline: Timeline, input: CaptureInput, saved?: CodeTree) {
    const id = randomUUID()
    const tree = saved ?? await saveCodeTree(this.root)
    const visual = this.visual ? await this.visual() : null
    const pixels = visual && VisualInputSchema.parse(visual)
    const png = pixels && await readPng({ ...pixels, crop: pixels.viewport })
    if (pixels && !png) throw new Error('Invalid snapshot image')
    const frame = SnapshotFrameSchema.parse({
      id, ...tree, parentId: timeline.currentId, timestamp: new Date().toISOString(),
      label: input.label, promptSummary: input.prompt_summary ?? '',
      visualCaptured: !!png, viewport: pixels?.viewport ?? null, pageUrl: pixels?.pageUrl ?? null,
      capture: pixels?.capture ?? null, imageScale: pixels?.imageScale ?? null,
      screenshotPath: png ? 'screenshots/' + id + '.png' : null, layoutBoxes: pixels?.layoutBoxes ?? [],
    })
    if (png && frame.screenshotPath) {
      await directory(join(this.base, 'screenshots'))
      await writeOnce(join(this.base, frame.screenshotPath), png)
    }
    timeline.frames.push(frame)
    timeline.currentId = id
    try { await this.persist(timeline) }
    catch (error) {
      if (frame.screenshotPath) await rm(join(this.base, frame.screenshotPath), { force: true })
      throw error
    }
    return frame
  }

  async createSnapshot(input: CaptureInput | string): Promise<SnapshotFrame> {
    const args = CaptureInputSchema.parse(typeof input === 'string' ? { label: input } : input)
    return this.transaction((timeline) => this.append(timeline, args))
  }

  // File notifications may arrive after a restore or explicit capture.
  // Compare inside the same lock to coalesce these across proxy processes.
  async captureChanges() {
    return this.transaction(async (timeline) => {
      const tree = await saveCodeTree(this.root)
      const parent = timeline.frames.find((frame) => frame.id === timeline.currentId)
      if (parent?.treeHash === tree.treeHash && parent.backend === tree.backend) return null
      return this.append(timeline, { label: '自动拍帧' }, tree)
    })
  }

  async restoreSnapshot(snapshotId: string) {
    const id = SnapshotIdSchema.parse(snapshotId)
    return this.transaction(async (timeline) => {
      const target = findFrame(timeline, id)
      // No destructive operations are attempted until the backup is durable.
      // If staging or checkout fails it remains the recoverable tip.
      const backup = await this.append(timeline, { label: 'Auto-backup before restore' })
      const count = await restoreCodeTree(this.root, target, backup, async () => {
        timeline.currentId = target.id
        await this.persist(timeline)
      })
      return RollbackOutputSchema.parse({
        restored_snapshot_id: target.id, backup_snapshot_id: backup.id, changed_files_count: count,
      })
    })
  }

  async restoreZoneFiles(baselineSnapshotId: string, lockedFiles: readonly string[]) {
    const id = SnapshotIdSchema.parse(baselineSnapshotId)
    return this.transaction(async (timeline) => {
      const target = findFrame(timeline, id)
      const backup = await this.append(timeline, { label: 'Auto-backup before shield restore' })
      const restoredFiles = await restoreSelectedFiles(this.root, target, backup, lockedFiles, async () => {
        await this.persist(timeline)
      })
      return { restoredFiles, backupSnapshotId: backup.id }
    })
  }

  async recordViolations(snapshotId: string, violations: FreezeViolation[]) {
    const id = SnapshotIdSchema.parse(snapshotId)
    return this.transaction(async (timeline) => {
      const frame = findFrame(timeline, id)
      frame.freezeViolations = violations
      await this.persist(timeline)
      return frame
    })
  }

  async image(snapshotId: string) {
    const frame = findFrame(await this.timeline(), SnapshotIdSchema.parse(snapshotId))
    if (!frame.screenshotPath) throw new UnknownSnapshot()
    if (!(await inspect(join(this.base, 'screenshots')))?.isDirectory()) throw new Error('Unsafe screenshot directory')
    return readRegular(join(this.base, frame.screenshotPath))
  }

  async diff(from: string, to: string) {
    const ids = DiffRequestSchema.parse({ from, to })
    const timeline = await this.timeline()
    const a = findFrame(timeline, ids.from), b = findFrame(timeline, ids.to)
    return DiffResponseSchema.parse({ issues: a.visualCaptured && b.visualCaptured ? layoutDiff(a, b) : [] })
  }
}
