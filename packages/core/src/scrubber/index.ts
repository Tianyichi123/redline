import {
  StyleScrubPayloadSchema,
  type DomFingerprint, type StyleScrubPayload,
} from '@redline/protocol'
import { detectStyleSystem } from './detect.js'
import { enrichTailwindHints, toTailwindHint } from './tailwind.js'

export { detectStyleSystem, enrichTailwindHints, toTailwindHint }

function formatLocation(target?: DomFingerprint): { location: string | null, confidence: StyleScrubPayload['source_confidence'], file?: string | undefined, line?: number | undefined } {
  const src = target?.source
  if (!src) return { location: null, confidence: 'unknown' }
  const suffix = src.lineNumber ? ':' + src.lineNumber + (src.columnNumber !== undefined ? ':' + src.columnNumber : '') : ''
  return {
    location: src.fileName + suffix,
    confidence: src.source_confidence,
    file: src.fileName,
    line: src.lineNumber,
  }
}

function parseLocation(loc: string | null): { file?: string | undefined, line?: number | undefined } {
  if (!loc) return {}
  const match = loc.match(/^(.+?)(?::(\d+)(?::\d+)?)?$/)
  if (!match) return {}
  return { file: match[1], line: match[2] ? Number(match[2]) : undefined }
}

/** Resolve source file metadata, sniff style system, and attach Tailwind hints when applicable. */
export async function enrichStyleScrub(
  root: string,
  scrub: StyleScrubPayload,
  targets: readonly DomFingerprint[],
): Promise<StyleScrubPayload> {
  const primary = targets[0]
  const resolved = formatLocation(primary)
  const source_location = scrub.source_location ?? resolved.location
  const source_confidence = scrub.source_confidence !== 'unknown' ? scrub.source_confidence : resolved.confidence
  const parsed = parseLocation(source_location)
  const style_system = scrub.style_system !== 'unknown'
    ? scrub.style_system
    : await detectStyleSystem(root, primary, resolved.file ?? parsed.file, resolved.line ?? parsed.line)
  const changes = style_system === 'tailwind' ? enrichTailwindHints(scrub.changes) : scrub.changes

  return StyleScrubPayloadSchema.parse({
    ...scrub,
    source_location,
    source_confidence,
    style_system,
    changes,
  })
}

/** Compact, low-token MCP guardrail tailored for direct style_scrub submissions. */
export function styleScrubGuardrail(scrub: StyleScrubPayload): string {
  const lines = [
    `[STYLE SCRUB · 精确样式微调] 目标 ${scrub.selector}` +
      (scrub.source_location ? ` (${scrub.source_location}, ${scrub.source_confidence})` : '') +
      `，样式体系: ${scrub.style_system}。`,
    '严格仅按以下 changes 列表修改对应样式定义，不要增删无关 DOM/JSX 结构或修改其他样式：',
    ...scrub.changes.map((c) =>
      `- ${c.property}: ${c.before || '(unset)'} -> ${c.after}` + (c.tailwindHint ? ` [Tailwind: ${c.tailwindHint}]` : ''),
    ),
    '修改完成后立即调用 capture_visual_snapshot 拍帧并调用 acknowledge_annotation 确认批注（页面将自动清除临时内联预览）。',
  ]
  return lines.join('\n')
}
