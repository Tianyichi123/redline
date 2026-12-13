import {
  AnnotationRecordSchema, AnnotationRequestSchema, ApiErrorSchema,
  type DomFingerprint, type Point, type Stroke, type WsMessage,
} from '@redline/protocol'
import { capture } from './capture.js'
import { drawSegment, drawStroke, makeNote, nib, resizeCanvas } from './draw.js'
import { arrowVector, clamp } from './geometry.js'
import { Inspector } from './inspector.js'
import { collectTargets, elementAt, fingerprint } from './locator.js'
import { connect } from './socket.js'
import { DraftScroll } from './scroll.js'
import { Dock, mount, positionEditor } from './ui.js'
import { attachSidebar } from './sidebar.js'
import { Inbox } from './inbox.js'
import { PendingInk } from './pending.js'
import { sendVisual, snapshots } from './timemachine/api.js'
import { comparisonPair } from './timemachine/pairs.js'
import { TimeMachinePanel } from './timemachine/panel.js'

const lastBackup = 'redline:last-backup'

type Draft = { stroke: Stroke, targets: DomFingerprint[] }
type Drawing = {
  id: number, stroke: Exclude<Stroke, { type: 'note' }>, time: number, first: DomFingerprint | undefined,
}
type Editing = { anchor: Point, first: DomFingerprint | undefined }
const tools = ['pen', 'arrow', 'box', 'note'] as const
const point = (e: PointerEvent) => ({ x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1) })

class RedlineStudio extends HTMLElement {
  private ui = mount(this)
  private dock = new Dock(this.ui, () => this.toggle())
  private pending = new PendingInk(this.ui.pending)
  private scheduledRefresh = false
  private inbox = new Inbox(this.ui.root, {
    closed: () => {
      this.ui.dock.hidden = false
      this.dock.layout()
      this.ui.inbox.focus({ preventScroll: true })
    },
    compare: (id) => this.review(id),
    message: (text, warning) => this.message(text, warning),
  })
  private panel = new TimeMachinePanel(this.ui.root, {
    closed: () => {
      this.ui.dock.hidden = false
      this.dock.layout()
      this.ui.history.focus({ preventScroll: true })
    },
    restored: (id) => this.restored(id),
    message: (text, warning) => this.message(text, warning),
  })
  private inspector = new Inspector(this.ui.border, this.ui.badge)
  private life: AbortController | undefined
  private mode: Stroke['type'] = 'pen'
  private drafts: Draft[] = []
  private drawing: Drawing | undefined
  private editing: Editing | undefined
  private busy = false
  private timer = 0
  private regressionTimer = 0
  private regressionVersion = 0
  private scrollState = new DraftScroll()
  // Retry the original pixels and metadata even if the page has animated
  // since a lost response. Any change to the draft discards this cache.
  private submission: string | undefined

