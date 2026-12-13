import type { SnapshotFrame } from '@redline/protocol'
import { clamp } from '../geometry.js'
import { tr } from '../i18n.js'
import { snapshots } from './api.js'
import { Comparison, comparison, imagePath } from './compare.js'
import { comparisonPair } from './pairs.js'
import css from './panel.css'

type Actions = {
  closed: () => void
  restored: (id: string) => void
  message: (text: string, warning?: boolean) => void
}

function relativeTime(date: string) {
  const elapsed = Math.max(0, Date.now() - Date.parse(date)) / 1000
  if (elapsed < 60) return tr('刚刚', 'just now')
  if (elapsed < 3600) return Math.floor(elapsed / 60) + tr(' 分钟前', 'm ago')
  if (elapsed < 86400) return Math.floor(elapsed / 3600) + tr(' 小时前', 'h ago')
  return Math.floor(elapsed / 86400) + tr(' 天前', 'd ago')
}
const buildMarkup = () => `
  <div class="tm-scrim" data-do="reset"></div>
  ${comparison()}
  <div class="tm-tray">
    <div class="tm-bar">
      <div class="tm-brand"><svg viewBox="0 0 24 24"><path d="M3 11a9 9 0 1 1 2.5 7M3 5v6h6M12 7v5l3.5 2"/></svg>${tr('时光机', 'Time Machine')} <span></span></div>
      <span class="tm-guide">${tr('任选两帧对比 · ← → 切换', 'Pick 2 frames · ← → step')}</span>
      <button data-do="review" title="${tr('对比当前帧与同一分支、页面及视口的上一张截图', 'Compare current frame with previous matching capture')}">
        <svg viewBox="0 0 24 24"><path d="M12 2v20M8 5H4v14h4m8-14h4V5h-4m-9 7h10m-2-2 2 2-2 2"/></svg>${tr('一键对比', 'Smart compare')}
      </button>
      <div class="tm-shoot">
        <input maxlength="160" aria-label="${tr('快照名称', 'Snapshot label')}" placeholder="${tr('快照名称（选填）', 'Label (optional)')}">
        <button data-do="capture"><svg viewBox="0 0 24 24"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg>${tr('拍帧', 'Capture')}</button>
      </div>
      <button class="tm-restore" data-do="restore" aria-label="Restore Visual State" title="Restore Visual State" disabled>
        <svg viewBox="0 0 24 24"><path d="m8 4-5 5 5 5M3 9h12a5.5 5.5 0 0 1 0 11H9"/></svg><span>${tr('恢复所选帧', 'Restore frame')}</span>
      </button>
      <button class="tm-x" data-do="close" aria-label="${tr('关闭时光机', 'Close Time Machine')}" title="${tr('关闭 · Esc', 'Close · Esc')}">×</button>
    </div>
    <div class="tm-rail">
      <button class="tm-nav" data-do="prev" aria-label="${tr('上一帧', 'Previous frame')}"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg></button>
      <div class="tm-film" role="group" aria-label="${tr('快照胶片轴', 'Snapshot filmstrip')}"></div>
      <button class="tm-nav" data-do="next" aria-label="${tr('下一帧', 'Next frame')}"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>
    </div>
    <div class="tm-confirm" hidden role="alertdialog" aria-label="${tr('确认回滚', 'Confirm restore')}">
      <strong></strong><p>${tr('将覆盖当前工作区的改动。回滚前会自动保存一帧备份，随时可以恢复。', 'Replaces eligible workspace files. An automatic backup frame is saved first so you can undo anytime.')}</p>
      <div><button data-do="cancel">${tr('取消', 'Cancel')}</button><button data-do="confirm">Restore Visual State</button></div>
    </div>
  </div>`

export class TimeMachinePanel {
  private el = document.createElement('section')
  private film: HTMLElement
  private confirm: HTMLElement
  private label: HTMLInputElement
  private compare: Comparison
  private frames: SnapshotFrame[] = []
  private selected: string[] = []
  // null targets the active branch head. A manual selection cancels a pending review.
  private reviewTarget: string | null | undefined
  private current: string | null = null
  private busy = false
  private version = 0
  private clock = 0

