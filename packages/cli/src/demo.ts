import { once } from 'node:events'
import { existsSync, mkdtempSync } from 'node:fs'
import { lstat, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { captureVisualSnapshot, startProxy } from '@redline/core'
import { display, onShutdown } from './terminal.js'

const original = '[data-bug="cta"] { align-self: flex-start; border-radius: 24px }\n'
const centered = '[data-bug="cta"] { align-self: center; border-radius: 4px }\n'
const rule = '/__redline/demo.css'

// Keep the demo controls out of the captured page and layout comparison.
const controls = `<script type="module">
  const host = document.createElement('redline-demo')
  const ui = document.body.appendChild(host).attachShadow({ mode: 'open' })
  ui.innerHTML = '<style>' +
    'button { position:fixed; bottom:22px; left:18px; z-index:1000; padding:12px 16px; color:#efeaff; font:500 13px system-ui;' +
    'border:1px solid #ffffff38; border-radius:14px; background:#211d32f5; box-shadow:0 6px 24px #0004; cursor:pointer }' +
    'button:hover { border-color:#b497ff } button:disabled { cursor:progress }' +
    '@media(max-width:720px){ button { bottom:82px; left:12px } }' +
    '</style><button aria-keyshortcuts="Shift+D" aria-live="polite">Shift+D · 调整 Pro 按钮</button>'
  const button = ui.querySelector('button')
  const style = document.head.appendChild(document.createElement('style'))
  async function toggle() {
    if (button.disabled) return
    button.disabled = true
    button.textContent = '正在保存原图…'
    try {
      const cta = document.querySelector('[data-bug="cta"]')
      const bounds = cta.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > innerHeight - 130) cta.scrollIntoView({ block: 'center' })
      const response = await fetch('${rule}', { method: 'POST', headers: { 'x-redline-demo': 'toggle' } })
      if (!response.ok) throw new Error()
      style.textContent = await response.text()
      button.textContent = '正在拍摄新画面…'
      for (let i = 0; i < 35; i++) {
        await new Promise(resolve => setTimeout(resolve, 300))
        const { frames } = await (await fetch('/__redline/api/snapshots')).json()
        const frame = frames.find(item => item.parentId === response.headers.get('x-redline-before'))
        if (frame) {
          if (!frame.visualCaptured) throw new Error()
          button.textContent = 'Alt+T 对比 · Shift+D 再试'
          return
        }
      }
      throw new Error()
    } catch {
      button.textContent = '请保持页面可见 · 点击重试'
    } finally {
      button.disabled = false
    }
  }
  button.onclick = toggle
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey ||
        event.metaKey || !event.shiftKey || event.code !== 'KeyD') return
    if (event.composedPath().some(el => el.isContentEditable || el.matches?.('input, textarea, select'))) return
    event.preventDefault()
    toggle()
  }, { capture: true })
</script>`

// Only serve the bundled application. Request paths never reach the filesystem.
async function loadPlayground(playground: URL) {
  const files = new Map<string, { type: string, data: Buffer | string }>()
  const html = (await readFile(new URL('index.html', playground), 'utf8'))
    .replace('</head>', `<link rel="stylesheet" href="${rule}"></head>`)
    .replace('</body>', controls + '</body>')
  files.set('/', { type: 'text/html', data: html })
  files.set('/index.html', { type: 'text/html', data: html })
  files.set('/strata.svg', { type: 'image/svg+xml', data: await readFile(new URL('strata.svg', playground)) })
  for (const name of await readdir(new URL('assets/', playground))) {
    if (!/^[\w.-]+\.(js|css)$/.test(name)) continue
    const type = name.endsWith('.css') ? 'text/css' : 'text/javascript'
    files.set('/assets/' + name, { type, data: await readFile(new URL('assets/' + name, playground)) })
  }
  return files
}

// Core excludes .redline in the nearest Git repository. A custom TMPDIR
// inside a checkout must never cause an edit to that project's info/exclude.
async function temporaryBase() {
  for (const candidate of process.platform === 'win32' ? [tmpdir()] : [tmpdir(), '/tmp']) {
    const base = await realpath(candidate)
    for (let dir = base; !existsSync(join(dir, '.git')); dir = dirname(dir)) {
      if (dirname(dir) === dir) return base
    }
  }
  throw new Error('请选择 Git 仓库以外的系统临时目录。')
}

export async function demo(playground: URL, overlay: URL, open: boolean): Promise<void> {
  const files = await loadPlayground(playground)
  const root = mkdtempSync(join(await temporaryBase(), 'redline-demo-'))
  const css = join(root, 'demo.css')
  let proxy: Awaited<ReturnType<typeof startProxy>> | undefined
  let edit: Promise<void> | undefined
  let stopping = false

  async function readRule() {
    if (!(await lstat(css)).isFile()) throw new Error('Unsafe demo CSS')
    const value = await readFile(css, 'utf8')
    if (value !== original && value !== centered) throw new Error('Unexpected demo CSS')
    return value
  }
  async function toggle(res: ServerResponse) {
    const before = await readRule()
    const frame = await captureVisualSnapshot(root, before === original ? 'Pro · 调整前' : 'Pro · 居中')
    if (!frame.visual_captured || stopping || await readRule() !== before) {
      res.writeHead(409).end()
      return
    }
    const next = before === original ? centered : original
    await writeFile(css, next)
    res.writeHead(200, { 'content-type': 'text/css', 'x-redline-before': frame.snapshot_id }).end(next)
  }

  async function serve(req: IncomingMessage, res: ServerResponse) {
    const path = req.url?.split('?')[0] ?? ''
    res.setHeader('cache-control', 'no-store')
    if (path === rule && req.method === 'POST') {
      if (!proxy || req.headers.origin !== proxy.url || req.headers['x-redline-demo'] !== 'toggle') {
        return res.writeHead(403).end()
      }
      if (stopping || edit) return res.writeHead(409).end()
      edit = toggle(res).finally(() => { edit = undefined })
      return edit
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    const file = path === rule ? { type: 'text/css', data: await readRule() } : files.get(path)
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': file.type + '; charset=utf-8' }).end(file.data)
  }

  const server = createServer((req, res) => {
    void serve(req, res).catch(() => res.writeHead(500).end())
  })
  async function start() {
    await writeFile(css, original, { flag: 'wx' })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Cannot start the demo server')
    proxy = await startProxy({ root, target: 'http://127.0.0.1:' + address.port }, overlay)
    if (stopping) return
    display(proxy, open)
    process.stdout.write('  演示 · Shift+D 调整 Pro 按钮，拍帧后按 Alt+T 对比或回滚。\n' +
      '  按 Ctrl+C 退出并清理临时项目、批注和快照。\n\n')
  }
  async function close() {
    const stopped = new Promise<void>(resolve => server.close(() => resolve()))
    server.closeAllConnections()
    try { await Promise.all([stopped, proxy?.close(), edit?.catch(() => {})]) }
    finally { await rm(root, { recursive: true, force: true, maxRetries: 3 }) }
  }
  const ready = start()
  onShutdown(async () => {
    stopping = true
    await ready.then(close, () => {})
  })
  try { await ready }
  catch (error) { await close(); throw error }
}
