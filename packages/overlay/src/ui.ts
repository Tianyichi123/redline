import type { Point, Stroke } from '@redline/protocol'
import { clamp } from './geometry.js'
import css from './studio.css'

const icons = {
  logo: 'M4 16 15.8 4.2a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4M4 16l4 4M13 20h7',
  pen: 'M3 17C7 6 13 1 11 8s-6 14-2 11 6-10 6-6-2 7 1 5l5-5',
  arrow: 'M5 19 19 5M7 5h12v12',
  box: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z',
  note: 'M5 3h14q2 0 2 2v9l-7 7H5q-2 0-2-2V5q0-2 2-2ZM14 21v-5q0-2 2-2h5M7 8h10M7 12h4',
  undo: 'M9 5 3 11l6 6M4 11h10q7 0 7 8',
  clear: 'M3 6h18M9 6V3h6v3M5 6l1 13q0 2 2 2h8q2 0 2-2l1-13M10 10v7M14 10v7',
  send: 'm3 10 18-7-7 18-3-8-8-3ZM11 13 21 3',
  close: 'M6 6l12 12M6 18 18 6',
  inbox: 'M3 13l3-9h12l3 9v5q0 2-2 2H5q-2 0-2-2ZM3 13h5l2 3h4l2-3h5M9 9h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  copy: 'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM3 15V5q0-2 2-2h10',
  compare: 'M12 2v20M8 5H4v14h4m8-14h4v14h-4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  back: 'M15 5l-7 7 7 7',
  alert: 'M10 5q2-4 4 0l7 12q2 3-2 3H5q-4 0-2-3ZM12 9v4m0 3v.1',
  history: 'M3 11a9 9 0 1 1 2.5 7M3 5v6h6M12 7v5l3.5 2',
}
export function icon(key: keyof typeof icons) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[key] + '"/></svg>'
}
const tools: [Stroke['type'] | 'undo' | 'clear', string][] = [
  ['pen', '自由红笔'], ['arrow', '定位箭头'], ['box', '矩形框选'], ['note', '文字便签'],
  ['undo', '撤销'], ['clear', '清空'],
]

