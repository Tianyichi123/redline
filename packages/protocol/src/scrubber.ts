import * as z from 'zod/mini'

const limited = (max: number, min = 0) => z.string().check(z.minLength(min), z.maxLength(max))

export const SCRUB_PROPERTIES = [
  'padding', 'margin', 'gap',
  'borderRadius', 'fontSize', 'lineHeight', 'opacity',
  'color', 'backgroundColor',
] as const
export type ScrubProperty = (typeof SCRUB_PROPERTIES)[number]

export const AnnotationKindSchema = z.enum(['red_pen', 'style_scrub'])
export type AnnotationKind = z.infer<typeof AnnotationKindSchema>

export const StyleSystemSchema = z.enum(['tailwind', 'css_modules', 'plain_css', 'inline_style', 'unknown'])
export type StyleSystem = z.infer<typeof StyleSystemSchema>

export const ScrubConfidenceSchema = z.enum([
  'exact_fiber', 'exact_vue', 'exact_attr', 'heuristic_search', 'unknown',
])
export type ScrubConfidence = z.infer<typeof ScrubConfidenceSchema>

export const StylePropertyChangeSchema = z.strictObject({
  property: limited(64, 1).check(z.regex(/^[a-zA-Z-]+$/)),
  before: limited(256),
  after: limited(256, 1),
  tailwindHint: z.optional(limited(256, 1)),
})
export type StylePropertyChange = z.infer<typeof StylePropertyChangeSchema>

export const StyleScrubPayloadSchema = z.strictObject({
  selector: limited(4096, 1),
  source_location: z.nullable(limited(4096, 1)),
  source_confidence: ScrubConfidenceSchema,
  style_system: StyleSystemSchema,
  changes: z.array(StylePropertyChangeSchema).check(z.minLength(1), z.maxLength(64)),
})
export type StyleScrubPayload = z.infer<typeof StyleScrubPayloadSchema>
