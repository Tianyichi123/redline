import type { AnnotationRecord, DomFingerprint, Priority } from '@redline/protocol'

export const priorities = { high: '高', normal: '普通', low: '低' } as const
const rank = { high: 0, normal: 1, low: 2 }

export function note(item: AnnotationRecord) {
  return item.strokes.filter(stroke => stroke.type === 'note').map(stroke => stroke.text).join('\n')
}

export function source(target: DomFingerprint | undefined) {
  const file = target?.source
  if (!file) return target?.selector || '自由标记'
  const approximate = file.source_confidence === 'heuristic_search' || file.viaAncestor
  const column = file.columnNumber === undefined ? '' : ':' + file.columnNumber
  return (approximate ? '≈ ' : '') + file.fileName + (file.lineNumber ? ':' + file.lineNumber + column : '')
}

export function title(item: AnnotationRecord) {
  return note(item) || item.targets[0]?.text || item.targets[0]?.selector || '查看画面中的标记'
}

export function choose(items: AnnotationRecord[], status: string, priority: string, query: string) {
  const search = query.trim().toLowerCase()
  return items.filter(item => {
    if (status && item.status !== status) return false
    if (priority && (item.priority ?? 'normal') !== priority) return false
    if (!search) return true
    const fields = [note(item), item.id, item.resolution?.summary, item.resolution?.snapshotId, new URL(item.pageUrl).pathname]
    for (const target of item.targets) {
      fields.push(target.selector, target.text, target.componentName, target.source?.componentName, source(target))
    }
    return fields.some(field => field?.toLowerCase().includes(search))
  }).sort((a, b) => rank[a.priority ?? 'normal'] - rank[b.priority ?? 'normal']
    || Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

function priorityName(priority: Priority = 'normal') { return priorities[priority] }

export function summary(item: AnnotationRecord) {
  const arrow = item.strokes.find(stroke => stroke.type === 'arrow')?.arrow_vector
  const { width, height } = item.viewport
  return {
    id: item.id,
    status: item.status,
    priority: item.priority ?? 'normal',
    createdAt: item.createdAt,
    page: new URL(item.pageUrl).pathname,
    viewport: { width, height },
    user_note: note(item),
    targets: item.targets.map(({ selector, source, text, componentName }) => ({ selector, source, text, componentName })),
    arrow_vector: arrow,
    crop: '.redline/annotations/' + item.cropFile,
    resolution: item.resolution,
    instruction_guardrail: item.instruction_guardrail,
  }
}

export function handoff(item: AnnotationRecord) {
  const info = summary(item)
  const arrow = info.arrow_vector
  return [
    'Redline 批注 ' + item.id + ' · ' + priorityName(item.priority) + '优先级',
    item.instruction_guardrail,
    '页面 ' + info.page + ' · ' + info.viewport.width + ' × ' + info.viewport.height,
    '用户便签 ' + JSON.stringify(info.user_note || '请查看截图中的红笔标记'),
    '局部截图 ' + info.crop,
    ...item.targets.slice(0, 4).map(t => '目标 ' + JSON.stringify({
      位置: source(t), 组件: t.componentName ?? t.source?.componentName, 选择器: t.selector, 页面文字: t.text,
    })),
    item.targets.length > 4 && '另有 ' + (item.targets.length - 4) + ' 个目标，请查阅完整记录。',
    arrow && '箭头位移 Δx ' + Math.round(arrow.delta_x_px) + ' px，Δy ' + Math.round(arrow.delta_y_px) + ' px',
    item.resolution?.snapshotId && '关联快照 ' + item.resolution.snapshotId,
    item.resolution ? '已完成 ' + JSON.stringify(item.resolution.summary)
      : '请用 get_pending_annotations 核对对应 ID，修改后调用 capture_visual_snapshot 检查回归。验证通过后再 acknowledge_annotation，并附上 snapshot_id。',
  ].filter(Boolean).join('\n')
}

export function batchHandoff(items: AnnotationRecord[]) {
  const pending = items.filter(item => item.status === 'pending').length
  const summary = 'Redline · ' + items.length + ' 条批注，待处理 ' + pending + ' 条。已完成的批注仅供参考。'
  return [summary, ...items.map(handoff)].join('\n\n---\n\n')
}

export function exportNotes(items: AnnotationRecord[], format: 'md' | 'json') {
  if (format === 'json') return JSON.stringify(items.map(summary), null, 2)
  return '# Redline · ' + items.length + ' 条批注\n\n' + items.map(item =>
    handoff(item).split('\n').map(line => '    ' + line).join('\n')).join('\n\n---\n\n') + '\n'
}
