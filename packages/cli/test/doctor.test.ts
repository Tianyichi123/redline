import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { WsMessageSchema } from '@redline/protocol'
import { proxyFor, upstream } from '../../core/test/servers.js'
import { diagnose, formatDiagnosis } from '../src/doctor.js'
import { planInit } from '../src/init.js'
import { applyChanges } from '../src/transaction.js'

const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url))
const adapters = fileURLToPath(new URL('../../../adapters', import.meta.url))
let home: string
let root: string
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'redline doctor-')))
  root = join(home, 'project')
  await mkdir(root)
})
afterEach(async () => { await rm(home, { recursive: true, force: true }) })
const options = (port: number) => ({ cli, adapters, root, port })
const check = (port: number) => diagnose(options(port), home, {})

describe('read-only diagnosis', () => {
  it('does not initialize host directories, probe an external redirect or assume a busy port is Redline', async () => {
    const paths: string[] = []
    const other = await upstream((req, res) => {
      paths.push(req.url!)
      res.writeHead(302, { location: '/unexpected' }).end()
    })
    const report = await check(other.port)
    expect(report.hosts.map(item => item.status)).toEqual(['missing', 'missing', 'missing'])
    expect(report.proxy).toMatchObject({ status: 'unexpected', workspace: 'unknown', frontend: 'unknown' })
    expect(paths).toEqual(['/__redline/api/health'])
    expect(await readdir(home, { recursive: true })).toEqual(['project'])
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
    await other.close()
    expect((await check(other.port)).proxy.status).toBe('offline')
  })

  it('isolates config conflicts, honors explicit home paths and never prints private entries', async () => {
    const env = { CODEX_HOME: join(home, 'codex'), DSH_PROFILE_DIR: join(home, 'profile') }
    for (const path of [env.CODEX_HOME, env.DSH_PROFILE_DIR, join(home, '.gemini/config')]) {
      await mkdir(path, { recursive: true })
    }
    const config = join(env.CODEX_HOME, 'config.toml')
    const invalid = '[mcp_servers.redline\ntoken="DO-NOT-PRINT"'
    await writeFile(config, invalid)
    const before = await readdir(home, { recursive: true })
    const other = await upstream((_req, res) => res.writeHead(404).end())
    const report = await diagnose(options(other.port), home, env)
    expect(report.hosts.map(item => item.status)).toEqual(['manual', 'available', 'conflict'])
    expect(formatDiagnosis(report)).toContain('配置冲突')
    expect(JSON.stringify(report)).not.toContain('DO-NOT-PRINT')
    expect(await readFile(config, 'utf8')).toBe(invalid)
    expect(await readdir(home, { recursive: true })).toEqual(before)
  })

  it('recognizes a matching installation and distinguishes an unlinked DSH bundle', async () => {
    const other = await upstream((_req, res) => res.writeHead(404).end())
    const args = { ...options(other.port), host: 'all', dryRun: true }
    await applyChanges((await planInit(args, home, {})).changes, true)
    const report = await check(other.port)
    expect(report.hosts.map(item => item.changes)).toEqual([0, 0, 0])
    expect(report.hosts.map(item => item.status)).toEqual(['manual', 'matched', 'matched'])
    await writeFile(join(home, '.dsh/profiles/desktop/package.json'), '{}')
    await applyChanges((await planInit(args, home, {})).changes, true)
    expect((await check(other.port)).hosts.every(item => item.status === 'matched')).toBe(true)
    expect((await diagnose({ ...args, root: home }, home, {})).hosts.every(item => item.status === 'conflict')).toBe(true)
  })

  it('checks real session ownership, visibility, upstream readiness and explicit port selection', async () => {
    const target = await upstream((_req, res) => res.writeHead(200).end())
    const busy = await upstream((_req, res) => res.writeHead(404).end())
    const proxy = await proxyFor(target.url, { root, proxyPort: busy.port })
    const report = await check(busy.port)
    expect(report.proxy).toMatchObject({
      status: 'online', target: target.url, frontend: 'ready', port: proxy.proxyPort, workspace: 'matched', visual: false,
    })
    expect(formatDiagnosis(report)).toContain(proxy.url)
    const explicit = await diagnose({ ...options(busy.port), exactPort: true }, home, {})
    expect(explicit.proxy.status).toBe('unexpected')
    const foreign = await diagnose({ ...options(proxy.proxyPort), root: home }, home, {})
    expect(foreign.proxy).toMatchObject({ status: 'online', workspace: 'unknown', visual: null })
    const socket = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws')
    try {
      await once(socket, 'open')
      socket.send(JSON.stringify(WsMessageSchema.parse({ type: 'visual:ready', visible: true })))
      await vi.waitFor(async () => expect((await check(proxy.proxyPort)).proxy.visual).toBe(true))
    } finally {
      socket.terminate()
    }
    await target.close()
    expect((await check(proxy.proxyPort)).proxy).toMatchObject({ status: 'online', frontend: 'offline', target: target.url })
    expect(await readdir(root)).toEqual([])
  })
})
