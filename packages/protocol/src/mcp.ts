import * as z from 'zod/mini'
import { ArrowVectorSchema, DomFingerprintSchema, FreezeViolationSchema, MAX_DATA_URL, PrioritySchema } from './wire.js'
import { LayoutIssueSchema, SnapshotIdSchema } from './timemachine.js'
import { FreezeZoneSchema } from './shield.js'
import { AnnotationKindSchema, StyleScrubPayloadSchema } from './scrubber.js'

const nonblank = (max: number) => z.string().check(z.minLength(1), z.maxLength(max), z.regex(/\S/))
export const AnnotationIdSchema = z.uuidv4()
const timestamp = z.iso.datetime({ offset: true })

// Only local plugin transports can launch a loopback preview. No workspace or
// shell command can be supplied by a tool caller.
export const OpenPreviewInputSchema = z.strictObject({
  open_browser: z.optional(z.boolean()),
  target: z.optional(z.string().check(z.regex(/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?\/?$/))),
})
export type OpenPreviewInput = z.infer<typeof OpenPreviewInputSchema>
export const OpenPreviewOutputSchema = z.strictObject({
  preview_url: z.url(), project: nonblank(8192), target: z.nullable(z.url()),
  reused: z.boolean(), frontend_ready: z.boolean(), instructions: nonblank(1024),
})
export type OpenPreviewOutput = z.infer<typeof OpenPreviewOutputSchema>
export const PendingInputSchema = z.strictObject({})
export const PendingOutputSchema = z.strictObject({
  annotations: z.array(z.strictObject({
    annotation_id: AnnotationIdSchema, user_note: z.string(), priority: z.optional(PrioritySchema),
    kind: z.optional(AnnotationKindSchema),
    style_scrub: z.optional(StyleScrubPayloadSchema),
    annotated_crop_image_path: nonblank(8192),
    annotated_crop_image_base64: z.string().check(z.maxLength(MAX_DATA_URL), z.regex(/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)),
    arrow_vector: z.nullable(ArrowVectorSchema), target_elements: z.array(DomFingerprintSchema),
    instruction_guardrail: nonblank(8192),
  })),
  active_freeze_zones: z.optional(z.array(FreezeZoneSchema)),
})
// A review card only needs the first source hint. The user can request the
// full record through redline://annotation/{id} without persisting each PNG.
export const ReviewQueueSchema = z.strictObject({ annotations: z.array(z.strictObject({
  annotation_id: AnnotationIdSchema, user_note: z.string(), priority: z.optional(PrioritySchema),
  target_elements: z.array(DomFingerprintSchema).check(z.maxLength(1)),
})) })
export const AcknowledgeInputSchema = z.strictObject({
  annotation_id: AnnotationIdSchema, summary: nonblank(2000), snapshot_id: z.optional(SnapshotIdSchema),
})
export type AcknowledgeInput = z.infer<typeof AcknowledgeInputSchema>
export const AcknowledgeOutputSchema = z.strictObject({
  annotation_id: AnnotationIdSchema, status: z.literal('resolved'),
  summary: nonblank(2000), snapshot_id: z.optional(SnapshotIdSchema),
})
export const CaptureInputSchema = z.strictObject({
  label: nonblank(160), prompt_summary: z.optional(z.string().check(z.maxLength(2000))),
})
export type CaptureInput = z.infer<typeof CaptureInputSchema>
export const CaptureOutputSchema = z.strictObject({
  snapshot_id: SnapshotIdSchema, visual_captured: z.boolean(),
  layout_regressions: z.strictObject({
    count: z.int().check(z.nonnegative()), issues: z.array(LayoutIssueSchema),
  }),
  freeze_violations: z.optional(z.array(FreezeViolationSchema)),
})
export const ListSnapshotsInputSchema = z.strictObject({
  limit: z.optional(z.int().check(z.positive(), z.maximum(1000))),
})
export const ListSnapshotsOutputSchema = z.strictObject({ snapshots: z.array(z.strictObject({
  snapshot_id: SnapshotIdSchema, parent_id: z.nullable(SnapshotIdSchema),
  timestamp, label: nonblank(160), prompt_summary: z.string(), visual_captured: z.boolean(), current: z.boolean(),
})) })
export const RollbackInputSchema = z.strictObject({ snapshot_id: SnapshotIdSchema })
export const RollbackOutputSchema = z.strictObject({
  restored_snapshot_id: SnapshotIdSchema, backup_snapshot_id: SnapshotIdSchema,
  changed_files_count: z.int().check(z.nonnegative()),
})
export type RollbackResult = z.infer<typeof RollbackOutputSchema>
export const LocalSessionSchema = z.strictObject({ port: z.int().check(z.positive(), z.maximum(65535)), id: z.uuidv4() })
export const SessionStatusSchema = z.strictObject({ id: z.uuidv4(), visual: z.boolean() })
