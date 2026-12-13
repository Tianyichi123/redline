import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { STYLE_KEYS, AnnotationRequestSchema, DomFingerprintSchema } from '@redline/protocol'

const cleanup = new Set<string>()
afterEach(async () => {
  for (const dir of cleanup) await rm(dir, { recursive: true, force: true })
  cleanup.clear()
})

export async function project() {
  const root = await mkdtemp(join(tmpdir(), 'redline-annotation-'))
  cleanup.add(root)
  await writeFile(join(root, 'Panel.tsx'), [
    'export function Panel() {', '  return <div className="controls">',
    '    <button', '      className="go special"', '      onClick={() => choose()}>',
    '      开始体验', '    </button>', '  </div>', '}',
  ].join('\n'))
  return root
}

export function button() {
  return DomFingerprintSchema.parse({
    tag: 'button', selector: 'button.go', classList: ['go', 'special'],
    parents: [{ tag: 'div', classList: ['controls'] }], text: '开始体验',
    rect: { x: 0, y: 0, width: 1, height: 1 },
    styles: Object.fromEntries(STYLE_KEYS.map((key) => [key, key === 'display' ? 'flex' : '0px'])),
  })
}

export function annotation() {
  return AnnotationRequestSchema.parse({
    pageUrl: 'http://127.0.0.1:4399/demo', capture: 'dom',
    viewport: { width: 1, height: 1, dpr: 1, scrollX: 0, scrollY: 0 },
    crop: { x: 0, y: 0, width: 1, height: 1 },
    strokes: [{ type: 'pen', points: [{ x: 0, y: 0, width: 3 }] }],
    targets: [button()],
    png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  })
}
