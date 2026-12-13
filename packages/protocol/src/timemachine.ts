import * as z from 'zod/mini'
import { FreezeViolationSchema, MAX_DATA_URL, RectSchema, ViewportSchema } from './wire.js'

const string = (length: number, min = 1) => z.string().check(z.minLength(min), z.maxLength(length))
const selector = string(4096)
const page = z.url({ protocol: /^https?$/ }).check(z.maxLength(8192))
const scale = z.number().check(z.positive(), z.maximum(16))
const mode = z.enum(['dom', 'fallback'])

export const LayoutBoxSchema = z.strictObject({
  selector, parent: z.nullable(selector), rect: RectSchema,
  key: z.boolean(), target: z.optional(z.boolean()), fixed: z.optional(z.boolean()),
})
export type LayoutBox = z.infer<typeof LayoutBoxSchema>
const boxes = z.array(LayoutBoxSchema).check(z.maxLength(400))
export const LayoutIssueSchema = z.strictObject({
  type: z.enum(['overflow', 'overlap', 'shift', 'disappeared']),
  selector, relatedSelector: z.optional(selector), rect: RectSchema, message: string(8192),
})
export type LayoutIssue = z.infer<typeof LayoutIssueSchema>
export const DiffRequestSchema = z.strictObject({ from: z.uuidv4(), to: z.uuidv4() })
export const DiffResponseSchema = z.strictObject({ issues: z.array(LayoutIssueSchema) })

export const VisualInputSchema = z.strictObject({
  pageUrl: page, viewport: ViewportSchema, layoutBoxes: boxes, capture: mode, imageScale: scale,
  png: string(MAX_DATA_URL, 40).check(z.regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)),
}).check(z.refine((v) => v.imageScale <= v.viewport.dpr))
export type VisualInput = z.infer<typeof VisualInputSchema>
export const VisualReplySchema = z.strictObject({
  requestId: z.uuidv4(), visual: z.nullable(VisualInputSchema),
})
export const VisualReceiptSchema = z.strictObject({ accepted: z.boolean() })
export const SnapshotIdSchema = z.uuidv4()
export const SnapshotFrameSchema = z.strictObject({
  id: SnapshotIdSchema, parentId: z.nullable(SnapshotIdSchema),
  timestamp: z.iso.datetime({ offset: true }),
  treeHash: z.string().check(z.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),
  label: string(160), promptSummary: string(2000, 0), backend: z.enum(['git', 'blobs']),
  viewport: z.nullable(ViewportSchema), pageUrl: z.nullable(page), layoutBoxes: boxes,
  screenshotPath: z.nullable(string(100)), visualCaptured: z.boolean(),
  capture: z.nullable(mode), imageScale: z.nullable(scale),
  freezeViolations: z.optional(z.array(FreezeViolationSchema)),
}).check(z.refine((frame) => frame.visualCaptured
  ? !!frame.viewport && !!frame.capture && !!frame.imageScale && !!frame.pageUrl
    && frame.screenshotPath === 'screenshots/' + frame.id + '.png'
  : !frame.viewport && !frame.screenshotPath && !frame.layoutBoxes.length && !frame.capture
    && !frame.pageUrl && !frame.imageScale))
export type SnapshotFrame = z.infer<typeof SnapshotFrameSchema>
export const TimelineSchema = z.strictObject({
  version: z.literal(1), currentId: z.nullable(SnapshotIdSchema), frames: z.array(SnapshotFrameSchema),
}).check(z.refine((timeline) => {
  const seen = new Set<string>()
  for (const frame of timeline.frames) {
    if (seen.has(frame.id) || (frame.parentId && !seen.has(frame.parentId))) return false
    seen.add(frame.id)
  }
  return timeline.currentId ? seen.has(timeline.currentId) : !seen.size
}))
export type Timeline = z.infer<typeof TimelineSchema>
