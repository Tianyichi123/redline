import {
  FreezeViolationSchema, type FreezeViolation, type FreezeZone, type LayoutBox, type SnapshotFrame,
} from '@redline/protocol'
import { regionDistance, regionHash } from './hash.js'

const SHIFT_THRESHOLD_PX = 6
const VISUAL_DISTANCE_THRESHOLD = 4

function findBox(boxes: LayoutBox[], zone: FreezeZone): LayoutBox | undefined {
  return boxes.find((box) => box.selector === zone.selector)
    ?? (zone.baselineLayoutBox ? boxes.find((box) => box.selector === zone.baselineLayoutBox!.selector) : undefined)
}

export function detectFreezeViolations(
  zones: readonly FreezeZone[],
  frame: SnapshotFrame,
  baselineFrames: ReadonlyMap<string, SnapshotFrame>,
  screenshotPng: Buffer | null,
): FreezeViolation[] {
  if (!zones.length || !frame.visualCaptured || !frame.viewport) return []
  const violations: FreezeViolation[] = []
  const scale = frame.imageScale ?? frame.viewport.dpr
  for (const zone of zones) {
    const baseFrame = baselineFrames.get(zone.baselineSnapshotId)
    if (baseFrame?.pageUrl && frame.pageUrl && baseFrame.pageUrl !== frame.pageUrl) continue
    const live = findBox(frame.layoutBoxes, zone)
    if (zone.baselineLayoutBox && !live) {
      violations.push(FreezeViolationSchema.parse({
        zoneId: zone.id,
        label: zone.label,
        reason: 'element_missing',
        deltaMetrics: {},
        affectedFiles: zone.lockedSourceFiles,
      }))
      continue
    }
    if (zone.baselineLayoutBox && live) {
      const startScrollX = baseFrame?.viewport?.scrollX ?? 0
      const startScrollY = baseFrame?.viewport?.scrollY ?? 0
      const scrollCompX = live.fixed || zone.baselineLayoutBox.fixed ? 0 : startScrollX - frame.viewport.scrollX
      const scrollCompY = live.fixed || zone.baselineLayoutBox.fixed ? 0 : startScrollY - frame.viewport.scrollY
      const dx = Math.round(live.rect.x - (zone.baselineLayoutBox.rect.x + scrollCompX))
      const dy = Math.round(live.rect.y - (zone.baselineLayoutBox.rect.y + scrollCompY))
      const dw = Math.round(live.rect.width - zone.baselineLayoutBox.rect.width)
      const dh = Math.round(live.rect.height - zone.baselineLayoutBox.rect.height)
      if (Math.hypot(dx, dy) >= SHIFT_THRESHOLD_PX || Math.abs(dw) >= SHIFT_THRESHOLD_PX || Math.abs(dh) >= SHIFT_THRESHOLD_PX) {
        violations.push(FreezeViolationSchema.parse({
          zoneId: zone.id,
          label: zone.label,
          reason: 'layout_shift',
          deltaMetrics: { dx, dy, dw, dh },
          affectedFiles: zone.lockedSourceFiles,
        }))
        continue
      }
    }
    if (zone.baselineRegionHash && screenshotPng) {
      const rect = live?.rect ?? zone.boundingBox
      const currentHash = regionHash(screenshotPng, rect, scale)
      if (currentHash) {
        const distance = regionDistance(zone.baselineRegionHash, currentHash)
        if (distance >= VISUAL_DISTANCE_THRESHOLD) {
          violations.push(FreezeViolationSchema.parse({
            zoneId: zone.id,
            label: zone.label,
            reason: 'visual_changed',
            deltaMetrics: {
              hashDistance: distance,
              previousHash: zone.baselineRegionHash,
              currentHash,
            },
            affectedFiles: zone.lockedSourceFiles,
          }))
        }
      }
    }
  }
  return violations
}
