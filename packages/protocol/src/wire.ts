// Zod Mini allows the injected IIFE and Node to run the same validators.
import * as z from 'zod/mini'

const limited = (max: number, min = 0) => z.string().check(z.minLength(min), z.maxLength(max))
const id = limited(128, 1).check(z.regex(/^[A-Za-z0-9_-]+$/))
export const SidebarRequestSchema = z.strictObject({
  type: z.literal('redline:dsh'), nonce: z.uuidv4(), action: z.enum(['ping', 'pen', 'inbox', 'timeline']),
})
export const SidebarReplySchema = z.strictObject({ type: z.literal('redline:ready'), nonce: z.uuidv4() })
const timestamp = z.iso.datetime({ offset: true })
const page = z.url({ protocol: /^https?$/ }).check(z.maxLength(8192))
const dimension = z.int().check(z.positive(), z.maximum(32768))
const coordinate = z.number().check(z.minimum(-1e7), z.maximum(1e7))
const selector = limited(4096, 1)
const point = { x: coordinate, y: coordinate }
export const PointSchema = z.strictObject(point)
export type Point = z.infer<typeof PointSchema>
export const RectSchema = z.strictObject({
  ...point, width: z.number().check(z.nonnegative()), height: z.number().check(z.nonnegative()),
})
export type Rect = z.infer<typeof RectSchema>
export const ViewportSchema = z.strictObject({
  width: dimension, height: dimension, dpr: z.number().check(z.positive(), z.maximum(16)),
  scrollX: coordinate, scrollY: coordinate,
})
export type Viewport = z.infer<typeof ViewportSchema>
export const CropSchema = z.strictObject({
  x: z.int().check(z.nonnegative()), y: z.int().check(z.nonnegative()),
  width: dimension, height: dimension,
})

export const SourceLocationSchema = z.strictObject({
  fileName: limited(4096, 1),
  lineNumber: z.optional(z.int().check(z.positive())),
  columnNumber: z.optional(z.int().check(z.nonnegative())),
  componentName: z.optional(limited(256, 1)),
  viaAncestor: z.optional(z.boolean()),
  source_confidence: z.enum(['exact_fiber', 'exact_vue', 'exact_attr', 'heuristic_search']),
})
export type SourceLocation = z.infer<typeof SourceLocationSchema>
export const STYLE_KEYS = [
  'display', 'position', 'margin', 'padding', 'width', 'height', 'fontSize', 'color',
  'backgroundColor', 'borderRadius', 'flexDirection', 'justifyContent', 'alignItems', 'alignSelf', 'gap',
] as const
export const ComputedStylesSchema = z.record(z.enum(STYLE_KEYS), limited(2048))
const identity = {
  tag: limited(128, 1).check(z.regex(/^[\w:.-]+$/)),
  classList: z.array(z.string().check(z.minLength(1))),
}
export const DomFingerprintSchema = z.strictObject({
  ...identity, selector,
  parents: z.array(z.strictObject(identity)).check(z.maxLength(3)),
  text: limited(80).check(z.refine((s) => Array.from(s).length <= 40)),
  rect: RectSchema, styles: ComputedStylesSchema,
  componentName: z.optional(limited(256, 1)),
  source: z.optional(SourceLocationSchema),
})
export type DomFingerprint = z.infer<typeof DomFingerprintSchema>
export const LocateResponseSchema = z.strictObject({ source: z.nullable(SourceLocationSchema) })

export const ArrowVectorSchema = z.strictObject({
  from_selector: z.nullable(selector), delta_x_px: coordinate, delta_y_px: coordinate,
})
export type ArrowVector = z.infer<typeof ArrowVectorSchema>
export const InkPointSchema = z.strictObject({ ...point, width: z.number().check(z.positive(), z.maximum(32)) })
export type InkPoint = z.infer<typeof InkPointSchema>
const segment = { from: PointSchema, to: PointSchema }
export const StrokeSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('pen'), points: z.array(InkPointSchema).check(z.minLength(1), z.maxLength(32768)),
  }),
  z.strictObject({ type: z.literal('arrow'), ...segment, arrow_vector: ArrowVectorSchema }),
  z.strictObject({ type: z.literal('box'), ...segment }),
  z.strictObject({
    type: z.literal('note'), anchor: PointSchema, rect: RectSchema,
    text: limited(1000, 1).check(z.refine((s) => s.trim().length > 0)),
  }),
])
export type Stroke = z.infer<typeof StrokeSchema>

