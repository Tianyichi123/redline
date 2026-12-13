import {
  ApiErrorSchema, CaptureInputSchema, CaptureOutputSchema, DiffRequestSchema, DiffResponseSchema,
  RollbackInputSchema, RollbackOutputSchema, TimelineSchema, VisualInputSchema, VisualReceiptSchema, VisualReplySchema,
} from '@redline/protocol'
import { capture } from '../capture.js'
import { collectLayoutBoxes } from './layout.js'

async function request(path: string, payload?: unknown) {
  const init: RequestInit = payload === undefined ? {} : {
    method: 'POST', body: JSON.stringify(payload), headers: { 'content-type': 'application/json' },
  }
  const res = await fetch('/__redline/api/snapshots' + path, { ...init, signal: AbortSignal.timeout(120_000) })
  const data: unknown = await res.json()
  if (!res.ok) throw new Error(ApiErrorSchema.safeParse(data).data?.error ?? '请求未完成')
  return data
}

export const snapshots = {
  async timeline() { return TimelineSchema.parse(await request('')) },
  async capture(label: string) {
    return CaptureOutputSchema.parse(await request('', CaptureInputSchema.parse({ label })))
  },
  async diff(from: string, to: string) {
    const params = new URLSearchParams(DiffRequestSchema.parse({ from, to }))
    return DiffResponseSchema.parse(await request('/diff?' + params)).issues
  },
  async restore(id: string) {
    return RollbackOutputSchema.parse(await request('/restore', RollbackInputSchema.parse({ snapshot_id: id })))
  },
}

export async function sendVisual(requestId: string, selectors: string[]) {
  let visual = null
  try {
    // Allow pending HMR style updates and layout to reach the same paint.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    if (!document.hidden) {
      const pageUrl = location.href
      const layoutBoxes = collectLayoutBoxes(selectors)
      const { viewport, imageScale, png, capture: mode } = await capture([])
      visual = VisualInputSchema.parse({ pageUrl, layoutBoxes, viewport, png, imageScale, capture: mode })
    }
  } catch { /* The proxy still persists the code snapshot. */ }
  try {
    const reply = VisualReplySchema.parse({ requestId, visual })
    VisualReceiptSchema.parse(await request('/visual', reply))
  } catch { /* The proxy may already have timed out or restarted. */ }
}
