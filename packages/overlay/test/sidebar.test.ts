import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { sidebarChannel } from '../src/sidebar.js'

const parent = 'http://127.0.0.1:9901'
const ping = { type: 'redline:dsh', nonce: randomUUID(), action: 'ping' }
describe('DSH sidebar', () => {
  it('only acknowledges the local parent and matches commands to this load', () => {
    const open = vi.fn()
    const dispatch = sidebarChannel(parent + '/app', open)!
    expect(dispatch(parent, { ...ping, action: 'pen' })).toBeUndefined()
    expect(dispatch(parent + '0', ping)).toBeUndefined()
    expect(dispatch(parent, ping)).toEqual({ type: 'redline:ready', nonce: ping.nonce })
    for (const action of ['restore', 'send', 'snapshot', 'capture']) dispatch(parent, { ...ping, action })
    dispatch(parent, { ...ping, action: 'pen', nonce: randomUUID() })
    dispatch(parent, { ...ping, action: 'pen', unexpected: true })
    dispatch('http://localhost:9901', { ...ping, action: 'pen' })
    expect(open).not.toHaveBeenCalled()
    for (const action of ['pen', 'shield', 'scrub', 'timeline', 'inbox']) dispatch(parent, { ...ping, action })
    expect(open.mock.calls).toEqual([['pen'], ['shield'], ['scrub'], ['timeline'], ['inbox']])
  })
  it.each(['', 'dsh-app://app/'])('binds a desktop frame to the exact DSH origin with referrer "%s"', referrer => {
    const open = vi.fn()
    const dispatch = sidebarChannel(referrer, open)!
    const desktop = 'dsh-app://app'
    for (const origin of ['null', '', parent, 'https://app', 'dsh-app://app.example', 'dsh-app://app:123']) {
      expect(dispatch(origin, ping)).toBeUndefined()
    }
    const pen = { ...ping, action: 'pen' }
    dispatch(desktop, pen)
    expect(open).not.toHaveBeenCalled()
    expect(dispatch(desktop, ping)).toEqual({ type: 'redline:ready', nonce: ping.nonce })
    dispatch('null', pen)
    dispatch(parent, pen)
    dispatch(desktop, { ...pen, nonce: randomUUID() })
    dispatch(desktop, pen)
    expect(open.mock.calls).toEqual([['pen']])
  })
  it('rejects non-loopback and lookalike referrers', () => {
    for (const source of ['https://localhost.example.net', 'file:///tmp', 'http://127.0.0.1@foreign.invalid',
      'dsh-app://app.domain', 'dsh-app://evil@app/', 'dsh-app://app:9000', 'dsh-app://app@evil']) {
      expect(sidebarChannel(source, vi.fn())).toBeUndefined()
    }
  })
})
