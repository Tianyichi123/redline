import { describe, expect, it } from 'vitest'
import {
  AnnotationPayloadSchema, ProxyConfigSchema, SnapshotMetadataSchema, WsMessageSchema,
} from '../src/index.js'

describe('proxy config', () => {
  it('defaults to discovery, 4399 and incremental binding', () => {
    expect(ProxyConfigSchema.parse({})).toEqual({ proxyPort: 4399, autoIncrement: true })
    expect(ProxyConfigSchema.parse({ target: 'http://localhost:5173/' }).target).toBe('http://localhost:5173')
  })

  it.each(['invalid', 'ftp://localhost', 'http://user:pw@localhost', 'http://localhost/app', 'http://localhost/?q=1'])(
    'rejects a non-origin without throwing from safeParse (%s)', (target) => {
      expect(ProxyConfigSchema.safeParse({ target }).success).toBe(false)
    },
  )

  it.each([0, 65536, -1, 1.5])('rejects port %i', (proxyPort) => {
    expect(ProxyConfigSchema.safeParse({ proxyPort }).success).toBe(false)
  })
})

describe('transport contracts', () => {
  const base = {
    id: 'a1', pageUrl: 'http://localhost:5173/pricing', createdAt: '2026-12-12T10:52:00Z',
  }
  it('validates the three control messages', () => {
    for (const type of ['ping', 'pong', 'overlay:ready']) {
      expect(WsMessageSchema.parse({ type })).toEqual({ type })
    }
    expect(WsMessageSchema.safeParse({ type: 'unknown' }).success).toBe(false)
    expect(WsMessageSchema.safeParse({ type: 'ping', timestamp: -1 }).success).toBe(false)
  })

  it('uses the same JSON records for events and future tool boundaries', () => {
    const annotation = AnnotationPayloadSchema.parse({ ...base, selector: '.featured', comment: '居中' })
    const snapshot = SnapshotMetadataSchema.parse({ ...base, viewport: { width: 1280, height: 800 } })
    expect(WsMessageSchema.parse({ type: 'annotation:created', payload: annotation })).toMatchObject({ payload: annotation })
    expect(WsMessageSchema.parse({ type: 'snapshot:capture', payload: snapshot })).toMatchObject({ payload: snapshot })
    expect(WsMessageSchema.safeParse({ type: 'snapshot:capture', payload: annotation }).success).toBe(false)
    expect(WsMessageSchema.safeParse({ type: 'annotation:created' }).success).toBe(false)
  })
})
