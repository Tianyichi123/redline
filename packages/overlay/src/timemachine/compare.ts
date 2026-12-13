import type { LayoutIssue, SnapshotFrame } from '@redline/protocol'
import { clamp } from '../geometry.js'
import { tr } from '../i18n.js'
import { snapshots } from './api.js'

export const imagePath = (id: string) => '/__redline/api/snapshots/' + encodeURIComponent(id) + '/image'
export const comparison = () => `
  <div class="tm-view" hidden>
    <div class="tm-view-bar">
      <strong class="tm-heading"></strong>
      <div class="tm-modes">
        <button data-mode="split" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M12 2v20M8 5H4v14h4m8-14h4v14h-4"/></svg>${tr('滑块', 'Split')}</button>
        <button data-mode="onion" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="7"/><circle cx="15" cy="12" r="7"/></svg>${tr('洋葱皮', 'Onion')}</button>
      </div>
      <button class="tm-swap" data-do="swap" title="${tr('互换 A / B 帧', 'Swap A & B frames')}"><svg viewBox="0 0 24 24"><path d="M7 7h11m-3-3 3 3-3 3M17 17H6m3 3-3-3 3-3"/></svg>${tr('互换', 'Swap')}</button>
      <a class="tm-save" download title="${tr('下载当前帧高清截图', 'Download frame PNG')}"><svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>PNG</a>
      <button class="tm-warnings" aria-pressed="true"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" stroke-dasharray="4 3"/></svg>${tr('回归框', 'Alerts')} <span>0</span></button>
      <button class="tm-details" aria-label="${tr('回归详情', 'Regression details')}" aria-expanded="false" aria-controls="tm-report">${tr('详情', 'Details')}<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
      <button class="tm-x" data-do="reset" aria-label="${tr('收起对比窗', 'Close comparison')}">×</button>
    </div>
    <div class="tm-body">
      <div class="tm-well">
        <div class="tm-screen">
          <img class="tm-base" alt="${tr('基准帧', 'Before frame')}"><img class="tm-top" alt="${tr('对比帧', 'After frame')}">
          <div class="tm-issues" aria-hidden="true"></div>
          <div class="tm-line" tabindex="0" role="slider" aria-label="${tr('画面对比分界线', 'Comparison divider')}" aria-valuemin="0" aria-valuemax="100">
            <span><svg viewBox="0 0 24 24"><path d="m8 8-4 4 4 4m8-8 4 4-4 4"/></svg></span>
          </div>
        </div>
        <div class="tm-noimage">${tr('仅保存了代码，可以恢复文件。请选择两张有截图的帧进行画面对比。', 'Code-only frame (still restorable). Pick two frames with screenshots to compare visually.')}</div>
      </div>
      <aside class="tm-report" id="tm-report" aria-label="${tr('布局回归详情', 'Layout regressions')}" hidden>
        <strong role="status"></strong>
        <div></div>
      </aside>
    </div>
    <div class="tm-legend">
      <span class="tm-a"></span>
      <label class="tm-alpha" hidden><input type="range" min="0" max="100" value="50" aria-label="${tr('对比帧透明度', 'Overlay opacity')}"><b>50%</b></label>
      <span class="tm-b"></span>
    </div>
  </div>`

export class Comparison {
  private split = 50
  private issueSplit = 100
  private alpha = 50
  private onion = false
  private issues = true
  private request = 0
  private raf = 0
  private view: HTMLElement
  private stage: HTMLElement
  private line: HTMLElement
  private top: HTMLImageElement
  private outlines: HTMLElement
  private warnings: HTMLButtonElement
  private details: HTMLButtonElement
  private report: HTMLElement
  private pair = ''

