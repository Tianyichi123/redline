import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import {
  AcknowledgeOutputSchema, AnnotationRecordSchema, DomFingerprintSchema, PendingOutputSchema,
  STYLE_KEYS, WsMessageSchema, type DomFingerprint,
} from '@redline/protocol'
import {
  detectStyleSystem, enrichTailwindHints, startProxy, toTailwindHint,
} from '../src/index.js'

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const dirs = new Set<string>()
const closers: Array<() => Promise<void>> = []

afterEach(async () => {
  while (closers.length) await closers.pop()!()
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  dirs.clear()
})

async function workspace(prefix = 'redline-scrub-') {
  const root = await mkdtemp(join(tmpdir(), prefix))
  dirs.add(root)
  return root
}

function makeTarget(classList: string[], selector = 'button.cta'): DomFingerprint {
  return DomFingerprintSchema.parse({
    tag: 'button',
    selector,
    classList,
    parents: [{ tag: 'div', classList: ['panel'] }],
    text: 'Start now',
    rect: { x: 0, y: 0, width: 1, height: 1 },
    styles: Object.fromEntries(STYLE_KEYS.map((k) => [k, k === 'display' ? 'flex' : '0px'])),
  })
}

describe('Tailwind semantic mapper', () => {
  it('maps standard scale values to canonical Tailwind utility classes', () => {
    expect(toTailwindHint('borderRadius', '8px')).toBe('rounded-lg')
    expect(toTailwindHint('border-radius', '12px')).toBe('rounded-xl')
    expect(toTailwindHint('borderRadius', '9999px')).toBe('rounded-full')
    expect(toTailwindHint('gap', '16px')).toBe('gap-4')
    expect(toTailwindHint('padding', '12px')).toBe('p-3')
    expect(toTailwindHint('padding', '8px 16px')).toBe('py-2 px-4')
    expect(toTailwindHint('margin', '-8px')).toBe('-m-2')
    expect(toTailwindHint('fontSize', '14px')).toBe('text-sm')
    expect(toTailwindHint('lineHeight', '1.5')).toBe('leading-normal')
    expect(toTailwindHint('lineHeight', '24px')).toBe('leading-6')
    expect(toTailwindHint('opacity', '0.75')).toBe('opacity-75')
    expect(toTailwindHint('color', 'rgb(255, 255, 255)')).toBe('text-white')
    expect(toTailwindHint('backgroundColor', 'rgba(0, 0, 0, 0)')).toBe('bg-transparent')
  })

  it('falls back to arbitrary Tailwind value syntax for off-scale values', () => {
    expect(toTailwindHint('borderRadius', '14px')).toBe('rounded-[14px]')
    expect(toTailwindHint('padding', '13px')).toBe('p-[13px]')
    expect(toTailwindHint('gap', '18px')).toBe('gap-[18px]')
    expect(toTailwindHint('fontSize', '15px')).toBe('text-[15px]')
    expect(toTailwindHint('lineHeight', '1.4')).toBe('leading-[1.4]')
    expect(toTailwindHint('opacity', '0.33')).toBe('opacity-[0.33]')
    expect(toTailwindHint('color', 'rgb(255, 69, 58)')).toBe('text-[#ff453a]')
    expect(toTailwindHint('backgroundColor', '#1a2b3c')).toBe('bg-[#1a2b3c]')

    const enriched = enrichTailwindHints([
      { property: 'borderRadius', before: '4px', after: '14px' },
      { property: 'gap', before: '8px', after: '16px' },
    ])
    expect(enriched).toEqual([
      { property: 'borderRadius', before: '4px', after: '14px', tailwindHint: 'rounded-[14px]' },
      { property: 'gap', before: '8px', after: '16px', tailwindHint: 'gap-4' },
    ])
  })
})

