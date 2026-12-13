import type { Point, Stroke } from '@redline/protocol'
import { clamp } from './geometry.js'
import { tr } from './i18n.js'
import css from './studio.css'

export type ToolMode = Stroke['type'] | 'browse'

const icons = {
  // Matches the Nano Banana orbital-frame emblem (handled as a crisp two-tone mark in icon())
  logo: '',
  pen: 'M3 17C7 6 13 1 11 8s-6 14-2 11 6-10 6-6-2 7 1 5l5-5',
  arrow: 'M5 19 19 5M7 5h12v12',
  box: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z',
  note: 'M5 3h14q2 0 2 2v9l-7 7H5q-2 0-2-2V5q0-2 2-2ZM14 21v-5q0-2 2-2h5M7 8h10M7 12h4',
  browse: 'M18 11V6a1.5 1.5 0 0 0-3 0v4M15 9.5V4.5a1.5 1.5 0 0 0-3 0v5M12 9.5V5.5a1.5 1.5 0 0 0-3 0v7.5l-1.7-1.7a1.5 1.5 0 0 0-2.1 2.1l4.4 4.9A6 6 0 0 0 14 20.5h.5a5.5 5.5 0 0 0 5.5-5.5v-4a1.5 1.5 0 0 0-3 0',
  undo: 'M9 5 3 11l6 6M4 11h10q7 0 7 8',
  redo: 'M15 5l6 6-6 6M20 11H10q-7 0-7 8',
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
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8m0 3v.1',
  locate: 'M12 2v4m0 12v4M2 12h4m12 0h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
  swap: 'M7 7h11m-3-3 3 3-3 3M17 17H6m3 3-3-3 3-3',
  shield: 'M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z M9.5 12l1.8 1.8 3.4-3.6',
  scrub: 'M4 7h10M18 7h2M14 5v4M4 17h4M12 17h8M8 15v4M4 12h12M20 12h0M16 10v4',
}
export function icon(key: keyof typeof icons) {
  if (key === 'logo') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path fill="#f5f6fa" stroke="none" d="M12.9 5.2h3.9c2.9 0 4.6 1.7 4.1 4.2-.3 1.8-1.5 3.1-3.2 3.6l2.8 4.6h1.9l-.7 2.3h-3.9l-3.1-5.6h-3.5l.8-2.4h3.9c1.5 0 2.4-.7 2.6-1.9.2-1.2-.5-2-2-2h-2.7z"/>' +
      '<path fill="#ff453a" stroke="none" d="M10.9 3.2 5.4 7.4h2.4L5 16.8l2.8.8 2.8-9.6H13z"/>' +
      '<path fill="#f6ccc6" stroke="none" d="M5 16.8 4 20.5l3.8-2.9z"/>' +
      '<path fill="#ff453a" stroke="none" d="M8.9 18h4.6l.9 2H8.3z"/></svg>'
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[key] + '"/></svg>'
}
export function mount(host: HTMLElement) {
  const root = host.attachShadow({ mode: 'open' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  const primaryTools: [ToolMode, string][] = [
    ['pen', tr('自由红笔 · 1', 'Pen · 1')],
    ['arrow', tr('定位箭头 · 2', 'Arrow · 2')],
    ['box', tr('矩形框选 · 3', 'Box · 3')],
    ['note', tr('文字便签 · 4', 'Note · 4')],
    ['browse', tr('浏览滚动 · 5 / 按住空格', 'Browse · 5 / hold Space')],
  ]
  const editTools: ['undo' | 'redo' | 'clear', string][] = [
    ['undo', tr('撤销 · ⌘Z', 'Undo · ⌘Z')],
    ['redo', tr('重做 · ⇧⌘Z', 'Redo · ⇧⌘Z')],
    ['clear', tr('清空草稿', 'Clear draft')],
  ]
  const render = (items: [keyof typeof icons, string][]) => items.map(([id, title]) =>
    '<button type="button" id="' + id + '" aria-label="' + title + '" data-tip="' + title + '">' + icon(id) + '</button>').join('')
  // Static markup only. Page text, code locations and notes are never parsed as HTML.
  root.innerHTML = `
    <canvas hidden aria-label="${tr('红笔批注画布', 'Redline annotation canvas')}"></canvas><canvas hidden id="preview"></canvas>
    <canvas hidden id="pending" aria-label="${tr('已发送的批注', 'Pending annotations')}"></canvas>
    <div id="highlight" hidden></div>
    <div id="badge" class="glass" hidden><b></b><span></span><code></code></div>
    <form class="glass" hidden>
      <header>${icon('note')}<b>${tr('添加便签', 'Add note')}</b><button type="button" id="cancel" aria-label="${tr('取消', 'Cancel')}">${icon('close')}</button></header>
      <textarea aria-label="${tr('便签内容', 'Note text')}" rows="3" placeholder="${tr('描述希望调整的地方…', 'Describe the change you want…')}" maxlength="1000"></textarea>
      <footer><span>${tr('Enter 完成 · Shift + Enter 换行', 'Enter to save · Shift+Enter newline')}</span><button type="submit" id="save">${tr('完成', 'Done')}</button></footer>
    </form>
    <div id="shortcuts" class="glass" hidden role="dialog" aria-label="${tr('快捷键参考', 'Keyboard shortcuts')}">
      <header>
        <b>${tr('快捷键', 'Shortcuts')}</b>
        <button type="button" id="lang" title="${tr('切换英文界面', 'Switch to Chinese')}">${tr('EN', '中文')}</button>
        <button type="button" id="shortcuts-close" aria-label="${tr('关闭', 'Close')}">${icon('close')}</button>
      </header>
      <dl>
        <div><dt>Alt + R</dt><dd>${tr('开关红笔模式', 'Toggle Redline pen')}</dd></div>
        <div><dt>Alt + G</dt><dd>${tr('绿盾视觉冻结区', 'Visual Freeze Shield')}</dd></div>
        <div><dt>Alt + S / Shift + Click</dt><dd>${tr('实时样式微调滑块', 'Direct style scrubber')}</dd></div>
        <div><dt>Alt + Q</dt><dd>${tr('批注中心', 'Review inbox')}</dd></div>
        <div><dt>Alt + T</dt><dd>${tr('视觉时光机', 'Visual time machine')}</dd></div>
        <div><dt>1 – 5</dt><dd>${tr('红笔 / 箭头 / 矩形 / 便签 / 浏览', 'Pen / Arrow / Box / Note / Browse')}</dd></div>
        <div><dt>${tr('按住 Space', 'Hold Space')}</dt><dd>${tr('临时穿透点击与滚动', 'Temporarily browse & scroll')}</dd></div>
        <div><dt>${tr('按住 Shift', 'Hold Shift')}</dt><dd>${tr('直线 / 45° 箭头 / 正方形', 'Straight line / 45° arrow / square')}</dd></div>
        <div><dt>G</dt><dd>${tr('返回当前草稿位置', 'Jump back to draft')}</dd></div>
        <div><dt>⌘/Ctrl + Z / ⇧Z</dt><dd>${tr('撤销 / 重做', 'Undo / Redo')}</dd></div>
        <div><dt>⌘/Ctrl + Enter</dt><dd>${tr('直接发送给 Agent', 'Send to Agent')}</dd></div>
      </dl>
    </div>
    <div id="dock" class="glass">
      <button id="toggle" type="button" aria-pressed="false" aria-label="${tr('Redline 红笔批注', 'Redline red pen')}" aria-keyshortcuts="Alt+R"
        title="${tr('红笔批注 · Alt + R · 拖动吸附边缘', 'Red pen · Alt+R · Drag to snap')}">${icon('logo')}<b>Redline</b><i role="status"></i></button>
      <button id="inbox" type="button" aria-label="${tr('批注中心', 'Review inbox')}" aria-keyshortcuts="Alt+Q" aria-haspopup="dialog" title="${tr('批注中心 · Alt + Q', 'Review inbox · Alt+Q')}">${icon('inbox')}<em id="pending-count" hidden></em></button>
      <button id="history" type="button" aria-label="${tr('时光机', 'Time machine')}" aria-keyshortcuts="Alt+T" title="${tr('时光机 · Alt + T', 'Time machine · Alt+T')}">${icon('history')}</button>
      <div id="tools" role="toolbar" aria-label="${tr('批注工具', 'Annotation tools')}" hidden>
        <hr>${render(primaryTools)}
        <button type="button" id="shield" aria-pressed="false" aria-label="${tr('绿盾冻结区', 'Freeze Shield')}" aria-keyshortcuts="Alt+G" data-tip="${tr('绿盾冻结区 · Alt+G', 'Freeze Shield · Alt+G')}">${icon('shield')}<em id="shield-count" hidden></em></button>
        <button type="button" id="scrub" aria-pressed="false" aria-label="${tr('微调游标', 'Style Scrubber')}" aria-keyshortcuts="Alt+S" data-tip="${tr('微调游标 · Alt+S / Shift+点击', 'Style Scrubber · Alt+S / Shift+Click')}">${icon('scrub')}</button>
        <hr>${render(editTools)}
        <button type="button" id="back-draft" hidden aria-label="${tr('返回草稿', 'Back to draft')}" data-tip="${tr('返回草稿 · G', 'Back to draft · G')}">${icon('locate')}<b>${tr('返回草稿', 'Draft')}</b></button>
        <button type="button" id="priority" data-priority="normal" aria-label="${tr('批注优先级', 'Annotation priority')}" data-tip="${tr('切换优先级（普通 / 高优 / 低优）', 'Cycle priority (Normal / High / Low)')}"><span></span><b>${tr('普通', 'Normal')}</b></button>
        <button type="button" id="help" aria-label="${tr('快捷键参考', 'Keyboard shortcuts')}" data-tip="${tr('快捷键 · ?', 'Shortcuts · ?')}">${icon('help')}</button>
        <button type="button" id="send" aria-label="${tr('发送给 Agent', 'Send to Agent')}" title="${tr('保存到本地待处理队列 · ⌘/Ctrl + Enter', 'Save to local queue · ⌘/Ctrl+Enter')}">${icon('send')}<b>${tr('发送给 Agent', 'Send to Agent')}</b></button>
      </div>
    </div>
    <div id="regression" class="glass" hidden>
      ${icon('alert')}<span role="status"></span>
      <button id="regression-review" type="button">${tr('查看对比', 'Compare')}</button>
      <button id="regression-close" type="button" aria-label="${tr('关闭回归提示', 'Dismiss alert')}">${icon('close')}</button>
    </div>
    <output class="glass" role="status" hidden></output>`
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  return {
    root, dock: get('#dock'), tools: get('#tools'), toggle: get<HTMLButtonElement>('#toggle'), led: get('i'),
    canvas: get<HTMLCanvasElement>('canvas'), preview: get<HTMLCanvasElement>('#preview'),
    pending: get<HTMLCanvasElement>('#pending'), pendingCount: get('#pending-count'),
    history: get<HTMLButtonElement>('#history'), inbox: get<HTMLButtonElement>('#inbox'),
    regression: get('#regression'), shortcuts: get('#shortcuts'),
    badge: get('#badge'), border: get('#highlight'), toast: get('output'),
    editor: get<HTMLFormElement>('form'), textarea: get<HTMLTextAreaElement>('textarea'),
    editorTitle: get('form header b'),
    cancel: get<HTMLButtonElement>('#cancel'), send: get<HTMLButtonElement>('#send'),
    backDraft: get<HTMLButtonElement>('#back-draft'), lang: get<HTMLButtonElement>('#lang'),
    shield: get<HTMLButtonElement>('#shield'), shieldCount: get('#shield-count'),
    scrub: get<HTMLButtonElement>('#scrub'),
    priority: get<HTMLButtonElement>('#priority'), help: get<HTMLButtonElement>('#help'),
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