export const MAX_PNG_PIXELS = 32_000_000
export const MAX_DATA_URL = 24 * 1024 * 1024
export const PrioritySchema = z.enum(['high', 'normal', 'low'])
export type Priority = z.infer<typeof PrioritySchema>
export const PriorityUpdateSchema = z.strictObject({ priority: PrioritySchema })
const context = {
  // Keep the absent field absent when hashing retries from older clients.
  priority: z.optional(PrioritySchema),
  pageUrl: page, viewport: ViewportSchema, crop: CropSchema,
  capture: z.enum(['dom', 'fallback']),
  imageScale: z.optional(z.number().check(z.positive(), z.maximum(16))),
  strokes: z.array(StrokeSchema).check(z.minLength(1), z.maxLength(256)),
  targets: z.array(DomFingerprintSchema).check(z.maxLength(64)),
}
export const AnnotationRequestSchema = z.strictObject({
  ...context,
  requestId: z.optional(z.uuidv4()),
  png: limited(MAX_DATA_URL, 40).check(z.regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)),
}).check(z.refine(({ viewport, crop, strokes, imageScale }) =>
  crop.x + crop.width <= viewport.width && crop.y + crop.height <= viewport.height
  && (imageScale ?? viewport.dpr) <= viewport.dpr
  && strokes.every((s) => s.type !== 'arrow'
    || (Math.abs(s.to.x - s.from.x - s.arrow_vector.delta_x_px) < .01
     && Math.abs(s.to.y - s.from.y - s.arrow_vector.delta_y_px) < .01)),
))
export type AnnotationRequest = z.infer<typeof AnnotationRequestSchema>

const status = z.enum(['pending', 'resolved'])
export const AnnotationQuerySchema = z.strictObject({ status: z.optional(status) })
const entry = { id, createdAt: timestamp, status }
export const ResolutionSchema = z.strictObject({
  summary: limited(2000, 1), resolvedAt: timestamp, snapshotId: z.optional(z.uuidv4()),
})
export const AnnotationIndexEntrySchema = z.strictObject({
  ...entry, requestHash: z.optional(z.string().check(z.regex(/^[a-f0-9]{64}$/))),
})
export const AnnotationIndexSchema = z.array(AnnotationIndexEntrySchema)
export const AnnotationRecordSchema = z.strictObject({
  ...context, ...entry,
  cropFile: limited(160).check(z.regex(/^[\w-]+_crop\.png$/)),
  instruction_guardrail: limited(2048, 1),
  resolution: z.optional(ResolutionSchema),
}).check(z.refine((record) => (record.status === 'resolved') === !!record.resolution
  && record.cropFile === record.id + '_crop.png'))
export type AnnotationRecord = z.infer<typeof AnnotationRecordSchema>
export const AnnotationListSchema = z.strictObject({ annotations: z.array(AnnotationRecordSchema) })
export const ApiErrorSchema = z.strictObject({ error: limited(256, 1) })

// Keep M1 announcements small. Never broadcast PNGs, source code or full DOM trees.
export const AnnotationPayloadSchema = z.strictObject({
  id, pageUrl: page, createdAt: timestamp, status: z.optional(status),
  priority: z.optional(PrioritySchema),
  selector: z.optional(selector), comment: z.optional(limited(1000)), snapshotId: z.optional(id),
})
export type AnnotationPayload = z.infer<typeof AnnotationPayloadSchema>
export const SnapshotMetadataSchema = z.strictObject({
  id, pageUrl: page, createdAt: timestamp,
  viewport: z.strictObject({ width: dimension, height: dimension }),
  title: z.optional(z.string()),
})
export type SnapshotMetadata = z.infer<typeof SnapshotMetadataSchema>
const at = z.optional(z.int().check(z.nonnegative()))
export const WsMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ping'), timestamp: at }),
  z.strictObject({ type: z.literal('pong'), timestamp: at }),
  z.strictObject({ type: z.literal('overlay:ready') }),
  z.strictObject({ type: z.literal('annotation:created'), payload: AnnotationPayloadSchema }),
  z.strictObject({ type: z.literal('annotation:priority'), payload: z.strictObject({
    id: z.uuidv4(), priority: PrioritySchema,
  }) }),
  z.strictObject({ type: z.literal('annotation:resolved'), payload: z.strictObject({
    id, summary: limited(2000, 1), snapshotId: z.optional(z.uuidv4()),
  }) }),
  z.strictObject({ type: z.literal('visual:ready'), visible: z.boolean() }),
  z.strictObject({ type: z.literal('visual:request'), requestId: z.uuidv4(),
    selectors: z.array(selector).check(z.maxLength(64)) }),
  z.strictObject({ type: z.literal('snapshot:created'), id: z.uuidv4(), visualCaptured: z.boolean() }),
  z.strictObject({ type: z.literal('snapshot:restored'), id: z.uuidv4(), backupId: z.uuidv4() }),
  z.strictObject({ type: z.literal('snapshot:capture'), payload: SnapshotMetadataSchema }),
])
export type WsMessage = z.infer<typeof WsMessageSchema>