describe('Style system sniffer', () => {
  it('detects Tailwind workspaces and utility classes', async () => {
    const root = await workspace()
    await writeFile(join(root, 'package.json'), JSON.stringify({ devDependencies: { tailwindcss: '^4.0.0' } }))
    await mkdir(join(root, 'src'), { recursive: true })
    await writeFile(join(root, 'src/Card.tsx'), 'export const Card = () => <button className="px-4 py-2 rounded-lg">Go</button>\n')
    expect(await detectStyleSystem(root, makeTarget(['px-4', 'py-2', 'rounded-lg']), 'src/Card.tsx', 1)).toBe('tailwind')
  })

  it('detects CSS Modules from source imports and hashed classes', async () => {
    const root = await workspace()
    await mkdir(join(root, 'src'), { recursive: true })
    await writeFile(join(root, 'src/Card.module.css'), '.cta { border-radius: 8px; }\n')
    await writeFile(join(root, 'src/Card.tsx'), [
      "import styles from './Card.module.css'",
      'export const Card = () => <button className={styles.cta}>Go</button>',
    ].join('\n'))
    expect(await detectStyleSystem(root, makeTarget(['Card_cta__9xK2a']), 'src/Card.tsx', 2)).toBe('css_modules')
  })

  it('detects plain CSS and inline style cleanly', async () => {
    const cssRoot = await workspace()
    await mkdir(join(cssRoot, 'src'), { recursive: true })
    await writeFile(join(cssRoot, 'src/Card.css'), '.cta { padding: 8px; }\n')
    await writeFile(join(cssRoot, 'src/Card.tsx'), [
      "import './Card.css'",
      'export const Card = () => <button className="cta">Go</button>',
    ].join('\n'))
    expect(await detectStyleSystem(cssRoot, makeTarget(['cta']), 'src/Card.tsx', 2)).toBe('plain_css')

    const inlineRoot = await workspace()
    await mkdir(join(inlineRoot, 'src'), { recursive: true })
    await writeFile(join(inlineRoot, 'src/Box.tsx'), 'export const Box = () => <div style={{ padding: 12 }}>Hi</div>\n')
    expect(await detectStyleSystem(inlineRoot, makeTarget([]), 'src/Box.tsx', 1)).toBe('inline_style')
  })
})

