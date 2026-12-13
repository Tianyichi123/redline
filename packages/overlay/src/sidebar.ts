import { SidebarRequestSchema, SidebarReplySchema } from '@redline/protocol'

type Command = 'pen' | 'inbox' | 'timeline'

// The sidebar is a cross-origin, loopback-only parent. It gets an opaque
// readiness reply, never page content, annotation data or workspace paths.
export function sidebarChannel(referrer: string, open: (command: Command) => void) {
  let parentUrl: URL
  try { parentUrl = new URL(referrer) }
  catch { return }
  if (!['http:', 'https:'].includes(parentUrl.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(parentUrl.hostname)) return
  let nonce: string | undefined
  return (origin: string, data: unknown) => {
    if (origin !== parentUrl.origin) return
    const message = SidebarRequestSchema.safeParse(data)
    if (!message.success) return
    if (message.data.action === 'ping') {
      nonce = message.data.nonce
      return SidebarReplySchema.parse({ type: 'redline:ready', nonce })
    }
    if (nonce === message.data.nonce) open(message.data.action)
  }
}

export function attachSidebar(signal: AbortSignal, open: (command: Command) => void) {
  if (window.parent === window) return
  const handle = sidebarChannel(document.referrer, open)
  if (!handle) return
  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (event.source !== window.parent) return
    const reply = handle(event.origin, event.data)
    if (reply) window.parent.postMessage(reply, event.origin)
  }, { signal })
}
