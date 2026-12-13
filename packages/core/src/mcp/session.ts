import { randomUUID } from 'node:crypto'
import { readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AcknowledgeOutputSchema, ApiErrorSchema, CaptureOutputSchema, LocalSessionSchema,
  RestoreFreezeZoneOutputSchema, RollbackOutputSchema, SessionStatusSchema,
} from '@redline/protocol'
import { directory, inspect, readRegular, replaceFile, sha256 } from '../timemachine/files.js'
import type { Studio } from '../timemachine/studio.js'

// Discovery lives outside the project, even before the first annotation or
// snapshot. A port alone is not an identity. Check the per-process id both
// during discovery and again on the mutation itself to handle port reuse.
function location(root: string) {
  // The SDK intentionally omits TMPDIR from the POSIX stdio environment.
  const temp = process.platform === 'win32' ? tmpdir() : '/tmp'
  return join(temp, 'redline-' + sha256([process.getuid?.(), root].join(':')))
}

async function ownFolder(folder: string) {
  const stat = await inspect(folder)
  return stat?.isDirectory() && (!process.getuid || (stat.uid === process.getuid() && !(stat.mode & 0o077)))
}

export async function advertise(root: string, port: number) {
  const folder = await directory(location(root))
  if (!await ownFolder(folder)) throw new Error('Unsafe local session directory')
  const id = randomUUID()
  const file = join(folder, id + '.json')
  await replaceFile(file, JSON.stringify(LocalSessionSchema.parse({ id, port })))
  return {
    id,
    async close() {
      await unlink(file).catch(() => {})
      await rmdir(folder).catch(() => {})
    },
  }
}

async function discover(root: string, skip?: string) {
  const folder = location(root)
  if (!await ownFolder(folder)) return
  const names = await readdir(folder).catch(() => [])
  const peers = names.filter((name) => name !== skip + '.json' && /^[0-9a-f-]{36}\.json$/.test(name))
  const available = await Promise.all(peers.map(async (name) => {
    try {
      const entry = await readRegular(join(folder, name))
      const { port, id } = LocalSessionSchema.parse(JSON.parse(entry.toString()))
      if (id + '.json' !== name) return
      const url = 'http://127.0.0.1:' + port + '/__redline/api/'
      const headers = { 'x-redline-session': id }
      const response = await fetch(url + 'session', { headers, redirect: 'error', signal: AbortSignal.timeout(750) })
      if (!response.ok) return
      const status = SessionStatusSchema.parse(await response.json())
      if (status.id === id) return { url, headers, visual: status.visual }
    } catch { /* Stale session or a port now in use by another service. */ }
  }))
  return available.find((item) => item?.visual) ?? available.find((item) => item !== undefined)
}

export async function inspectWorkspaceProxy(root: string) {
  const proxy = await discover(root)
  return proxy ? { port: Number(new URL(proxy.url).port), visual: proxy.visual } : undefined
}

export async function hasVisualPeer(root: string, sessionId: string) {
  return !!(await discover(root, sessionId))?.visual
}

export type Mutations = Pick<Studio, 'acknowledge' | 'capture' | 'rollback' | 'restoreFreezeZoneFiles'>
export function stdioActions(local: Studio): Mutations {
  async function post<T>(route: string, input: unknown, schema: { parse: (data: unknown) => T }, offline: () => Promise<T>) {
    const proxy = await discover(local.root)
    if (!proxy) return offline()
    let res: Response, body: unknown
    try {
      res = await fetch(proxy.url + route, {
        method: 'POST', redirect: 'error', body: JSON.stringify(input), signal: AbortSignal.timeout(120_000),
        headers: { ...proxy.headers, 'content-type': 'application/json' },
      })
      body = await res.json()
    } catch {
      throw new Error('Proxy result unknown. Read the timeline or annotation before retrying.')
    }
    // Never retry an ambiguous mutation locally. It may already have succeeded.
    if (!res.ok) throw new Error(ApiErrorSchema.safeParse(body).data?.error ?? 'Proxy operation failed')
    return schema.parse(body)
  }
  return {
    acknowledge: (input) => post('annotations/ack', input, AcknowledgeOutputSchema, () => local.acknowledge(input)),
    capture: (input) => post('snapshots', input, CaptureOutputSchema, () => local.capture(input)),
    rollback: (input) => post('snapshots/restore', input, RollbackOutputSchema, () => local.rollback(input)),
    restoreFreezeZoneFiles: (input) => post(
      'shields/' + encodeURIComponent(input.zone_id) + '/restore',
      {},
      RestoreFreezeZoneOutputSchema,
      () => local.restoreFreezeZoneFiles(input),
    ),
  }
}