export function mount(host: HTMLElement) {
  const root = host.attachShadow({ mode: 'open' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  const buttons = tools.map(([id, title]) =>
    '<button type="button" id="' + id + '" aria-label="' + title + '" data-tip="' + title + '">' + icon(id) + '</button>')
  // Static markup only. Page text, code locations and notes are never parsed as HTML.
  root.innerHTML = `
    <canvas hidden aria-label="红笔批注画布"></canvas><canvas hidden id="preview"></canvas>
    <canvas hidden id="pending" aria-label="已发送的批注"></canvas>
    <div id="highlight" hidden></div>
    <div id="badge" class="glass" hidden><b></b><span></span><code></code></div>
    <form class="glass" hidden>
      <header>${icon('note')}<b>添加便签</b><button type="button" id="cancel" aria-label="取消">${icon('close')}</button></header>
      <textarea aria-label="便签内容" rows="3" placeholder="描述希望调整的地方…" maxlength="1000"></textarea>
      <footer><span>Shift + Enter 换行</span><button type="submit" id="save">完成</button></footer>
    </form>
    <div id="dock" class="glass">
      <button id="toggle" type="button" aria-pressed="false" aria-label="Redline 红笔批注" aria-keyshortcuts="Alt+R"
        title="红笔批注 · Alt + R · 拖动吸附边缘">${icon('logo')}<b>Redline</b><i role="status"></i></button>
      <button id="inbox" type="button" aria-label="批注中心" aria-keyshortcuts="Alt+Q" aria-haspopup="dialog" title="批注中心 · Alt + Q">${icon('inbox')}</button>
      <button id="history" type="button" aria-label="时光机" aria-keyshortcuts="Alt+T" title="时光机 · Alt + T">${icon('history')}</button>
      <div id="tools" role="toolbar" aria-label="批注工具" hidden>
        <hr>${buttons.slice(0, 4).join('')}<hr>${buttons.slice(4).join('')}
        <button type="button" id="send" aria-label="发送给 Agent" title="保存到本地待处理队列">${icon('send')}<b>发送给 Agent</b></button>
      </div>
    </div>
    <div id="regression" class="glass" hidden>
      ${icon('alert')}<span role="status"></span>
      <button id="regression-review" type="button">查看对比</button>
      <button id="regression-close" type="button" aria-label="关闭回归提示">${icon('close')}</button>
    </div>
    <output class="glass" role="status" hidden></output>`
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  return {
    root, dock: get('#dock'), tools: get('#tools'), toggle: get<HTMLButtonElement>('#toggle'), led: get('i'),
    canvas: get<HTMLCanvasElement>('canvas'), preview: get<HTMLCanvasElement>('#preview'),
    pending: get<HTMLCanvasElement>('#pending'), history: get<HTMLButtonElement>('#history'),
    inbox: get<HTMLButtonElement>('#inbox'), regression: get('#regression'),
    badge: get('#badge'), border: get('#highlight'), toast: get('output'),
    editor: get<HTMLFormElement>('form'), textarea: get<HTMLTextAreaElement>('textarea'),
    cancel: get<HTMLButtonElement>('#cancel'), send: get<HTMLButtonElement>('#send'),
    button: (id: string) => get<HTMLButtonElement>('#' + id),
  }
}

type UI = ReturnType<typeof mount>
export class Dock {
  private edge: 'left' | 'right' | 'top' | 'bottom' = 'bottom'
  private fraction = .5
  private dragged = false
  constructor(private ui: UI, toggle: () => void) {
    const { dock, toggle: handle } = ui
    handle.ondragstart = () => false
    handle.onclick = (event) => { if (!this.dragged || !event.detail) toggle() }
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      e.preventDefault()
      this.dragged = false
      const r = dock.getBoundingClientRect()
      handle.setPointerCapture(e.pointerId)
      handle.onpointermove = (move) => {
        const dx = move.clientX - e.clientX, dy = move.clientY - e.clientY
        if (!this.dragged && Math.hypot(dx, dy) < 5) return
        this.dragged = true
        dock.classList.add('drag')
        this.place({ x: r.x + dx, y: r.y + dy })
      }
      handle.onlostpointercapture = () => {
        handle.onpointermove = null
        if (!this.dragged) return
        const pos = dock.getBoundingClientRect()
        const distances = { left: pos.left, right: innerWidth - pos.right, top: pos.top, bottom: innerHeight - pos.bottom }
        const edges = Object.keys(distances) as (keyof typeof distances)[]
        this.edge = edges.sort((a, b) => distances[a] - distances[b])[0]!
        this.fraction = this.horizontal ? (pos.x + pos.width / 2) / innerWidth : (pos.y + pos.height / 2) / innerHeight
        dock.classList.remove('drag')
        this.layout()
      }
    }
  }
  private get horizontal() { return this.edge === 'top' || this.edge === 'bottom' }

  private place({ x, y }: Point) {
    const { dock } = this.ui
    const pad = Math.max(4, Math.min(18, (innerWidth - dock.offsetWidth) / 2))
    dock.style.left = clamp(x, pad, innerWidth - dock.offsetWidth - pad) + 'px'
    dock.style.top = clamp(y, 12, innerHeight - dock.offsetHeight - 18) + 'px'
    dock.classList.toggle('nearTop', y < 80)
  }
  layout() {
    const { dock } = this.ui
    this.place({
      x: this.horizontal ? this.fraction * innerWidth - dock.offsetWidth / 2 : this.edge === 'left' ? 0 : innerWidth,
      y: this.horizontal ? this.edge === 'top' ? 0 : innerHeight : this.fraction * innerHeight - dock.offsetHeight / 2,
    })
  }
}

export function positionEditor(editor: HTMLFormElement, anchor: Point) {
  const view = window.visualViewport
  const left = view?.offsetLeft ?? 0, top = view?.offsetTop ?? 0
  const right = left + (view?.width ?? innerWidth), bottom = top + (view?.height ?? innerHeight)
  const { offsetWidth: w, offsetHeight: h } = editor
  const x = anchor.x + w + 20 > right ? anchor.x - w - 12 : anchor.x + 12
  const y = anchor.y + h + 76 > bottom ? anchor.y - h - 12 : anchor.y + 12
  editor.style.left = clamp(x, left + 8, right - w - 8) + 'px'
  editor.style.top = clamp(y, top + 8, bottom - h - 8) + 'px'
}