  constructor() {
    super()
    const { canvas, editor, textarea, cancel, send, button, root, dock } = this.ui
    this.ui.history.onclick = () => this.timeMachine()
    this.ui.inbox.onclick = () => this.showInbox()
    button('regression-close').onclick = () => this.hideRegression()
    for (const tool of tools) button(tool).onclick = () => {
      if (this.busy) return
      this.finishNote()
      this.mode = tool
      this.sync()
    }
    button('undo').onclick = () => this.undo()
    button('clear').onclick = () => {
      this.finishNote(false)
      this.submission = undefined
      this.drafts = []
      this.redraw()
    }
    editor.onsubmit = (e) => { e.preventDefault(); this.finishNote() }
    cancel.onclick = () => this.finishNote(false)
    textarea.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        this.finishNote()
      }
    }
    send.onclick = () => { void this.send() }
    canvas.onpointerdown = (e) => this.start(e)
    canvas.onpointermove = (e) => this.move(e)
    canvas.onpointerup = (e) => this.end(e)
    canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
      if (e.pointerId === this.drawing?.id) this.cancelStroke()
    }
    dock.onpointerenter = () => this.inspector.hide()
    canvas.onpointerleave = () => this.inspector.hide()
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.addEventListener('wheel', (e) => {
      if (this.hasInk || this.busy) e.preventDefault()
    }, { passive: false })
    for (const event of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup', 'input']) {
      root.addEventListener(event, (e) => e.stopPropagation())
    }
  }

  connectedCallback() {
    if (this.life) return
    this.life = new AbortController()
    const { signal } = this.life
    attachSidebar(signal, command => {
      if (this.busy || this.drawing || this.editing) return
      if (command === 'pen') {
        if (!this.active) this.toggle()
        if (this.active) { this.mode = 'pen'; this.sync() }
      }
      if (command === 'timeline' && !this.panel.opened) this.timeMachine()
      if (command === 'inbox' && !this.inbox.opened) this.showInbox()
    })
    const { led } = this.ui
    connect(signal, (ready) => {
      led.classList.toggle('ready', ready)
      led.setAttribute('aria-label', ready ? '本地代理已连接' : '正在连接本地代理')
      if (ready) { void this.pending.sync(); void this.panel.refresh(); void this.inbox.refresh() }
    }, (event) => this.receive(event))
    try {
      const id = sessionStorage.getItem(lastBackup)
      if (id) {
        sessionStorage.removeItem(lastBackup)
        this.message('已恢复 · 自动备份 ' + id.slice(0, 8) + ' 已保存在时光机')
      }
    } catch { /* Storage can be disabled by the page. */ }
    window.addEventListener('keydown', (e) => this.key(e), { capture: true, signal })
    const reflow = () => {
      if (this.editing) positionEditor(this.ui.editor, this.editing.anchor)
    }
    window.visualViewport?.addEventListener('resize', reflow, { signal })
    window.visualViewport?.addEventListener('scroll', reflow, { signal })
    window.addEventListener('resize', () => {
      this.dock.layout()
      this.pending.paint()
      this.inspector.hide()
      if (this.active) {
        this.cancelStroke()
        reflow()
        this.redraw()
      }
    }, { signal })
    window.addEventListener('scroll', () => {
      this.inspector.hide()
      if (this.active) this.pending.paint()
      if (this.active && this.hasInk) this.scrollState.restore()
    }, { signal, capture: true })
    this.dock.layout()
  }

  disconnectedCallback() {
    // Moving the host into a native modal must not reset a draft or the WS.
    queueMicrotask(() => {
      if (this.isConnected) return
      this.life?.abort()
      this.life = undefined
      this.inbox.close()
      this.hideRegression()
      this.panel.close()
      this.pending.paint(false)
      this.cancelStroke()
      this.ui.toast.hidden = true
      this.inspector.hide()
      window.clearTimeout(this.timer)
    })
  }

  private get active() { return !this.ui.tools.hidden }
  private get hasInk() { return this.drafts.length > 0 || !!this.drawing || !!this.editing }
  private get ctx() { return this.ui.canvas.getContext('2d')! }
  private get live() { return this.ui.preview.getContext('2d')! }

  private receive(event: WsMessage) {
    if (event.type === 'visual:request') void sendVisual(event.requestId, event.selectors)
    if (event.type === 'snapshot:created') {
      void this.panel.refresh()
      if (event.visualCaptured && !document.hidden) void this.checkRegression(event.id)
    }
    if (event.type === 'snapshot:restored') this.restored(event.backupId)
    if (event.type === 'annotation:created' || event.type === 'annotation:priority' || event.type === 'annotation:resolved') {
      void this.inbox.refresh()
    }
    if (event.type === 'annotation:created' && event.payload.pageUrl === location.href) void this.pending.sync()
    if (event.type === 'annotation:resolved') {
      this.pending.resolve(event.payload.id)
      this.message('批注已完成 · ' + event.payload.summary.slice(0, 90))
      this.ui.toast.classList.add('done')
    }
  }

  private hideRegression() {
    this.regressionVersion++
    window.clearTimeout(this.regressionTimer)
    this.ui.regression.hidden = true
  }

  private async checkRegression(id: string) {
    this.hideRegression()
    const version = this.regressionVersion
    try {
      const data = await snapshots.timeline()
      if (version !== this.regressionVersion) return
      const pair = comparisonPair(data, id)
      if (!pair) return
      const issues = await snapshots.diff(...pair)
      if (version !== this.regressionVersion || !issues.length || document.hidden) return
      const { regression, button } = this.ui
      regression.querySelector('span')!.textContent = '发现 ' + issues.length + ' 处疑似布局回归'
      button('regression-review').onclick = () => this.review(id)
      regression.hidden = false
      this.regressionTimer = window.setTimeout(() => this.hideRegression(), 12_000)
    } catch { /* The timeline remains available for manual comparison. */ }
  }

  private restored(backup: string) {
    if (this.scheduledRefresh) return
    this.scheduledRefresh = true
    try { sessionStorage.setItem(lastBackup, backup) } catch { /* Storage disabled. */ }
    this.message('已创建自动备份 ' + backup.slice(0, 8) + ' · 正在刷新')
    window.setTimeout(() => location.reload(), 480)
  }

  private timeMachine() {
    if (this.busy) return
    if (this.panel.opened) return this.panel.close()
    this.inbox.close()
    if (this.active) this.toggle()
    this.ui.dock.hidden = true
    this.panel.open()
  }

  private review(id?: string) {
    if (this.busy) return
    this.hideRegression()
    this.inbox.close()
    if (this.active) this.toggle()
    this.ui.dock.hidden = true
    void this.panel.review(id)
  }

  private showInbox() {
    if (this.busy) return
    if (this.inbox.opened) return this.inbox.close()
    this.panel.close()
    if (this.panel.opened) return
    if (this.active) this.toggle()
    this.ui.dock.hidden = true
    this.inbox.open()
  }

  private key(e: KeyboardEvent) {
    if (this.panel.opened && !e.altKey) return this.panel.key(e)
    if (this.inbox.opened && !e.altKey) return this.inbox.key(e)
    if (e.isComposing || e.repeat) return
    if (e.altKey && (e.code === 'KeyQ' || e.key.toLowerCase() === 'q')) {
      e.preventDefault()
      e.stopPropagation()
      this.showInbox()
    } else if (e.altKey && (e.code === 'KeyT' || e.key.toLowerCase() === 't')) {
      e.preventDefault()
      e.stopPropagation()
      this.timeMachine()
    } else if (e.altKey && (e.code === 'KeyR' || e.key.toLowerCase() === 'r')) {
      e.preventDefault()
      e.stopPropagation()
      this.toggle()
    } else if (this.active && !this.busy) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (this.editing) this.finishNote(false)
        else if (this.drawing) this.cancelStroke()
        else this.toggle()
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !this.editing) {
        e.preventDefault()
        e.stopPropagation()
        this.undo()
      } else if (this.hasInk && !this.editing && ['ArrowDown','ArrowUp','PageUp','PageDown','Home','End'].includes(e.key)) {
        e.preventDefault()
      }
    }
  }

  private toggle() {
    if (this.busy) return
    this.inbox.close()
    if (this.panel.opened) {
      this.panel.close()
      if (this.panel.opened) return
    }
    const open = !this.active
    const { canvas, preview, tools, toggle, dock } = this.ui
    this.cancelStroke()
    this.finishNote()
    this.inspector.hide()
    if (open && this.drafts.length) this.scrollState.restore()
    tools.hidden = canvas.hidden = preview.hidden = !open
    this.pending.paint(open)
    dock.classList.toggle('active', open)
    toggle.setAttribute('aria-pressed', String(open))
    if (open) this.redraw()
    else {
      canvas.width = preview.width = 1
      toggle.focus({ preventScroll: true })
    }
    this.dock.layout()
  }

  private sync() {
    if (!this.hasInk) this.scrollState.reset()
    const { button, send, canvas } = this.ui
    for (const tool of tools) {
      button(tool).setAttribute('aria-pressed', String(tool === this.mode))
      button(tool).disabled = this.busy
    }
    canvas.toggleAttribute('data-note', this.mode === 'note')
    canvas.classList.toggle('busy', this.busy)
    button('undo').disabled = button('clear').disabled = send.disabled = this.busy || !this.hasInk
    send.querySelector('b')!.textContent = this.busy ? '正在保存…' : '发送给 Agent'
  }

  private redraw() {
    const { canvas, preview } = this.ui
    for (const layer of [canvas, preview]) resizeCanvas(layer, innerWidth, innerHeight, devicePixelRatio)
    for (const item of this.drafts) drawStroke(this.ctx, item.stroke)
    this.sync()
  }

  private start(e: PointerEvent) {
    if (this.busy || this.drawing || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    this.inspector.hide()
    if (this.editing) { this.finishNote(); return }
    if (this.drafts.length >= 256) { this.message('请先发送已有批注', true); return }
    if (!this.drafts.length) this.scrollState.reset()
    const from = point(e)
    if (this.mode === 'pen') drawSegment(this.live, { ...from, width: 4 }, { ...from, width: 4 })
    const hit = elementAt(from)
    this.scrollState.remember(hit)
    const first = hit ? fingerprint(hit) : undefined
    if (this.mode === 'note') {
      this.editing = { anchor: from, first }
      const { editor, textarea } = this.ui
      editor.hidden = false
      positionEditor(editor, from)
      textarea.value = ''
      textarea.focus({ preventScroll: true })
      this.sync()
      return
    }
    this.ui.canvas.setPointerCapture(e.pointerId)
    const stroke: Drawing['stroke'] = this.mode === 'pen'
      ? { type: 'pen', points: [{ ...from, width: 4 }] }
      : this.mode === 'arrow'
        ? { type: 'arrow', from, to: from, arrow_vector: arrowVector(from, from, first?.selector ?? null) }
        : { type: 'box', from, to: from }
    this.drawing = { id: e.pointerId, stroke, first, time: e.timeStamp }
  }

  private move(e: PointerEvent) {
    if (this.busy || this.editing) return
    const active = this.drawing
    if (!active) return this.inspector.move(point(e))
    if (e.pointerId !== active.id) return
    const { stroke } = active
    if (stroke.type === 'pen') {
      const samples = e.getCoalescedEvents?.()
      for (const sample of samples?.length ? samples : [e]) {
        const prev = stroke.points.at(-1)!
        const next = point(sample)
        if (Math.hypot(next.x - prev.x, next.y - prev.y) < .65 || stroke.points.length >= 32768) continue
        const p = nib(prev, next, sample.timeStamp - active.time)
        stroke.points.push(p)
        drawSegment(this.live, prev, p)
        active.time = sample.timeStamp
      }
    } else {
      stroke.to = point(e)
      if (stroke.type === 'arrow') {
        stroke.arrow_vector = arrowVector(stroke.from, stroke.to, active.first?.selector ?? null)
      }
      this.live.clearRect(0, 0, innerWidth, innerHeight)
      drawStroke(this.live, stroke)
    }
  }

  private end(e: PointerEvent) {
    if (e.pointerId !== this.drawing?.id) return
    this.move(e)
    const { stroke, first } = this.drawing
    this.cancelStroke()
    if (stroke.type !== 'pen' && Math.hypot(stroke.from.x - stroke.to.x, stroke.from.y - stroke.to.y) < 3) return
    this.commit(stroke, first)
  }

  private cancelStroke() {
    if (!this.drawing) return
    this.drawing = undefined
    this.live.clearRect(0, 0, innerWidth, innerHeight)
  }

  private commit(stroke: Stroke, first?: DomFingerprint) {
    drawStroke(this.ctx, stroke)
    this.submission = undefined
    const targets = collectTargets(stroke, first)
    for (const target of targets) this.scrollState.remember(document.querySelector(target.selector))
    this.drafts.push({ stroke, targets })
    this.sync()
  }

  private finishNote(save = true) {
    if (!this.editing) return
    const { anchor, first } = this.editing
    const text = this.ui.textarea.value.trim()
    this.editing = undefined
    this.ui.editor.hidden = true
    if (save && text) this.commit(makeNote(this.ctx, anchor, text), first)
    this.sync()
  }

  private undo() {
    if (this.busy) return
    if (this.editing) return this.finishNote(false)
    if (this.drawing) return this.cancelStroke()
    this.submission = undefined
    this.drafts.pop()
    this.redraw()
  }

  private message(message: string, warning = false) {
    const { toast } = this.ui
    toast.classList.remove('done')
    toast.textContent = message
    toast.hidden = false
    toast.classList.toggle('warn', warning)
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { toast.hidden = true }, warning ? 5500 : 3200)
  }

  private async prepareSubmission() {
    this.scrollState.restore()
    const strokes = this.drafts.map((item) => item.stroke)
    const hits = this.drafts.flatMap((item) => item.targets)
    for (const { selector, rect } of hits) {
      const live = document.querySelector(selector)?.getBoundingClientRect()
      if (!live || Math.max(Math.abs(rect.x - live.x), Math.abs(rect.y - live.y),
        Math.abs(rect.width - live.width), Math.abs(rect.height - live.height)) > 2) {
        this.message('目标位置已变化。请恢复原布局，或清空后重新标记。', true)
        return
      }
    }
    const targets = [...new Map(hits.map((t) => [t.selector, t])).values()].slice(0, 64)
    const pageUrl = location.href
    const data = await capture(strokes)
    return JSON.stringify(AnnotationRequestSchema.parse({
      requestId: crypto.randomUUID(), pageUrl, strokes, targets, ...data,
    }))
  }

  private async send() {
    if (this.busy || this.drawing) return
    this.finishNote()
    if (!this.drafts.length) return
    this.busy = true
    this.sync()
    this.inspector.hide()
    try {
      this.submission ??= await this.prepareSubmission()
      if (!this.submission) return
      const result = await fetch('/__redline/api/annotations', {
        method: 'POST', body: this.submission, headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
      })
      if (!result.ok) {
        if (result.status >= 400 && result.status < 500) this.submission = undefined
        const error = ApiErrorSchema.safeParse(await result.json())
        throw new Error(error.data?.error ?? 'Send failed')
      }
      const record = AnnotationRecordSchema.parse(await result.json())
      this.pending.submitted(record)
      this.submission = undefined
      this.drafts = []
      this.redraw()
      if (record.status === 'resolved') { this.message('这条批注已完成'); return }
      const partial = record.capture === 'fallback'
      this.message(partial ? '已保存到本地待处理队列 · 截图使用简化渲染' : '已保存到本地待处理队列', partial)
    } catch (error) {
      console.warn('Redline', error instanceof Error ? error.message : 'Save failed')
      this.message('保存失败，批注已保留。请检查代理连接和截图大小后重试。', true)
    } finally {
      this.busy = false
      this.sync()
    }
  }
}

const tag = 'redline-studio'
if (!customElements.get(tag)) customElements.define(tag, RedlineStudio)
if (!document.querySelector(tag)) {
  const studio = document.createElement(tag)
  // A modal makes the rest of body inert. Reparent just our own element.
  const mountStudio = () => {
    const dialogs = document.querySelectorAll('dialog:modal')
    const parent = dialogs[dialogs.length - 1] ?? document.body
    if (studio.parentElement !== parent) parent.append(studio)
  }
  document.addEventListener('toggle', (event) => {
    if (event.target instanceof HTMLDialogElement) mountStudio()
  }, true)
  document.addEventListener('close', (event) => {
    if (event.target instanceof HTMLDialogElement) mountStudio()
  }, true)
  mountStudio()
}
