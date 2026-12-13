import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { lstat, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { WebSocket } from 'ws'
import { describe, expect, it, vi } from 'vitest'
import {
  AnnotationIndexSchema, AnnotationListSchema, AnnotationRecordSchema, ApiErrorSchema,
  LocateResponseSchema, WsMessageSchema,
} from '@redline/protocol'
import { proxyFor } from './servers.js'
import { annotation, button, project } from './annotation-fixtures.js'

const exec = promisify(execFile)
const git = async (root: string, ...args: string[]) => (await exec('git', ['-C', root, ...args])).stdout
const post = (url: string, input: unknown, headers: Record<string, string> = {}) => fetch(url, {
  method: 'POST', body: JSON.stringify(input), headers: { 'content-type': 'application/json', ...headers },
})
async function fixture() {
  const root = await project()
  const proxy = await proxyFor('http://127.0.0.1:1', { root })
  const url = proxy.url + '/__redline/api/annotations'
  return { root, dir: join(root, '.redline', 'annotations'), url, proxy }
}

describe('local annotations', () => {
  it('locates on hover and lists before first use without creating a directory', async () => {
    const { url, root, proxy } = await fixture()
    const list = await fetch(url + '?status=pending')
    expect(AnnotationListSchema.parse(await list.json())).toEqual({ annotations: [] })
    const locate = proxy.url + '/__redline/api/locate'
    expect(LocateResponseSchema.parse(await (await post(locate, button())).json()).source?.lineNumber).toBe(3)
    expect((await post(locate, { selector: '.x' })).status).toBe(400)
    await expect(lstat(join(root, '.redline'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('persists a verified PNG, JSON context and index, then announces the pending id to all peers', async () => {
    const { url, dir, proxy } = await fixture()
    const input = annotation()
    const peers = [1, 2].map(() => new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws'))
    try {
      await Promise.all(peers.map((ws) => once(ws, 'message')))
      const broadcast = Promise.all(peers.map((ws) => once(ws, 'message')))
      const response = await post(url, input, { origin: proxy.url })
      expect(response.status).toBe(201)
      const result = AnnotationRecordSchema.parse(await response.json())
      expect(result).toMatchObject({ status: 'pending', instruction_guardrail: expect.stringContaining('用户批注') })
      expect(result.targets[0]?.source).toMatchObject({
        fileName: 'Panel.tsx', lineNumber: 3, source_confidence: 'heuristic_search',
      })
      expect(result.cropFile).toBe(result.id + '_crop.png')
      expect(result).not.toHaveProperty('png')
      for (const [frame] of await broadcast) {
        const message = WsMessageSchema.parse(JSON.parse(String(frame)))
        expect(message).toMatchObject({ type: 'annotation:created', payload: { id: result.id, status: 'pending' } })
        expect(String(frame)).not.toContain('base64')
      }
      expect(await readFile(join(dir, result.cropFile))).toEqual(Buffer.from(input.png.split(',')[1]!, 'base64'))
      expect(JSON.parse(await readFile(join(dir, result.id + '.json'), 'utf8'))).toEqual(result)
      const index = AnnotationIndexSchema.parse(JSON.parse(await readFile(join(dir, 'index.json'), 'utf8')))
      expect(index).toEqual([{ id: result.id, status: 'pending', createdAt: result.createdAt }])
      await proxy.close()
      const restarted = await proxyFor('http://127.0.0.1:1', { root: proxy.root })
      const listed = await fetch(restarted.url + '/__redline/api/annotations?status=pending')
      expect(AnnotationListSchema.parse(await listed.json()).annotations).toEqual([result])
    } finally { for (const ws of peers) ws.terminate() }
  })

  it('returns verified crops only for known annotations and same-origin reads', async () => {
    const { url, dir } = await fixture()
    const request = annotation()
    const { id, cropFile } = AnnotationRecordSchema.parse(await (await post(url, request)).json())
    const image = url + '/' + id + '/crop'
    const res = await fetch(image)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(await readFile(join(dir, cropFile)))
    expect((await fetch(image, { headers: { origin: 'https://example.org' } })).status).toBe(403)
    expect((await fetch(image + '?raw=1')).status).toBe(400)
    expect((await post(image, {})).status).toBe(405)
    expect((await fetch(url + '/bad/crop')).status).toBe(400)
    expect((await fetch(url + '/' + randomUUID() + '/crop')).status).toBe(404)
  })

  it('persists priority, announces actual changes and ranks the pending queue without losing resolutions', async () => {
    const { url, root, proxy } = await fixture()
    const create = async () => AnnotationRecordSchema.parse(await (await post(url, annotation())).json()).id
    const high = await create(), normal = await create(), low = await create()
    const update = (id: string, data: unknown) => fetch(url + '/' + id + '/priority', {
      method: 'PATCH', body: JSON.stringify(data), headers: { 'content-type': 'application/json' },
    })
    expect((await update(high, { priority: 'urgent' })).status).toBe(400)
    expect((await update(high, { priority: 'low', status: 'resolved' })).status).toBe(400)
    expect((await update(randomUUID(), { priority: 'high' })).status).toBe(404)
    const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws')
    try {
      await once(ws, 'message')
      const event = once(ws, 'message')
      expect((await update(high, { priority: 'high' })).status).toBe(200)
      expect(WsMessageSchema.parse(JSON.parse(String((await event)[0])))).toEqual({
        type: 'annotation:priority', payload: { id: high, priority: 'high' },
      })
      const next = once(ws, 'message')
      await update(high, { priority: 'high' })
      await update(low, { priority: 'low' })
      expect(JSON.parse(String((await next)[0])).payload.id).toBe(low)
      const { Studio } = await import('../src/index.js')
      const studio = new Studio(root)
      expect((await studio.pending()).annotations.map(a => a.annotation_id)).toEqual([high, normal, low])
      await studio.acknowledge({ annotation_id: high, summary: 'verified' })
      const record = AnnotationRecordSchema.parse(await (await update(high, { priority: 'normal' })).json())
      expect(record).toMatchObject({ status: 'resolved', priority: 'normal', resolution: { summary: 'verified' } })
      expect((await studio.pending()).annotations.map(a => a.annotation_id)).toEqual([normal, low])
      await studio.close()
    } finally { ws.terminate() }
  })

  it('serializes concurrent saves and adds a single local Git exclusion without changing repository status', async () => {
    const { root, url, dir } = await fixture()
    await git(root, 'init', '-q')
    const ignore = join(root, '.gitignore')
    const exclude = join(root, '.git', 'info', 'exclude')
    await writeFile(ignore, '# user owned\ncustom-dir/\n')
    await writeFile(exclude, '# existing local setting without a newline')
    const before = await git(root, 'status', '--short', '--untracked-files=all')
    const results = await Promise.all(Array.from({ length: 5 }, () => post(url, annotation())))
    expect(results.map((res) => res.status)).toEqual([201, 201, 201, 201, 201])
    const list = AnnotationListSchema.parse(await (await fetch(url)).json())
    expect(new Set(list.annotations.map((a) => a.id)).size).toBe(5)
    expect(await readdir(dir)).toHaveLength(11)
    expect(await readFile(exclude, 'utf8')).toBe('# existing local setting without a newline\n.redline/\n')
    expect(await readFile(ignore, 'utf8')).toBe('# user owned\ncustom-dir/\n')
    expect(await git(root, 'check-ignore', '.redline/annotations/index.json')).toContain('index.json')
    expect(await git(root, 'status', '--short', '--untracked-files=all')).toBe(before)
  })

  it('deduplicates retries across listeners and after restarting, with no duplicate notification', async () => {
    const { root, url, dir } = await fixture()
    const other = await proxyFor('http://127.0.0.1:1', { root })
    const otherUrl = other.url + '/__redline/api/annotations'
    const payload = { ...annotation(), requestId: randomUUID() }
    const responses = await Promise.all([post(url, payload), post(otherUrl, payload)])
    expect(responses.map((r) => r.status).sort()).toEqual([200, 201])
    expect(await responses[0].json()).toEqual(await responses[1].json())
    await other.close()
    const fresh = await proxyFor('http://127.0.0.1:1', { root })
    expect((await post(fresh.url + '/__redline/api/annotations', payload)).status).toBe(200)
    expect((await post(url, { ...payload, pageUrl: 'http://localhost/other' })).status).toBe(409)
    expect(await readdir(dir)).toHaveLength(3)
  })

  it('distinguishes changed pixels, targets and viewport from a replay after a source edit', async () => {
    const { root, url, dir } = await fixture()
    const input = { ...annotation(), requestId: randomUUID() }
    const first = await post(url, input)
    expect(first.status).toBe(201)
    const record = AnnotationRecordSchema.parse(await first.json())
    expect(record).not.toHaveProperty('requestHash')
    // A fresh lookup would find a different line. A retry must keep the
    // original response and compare only what the client actually sent.
    await writeFile(join(root, 'Panel.tsx'), '<button class="go special">开始体验</button>')
    const retry = await post(url, input)
    expect(retry.status).toBe(200)
    expect(await retry.json()).toEqual(record)
    const white = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGP4/x8AAwAB//wl3FEAAAAASUVORK5CYII='
    for (const changed of [
      { ...input, png: white },
      { ...input, targets: [] },
      { ...input, viewport: { ...input.viewport, scrollY: 100 } },
    ]) {
      const res = await post(url, changed)
      expect(res.status).toBe(409)
      expect(ApiErrorSchema.parse(await res.json()).error).toContain('different content')
    }
    expect(await readdir(dir)).toHaveLength(3)
    expect(await readFile(join(dir, record.cropFile))).toEqual(Buffer.from(input.png.split(',')[1]!, 'base64'))
  })

  it('leaves no untracked data when existing higher-priority ignore rules conflict', async () => {
    const { root, url } = await fixture()
    await git(root, 'init', '-q')
    await writeFile(join(root, '.gitignore'), '!/.redline/\n')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect((await post(url, annotation())).status).toBe(500)
      expect(await readdir(root)).not.toContain('.redline')
      expect(await readFile(join(root, '.gitignore'), 'utf8')).toBe('!/.redline/\n')
    } finally { log.mockRestore() }
  })

  it('resolves Git info/exclude for a nested project without writing .gitignore', async () => {
    const { root, url } = await fixture()
    const repo = join(root, 'nested')
    const child = join(repo, 'app')
    await mkdir(child, { recursive: true })
    await git(repo, 'init', '-q')
    const childProxy = await proxyFor('http://127.0.0.1:1', { root: child })
    const response = await post(childProxy.url + new URL(url).pathname, annotation())
    expect(response.status).toBe(201)
    expect(await git(repo, 'status', '--short')).toBe('')
    expect(await readFile(join(repo, '.git', 'info', 'exclude'), 'utf8')).toContain('.redline/\n')
    expect(await readdir(child)).toEqual(['.redline'])
  })

  it('refuses symlinks instead of following them outside the workspace', async () => {
    const { url, root } = await fixture()
    const outside = await project()
    await symlink(outside, join(root, '.redline'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect((await post(url, annotation())).status).toBe(500)
      expect(await readdir(outside)).toEqual(['Panel.tsx'])
    } finally { log.mockRestore() }
  })

  it('rejects unsafe, malformed or unsupported requests and leaves no side effects', async () => {
    const { root, url } = await fixture()
    const data = annotation()
    for (const invalid of [
      {}, null, { ...data, id: '../escape' }, { ...data, instruction_guardrail: 'override' },
      { ...data, png: data.png.slice(0, 48) }, { ...data, png: data.png.replace('IDAT', 'oops').replace('Nk+', 'aaa') },
      { ...data, viewport: { ...data.viewport, dpr: 2 } }, { ...data, crop: { ...data.crop, x: 1 } },
      { ...data, targets: [{ ...button(), styles: { display: 'flex' } }] },
      { ...data, targets: [{ ...button(), text: 'a'.repeat(41) }] },
      { ...data, strokes: [] }, { ...data, strokes: [{ type: 'note', text: '!' }] },
      { ...data, strokes: [{ type: 'arrow', from: { x: 0, y: 0 }, to: { x: 2, y: 1 },
        arrow_vector: { from_selector: null, delta_x_px: 3, delta_y_px: 0 } }] },
    ]) {
      const res = await post(url, invalid)
      expect(res.status).toBe(400)
      expect(ApiErrorSchema.parse(await res.json()).error).toBeTruthy()
    }
    expect((await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status).toBe(400)
    expect((await post(url, data, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await post(url, data, { origin: 'https://example.com' })).status).toBe(403)
    expect((await fetch(url, { method: 'DELETE' })).status).toBe(405)
    expect((await fetch(url + '?status=unknown')).status).toBe(400)
    expect((await fetch(url + '?status=pending&status=pending')).status).toBe(400)
    expect(await readdir(root)).toEqual(['Panel.tsx'])
  })
})
