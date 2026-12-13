import { randomUUID } from 'node:crypto'
import type { WebSocket, WebSocketServer } from 'ws'
import { VisualReplySchema, WsMessageSchema, type VisualInput, type WsMessage } from '@redline/protocol'

type Request = { client: WebSocket, finish: (visual: VisualInput | null) => void }

// Only visible, explicitly opted-in overlays are candidates. PNG payloads
// travel over HTTP, never through the 64 KiB WS control channel.
export class VisualHub {
  private visible = new Set<WebSocket>()
  private waiting = new Map<string, Request>()
  get available() { return this.visible.size > 0 }
  expects(id: string) { return this.waiting.has(id) }

  constructor(private wss: WebSocketServer) {}

  visibility(ws: WebSocket, visible: boolean) {
    this.visible.delete(ws)
    if (visible) this.visible.add(ws)
    else for (const task of this.waiting.values()) if (task.client === ws) task.finish(null)
  }

  notify(message: WsMessage) {
    const data = JSON.stringify(WsMessageSchema.parse(message))
    for (const ws of this.wss.clients) if (ws.readyState === ws.OPEN) ws.send(data)
  }

  async request(selectors: string[]) {
    const client = [...this.visible].at(-1)
    if (!client || client.readyState !== client.OPEN) return null
    const requestId = randomUUID()
    const payload = WsMessageSchema.parse({ type: 'visual:request', requestId, selectors })
    return new Promise<VisualInput | null>((resolve) => {
      const finish = (visual: VisualInput | null) => {
        clearTimeout(timer)
        this.waiting.delete(requestId)
        resolve(visual)
      }
      const timer = setTimeout(() => finish(null), 6500)
      this.waiting.set(requestId, { client, finish })
      client.send(JSON.stringify(payload), (error) => { if (error) finish(null) })
    })
  }

  accept(value: unknown) {
    const { requestId, visual } = VisualReplySchema.parse(value)
    const task = this.waiting.get(requestId)
    if (!task) return false
    task.finish(visual)
    return true
  }

  close() {
    for (const task of this.waiting.values()) task.finish(null)
    this.visible.clear()
  }
}
