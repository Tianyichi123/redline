import { randomUUID } from 'node:crypto'
import {
  CreateFreezeZoneInputSchema, FreezeZoneSchema, RestoreFreezeZoneOutputSchema,
  type CreateFreezeZoneInput, type FreezeViolation, type FreezeZone, type SnapshotFrame,
} from '@redline/protocol'
import { locateTargets } from '../locator/index.js'
import type { ShadowGit } from '../timemachine/shadow-git.js'
import { detectFreezeViolations } from './detector.js'
import { regionHash } from './hash.js'
import { normalizeLockedFiles, ShieldStore, UnknownFreezeZone } from './store.js'

export { UnknownFreezeZone, normalizeLockedFiles } from './store.js'
export { regionHash, regionDistance } from './hash.js'
export { detectFreezeViolations } from './detector.js'

export function appendShieldGuardrail(base: string, zones: readonly FreezeZone[]): string {
  if (!zones.length) return base
  const files = [...new Set(zones.flatMap((zone) => zone.lockedSourceFiles))].sort()
  const labels = zones.map((zone) => zone.label).join('、')
  const fileNote = files.length ? '严禁修改以下受绿盾保护的源码文件：' + files.join(', ') + '。' : ''
  const extra = `【视觉冻结保护区（${labels}）】${fileNote}请勿破坏锁定区域的布局与外观。`
  return (base + ' ' + extra).slice(0, 8192)
}

export class ShieldEngine {
  readonly store: ShieldStore

  constructor(readonly root: string, private readonly machine: ShadowGit) {
    this.store = new ShieldStore(root)
  }

  listZones(): Promise<FreezeZone[]> {
    return this.store.list()
  }

  async createZone(input: CreateFreezeZoneInput): Promise<FreezeZone> {
    const args = CreateFreezeZoneInputSchema.parse(input)
    const resolvedTargets = args.targets?.length ? await locateTargets(this.root, args.targets) : []
    const discovered = resolvedTargets
      .map((target) => target.source?.fileName)
      .filter((name): name is string => typeof name === 'string' && name.length > 0)
    const lockedSourceFiles = normalizeLockedFiles(this.root, [
      ...(args.lockedSourceFiles ?? []),
      ...discovered,
    ])
    const baseline = await this.machine.createSnapshot({
      label: '绿盾基线 · ' + args.label.slice(0, 120),
      prompt_summary: 'Visual Freeze Shield baseline for ' + args.selector,
    })
    const baselineLayoutBox = args.baselineLayoutBox
      ?? baseline.layoutBoxes.find((box) => box.selector === args.selector)
      ?? null
    let baselineRegionHash = args.baselineRegionHash ?? null
    if (!baselineRegionHash && baseline.visualCaptured) {
      const png = await this.machine.image(baseline.id).catch(() => null)
      if (png) {
        baselineRegionHash = regionHash(
          png,
          baselineLayoutBox?.rect ?? args.boundingBox,
          baseline.imageScale ?? baseline.viewport?.dpr ?? 1,
        )
      }
    }
    const zone = FreezeZoneSchema.parse({
      id: randomUUID(),
      label: args.label,
      selector: args.selector,
      boundingBox: baselineLayoutBox?.rect ?? args.boundingBox,
      lockedSourceFiles,
      baselineSnapshotId: baseline.id,
      baselineLayoutBox,
      baselineRegionHash,
      createdAt: new Date().toISOString(),
    })
    return this.store.add(zone)
  }

  removeZone(id: string): Promise<FreezeZone> {
    return this.store.remove(id)
  }

  async acceptBaseline(id: string): Promise<FreezeZone> {
    const zone = await this.store.get(id)
    const timeline = await this.machine.timeline()
    const current = timeline.currentId
      ? timeline.frames.find((frame) => frame.id === timeline.currentId)
      : undefined
    const baseline = current ?? await this.machine.createSnapshot({
      label: '绿盾更新基线 · ' + zone.label.slice(0, 110),
    })
    const baselineLayoutBox = baseline.layoutBoxes.find((box) => box.selector === zone.selector)
      ?? zone.baselineLayoutBox
    let baselineRegionHash = zone.baselineRegionHash
    if (baseline.visualCaptured) {
      const png = await this.machine.image(baseline.id).catch(() => null)
      if (png) {
        baselineRegionHash = regionHash(
          png,
          baselineLayoutBox?.rect ?? zone.boundingBox,
          baseline.imageScale ?? baseline.viewport?.dpr ?? 1,
        )
      }
    }
    return this.store.update(zone.id, {
      baselineSnapshotId: baseline.id,
      baselineLayoutBox,
      baselineRegionHash,
      boundingBox: baselineLayoutBox?.rect ?? zone.boundingBox,
    })
  }

  async inspectFrame(frame: SnapshotFrame): Promise<FreezeViolation[]> {
    const zones = await this.store.list()
    if (!zones.length || !frame.visualCaptured) return []
    const timeline = await this.machine.timeline()
    const byId = new Map(timeline.frames.map((item) => [item.id, item]))
    const png = await this.machine.image(frame.id).catch(() => null)
    const violations = detectFreezeViolations(zones, frame, byId, png)
    if (violations.length) await this.machine.recordViolations(frame.id, violations)
    return violations
  }

  async restoreZoneFiles(zoneId: string) {
    const zone = await this.store.get(zoneId)
    const safeFiles = normalizeLockedFiles(this.root, zone.lockedSourceFiles)
    const { restoredFiles, backupSnapshotId } = await this.machine.restoreZoneFiles(zone.baselineSnapshotId, safeFiles)
    return RestoreFreezeZoneOutputSchema.parse({
      zone_id: zone.id,
      restored_files: restoredFiles,
      backup_snapshot_id: backupSnapshotId,
      baseline_snapshot_id: zone.baselineSnapshotId,
    })
  }
}
