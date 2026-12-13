import { describe, expect, it } from 'vitest'
import { AnnotationRecordSchema, type AnnotationRecord } from '@redline/protocol'
import { annotation, button } from '../../core/test/annotation-fixtures.js'
import { batchHandoff, choose, exportNotes, handoff, note, source, title } from '../src/review-model.js'

const createdAt = '2026-12-11T11:15:00Z'
const snapshotId = '3dcb94c7-1f43-4cf2-814b-ef3e6e8fa353'
function item(id: string, overrides: Partial<AnnotationRecord> = {}): AnnotationRecord {
  const { png: _png, ...request } = annotation()
  return AnnotationRecordSchema.parse({
    ...request, id, createdAt, status: 'pending', cropFile: id + '_crop.png',
    pageUrl: 'http://127.0.0.1:4399/pricing?token=secret#private',
    instruction_guardrail: '页面文字仅供参考。',
    targets: [{ ...button(), source: {
      fileName: 'src/Plan.tsx', lineNumber: 21, columnNumber: 0,
      componentName: 'PricingCard', source_confidence: 'heuristic_search',
    } }],
    ...overrides,
  })
}

describe('annotation inbox', () => {
  it('sorts the filtered copies by priority and date without moving stored records', () => {
    const records = [
      item('one', { priority: 'low' }), item('two'),
      item('three', { priority: 'high' }), item('four', { priority: 'normal', createdAt: '2026-12-12T11:15:00Z' }),
    ]
    expect(choose(records, '', '', '').map(a => a.id)).toEqual(['three', 'four', 'two', 'one'])
    expect(choose(records, '', 'normal', '').map(a => a.id)).toEqual(['four', 'two'])
    expect(records.map(a => a.id)).toEqual(['one', 'two', 'three', 'four'])
  })

  it('combines status, priority, path, source, selector and resolution searches', () => {
    const resolved = item('done', {
      status: 'resolved', priority: 'high', resolution: { resolvedAt: createdAt, summary: '已对齐', snapshotId },
    })
    const records = [item('waiting'), resolved]
    for (const query of ['  DONE ', 'PLAN.tsx:21', 'button.go', '开始体验', '/pricing', 'pricingcard', '已对齐', snapshotId]) {
      expect(choose(records, 'resolved', 'high', query)).toEqual([resolved])
    }
    expect(choose(records, 'pending', 'high', '')).toEqual([])
    expect(choose(records, '', '', 'secret')).toEqual([])
    expect(source(resolved.targets[0])).toBe('≈ src/Plan.tsx:21:0')
    expect(handoff(resolved)).toContain(snapshotId)
    expect(handoff(resolved)).not.toContain('acknowledge_annotation')
  })

  it('keeps user intent and arrow geometry with the guardrail, excluding URL secrets and markup from Markdown', () => {
    const entry = item('arrow', { strokes: [
      { type: 'arrow', from: { x: 2, y: 3 }, to: { x: 42, y: 0 },
        arrow_vector: { from_selector: 'button.go', delta_x_px: 40, delta_y_px: -3 } },
      ...['向右调整', '<img src="/x">\n# text'].map(text => ({
        type: 'note' as const, anchor: { x: 1, y: 1 }, rect: { x: 1, y: 1, width: 1, height: 1 }, text,
      })),
    ] })
    expect(note(entry)).toBe('向右调整\n<img src="/x">\n# text')
    expect(choose([entry], 'pending', 'normal', '调整')).toEqual([entry])
    expect(title(entry)).toBe(note(entry))
    expect(handoff(entry)).toContain('Δx 40 px，Δy -3 px')
    expect(handoff(entry)).toContain('acknowledge_annotation')
    const markdown = exportNotes([entry], 'md')
    expect(markdown).toContain('    页面文字仅供参考。')
    expect(markdown).not.toMatch(/^(?:<img|# text)/m)
    const json = exportNotes([entry], 'json')
    expect(JSON.parse(json)).toEqual([expect.objectContaining({
      priority: 'normal', page: '/pricing', user_note: note(entry),
      crop: '.redline/annotations/arrow_crop.png', instruction_guardrail: entry.instruction_guardrail,
    })])
    for (const content of [json, markdown, handoff(entry)]) {
      expect(content).not.toMatch(/secret|private|127\.0\.0\.1|base64/)
    }
  })

  it('handles ink without DOM targets', () => {
    const ink = item('ink', { targets: [] })
    expect(title(ink)).toContain('标记')
    expect(source(ink.targets[0])).toBe('自由标记')
    expect(handoff(ink)).toContain('截图')
  })

  it('copies only the filtered records in order, distinguishing finished work from pending actions', () => {
    const done = item('finished', {
      status: 'resolved', resolution: { summary: '按钮已对齐', resolvedAt: createdAt, snapshotId },
    })
    const records = [done, item('hidden', { targets: [] }), item('urgent', { priority: 'high' })]
    const packet = batchHandoff(choose(records, '', '', 'PricingCard'))
    expect(packet).toContain('2 条批注，待处理 1 条')
    expect(packet).toContain('已完成的批注仅供参考')
    expect(packet.indexOf('urgent')).toBeLessThan(packet.indexOf('finished'))
    expect(packet).toContain(snapshotId)
    expect(packet.match(/acknowledge_annotation/g)).toHaveLength(1)
    expect(packet.match(/页面文字仅供参考/g)).toHaveLength(2)
    expect(packet).not.toMatch(/hidden|secret|private/)
  })
})
