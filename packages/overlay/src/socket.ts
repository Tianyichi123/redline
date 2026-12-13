import { WsMessageSchema, type WsMessage } from '@redline/protocol'

export function connect(signal: AbortSignal, show: (ready: boolean) => void, receive: (event: WsMessage) => void) {
  let socket: WebSocket | undefined
  let retry = 0, interval = 0, delay = 400
  const visible = () => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(WsMessageSchema.parse({ type: 'visual:ready', visible: !document.hidden })))
    }
  }
  document.addEventListener('visibilitychange', visible, { signal })
  window.addEventListener('focus', visible, { signal })
  function reconnect() {
    if (signal.aborted) return
    show(false)
    retry = window.setTimeout(open, delay)
    delay = Math.min(8000, delay * 2)
  }
  function open() {
    if (signal.aborted) return
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    let ws: WebSocket
    try { ws = new WebSocket(protocol + '//' + location.host + '/__redline/ws') }
    catch { reconnect(); return }
    socket = ws
    let alive = Date.now()
    let ready = false
    interval = window.setInterval(() => {
      if (!ready || Date.now() - alive > 25_000) ws.close()
      else if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(WsMessageSchema.parse({ type: 'ping', timestamp: Date.now() })))
      }
    }, 10_000)
    ws.onmessage = ({ data }) => {
      if (signal.aborted || socket !== ws || typeof data !== 'string') return
      let input: unknown
      try { input = JSON.parse(data) } catch { return }
      const parsed = WsMessageSchema.safeParse(input)
      if (!parsed.success) return
      if (parsed.data.type === 'overlay:ready') {
        delay = 400
        ready = true
        visible()
        show(true)
      } else if (parsed.data.type !== 'pong') receive(parsed.data)
      alive = Date.now()
    }
    ws.onerror = () => { if (ws.readyState < WebSocket.CLOSING) ws.close() }
    ws.onclose = () => {
      if (signal.aborted || socket !== ws) return
      window.clearInterval(interval)
      socket = undefined
      reconnect()
    }
  }
  signal.addEventListener('abort', () => {
    window.clearTimeout(retry)
    window.clearInterval(interval)
    socket?.close()
    show(false)
  }, { once: true })
  if (!signal.aborted) open()
}
