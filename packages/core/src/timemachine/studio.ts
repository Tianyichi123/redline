import {
  AcknowledgeInputSchema, AcknowledgeOutputSchema, CaptureInputSchema, CaptureOutputSchema, ListSnapshotsInputSchema,
  ListSnapshotsOutputSchema, PendingOutputSchema, RollbackInputSchema, type AcknowledgeInput, type CaptureInput,
} from '@redline/protocol'
import { annotationStore } from '../annotations/store.js'
import { ShadowGit, findFrame } from './shadow-git.js'
import type { VisualHub } from './visual.js'
import { watchSources } from './watch.js'

export class Studio {
  readonly annotations: ReturnType<typeof annotationStore>
  readonly machine: ShadowGit
  private watcher?: Awaited<ReturnType<typeof watchSources>>
  private restoring = 0

  constructor(readonly root: string, readonly hub?: VisualHub) {
    this.annotations = annotationStore(root)
    this.machine = new ShadowGit(root, async () => {
      if (!hub?.available) return null
      const pending = await this.annotations.list('pending')
      const selectors = new Set(pending.flatMap((item) => item.targets.map((t) => t.selector)))
      return hub.request([...selectors].slice(0, 64))
    })
  }

  async watch(hasVisualPeer?: () => Promise<boolean>) {
    this.watcher = await watchSources(this.root, async () => {
      // A second, headless proxy must not win the lock and mask a browser capture.
      if (!this.hub?.available && await hasVisualPeer?.()) return
      const frame = await this.machine.captureChanges()
      if (frame) this.hub?.notify({ type: 'snapshot:created', id: frame.id, visualCaptured: frame.visualCaptured })
    })
  }

  async close() {
    this.hub?.close()
    await this.watcher?.close()
  }

  async pending() {
    const annotations = []
    for (const item of await this.annotations.list('pending')) {
      const { base64, path } = await this.annotations.crop(item)
      annotations.push({
        annotation_id: item.id, priority: item.priority,
        user_note: item.strokes.filter((s) => s.type === 'note').map((s) => s.text).join('\n'),
        annotated_crop_image_path: path, annotated_crop_image_base64: base64,
        arrow_vector: item.strokes.find((s) => s.type === 'arrow')?.arrow_vector ?? null,
        target_elements: item.targets, instruction_guardrail: item.instruction_guardrail,
      })
    }
    return PendingOutputSchema.parse({ annotations })
  }

  async acknowledge(input: AcknowledgeInput) {
    const args = AcknowledgeInputSchema.parse(input)
    if (args.snapshot_id) findFrame(await this.machine.timeline(), args.snapshot_id)
    const { changed } = await this.annotations.resolve(args)
    if (changed) this.hub?.notify({ type: 'annotation:resolved', payload: {
      id: args.annotation_id, summary: args.summary, snapshotId: args.snapshot_id,
    } })
    return AcknowledgeOutputSchema.parse({ ...args, status: 'resolved' })
  }

  async capture(input: CaptureInput) {
    const frame = await this.machine.createSnapshot(CaptureInputSchema.parse(input))
    this.hub?.notify({ type: 'snapshot:created', id: frame.id, visualCaptured: frame.visualCaptured })
    const issues = frame.parentId && frame.visualCaptured
      ? (await this.machine.diff(frame.parentId, frame.id)).issues : []
    return CaptureOutputSchema.parse({
      snapshot_id: frame.id, visual_captured: frame.visualCaptured,
      layout_regressions: { count: issues.length, issues },
    })
  }

  async list(input: { limit?: number | undefined }) {
    const { limit } = ListSnapshotsInputSchema.parse(input)
    const { frames, currentId } = await this.machine.timeline()
    const snapshots = frames.reverse().slice(0, limit).map((frame) => ({
      snapshot_id: frame.id, parent_id: frame.parentId, label: frame.label, timestamp: frame.timestamp,
      prompt_summary: frame.promptSummary, visual_captured: frame.visualCaptured, current: frame.id === currentId,
    }))
    return ListSnapshotsOutputSchema.parse({ snapshots })
  }

  async rollback(input: { snapshot_id: string }) {
    const { snapshot_id } = RollbackInputSchema.parse(input)
    this.restoring++
    this.watcher?.pause(true)
    try {
      const result = await this.machine.restoreSnapshot(snapshot_id)
      this.hub?.notify({ type: 'snapshot:restored', id: snapshot_id, backupId: result.backup_snapshot_id })
      return result
    } finally {
      this.restoring--
      if (!this.restoring) this.watcher?.pause(false)
    }
  }
}
