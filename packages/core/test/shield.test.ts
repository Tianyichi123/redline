import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { crc32, deflateSync } from 'node:zlib'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  FreezeZoneSchema, ListFreezeZonesOutputSchema, PendingOutputSchema,
  RestoreFreezeZoneOutputSchema, ShieldStoreSchema, TimelineSchema, WsMessageSchema,
  type LayoutBox, type VisualInput,
} from '@redline/protocol'
import { describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import {
  Studio, detectFreezeViolations, normalizeLockedFiles, regionDistance, regionHash,
} from '../src/index.js'
import { annotation, button, project } from './annotation-fixtures.js'
import { proxyFor } from './servers.js'

const run = promisify(execFile)
const stdio = (root: string) => new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../dist/mcp/stdio.js', import.meta.url)), '--root', root],
})

function chunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 4, 'ascii')
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0)
  return Buffer.concat([head, data, tail])
}

/** Synthesize a valid non-interlaced 8-bit RGBA PNG filled with a solid color. */
function solidPng(width: number, height: number, rgba: [number, number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const stride = 1 + width * 4
  const raw = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x++) {
      const at = y * stride + 1 + x * 4
      raw[at] = rgba[0]
      raw[at + 1] = rgba[1]
      raw[at + 2] = rgba[2]
      raw[at + 3] = rgba[3]
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

async function initGitRepo(root: string) {
  await writeFile(join(root, 'FileA.tsx'), 'export const FileA = () => <header>Original A</header>\n')
  await writeFile(join(root, 'FileB.tsx'), 'export const FileB = () => <main>Original B</main>\n')
  const git = (...args: string[]) => run('git', ['-C', root, ...args], {
    env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com' },
  })
  await git('init', '-q')
  await git('add', '-A')
  await git('commit', '-qm', 'initial')
  return git
}

describe('Visual Freeze Shield', () => {
  it('creates freeze zones, resolves locked source files via Tier 1-3 locator, sanitizes paths and persists .redline/shields.json', async () => {
    const root = await project()
    const studio = new Studio(root)
    expect(normalizeLockedFiles(root, [
      './Panel.tsx', '../escape.ts', '.redline/shields.json', '.git/config', 'node_modules/a.js', 'Panel.tsx',
    ])).toEqual(['Panel.tsx'])

    const zone = await studio.createFreezeZone({
      label: '头部导航栏',
      selector: 'article.featured > button.go',
      boundingBox: { x: 10, y: 20, width: 120, height: 40 },
      targets: [button()],
      lockedSourceFiles: ['.git/HEAD', '../outside.ts'],
    })
    expect(zone.lockedSourceFiles).toEqual(['Panel.tsx'])
    expect(zone.baselineSnapshotId).toMatch(/^[0-9a-f-]{36}$/)

    const persisted = ShieldStoreSchema.parse(JSON.parse(await readFile(join(root, '.redline/shields.json'), 'utf8')))
    expect(persisted.zones).toEqual([zone])
    expect(await studio.listFreezeZones()).toEqual({ zones: [zone] })

    const removed = await studio.removeFreezeZone(zone.id)
    expect(removed.id).toBe(zone.id)
    expect((await studio.listFreezeZones()).zones).toEqual([])
  })

  it('detects layout_shift, visual_changed and element_missing violations accurately and broadcasts shield:violation over WS', async () => {
    const root = await project()
    const rect = { x: 4, y: 4, width: 40, height: 24 }
    const box: LayoutBox = { selector: 'header.hero', parent: 'body', rect, key: true }
    const darkPng = solidPng(64, 48, [18, 22, 30, 255])
    const redPng = solidPng(64, 48, [245, 50, 42, 255])
    expect(regionDistance(regionHash(darkPng, rect, 1)!, regionHash(darkPng, rect, 1)!)).toBe(0)
    expect(regionDistance(regionHash(darkPng, rect, 1)!, regionHash(redPng, rect, 1)!)).toBeGreaterThan(10)

    let currentVisual: VisualInput = {
      pageUrl: 'http://127.0.0.1:4399/',
      viewport: { width: 64, height: 48, dpr: 1, scrollX: 0, scrollY: 0 },
      layoutBoxes: [box],
      capture: 'dom',
      imageScale: 1,
      png: 'data:image/png;base64,' + darkPng.toString('base64'),
    }

    const proxy = await proxyFor('http://127.0.0.1:1', { root })
    const ws = new WebSocket(proxy.url.replace('http:', 'ws:') + '/__redline/ws')
    try {
      await once(ws, 'message')
      ws.send(JSON.stringify({ type: 'visual:ready', visible: true }))
      ws.on('message', (raw) => {
        const msg = WsMessageSchema.parse(JSON.parse(raw.toString()))
        if (msg.type === 'visual:request') {
          void fetch(proxy.url + '/__redline/api/snapshots/visual', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ requestId: msg.requestId, visual: currentVisual }),
          })
        }
      })

      const createdRes = await fetch(proxy.url + '/__redline/api/shields', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          label: '顶部主视觉',
          selector: 'header.hero',
          boundingBox: rect,
          lockedSourceFiles: ['Panel.tsx'],
        }),
      })
      expect(createdRes.status).toBe(201)
      const zone = FreezeZoneSchema.parse(await createdRes.json())
      expect(zone.baselineRegionHash).toBeTruthy()
      expect(zone.baselineLayoutBox?.selector).toBe('header.hero')

      // 1) Visual color change inside locked zone -> visual_changed + WS shield:violation
      currentVisual = { ...currentVisual, png: 'data:image/png;base64,' + redPng.toString('base64') }
      const wsAlert = new Promise<ReturnType<typeof WsMessageSchema.parse>>((resolve) => {
        const onMsg = (raw: Buffer) => {
          const msg = WsMessageSchema.parse(JSON.parse(raw.toString()))
          if (msg.type === 'shield:violation') { ws.off('message', onMsg); resolve(msg) }
        }
        ws.on('message', onMsg)
      })
      const cap1Res = await fetch(proxy.url + '/__redline/api/snapshots', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label: '变色测试' }),
      })
      expect(cap1Res.status).toBe(201)
      const cap1 = await cap1Res.json() as { snapshot_id: string, freeze_violations?: { reason: string, zoneId: string }[] }
      expect(cap1.freeze_violations).toHaveLength(1)
      expect(cap1.freeze_violations?.[0]).toMatchObject({ zoneId: zone.id, reason: 'visual_changed' })
      const pushed = await wsAlert
      expect(pushed.type).toBe('shield:violation')
      if (pushed.type === 'shield:violation') {
        expect(pushed.violations[0]).toMatchObject({ zoneId: zone.id, reason: 'visual_changed', affectedFiles: ['Panel.tsx'] })
      }

      // 2) Layout shift -> layout_shift
      currentVisual = {
        ...currentVisual,
        png: 'data:image/png;base64,' + darkPng.toString('base64'),
        layoutBoxes: [{ ...box, rect: { ...rect, y: rect.y + 18 } }],
      }
      const cap2 = await (await fetch(proxy.url + '/__redline/api/snapshots', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label: '位移测试' }),
      })).json() as { freeze_violations?: { reason: string, deltaMetrics: { dy?: number } }[] }
      expect(cap2.freeze_violations?.[0]).toMatchObject({ reason: 'layout_shift', deltaMetrics: { dy: 18 } })

      // 3) Element missing -> element_missing
      const missingFrame = TimelineSchema.parse(
        await (await fetch(proxy.url + '/__redline/api/snapshots')).json(),
      ).frames.at(-1)!
      const missingViolations = detectFreezeViolations(
        [zone],
        { ...missingFrame, layoutBoxes: [] },
        new Map([[zone.baselineSnapshotId, missingFrame]]),
        darkPng,
      )
      expect(missingViolations).toMatchObject([{ zoneId: zone.id, reason: 'element_missing' }])
    } finally {
      ws.terminate()
    }
  }, 20_000)

  it.each(['git', 'blobs'] as const)(
    'restores ONLY locked FileA while keeping unlocked FileB changes intact, creates auto-backup and keeps Git clean (%s)',
    async (mode) => {
      const root = await project()
      let git: ((...args: string[]) => Promise<{ stdout: string }>) | undefined
      if (mode === 'git') {
        git = await initGitRepo(root)
      } else {
        await writeFile(join(root, 'FileA.tsx'), 'export const FileA = () => <header>Original A</header>\n')
        await writeFile(join(root, 'FileB.tsx'), 'export const FileB = () => <main>Original B</main>\n')
      }
      const initialLog = git ? (await git('log', '--oneline')).stdout : ''

      const studio = new Studio(root)
      const zone = await studio.createFreezeZone({
        label: 'Header Lock',
        selector: 'header',
        boundingBox: { x: 0, y: 0, width: 400, height: 64 },
        lockedSourceFiles: ['FileA.tsx'],
      })

      // Simultaneously modify locked FileA and unlocked FileB
      await writeFile(join(root, 'FileA.tsx'), 'export const FileA = () => <header>BROKEN A</header>\n')
      await writeFile(join(root, 'FileB.tsx'), 'export const FileB = () => <main>GOOD NEW FEATURE B</main>\n')

      const result = await studio.restoreFreezeZoneFiles({ zone_id: zone.id })
      expect(result.zone_id).toBe(zone.id)
      expect(result.restored_files).toEqual(['FileA.tsx'])
      expect(result.baseline_snapshot_id).toBe(zone.baselineSnapshotId)

      // FileA is restored to baseline, FileB retains its new edit
      expect(await readFile(join(root, 'FileA.tsx'), 'utf8')).toBe('export const FileA = () => <header>Original A</header>\n')
      expect(await readFile(join(root, 'FileB.tsx'), 'utf8')).toBe('export const FileB = () => <main>GOOD NEW FEATURE B</main>\n')

      // Auto-backup frame exists in timeline
      const timeline = await studio.machine.timeline()
      const backup = timeline.frames.find((frame) => frame.id === result.backup_snapshot_id)
      expect(backup?.label).toBe('Auto-backup before shield restore')

      if (git) {
        // Git log unchanged, .redline excluded, FileA is clean and only FileB shows modified
        expect((await git('log', '--oneline')).stdout).toBe(initialLog)
        const status = (await git('status', '--short')).stdout.trim()
        expect(status).toBe('M FileB.tsx')
        // Reverting FileB leaves 100% clean git status
        await git('checkout', '--', 'FileB.tsx')
        expect((await git('status', '--short')).stdout.trim()).toBe('')
      }
    },
    20_000,
  )

  describe.each(['stdio', 'http'] as const)('MCP freeze shield tools and guardrail injection over %s', (transport) => {
    it('lists freeze zones, injects guardrails into get_pending_annotations and executes partial restore', async () => {
      const root = await project()
      const git = await initGitRepo(root)
      const proxy = await proxyFor('http://127.0.0.1:1', { root })

      // Create an annotation and a freeze zone locking FileA.tsx
      await fetch(proxy.url + '/__redline/api/annotations', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(annotation()),
      })
      const zone = FreezeZoneSchema.parse(await (await fetch(proxy.url + '/__redline/api/shields', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          label: '核心定价区',
          selector: 'section.pricing',
          boundingBox: { x: 0, y: 0, width: 320, height: 180 },
          lockedSourceFiles: ['FileA.tsx'],
        }),
      })).json())

      const client = new Client({ name: 'shield-mcp-test', version: '1' })
      try {
        await client.connect(transport === 'stdio'
          ? stdio(root)
          : new StreamableHTTPClientTransport(new URL('/__redline/mcp', proxy.url)))

        // 1) list_freeze_zones
        const listed = await client.callTool({ name: 'list_freeze_zones', arguments: {} })
        expect(listed.isError).not.toBe(true)
        const zonesOut = ListFreezeZonesOutputSchema.parse(listed.structuredContent)
        expect(zonesOut.zones).toEqual([zone])

        // 2) get_pending_annotations injects guardrail + active_freeze_zones
        const pendingRes = await client.callTool({ name: 'get_pending_annotations', arguments: {} })
        expect(pendingRes.isError).not.toBe(true)
        const pending = PendingOutputSchema.parse(pendingRes.structuredContent)
        expect(pending.active_freeze_zones).toEqual([zone])
        expect(pending.annotations[0]?.instruction_guardrail).toContain('FileA.tsx')
        expect(pending.annotations[0]?.instruction_guardrail).toContain('核心定价区')

        // 3) Modify FileA (locked) and FileB (unlocked), then call restore_freeze_zone_files
        await writeFile(join(root, 'FileA.tsx'), 'corrupted A\n')
        await writeFile(join(root, 'FileB.tsx'), 'valid B edit\n')

        const restoredRes = await client.callTool({
          name: 'restore_freeze_zone_files',
          arguments: { zone_id: zone.id },
        })
        expect(restoredRes.isError).not.toBe(true)
        const restored = RestoreFreezeZoneOutputSchema.parse(restoredRes.structuredContent)
        expect(restored.restored_files).toEqual(['FileA.tsx'])
        expect(await readFile(join(root, 'FileA.tsx'), 'utf8')).toContain('Original A')
        expect(await readFile(join(root, 'FileB.tsx'), 'utf8')).toBe('valid B edit\n')
        expect((await git('status', '--short')).stdout.trim()).toBe('M FileB.tsx')
      } finally {
        await client.close()
      }
    }, 20_000)
  })
})
