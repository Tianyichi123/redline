import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { cp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { CaptureInputSchema, CaptureOutputSchema } from '@redline/protocol'
import { display, onShutdown } from '../packages/cli/src/terminal.ts'
import { root, startPlayground } from './servers.ts'

const { values } = parseArgs({ options: { 'no-open': { type: 'boolean' } } })
const workspace = mkdtempSync(join(realpathSync(tmpdir()), 'redline-demo-'))
const project = join(workspace, 'playground')
// Vite may call process.exit() from its own SIGTERM handler before an async
// directory removal finishes. Keep cleanup synchronous and scoped to this run.
process.once('exit', () => rmSync(workspace, { recursive: true, force: true, maxRetries: 3 }))
let stopping = false
let edit: Promise<void> | undefined

// A real edit, HMR event, code snapshot and restore, all confined to a
// disposable source copy. The fixture's three visual bugs stay in the checkout.
async function startDemo() {
  await cp(join(root, '../tsconfig.base.json'), join(workspace, 'tsconfig.base.json'))
  for (const path of ['src', 'public', 'package.json', 'index.html', 'vite.config.ts', 'tsconfig.json']) {
    await cp(join(root, path), join(project, path), { recursive: true })
  }
  await symlink(join(root, 'node_modules'), join(project, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
  const html = join(project, 'index.html')
  const shortcut = `<script type="module">
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          !event.shiftKey || event.code !== 'KeyD') return
      if (event.composedPath().some(el => el.isContentEditable || el.matches?.('input,textarea,select'))) return
      event.preventDefault()
      import.meta.hot?.send('redline:demo:toggle')
    }, { capture: true })
  </script>`
  await writeFile(html, (await readFile(html, 'utf8')).replace('</body>', shortcut + '</body>'))
  const css = join(project, 'src', 'styles.css')
  const original = '[data-bug="cta"] { align-self: flex-start; border-radius: 24px }'
  const fixed = '[data-bug="cta"] { align-self: center; border-radius: 6px }'
  if (stopping) return
  const { proxy, vite, close } = await startPlayground(workspace, project)
  if (stopping) return close
  async function toggle() {
    const source = await readFile(css, 'utf8')
    const undo = source.includes(fixed)
    const next = source.replace(undo ? fixed : original, undo ? original : fixed)
    if (next === source) throw new Error('Demo rule changed. Keeping your edits.')
    const response = await fetch(proxy.url + '/__redline/api/snapshots', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(CaptureInputSchema.parse({ label: undo ? 'Pro · centered' : 'Pro · before' })),
    })
    if (!response.ok) throw new Error('Could not save the demo baseline')
    const baseline = CaptureOutputSchema.parse(await response.json())
    if (!baseline.visual_captured) throw new Error('Keep the Redline tab visible, then press Shift+D again.')
    if (stopping || await readFile(css, 'utf8') !== source) return
    await writeFile(css, next)
    process.stdout.write('  CSS updated · wait for auto-capture, then compare the last two frames with Alt+T.\n')
  }
  vite.ws.on('redline:demo:toggle', () => {
    if (stopping || edit) return
    edit = toggle().catch((error: unknown) => { process.stderr.write(String(error) + '\n') })
      .finally(() => { edit = undefined })
  })
  display(proxy, !values['no-open'])
  process.stdout.write('  Demo · Circle the Pro CTA, draw an arrow, then press Shift+D to toggle its CSS.\n' +
    '  This temporary workspace and its timeline are removed on exit.\n\n')
  return close
}

const ready = startDemo()
onShutdown(async () => {
  stopping = true
  const close = await ready
  await close?.()
  await edit
})
await ready