  constructor(root: HTMLElement) {
    this.view = root.querySelector('.tm-view')!
    this.stage = this.get('.tm-screen')
    this.line = this.get('.tm-line')
    this.top = this.get<HTMLImageElement>('.tm-top')
    this.outlines = this.get('.tm-issues')
    this.warnings = this.get<HTMLButtonElement>('.tm-warnings')
    this.warnings.onclick = () => this.setOutlines(!this.issues)
    this.details = this.get<HTMLButtonElement>('.tm-details')
    this.report = this.get('.tm-report')
    this.details.onclick = () => {
      if (this.detailsOpen) return this.closeDetails()
      this.report.hidden = false
      this.details.setAttribute('aria-expanded', 'true')
      this.report.querySelector('button')?.focus()
    }
    this.view.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.onclick = () => { this.onion = b.dataset.mode === 'onion'; this.mode() }
    })
    const input = this.get<HTMLInputElement>('.tm-alpha input')
    input.oninput = () => {
      this.alpha = input.valueAsNumber
      this.get('.tm-alpha b').textContent = this.alpha + '%'
      this.mode()
    }
    this.line.onkeydown = (e) => {
      const value = ({ ArrowLeft: this.divider - 2, ArrowRight: this.divider + 2, Home: 0, End: 100 } as Record<string, number>)[e.key]
      if (value === undefined) return
      e.preventDefault()
      this.move(value)
    }
    this.stage.onpointerdown = (e) => {
      if (this.onion || e.button !== 0 || !e.isPrimary || this.line.hidden) return
      e.preventDefault()
      this.line.focus({ preventScroll: true })
      const { left, width } = this.stage.getBoundingClientRect()
      this.stage.setPointerCapture(e.pointerId)
      const drag = (event: PointerEvent) => {
        if (event.pointerId === e.pointerId) this.move((event.clientX - left) / width * 100)
      }
      this.stage.onpointermove = drag
      this.stage.onlostpointercapture = () => { this.stage.onpointermove = null }
      drag(e)
    }
  }

  private get<T extends HTMLElement = HTMLElement>(selector: string) { return this.view.querySelector<T>(selector)! }
  get detailsOpen() { return !this.report.hidden }
  closeDetails() {
    this.report.hidden = true
    this.details.setAttribute('aria-expanded', 'false')
    this.highlight()
    this.details.focus({ preventScroll: true })
  }

  private setOutlines(visible: boolean) {
    this.issues = visible
    this.warnings.setAttribute('aria-pressed', String(visible))
    this.outlines.hidden = !visible
    if (!visible) this.highlight()
  }

  private highlight(selected?: HTMLButtonElement, limit = 100) {
    // Regressions belong to frame B. Reveal B temporarily without losing the user's split.
    this.issueSplit = limit
    this.paint()
    this.report.querySelectorAll('button').forEach((button, index) => {
      button.setAttribute('aria-pressed', String(button === selected))
      const box = this.outlines.children[index]
      box?.classList.remove('preview')
      box?.classList.toggle('highlight', button === selected)
    })
  }

  private get divider() { return Math.min(this.split, this.issueSplit) }
  private move(value: number) {
    this.issueSplit = 100
    this.split = clamp(value, 0, 100)
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint() })
  }
  private paint() {
    this.line.style.left = this.divider + '%'
    this.line.setAttribute('aria-valuenow', this.divider.toFixed())
    this.top.style.clipPath = this.onion ? 'none' : 'inset(0 0 0 ' + this.divider + '%)'
    this.top.style.opacity = this.onion ? String(this.alpha / 100) : '1'
  }
  private mode() {
    this.get('[data-mode=split]').setAttribute('aria-pressed', String(!this.onion))
    this.get('[data-mode=onion]').setAttribute('aria-pressed', String(this.onion))
    this.line.hidden = this.onion || this.top.hidden
    this.stage.classList.toggle('drag', !this.line.hidden)
    this.get('.tm-alpha').hidden = !this.onion || this.top.hidden
    this.paint()
  }

  private renderIssues(issues: LayoutIssue[], frame: SnapshotFrame) {
    this.get('.tm-warnings span').textContent = String(issues.length)
    this.warnings.title = issues.length ? tr('显示或隐藏布局回归框', 'Toggle layout regression overlays') : tr('未发现新增布局异常', 'No new layout regressions')
    this.details.disabled = false
    this.get('.tm-report strong').textContent = issues.length
      ? tr('新增 ' + issues.length + ' 项 · 选择一项高亮', issues.length + ' regression' + (issues.length > 1 ? 's' : '') + ' · Select to highlight')
      : tr('未检测到新增布局异常', 'No layout regressions detected')
    const view = frame.viewport!
    const fragment = document.createDocumentFragment()
    const list = document.createDocumentFragment()
    for (const [index, { rect, message, selector }] of issues.entries()) {
      const box = document.createElement('i')
      box.dataset.number = String(index + 1).padStart(2, '0')
      const left = clamp(rect.x, 0, view.width), top = clamp(rect.y, 0, view.height)
      const leftPercent = left / view.width * 100
      box.style.left = leftPercent + '%'
      box.style.top = top / view.height * 100 + '%'
      box.style.width = Math.max(0, Math.min(view.width, rect.x + rect.width) - left) / view.width * 100 + '%'
      box.style.height = Math.max(0, Math.min(view.height, rect.y + rect.height) - top) / view.height * 100 + '%'
      fragment.append(box)
      const row = document.createElement('button')
      row.dataset.number = box.dataset.number
      row.setAttribute('aria-pressed', 'false')
      row.title = message + '\n' + selector
      row.innerHTML = '<span></span><code></code>'
      row.querySelector('span')!.textContent = message
      row.querySelector('code')!.textContent = selector
      const preview = () => {
        if (!this.issues || this.outlines.querySelector('.highlight')) return
        this.outlines.querySelector('.preview')?.classList.remove('preview')
        box.classList.add('preview')
      }
      row.onpointerenter = event => { if (event.pointerType === 'mouse') preview() }
      row.onfocus = () => { if (row.matches(':focus-visible')) preview() }
      row.onpointerleave = row.onblur = () => box.classList.remove('preview')
      row.onclick = () => {
        this.setOutlines(true)
        if (row.getAttribute('aria-pressed') === 'true') return this.highlight()
        this.highlight(row, Math.max(0, leftPercent - 3))
      }
      list.append(row)
    }
    this.outlines.replaceChildren(fragment)
    const rows = this.get('.tm-report div')
    rows.replaceChildren(list)
    rows.scrollTop = 0
  }

  show(frames: SnapshotFrame[], ids: string[]) {
    const [a, b] = ids.map((id) => frames.find((f) => f.id === id))
    // A new background frame cannot change the diff of two immutable frames.
    const pair = a && b ? a.id + '/' + b.id : ''
    if (pair && pair === this.pair) return
    this.pair = pair
    this.issueSplit = 100
    const version = ++this.request
    this.report.hidden = true
    this.details.setAttribute('aria-expanded', 'false')
    this.details.disabled = true
    this.get('.tm-report div').replaceChildren()
    this.view.hidden = !a
    if (!a) return
    const label = (frame: SnapshotFrame) => '#' + String(frames.indexOf(frame) + 1).padStart(2, '0') + '  ' + frame.label
    this.get('.tm-heading').textContent = b ? tr('双帧对比', 'Compare frames') : tr('帧预览', 'Frame preview')
    this.get('.tm-a').textContent = 'A   ' + label(a)
    this.get('.tm-b').textContent = b ? 'B   ' + label(b) : tr('再选一帧进行对比', 'Pick a second frame to compare')
    const visual = a.visualCaptured && (!b || b.visualCaptured)
    this.get('.tm-modes').hidden = this.get('.tm-swap').hidden = this.details.hidden = this.warnings.hidden = this.top.hidden = !visual || !b
    const save = this.get<HTMLAnchorElement>('.tm-save')
    const active = b ?? a
    save.hidden = !visual
    if (visual) {
      save.href = imagePath(active.id)
      save.download = 'redline-frame-' + (frames.indexOf(active) + 1) + '.png'
    }
    this.outlines.replaceChildren()
    this.stage.hidden = !visual
    this.get('.tm-noimage').hidden = visual
    this.mode()
    if (!visual) return
    const size = (b ?? a).viewport!
    this.stage.style.setProperty('--ratio', String(size.width / size.height))
    const base = this.get<HTMLImageElement>('.tm-base')
    base.src = imagePath(a.id)
    if (!b) return
    this.top.src = imagePath(b.id)
    this.get('.tm-warnings span').textContent = '…'
    this.warnings.title = ''
    void snapshots.diff(a.id, b.id).then((issues) => {
      if (version === this.request) this.renderIssues(issues, b)
    }).catch(() => {
      if (version === this.request) {
        this.pair = ''
        this.get('.tm-warnings span').textContent = '—'
        this.warnings.title = tr('暂时无法读取布局差异', 'Layout diff unavailable')
        this.get('.tm-report strong').textContent = tr('暂时无法读取布局差异。请检查连接后重新选择两帧。', 'Could not load layout diff. Check connection and re-select frames.')
        this.details.disabled = false
      }
    })
  }
}
