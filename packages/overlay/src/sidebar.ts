import { SidebarRequestSchema, SidebarReplySchema } from '@redline/protocol'

type Command = 'pen' | 'shield' | 'scrub' | 'inbox' | 'timeline'

// Electron supplies the custom origin in MessageEvent.origin, but may omit
// the referrer. URL.origin for a custom scheme can serialize as "null".
const desktopOrigin = 'dsh-app://app'

function sidebarOrigin(referrer: string) {
  if (!referrer) return desktopOrigin
  let parentUrl: URL
  try { parentUrl = new URL(referrer) }
  catch { return }
  if (parentUrl.username || parentUrl.password) return
  if (parentUrl.protocol === 'dsh-app:' && parentUrl.host === 'app') return desktopOrigin
  if (!['http:', 'https:'].includes(parentUrl.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(parentUrl.hostname)) return
  return parentUrl.origin
}

// Only the direct parent receives a readiness reply. No page data is sent.
export function sidebarChannel(referrer: string, open: (command: Command) => void) {
  const expected = sidebarOrigin(referrer)
  if (!expected) return
  let nonce: string | undefined
  return (origin: string, data: unknown) => {
    if (origin !== expected) return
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
