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
    for (const action of ['pen', 'timeline', 'inbox']) dispatch(parent, { ...ping, action })
    expect(open.mock.calls).toEqual([['pen'], ['timeline'], ['inbox']])
  })
  it('rejects non-loopback or missing referrers', () => {
    for (const source of ['', 'https://localhost.example.net', 'file:///tmp', 'http://127.0.0.1@foreign.invalid']) {
      expect(sidebarChannel(source, vi.fn())).toBeUndefined()
    }
  })
})
