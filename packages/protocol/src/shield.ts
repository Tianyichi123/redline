import * as z from 'zod/mini'
import {
  DomFingerprintSchema, FreezeViolationDeltaSchema, FreezeViolationReasonSchema,
  FreezeViolationSchema, FreezeZoneIdSchema, RectSchema,
} from './wire.js'
import { LayoutBoxSchema, SnapshotIdSchema } from './timemachine.js'

const nonblank = (max: number) => z.string().check(z.minLength(1), z.maxLength(max), z.regex(/\S/))
const limited = (max: number, min = 1) => z.string().check(z.minLength(min), z.maxLength(max))
const timestamp = z.iso.datetime({ offset: true })
const hash = z.string().check(z.regex(/^[a-f0-9]{16,64}$/))

export { FreezeZoneIdSchema, FreezeViolationReasonSchema, FreezeViolationDeltaSchema, FreezeViolationSchema }

export const FreezeZoneSchema = z.strictObject({
  id: FreezeZoneIdSchema,
  label: nonblank(160),
  selector: limited(4096),
  boundingBox: RectSchema,
  lockedSourceFiles: z.array(limited(4096)).check(z.maxLength(128)),
  baselineSnapshotId: SnapshotIdSchema,
  baselineLayoutBox: z.nullable(LayoutBoxSchema),
  baselineRegionHash: z.nullable(hash),
  createdAt: timestamp,
})
export type FreezeZone = z.infer<typeof FreezeZoneSchema>

export const ShieldStoreSchema = z.strictObject({
  version: z.literal(1),
  zones: z.array(FreezeZoneSchema),
})
export type ShieldStore = z.infer<typeof ShieldStoreSchema>

export const CreateFreezeZoneInputSchema = z.strictObject({
  label: nonblank(160),
  selector: limited(4096),
  boundingBox: RectSchema,
  targets: z.optional(z.array(DomFingerprintSchema).check(z.maxLength(64))),
  lockedSourceFiles: z.optional(z.array(limited(4096)).check(z.maxLength(128))),
  baselineLayoutBox: z.optional(z.nullable(LayoutBoxSchema)),
  baselineRegionHash: z.optional(z.nullable(hash)),
})
export type CreateFreezeZoneInput = z.infer<typeof CreateFreezeZoneInputSchema>

export const ListFreezeZonesInputSchema = z.strictObject({})
export const ListFreezeZonesOutputSchema = z.strictObject({
  zones: z.array(FreezeZoneSchema),
})
export type ListFreezeZonesOutput = z.infer<typeof ListFreezeZonesOutputSchema>

export const RestoreFreezeZoneInputSchema = z.strictObject({
  zone_id: FreezeZoneIdSchema,
})
export type RestoreFreezeZoneInput = z.infer<typeof RestoreFreezeZoneInputSchema>

export const RestoreFreezeZoneOutputSchema = z.strictObject({
  zone_id: FreezeZoneIdSchema,
  restored_files: z.array(limited(4096)),
  backup_snapshot_id: SnapshotIdSchema,
  baseline_snapshot_id: SnapshotIdSchema,
})
export type RestoreFreezeZoneOutput = z.infer<typeof RestoreFreezeZoneOutputSchema>