  constructor(root: ShadowRoot, private actions: Actions) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
    this.el.hidden = true
    this.el.className = 'tm'
    this.el.setAttribute('aria-label', tr('视觉时光机', 'Visual Time Machine'))
    this.el.innerHTML = buildMarkup()
    root.append(this.el)
    this.film = this.get('.tm-film')
    this.confirm = this.get('.tm-confirm')
    this.label = this.get<HTMLInputElement>('.tm-shoot input')
    this.compare = new Comparison(this.el)
    this.el.onclick = (event) => {
      const item = event.target instanceof Element && event.target.closest<HTMLElement>('[data-do]')
      if (item && !this.busy) this.action(item.dataset.do!, item.dataset.id)
    }
    this.film.addEventListener('wheel', (event) => {
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY) || this.film.scrollWidth <= this.film.clientWidth) return
      event.preventDefault()
      this.film.scrollBy({ left: event.deltaY, behavior: 'instant' })
    }, { passive: false })
  }

  private get<T extends HTMLElement = HTMLElement>(key: string) { return this.el.querySelector<T>(key)! }
  get opened() { return !this.el.hidden }

  private reveal() {
    if (this.opened) return
    this.el.hidden = false
    this.get('[data-do=close]').focus({ preventScroll: true })
    this.clock = window.setInterval(() => this.times(), 30_000)
  }

  open() {
    if (this.opened) return
    this.reveal()
    void this.refresh()
  }

  async review(id?: string): Promise<void> {
    if (this.busy) return
    this.reveal()
    this.confirm.hidden = true
    this.reviewTarget = id ?? null
    await this.refresh()
  }

  close() {
    if (!this.opened || this.busy) return
    window.clearInterval(this.clock)
    this.confirm.hidden = this.el.hidden = true
    this.selected = []
    this.reviewTarget = undefined
    this.version++
    this.compare.show([], [])
    this.el.classList.remove('viewing')
    this.actions.closed()
  }

  key(e: KeyboardEvent) {
    const focus = e.composedPath()[0]
    if (e.isComposing || !this.opened || this.busy) return
    if (e.key === 'Escape') {
      if (!this.confirm.hidden) this.confirm.hidden = true
      else if (this.compare.detailsOpen) this.compare.closeDetails()
      else if (this.selected.length) this.action('reset')
      else this.close()
    } else if (!this.confirm.hidden) return
    else if (e.key === 'Enter' && focus === this.label) this.action('capture')
    else if (focus instanceof HTMLInputElement || (focus instanceof Element && focus.matches('[role=slider]'))) return
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.step(e.key === 'ArrowLeft' ? -1 : 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  async refresh() {
    if (!this.opened) return
    const version = ++this.version
    try {
      const data = await snapshots.timeline()
      if (version !== this.version) return
      this.frames = data.frames
      this.current = data.currentId
      if (this.reviewTarget !== undefined) {
        const targetId = this.reviewTarget ?? this.current
        const target = this.frames.find(frame => frame.id === targetId)
        const pair = comparisonPair(data, this.reviewTarget ?? undefined)
        this.reviewTarget = undefined
        this.selected = pair ?? (target ? [target.id] : [])
        if (!pair) {
          if (!target) this.actions.message(targetId ? tr('找不到关联的快照。', 'Linked snapshot not found.') : tr('请先拍下修改前的画面。', 'Capture a baseline frame first.'), true)
          else if (!target.visualCaptured) this.actions.message(tr('该帧仅保存了代码，无法对比画面。', 'Code-only frame cannot be compared visually.'), true)
          else this.actions.message(tr('此分支暂无同页面、同视口和滚动位置的早期截图。可手动再选一帧。', 'No earlier matching screenshot on this branch. Pick any two frames manually.'))
        }
      } else {
        this.selected = this.selected.filter((id) => this.frames.some((item) => item.id === id))
      }
      this.render()
    } catch {
      if (version !== this.version) return
      this.reviewTarget = undefined
      this.actions.message(tr('读取快照失败，请检查代理连接与本地时间轴。', 'Could not load timeline. Check proxy connection.'), true)
    }
  }

  private step(delta: number) {
    this.reviewTarget = undefined
    if (!this.frames.length) return
    const position = this.frames.findIndex((item) => item.id === (this.selected.at(-1) ?? this.current))
    const a = this.selected[0]
    let next = position + delta
    if (this.selected.length === 2 && this.frames[next]?.id === a) next += delta
    const id = this.frames[clamp(next, 0, this.frames.length - 1)]!.id
    if (this.selected.length === 2 && id === a) return
    if (this.selected.length === 2 && a && id !== a) this.selected = [a, id]
    else this.selected = [id]
    this.update()
  }

  private action(action: string, id?: string) {
    if (!this.confirm.hidden && action !== 'confirm') { this.confirm.hidden = true; return }
    this.reviewTarget = undefined
    if (action === 'review') { void this.review(); return }
    if (action === 'close') return this.close()
    if (action === 'capture' || action === 'confirm') { void this.submit(action); return }
    if (action === 'restore') {
      const index = this.frames.findIndex((f) => f.id === this.selected.at(-1))
      if (index < 0) return
      this.get('.tm-confirm strong').textContent = tr('恢复到 #' + (index + 1) + ' · ' + this.frames[index]!.label + '？', 'Restore #' + (index + 1) + ' · ' + this.frames[index]!.label + '?')
      this.confirm.hidden = false
      this.get('[data-do=cancel]').focus({ preventScroll: true })
      return
    }
    if (action === 'prev' || action === 'next') return this.step(action === 'prev' ? -1 : 1)
    if (action === 'swap' && this.selected.length === 2) this.selected = [this.selected[1]!, this.selected[0]!]
    else if (action === 'reset') this.selected = []
    else if (action === 'frame' && id) {
      if (this.selected.includes(id)) this.selected = this.selected.filter((f) => f !== id)
      else this.selected = this.selected.slice(0, 1).concat(id)
    }
    this.update()
  }

  private async submit(action: string) {
    if (this.busy) return
    this.busy = true
    const shoot = this.get<HTMLButtonElement>('[data-do=capture]')
    this.el.setAttribute('aria-busy', 'true')
    shoot.disabled = true
    this.confirm.hidden = true
    try {
      if (action === 'capture') {
        const result = await snapshots.capture(this.label.value.trim() || tr('手动拍帧', 'Manual capture'))
        this.label.value = ''
        this.selected = []
        await this.refresh()
        this.actions.message(result.visual_captured
          ? tr('快照已保存', 'Snapshot saved')
          : tr('已保存代码帧，未收到视口截图。', 'Saved code-only frame (no viewport image).'), !result.visual_captured)
      } else {
        const id = this.selected.at(-1)
        if (id) this.actions.restored((await snapshots.restore(id)).backup_snapshot_id)
      }
    } catch {
      this.actions.message(action === 'capture'
        ? tr('拍帧未完成，请检查本地连接。', 'Capture failed. Check local connection.')
        : tr('恢复未完成，请检查时间轴中的备份和代理日志。', 'Restore failed. Check backup frame and proxy log.'), true)
      await this.refresh()
    } finally {
      this.busy = false
      shoot.disabled = false
      this.el.removeAttribute('aria-busy')
    }
  }

  private times() {
    this.film.querySelectorAll('time').forEach((node, i) => {
      node.textContent = relativeTime(this.frames[i]!.timestamp)
    })
  }
  private render() {
    this.get('.tm-brand span').textContent = this.frames.length + tr(' 帧', ' frames')
    const fragment = document.createDocumentFragment()
    this.frames.forEach((frame, index) => {
      const card = document.createElement('button')
      card.className = 'tm-frame'
      card.dataset.do = 'frame'
      card.dataset.id = frame.id
      if (frame.id === this.current) card.setAttribute('aria-current', 'true')
      card.title = [frame.label, new Date(frame.timestamp).toLocaleString(), frame.promptSummary].filter(Boolean).join('\n')
      card.innerHTML = '<div class="tm-thumb"></div><div class="tm-meta"><b></b><time></time></div><strong></strong>'
      card.querySelector('b')!.textContent = '#' + String(index + 1).padStart(2, '0')
      card.querySelector('strong')!.textContent = frame.label
      const thumb = card.querySelector('.tm-thumb')!
      if (frame.visualCaptured) {
        const img = document.createElement('img')
        img.loading = 'lazy'
        img.alt = ''
        img.src = imagePath(frame.id)
        thumb.append(img)
      } else thumb.textContent = tr('仅代码', 'Code only')
      fragment.append(card)
    })
    this.film.replaceChildren(fragment)
    if (!this.frames.length) this.film.textContent = tr('拍下第一帧，或等待下一次源码改动。', 'Capture your first frame, or wait for the next edit.')
    this.times()
    this.update()
  }

  private update() {
    const focus = this.selected.at(-1)
    this.el.classList.toggle('viewing', !!focus)
    this.film.querySelectorAll<HTMLElement>('.tm-frame').forEach((card) => {
      const id = card.dataset.id!
      const order = this.selected.indexOf(id)
      card.setAttribute('aria-pressed', String(order >= 0))
      if (id === this.current) card.setAttribute('aria-description', tr('当前工作区所在帧', 'Current workspace frame'))
      card.dataset.tag = order >= 0 ? (order === 0 ? 'A' : 'B') : ''
      if (id === (focus ?? this.current)) card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    })
    const button = this.get<HTMLButtonElement>('.tm-restore')
    button.disabled = !focus
    button.querySelector('span')!.textContent = focus ? tr('恢复 #', 'Restore #') + (this.frames.findIndex((f) => f.id === focus) + 1) : tr('恢复所选帧', 'Restore frame')
    this.compare.show(this.frames, this.selected)
  }
}
