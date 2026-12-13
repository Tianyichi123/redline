import type { LayoutIssue, SnapshotFrame } from '@redline/protocol'
import { clamp } from '../geometry.js'
import { snapshots } from './api.js'

export const imagePath = (id: string) => '/__redline/api/snapshots/' + encodeURIComponent(id) + '/image'
export const comparison = `
  <div class="tm-view" hidden>
    <div class="tm-view-bar">
      <strong class="tm-heading"></strong>
      <div class="tm-modes">
        <button data-mode="split" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M12 2v20M8 5H4v14h4m8-14h4v14h-4"/></svg>滑块</button>
        <button data-mode="onion" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="7"/><circle cx="15" cy="12" r="7"/></svg>洋葱皮</button>
      </div>
      <button class="tm-warnings" aria-pressed="true"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" stroke-dasharray="4 3"/></svg>回归框 <span>0</span></button>
      <button class="tm-x" data-do="reset" aria-label="收起对比窗">×</button>
    </div>
    <div class="tm-well">
      <div class="tm-screen">
        <img class="tm-base" alt="基准帧"><img class="tm-top" alt="对比帧">
        <div class="tm-issues"></div>
        <div class="tm-line" tabindex="0" role="slider" aria-label="画面对比分界线" aria-valuemin="0" aria-valuemax="100">
          <span><svg viewBox="0 0 24 24"><path d="m8 8-4 4 4 4m8-8 4 4-4 4"/></svg></span>
        </div>
      </div>
      <div class="tm-noimage">仅保存了代码，可以恢复文件。请选择两张有截图的帧进行画面对比。</div>
    </div>
    <div class="tm-legend">
      <span class="tm-a"></span>
      <label class="tm-alpha" hidden><input type="range" min="0" max="100" value="50" aria-label="对比帧透明度"><b>50%</b></label>
      <span class="tm-b"></span>
    </div>
  </div>`

export class Comparison {
  private split = 50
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

  constructor(root: HTMLElement) {
    this.view = root.querySelector('.tm-view')!
    this.stage = this.get('.tm-screen')
    this.line = this.get('.tm-line')
    this.top = this.get<HTMLImageElement>('.tm-top')
    this.outlines = this.get('.tm-issues')
    this.warnings = this.get<HTMLButtonElement>('.tm-warnings')
    this.warnings.onclick = () => {
      this.issues = !this.issues
      this.warnings.setAttribute('aria-pressed', String(this.issues))
      this.outlines.hidden = !this.issues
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
      const value = ({ ArrowLeft: this.split - 2, ArrowRight: this.split + 2, Home: 0, End: 100 } as Record<string, number>)[e.key]
      if (value === undefined) return
      e.preventDefault()
      this.move(value)
    }
    this.stage.onpointerdown = (e) => {
      if (this.onion || e.button !== 0 || !e.isPrimary || this.line.hidden) return
      e.preventDefault()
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
  private move(value: number) {
    this.split = clamp(value, 0, 100)
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint() })
  }
  private paint() {
    this.line.style.left = this.split + '%'
    this.line.setAttribute('aria-valuenow', this.split.toFixed())
    this.top.style.clipPath = this.onion ? 'none' : 'inset(0 0 0 ' + this.split + '%)'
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
    this.warnings.title = issues.map((issue) => issue.message + ' · ' + issue.selector).join('\n') || '未发现新增布局异常'
    const view = frame.viewport!
    const fragment = document.createDocumentFragment()
    for (const { rect } of issues) {
      const box = document.createElement('i')
      const left = clamp(rect.x, 0, view.width), top = clamp(rect.y, 0, view.height)
      box.style.left = left / view.width * 100 + '%'
      box.style.top = top / view.height * 100 + '%'
      box.style.width = Math.max(0, Math.min(view.width, rect.x + rect.width) - left) / view.width * 100 + '%'
      box.style.height = Math.max(0, Math.min(view.height, rect.y + rect.height) - top) / view.height * 100 + '%'
      fragment.append(box)
    }
    this.outlines.replaceChildren(fragment)
  }

  show(frames: SnapshotFrame[], ids: string[]) {
    const version = ++this.request
    const [a, b] = ids.map((id) => frames.find((f) => f.id === id))
    this.view.hidden = !a
    if (!a) return
    const label = (frame: SnapshotFrame) => '#' + String(frames.indexOf(frame) + 1).padStart(2, '0') + '  ' + frame.label
    this.get('.tm-heading').textContent = b ? '双帧对比' : '帧预览'
    this.get('.tm-a').textContent = 'A   ' + label(a)
    this.get('.tm-b').textContent = b ? 'B   ' + label(b) : '再选一帧进行对比'
    const visual = a.visualCaptured && (!b || b.visualCaptured)
    this.get('.tm-modes').hidden = this.warnings.hidden = this.top.hidden = !visual || !b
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
        this.get('.tm-warnings span').textContent = '—'
        this.warnings.title = '暂时无法读取布局差异'
      }
    })
  }
}