describe('style_scrub API, MCP guardrail & WS acknowledgement end-to-end', () => {
  it('enriches style_scrub submissions with Tailwind hints, serves scrubber.js, exposes MCP guardrail, and broadcasts annotation:acknowledged', async () => {
    const root = await workspace()
    await writeFile(join(root, 'package.json'), JSON.stringify({ devDependencies: { tailwindcss: '^4.0.0' } }))
    await mkdir(join(root, 'src'), { recursive: true })
    await writeFile(join(root, 'src/Hero.tsx'), [
      'export function Hero() {',
      '  return <button className="cta px-3 rounded">Start now</button>',
      '}',
    ].join('\n'))

    const upstream = createServer((_, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<!doctype html><html><body><button class="cta px-3 rounded">Start now</button></body></html>')
    })
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
    closers.push(() => new Promise<void>((resolve) => upstream.close(() => resolve())))
    const upPort = (upstream.address() as { port: number }).port

    const proxy = await startProxy({ root, target: `http://127.0.0.1:${upPort}`, proxyPort: 4510, autoIncrement: true })
    closers.push(() => proxy.close())

    // Lazy-loaded scrubber bundle must be served over HTTP
    const bundleRes = await fetch(proxy.url + '/__redline/scrubber.js')
    expect(bundleRes.status).toBe(200)
    expect(bundleRes.headers.get('content-type')).toContain('text/javascript')
    expect(await bundleRes.text()).toContain('__redlineScrubberFactory')

    // Connect WS to observe annotation:created and annotation:acknowledged
    const ws = new WebSocket(proxy.url.replace('http', 'ws') + '/__redline/ws')
    closers.push(async () => { ws.terminate() })
    await once(ws, 'open')
    const events: ReturnType<typeof WsMessageSchema.parse>[] = []
    ws.on('message', (raw) => events.push(WsMessageSchema.parse(JSON.parse(String(raw)))))

    const target = makeTarget(['cta', 'px-3', 'rounded'])
    const submitRes = await fetch(proxy.url + '/__redline/api/annotations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'style_scrub',
        style_scrub: {
          selector: target.selector,
          source_location: null,
          source_confidence: 'unknown',
          style_system: 'unknown',
          changes: [
            { property: 'borderRadius', before: '4px', after: '8px' },
            { property: 'gap', before: '8px', after: '18px' },
          ],
        },
        pageUrl: proxy.url + '/',
        capture: 'dom',
        viewport: { width: 1, height: 1, dpr: 1, scrollX: 0, scrollY: 0 },
        crop: { x: 0, y: 0, width: 1, height: 1 },
        strokes: [],
        targets: [target],
        png: tinyPng,
      }),
    })
    expect(submitRes.status).toBe(201)
    const record = AnnotationRecordSchema.parse(await submitRes.json())
    expect(record.kind).toBe('style_scrub')
    expect(record.style_scrub).toMatchObject({
      selector: 'button.cta',
      style_system: 'tailwind',
      changes: [
        { property: 'borderRadius', before: '4px', after: '8px', tailwindHint: 'rounded-lg' },
        { property: 'gap', before: '8px', after: '18px', tailwindHint: 'gap-[18px]' },
      ],
    })
    expect(record.style_scrub?.source_location).toContain('Hero.tsx')

    // Query via MCP HTTP client
    const client = new Client({ name: 'scrubber-e2e', version: '1' })
    const transport = new StreamableHTTPClientTransport(new URL(proxy.url + '/__redline/mcp'))
    await client.connect(transport)
    closers.push(() => client.close())

    const pendingRaw = await client.callTool({ name: 'get_pending_annotations', arguments: {} })
    const pendingText = (pendingRaw.content as Array<{ type: string, text?: string }>).find((c) => c.type === 'text')?.text ?? '{}'
    const pending = PendingOutputSchema.parse(JSON.parse(pendingText))
    expect(pending.annotations).toHaveLength(1)
    const entry = pending.annotations[0]!
    expect(entry.kind).toBe('style_scrub')
    expect(entry.style_scrub?.style_system).toBe('tailwind')
    expect(entry.style_scrub?.changes[0]?.tailwindHint).toBe('rounded-lg')
    expect(entry.style_scrub?.changes[1]?.tailwindHint).toBe('gap-[18px]')
    expect(entry.instruction_guardrail).toContain('[STYLE SCRUB')
    expect(entry.instruction_guardrail).toContain('borderRadius: 4px -> 8px [Tailwind: rounded-lg]')
    expect(entry.instruction_guardrail).toContain('gap: 8px -> 18px [Tailwind: gap-[18px]]')

    // Acknowledge via MCP and verify annotation:acknowledged WS broadcast
    const ackRaw = await client.callTool({
      name: 'acknowledge_annotation',
      arguments: { annotation_id: record.id, summary: 'Applied rounded-lg and gap-[18px]' },
    })
    const ackText = (ackRaw.content as Array<{ type: string, text?: string }>).find((c) => c.type === 'text')?.text ?? '{}'
    expect(AcknowledgeOutputSchema.parse(JSON.parse(ackText))).toMatchObject({
      annotation_id: record.id, status: 'resolved',
    })

    // Wait briefly for WS frames to arrive
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(events.some((e) => e.type === 'annotation:created' && e.payload.kind === 'style_scrub')).toBe(true)
    expect(events.some((e) => e.type === 'annotation:resolved' && e.payload.id === record.id)).toBe(true)
    expect(events.some((e) => e.type === 'annotation:acknowledged' && e.payload.id === record.id)).toBe(true)
  })
})
