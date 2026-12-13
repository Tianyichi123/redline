import {
  AcknowledgeInputSchema, AcknowledgeOutputSchema, CaptureInputSchema, CaptureOutputSchema,
  CreateFreezeZoneInputSchema, ListFreezeZonesOutputSchema, ListSnapshotsInputSchema,
  ListSnapshotsOutputSchema, PendingOutputSchema, RestoreFreezeZoneInputSchema,
  RollbackInputSchema, type AcknowledgeInput, type CaptureInput, type CreateFreezeZoneInput,
} from '@redline/protocol'
import { annotationStore } from '../annotations/store.js'
import { appendShieldGuardrail, ShieldEngine } from '../shield/index.js'
import { ShadowGit, findFrame } from './shadow-git.js'
import type { VisualHub } from './visual.js'
import { watchSources } from './watch.js'

export class Studio {
  readonly annotations: ReturnType<typeof annotationStore>
  readonly machine: ShadowGit
  readonly shields: ShieldEngine
  private watcher?: Awaited<ReturnType<typeof watchSources>>
  private restoring = 0

  constructor(readonly root: string, readonly hub?: VisualHub) {
    this.annotations = annotationStore(root)
    this.machine = new ShadowGit(root, async () => {
      if (!hub?.available) return null
      const pending = await this.annotations.list('pending')
      const zones = await this.shields.listZones()
      const selectors = new Set([
        ...pending.flatMap((item) => item.targets.map((t) => t.selector)),
        ...zones.map((zone) => zone.selector),
      ])
      return hub.request([...selectors].slice(0, 64))
    })
    this.shields = new ShieldEngine(root, this.machine)
  }

  async watch(hasVisualPeer?: () => Promise<boolean>) {
    this.watcher = await watchSources(this.root, async () => {
      // A second, headless proxy must not win the lock and mask a browser capture.
      if (!this.hub?.available && await hasVisualPeer?.()) return
      const frame = await this.machine.captureChanges()
      if (!frame) return
      this.hub?.notify({ type: 'snapshot:created', id: frame.id, visualCaptured: frame.visualCaptured })
      const violations = await this.shields.inspectFrame(frame)
      if (violations.length) {
        this.hub?.notify({ type: 'shield:violation', snapshotId: frame.id, violations })
      }
    })
  }

  async close() {
    this.hub?.close()
    await this.watcher?.close()
  }

  async pending() {
    const activeZones = await this.shields.listZones()
    const annotations = []
    for (const item of await this.annotations.list('pending')) {
      const { base64, path } = await this.annotations.crop(item)
      const noteText = item.strokes.filter((s) => s.type === 'note').map((s) => s.text).join('\n')
      const scrubNote = item.kind === 'style_scrub' && item.style_scrub
        ? `Style scrub (${item.style_scrub.style_system}): ` + item.style_scrub.changes.map((c) => `${c.property} ${c.before} -> ${c.after}`).join(', ')
        : ''
      annotations.push({
        annotation_id: item.id, priority: item.priority,
        ...(item.kind ? { kind: item.kind } : {}),
        ...(item.style_scrub ? { style_scrub: item.style_scrub } : {}),
        user_note: noteText || scrubNote,
        annotated_crop_image_path: path, annotated_crop_image_base64: base64,
        arrow_vector: item.strokes.find((s) => s.type === 'arrow')?.arrow_vector ?? null,
        target_elements: item.targets,
        instruction_guardrail: appendShieldGuardrail(item.instruction_guardrail, activeZones),
      })
    }
    return PendingOutputSchema.parse(activeZones.length
      ? { annotations, active_freeze_zones: activeZones }
      : { annotations })
  }

  async acknowledge(input: AcknowledgeInput) {
    const args = AcknowledgeInputSchema.parse(input)
    if (args.snapshot_id) findFrame(await this.machine.timeline(), args.snapshot_id)
    const { changed } = await this.annotations.resolve(args)
    if (changed) {
      const payload = { id: args.annotation_id, summary: args.summary, snapshotId: args.snapshot_id }
      this.hub?.notify({ type: 'annotation:resolved', payload })
      this.hub?.notify({ type: 'annotation:acknowledged', payload })
    }
    return AcknowledgeOutputSchema.parse({ ...args, status: 'resolved' })
  }

  async capture(input: CaptureInput) {
    const frame = await this.machine.createSnapshot(CaptureInputSchema.parse(input))
    this.hub?.notify({ type: 'snapshot:created', id: frame.id, visualCaptured: frame.visualCaptured })
    const issues = frame.parentId && frame.visualCaptured
      ? (await this.machine.diff(frame.parentId, frame.id)).issues : []
    const violations = await this.shields.inspectFrame(frame)
    if (violations.length) {
      this.hub?.notify({ type: 'shield:violation', snapshotId: frame.id, violations })
    }
    return CaptureOutputSchema.parse({
      snapshot_id: frame.id, visual_captured: frame.visualCaptured,
      layout_regressions: { count: issues.length, issues },
      ...(violations.length ? { freeze_violations: violations } : {}),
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

  async listFreezeZones() {
    return ListFreezeZonesOutputSchema.parse({ zones: await this.shields.listZones() })
  }

  async createFreezeZone(input: CreateFreezeZoneInput) {
    const zone = await this.shields.createZone(CreateFreezeZoneInputSchema.parse(input))
    const zones = await this.shields.listZones()
    this.hub?.notify({ type: 'shield:changed', count: zones.length })
    return zone
  }

  async removeFreezeZone(id: string) {
    const removed = await this.shields.removeZone(id)
    const zones = await this.shields.listZones()
    this.hub?.notify({ type: 'shield:changed', count: zones.length })
    return removed
  }

  async acceptFreezeZone(id: string) {
    const updated = await this.shields.acceptBaseline(id)
    const zones = await this.shields.listZones()
    this.hub?.notify({ type: 'shield:changed', count: zones.length })
    return updated
  }

  async restoreFreezeZoneFiles(input: { zone_id: string }) {
    const { zone_id } = RestoreFreezeZoneInputSchema.parse(input)
    this.restoring++
    this.watcher?.pause(true)
    try {
      const result = await this.shields.restoreZoneFiles(zone_id)
      this.hub?.notify({
        type: 'snapshot:restored',
        id: result.baseline_snapshot_id,
        backupId: result.backup_snapshot_id,
      })
      return result
    } finally {
      this.restoring--
      if (!this.restoring) this.watcher?.pause(false)
    }
  }
}
