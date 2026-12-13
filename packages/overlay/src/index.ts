import {
  AnnotationRecordSchema, AnnotationRequestSchema, ApiErrorSchema,
  type DomFingerprint, type Point, type Priority, type Stroke, type WsMessage,
} from '@redline/protocol'
import { capture } from './capture.js'
import { drawSegment, drawStroke, makeNote, nib, resizeCanvas } from './draw.js'
import { arrowVector, clamp, frameViewport, inkBounds, shiftStroke, snapPoint } from './geometry.js'
import { toggleLang, tr } from './i18n.js'
import { Inspector } from './inspector.js'
import { collectTargets, elementAt, fingerprint } from './locator.js'
import { connect } from './socket.js'
import {
  captureOrigin, forwardNestedWheel, maxDocumentScroll, restoreContainers,
  scrollDelta, type ScrollOrigin,
} from './scroll.js'
import { Dock, mount, positionEditor, type ToolMode } from './ui.js'
import { attachSidebar } from './sidebar.js'
import { Inbox } from './inbox.js'
import { PendingInk } from './pending.js'
import { sendVisual, snapshots } from './timemachine/api.js'
import { comparisonPair } from './timemachine/pairs.js'
import { TimeMachinePanel } from './timemachine/panel.js'
import type { ShieldController } from './shield/types.js'
import type { ScrubberController } from './scrubber/types.js'

const lastBackup = 'redline:last-backup'
const priorityOrder: Priority[] = ['normal', 'high', 'low']
const priorityLabels = (p: Priority) =>
  p === 'high' ? tr('高优', 'High') : p === 'low' ? tr('低优', 'Low') : tr('普通', 'Normal')

type Draft = { stroke: Stroke, targets: DomFingerprint[], origin: ScrollOrigin }
type Drawing = {
  id: number, stroke: Exclude<Stroke, { type: 'note' }>, time: number,
  first: DomFingerprint | undefined, origin: ScrollOrigin,
  shiftStart?: Point, shiftTarget?: Element | null,
}
type Editing = {
  anchor: Point, first: DomFingerprint | undefined, origin: ScrollOrigin, replaceIndex?: number,
}
const tools: ToolMode[] = ['pen', 'arrow', 'box', 'note', 'browse']
const keyTools: Record<string, ToolMode> = {
  '1': 'pen', p: 'pen', '2': 'arrow', a: 'arrow', '3': 'box', b: 'box',
  '4': 'note', n: 'note', '5': 'browse', h: 'browse',
}
const point = (e: PointerEvent) => ({ x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1) })

class RedlineStudio extends HTMLElement {
  private ui = mount(this)
  private dock = new Dock(this.ui, () => this.toggle())
  private pending = new PendingInk(this.ui.pending, (count) => {
    this.ui.pendingCount.hidden = count <= 0
    this.ui.pendingCount.textContent = count > 99 ? '99+' : String(count)
  })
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
  private mode: ToolMode = 'pen'
  private spaceBrowse = false
  private priority: Priority = 'normal'
  private drafts: Draft[] = []
  private redos: Draft[] = []
  private drawing: Drawing | undefined
  private editing: Editing | undefined
  private busy = false
  private timer = 0
  private paintFrame = 0
  private regressionTimer = 0
  private regressionVersion = 0
  private shield: ShieldController | undefined
  private shieldLoading: Promise<ShieldController | undefined> | undefined
  private scrubber: ScrubberController | undefined
  private scrubberLoading: Promise<ScrubberController | undefined> | undefined
  private lastResolvedId: string | undefined
  // Retry the original pixels and metadata even if the page has animated
  // since a lost response. Any change to the draft discards this cache.
  private submission: string | undefined

  constructor() {
    super()
    const { canvas, editor, textarea, cancel, send, backDraft, lang, shield, scrub, priority, help, shortcuts, button, root, dock } = this.ui
    this.ui.history.onclick = () => this.timeMachine()
    this.ui.inbox.onclick = () => this.showInbox()
    shield.onclick = () => { void this.toggleShield() }
    scrub.onclick = () => { void this.toggleScrubber() }
    button('regression-close').onclick = () => this.hideRegression()
    button('shortcuts-close').onclick = () => { shortcuts.hidden = true; help.setAttribute('aria-pressed', 'false') }
    backDraft.onclick = () => this.backToDraft()
    lang.onclick = () => {
      toggleLang()
      this.replaceWith(document.createElement('redline-studio'))
    }
    help.onclick = () => this.toggleShortcuts()
    priority.onclick = () => {
      if (this.busy) return
      const next = priorityOrder[(priorityOrder.indexOf(this.priority) + 1) % priorityOrder.length]!
      this.priority = next
      this.submission = undefined
      this.sync()
    }
    for (const tool of tools) button(tool).onclick = () => {
      if (this.busy) return
      this.finishNote()
      this.mode = tool
      if (tool === 'browse') this.inspector.hide()
      this.sync()
    }
    button('undo').onclick = () => this.undo()
    button('redo').onclick = () => this.redo()
    button('clear').onclick = () => {
      this.finishNote(false)
      this.submission = undefined
      this.drafts = []
      this.redos = []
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
      if (this.busy || this.drawing) {
        e.preventDefault()
        return
      }
      forwardNestedWheel(e)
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
      if (command === 'shield') void this.toggleShield()
      if (command === 'scrub') void this.toggleScrubber()
      if (command === 'timeline') this.timeMachine()
      if (command === 'inbox') this.showInbox()
    })
    const { led } = this.ui
    connect(signal, (ready) => {
      led.classList.toggle('ready', ready)
      led.setAttribute('aria-label', ready ? tr('本地代理已连接', 'Local proxy connected') : tr('正在连接本地代理', 'Connecting to local proxy'))
      if (ready) {
        void this.pending.sync()
        void this.panel.refresh()
        void this.inbox.refresh()
        void this.probeShields()
      }
    }, (event) => this.receive(event))
    try {
      const id = sessionStorage.getItem(lastBackup)
      if (id) {
        sessionStorage.removeItem(lastBackup)
        this.message(tr('已恢复 · 自动备份 ' + id.slice(0, 8) + ' 已保存在时光机', 'Restored · Auto-backup ' + id.slice(0, 8) + ' saved in Time Machine'))
      }
    } catch { /* Storage can be disabled by the page. */ }
    window.addEventListener('keydown', (e) => this.key(e), { capture: true, signal })
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.spaceBrowse) {
        this.spaceBrowse = false
        this.sync()
      }
    }, { capture: true, signal })
    window.addEventListener('blur', () => {
      if (this.spaceBrowse) {
        this.spaceBrowse = false
        this.sync()
      }
    }, { signal })
    const reflow = () => {
      if (!this.editing) return
      const { dx, dy } = scrollDelta(this.editing.origin)
      positionEditor(this.ui.editor, { x: this.editing.anchor.x + dx, y: this.editing.anchor.y + dy })
    }
    window.visualViewport?.addEventListener('resize', reflow, { signal })
    window.visualViewport?.addEventListener('scroll', reflow, { signal })
    window.addEventListener('resize', () => {
      this.dock.layout()
      this.pending.paint()
      this.shield?.paint()
      this.scrubber?.paint()
      this.inspector.hide()
      if (this.active) {
        this.cancelStroke()
        reflow()
        this.redraw()
      }
    }, { signal })
    window.addEventListener('scroll', () => {
      this.inspector.hide()
      this.shield?.paint()
      this.scrubber?.paint()
      if (this.active) {
        this.pending.paint()
        if (this.drafts.length) this.schedulePaint()
        reflow()
      }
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
      this.shield?.dispose()
      this.shield = undefined
      this.shieldLoading = undefined
      this.scrubber?.dispose()
      this.scrubber = undefined
      this.scrubberLoading = undefined
      this.pending.paint(false)
      this.cancelStroke()
      this.ui.toast.hidden = true
      this.ui.shortcuts.hidden = true
      this.inspector.hide()
      cancelAnimationFrame(this.paintFrame)
      window.clearTimeout(this.timer)
    })
  }

  private get active() { return !this.ui.tools.hidden }
  private get browsing() { return this.mode === 'browse' || this.spaceBrowse }
  private get hasInk() { return this.drafts.length > 0 || !!this.drawing || !!this.editing }
  private get ctx() { return this.ui.canvas.getContext('2d')! }
  private get live() { return this.ui.preview.getContext('2d')! }

  private toggleShortcuts() {
    const next = this.ui.shortcuts.hidden
    this.ui.shortcuts.hidden = !next
    this.ui.help.setAttribute('aria-pressed', String(next))
  }

  private async loadShield(): Promise<ShieldController | undefined> {
    if (this.shield) return this.shield
    this.shieldLoading ??= (async () => {
      if (!window.__redlineShieldFactory) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = '/__redline/shield.js'
          script.async = true
          script.onload = () => { script.remove(); resolve() }
          script.onerror = () => { script.remove(); reject(new Error('Failed to load shield module')) }
          document.head.append(script)
        })
      }
      if (!window.__redlineShieldFactory) return undefined
      const controller = window.__redlineShieldFactory({
        root: this.ui.root,
        dock: this.ui.dock,
        message: (text, warning) => this.message(text, warning),
        restored: (id) => this.restored(id),
        onState: (picking, count) => {
          this.ui.shield.setAttribute('aria-pressed', String(picking))
          this.ui.shieldCount.hidden = count <= 0
          this.ui.shieldCount.textContent = count > 99 ? '99+' : String(count)
        },
      })
      this.shield = controller
      await controller.sync()
      return controller
    })().catch(() => {
      this.shieldLoading = undefined
      return undefined
    })
    return this.shieldLoading
  }

  private async probeShields() {
    if (this.shield) { await this.shield.sync(); return }
    try {
      const res = await fetch('/__redline/api/shields', { signal: AbortSignal.timeout(4000) })
      if (!res.ok) return
      const data: unknown = await res.json()
      if (data && typeof data === 'object' && 'zones' in data && Array.isArray(data.zones) && data.zones.length > 0) {
        await this.loadShield()
      }
    } catch { /* Offline; ignore until reconnect. */ }
  }

  private async toggleShield() {
    if (this.busy) return
    this.inbox.close()
    if (this.panel.opened) {
      this.panel.close()
      if (this.panel.opened) return
    }
    this.finishNote()
    this.cancelStroke()
    this.scrubber?.deactivate()
    this.inspector.hide()
    const controller = await this.loadShield()
    if (!controller) {
      this.message(tr('无法加载绿盾模块，请检查代理连接', 'Failed to load Freeze Shield module'), true)
      return
    }
    controller.toggle()
  }

  private async loadScrubber(): Promise<ScrubberController | undefined> {
    if (this.scrubber) return this.scrubber
    this.scrubberLoading ??= (async () => {
      if (!window.__redlineScrubberFactory) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = '/__redline/scrubber.js'
          script.async = true
          script.onload = () => { script.remove(); resolve() }
          script.onerror = () => { script.remove(); reject(new Error('Failed to load scrubber module')) }
          document.head.append(script)
        })
      }
      if (!window.__redlineScrubberFactory) return undefined
      const controller = window.__redlineScrubberFactory({
        root: this.ui.root,
        dock: this.ui.dock,
        capture,
        message: (text, warning) => this.message(text, warning),
        submitted: (record) => {
          this.pending.submitted(record)
          void this.inbox.refresh()
        },
        onState: (picking, open) => {
          this.ui.scrub.setAttribute('aria-pressed', String(picking || open))
        },
      })
      this.scrubber = controller
      return controller
    })().catch(() => {
      this.scrubberLoading = undefined
      return undefined
    })
    return this.scrubberLoading
  }

  private async toggleScrubber(target?: Element | null) {
    if (this.busy) return
    this.inbox.close()
    if (this.panel.opened) {
      this.panel.close()
      if (this.panel.opened) return
    }
    this.finishNote()
    this.cancelStroke()
    this.shield?.deactivate()
    this.inspector.hide()
    const controller = await this.loadScrubber()
    if (!controller) {
      this.message(tr('无法加载微调模块，请检查代理连接', 'Failed to load Style Scrubber module'), true)
      return
    }
    if (target) controller.openFor(target)
    else controller.toggle()
  }

  private receive(event: WsMessage) {
    if (event.type === 'visual:request') void sendVisual(event.requestId, event.selectors)
    if (event.type === 'snapshot:created') {
      void this.panel.refresh()
      if (event.visualCaptured && !document.hidden) void this.checkRegression(event.id)
    }
    if (event.type === 'snapshot:restored') this.restored(event.backupId)
    if (event.type === 'shield:violation') {
      void this.loadShield().then((ctrl) => ctrl?.onViolation(event.snapshotId, event.violations))
    }
    if (event.type === 'shield:changed') {
      if (event.count > 0 || this.shield) void this.loadShield().then((ctrl) => ctrl?.sync())
    }
    if (event.type === 'annotation:created' || event.type === 'annotation:priority'
      || event.type === 'annotation:resolved' || event.type === 'annotation:acknowledged') {
      void this.inbox.refresh()
    }
    if (event.type === 'annotation:created') void this.pending.sync()
    if (event.type === 'annotation:acknowledged' || event.type === 'annotation:resolved') {
      this.scrubber?.onAcknowledged(event.payload.id)
      this.pending.resolve(event.payload.id)
      if (this.lastResolvedId !== event.payload.id) {
        this.lastResolvedId = event.payload.id
        this.message(tr('批注已完成 · ', 'Resolved · ') + event.payload.summary.slice(0, 90))
        this.ui.toast.classList.add('done')
      }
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
      regression.querySelector('span')!.textContent = tr('发现 ' + issues.length + ' 处疑似布局回归', issues.length + ' possible layout regression' + (issues.length > 1 ? 's' : ''))
      button('regression-review').onclick = () => this.review(id)
      regression.hidden = false
      this.regressionTimer = window.setTimeout(() => this.hideRegression(), 12_000)
    } catch { /* The timeline remains available for manual comparison. */ }
  }

  private restored(backup: string) {
    if (this.scheduledRefresh) return
    this.scheduledRefresh = true
    try { sessionStorage.setItem(lastBackup, backup) } catch { /* Storage disabled. */ }
    this.message(tr('已创建自动备份 ' + backup.slice(0, 8) + ' · 正在刷新', 'Backup ' + backup.slice(0, 8) + ' saved · Reloading'))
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
    if (e.isComposing) return
    if (this.active && !this.busy && !this.editing && !e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'Space') {
      e.preventDefault()
      e.stopPropagation()
      if (!this.spaceBrowse) {
        this.spaceBrowse = true
        this.inspector.hide()
        this.sync()
      }
      return
    }
    if (e.repeat) return
    if (e.altKey && (e.code === 'KeyQ' || e.key.toLowerCase() === 'q')) {
      e.preventDefault()
      e.stopPropagation()
      this.showInbox()
    } else if (e.altKey && (e.code === 'KeyT' || e.key.toLowerCase() === 't')) {
      e.preventDefault()
      e.stopPropagation()
      this.timeMachine()
    } else if (e.altKey && (e.code === 'KeyG' || e.key.toLowerCase() === 'g')) {
      e.preventDefault()
      e.stopPropagation()
      void this.toggleShield()
    } else if (e.altKey && (e.code === 'KeyS' || e.key.toLowerCase() === 's')) {
      e.preventDefault()
      e.stopPropagation()
      void this.toggleScrubber()
    } else if (e.altKey && (e.code === 'KeyR' || e.key.toLowerCase() === 'r')) {
      e.preventDefault()
      e.stopPropagation()
      this.toggle()
    } else if (e.key === 'Escape' && (this.scrubber?.picking || this.scrubber?.open)) {
      e.preventDefault()
      e.stopPropagation()
      this.scrubber.deactivate()
    } else if (e.key === 'Escape' && this.shield?.picking) {
      e.preventDefault()
      e.stopPropagation()
      this.shield.deactivate()
    } else if (this.active && !this.busy) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (!this.ui.shortcuts.hidden) this.toggleShortcuts()
        else if (this.editing) this.finishNote(false)
        else if (this.drawing) this.cancelStroke()
        else this.toggle()
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !this.editing) {
        e.preventDefault()
        e.stopPropagation()
        if (e.shiftKey) this.redo()
        else this.undo()
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !this.editing) {
        e.preventDefault()
        e.stopPropagation()
        this.redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !this.editing && this.drafts.length) {
        e.preventDefault()
        e.stopPropagation()
        void this.send()
      } else if (!this.editing && !this.drawing && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase()
        if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
          e.preventDefault()
          e.stopPropagation()
          this.toggleShortcuts()
        } else if (!e.shiftKey && lower === 'g' && this.drafts.length) {
          e.preventDefault()
          e.stopPropagation()
          this.backToDraft()
        } else if (!e.shiftKey && keyTools[lower]) {
          e.preventDefault()
          e.stopPropagation()
          this.mode = keyTools[lower]!
          if (this.mode === 'browse') this.inspector.hide()
          this.sync()
        }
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
    const { canvas, preview, tools, toggle, dock, shortcuts, help } = this.ui
    this.cancelStroke()
    this.finishNote()
    this.shield?.deactivate()
    this.scrubber?.deactivate()
    this.inspector.hide()
    this.spaceBrowse = false
    shortcuts.hidden = true
    help.setAttribute('aria-pressed', 'false')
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
    const { button, send, priority, canvas } = this.ui
    const activeTool: ToolMode = this.spaceBrowse ? 'browse' : this.mode
    for (const tool of tools) {
      button(tool).setAttribute('aria-pressed', String(tool === activeTool))
      button(tool).disabled = this.busy
    }
    canvas.toggleAttribute('data-note', activeTool === 'note')
    canvas.classList.toggle('browse', this.browsing && !this.busy)
    canvas.classList.toggle('busy', this.busy)
    button('undo').disabled = this.busy || !this.hasInk
    button('redo').disabled = this.busy || !this.redos.length
    button('clear').disabled = send.disabled = this.busy || !this.hasInk
    priority.disabled = this.busy
    priority.dataset.priority = this.priority
    priority.querySelector('b')!.textContent = priorityLabels(this.priority)
    send.querySelector('b')!.textContent = this.busy
      ? tr('正在保存…', 'Saving…')
      : this.drafts.length > 0 ? tr('发送给 Agent (', 'Send (') + this.drafts.length + ')' : tr('发送给 Agent', 'Send to Agent')
  }

  private schedulePaint() {
    if (this.paintFrame) return
    this.paintFrame = requestAnimationFrame(() => {
      this.paintFrame = 0
      this.paintDrafts()
    })
  }

  private draftFrame() {
    const scrollable = this.drafts.filter((item) => !item.origin.fixed)
    if (!scrollable.length) return null
    const docStrokes = scrollable.map((item) => shiftStroke(item.stroke, item.origin.x, item.origin.y))
    return frameViewport(
      inkBounds(docStrokes),
      { width: innerWidth, height: innerHeight, scrollX, scrollY },
      maxDocumentScroll(),
    )
  }

  private backToDraft() {
    restoreContainers(this.drafts.map((item) => item.origin))
    const framed = this.draftFrame()
    if (!framed) return
    if (framed.moved) {
      window.scrollTo({ left: framed.scrollX, top: framed.scrollY, behavior: 'smooth' })
    } else if (!framed.fits) {
      const first = this.drafts.find((item) => !item.origin.fixed)
      if (first) window.scrollTo({ left: first.origin.x, top: first.origin.y, behavior: 'smooth' })
    }
  }

  private updateBackDraft() {
    const framed = this.active && this.drafts.length ? this.draftFrame() : null
    const show = !!framed && (framed.moved || !framed.fits)
    if (this.ui.backDraft.hidden !== !show) {
      this.ui.backDraft.hidden = !show
      this.dock.layout()
    }
  }

  private paintDrafts() {
    if (!this.active) return
    const { canvas } = this.ui
    const ctx = this.ctx
    ctx.clearRect(0, 0, canvas.width / devicePixelRatio, canvas.height / devicePixelRatio)
    for (const item of this.drafts) {
      const { dx, dy } = scrollDelta(item.origin)
      ctx.save()
      ctx.translate(dx, dy)
      drawStroke(ctx, item.stroke)
      ctx.restore()
    }
    this.updateBackDraft()
  }

  private redraw() {
    const { canvas, preview } = this.ui
    for (const layer of [canvas, preview]) resizeCanvas(layer, innerWidth, innerHeight, devicePixelRatio)
    this.paintDrafts()
    this.sync()
  }

  private hitNote(p: Point) {
    for (let i = this.drafts.length - 1; i >= 0; i--) {
      const draft = this.drafts[i]!
      if (draft.stroke.type !== 'note') continue
      const { dx, dy } = scrollDelta(draft.origin)
      const r = draft.stroke.rect
      if (p.x >= r.x + dx && p.x <= r.x + dx + r.width && p.y >= r.y + dy && p.y <= r.y + dy + r.height) {
        return i
      }
    }
    return -1
  }

  private start(e: PointerEvent) {
    if (this.busy || this.drawing || this.browsing || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    this.inspector.hide()
    if (!this.ui.shortcuts.hidden) this.toggleShortcuts()
    if (this.editing) { this.finishNote(); return }
    const from = point(e)
    if (this.mode === 'note') {
      const existing = this.hitNote(from)
      if (existing >= 0) {
        const draft = this.drafts[existing]!
        const note = draft.stroke as Extract<Stroke, { type: 'note' }>
        const { dx, dy } = scrollDelta(draft.origin)
        this.editing = { anchor: note.anchor, first: draft.targets[0], origin: draft.origin, replaceIndex: existing }
        const { editor, textarea, editorTitle } = this.ui
        editorTitle.textContent = tr('编辑便签', 'Edit note')
        editor.hidden = false
        positionEditor(editor, { x: note.anchor.x + dx, y: note.anchor.y + dy })
        textarea.value = note.text
        textarea.focus({ preventScroll: true })
        textarea.setSelectionRange(textarea.value.length, textarea.value.length)
        this.sync()
        return
      }
    }
    if (this.drafts.length >= 256) { this.message(tr('请先发送已有批注', 'Send current draft first'), true); return }
    if (this.mode === 'pen') drawSegment(this.live, { ...from, width: 4 }, { ...from, width: 4 })
    const hit = elementAt(from)
    if (e.shiftKey && this.mode === 'note' && hit) {
      void this.toggleScrubber(hit)
      return
    }
    const origin = captureOrigin(hit)
    const first = hit ? fingerprint(hit) : undefined
    if (this.mode === 'note') {
      this.editing = { anchor: from, first, origin }
      const { editor, textarea, editorTitle } = this.ui
      editorTitle.textContent = tr('添加便签', 'Add note')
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
    this.drawing = {
      id: e.pointerId, stroke, first, time: e.timeStamp, origin,
      ...(e.shiftKey ? { shiftStart: from, shiftTarget: hit } : {}),
    }
  }

  private move(e: PointerEvent) {
    if (this.busy || this.editing || this.browsing) return
    const active = this.drawing
    if (!active) return this.inspector.move(point(e))
    if (e.pointerId !== active.id) return
    const { stroke } = active
    const bound = (p: Point): Point => ({ x: clamp(p.x, 0, innerWidth - 1), y: clamp(p.y, 0, innerHeight - 1) })
    if (stroke.type === 'pen') {
      if (e.shiftKey) {
        const start = stroke.points[0]!
        const end = bound(snapPoint(start, point(e), 'pen'))
        stroke.points = [start, { ...end, width: 3.4 }]
        this.live.clearRect(0, 0, innerWidth, innerHeight)
        drawSegment(this.live, start, stroke.points[1]!)
        return
      }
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
      const raw = point(e)
      stroke.to = e.shiftKey ? bound(snapPoint(stroke.from, raw, stroke.type)) : raw
      if (stroke.type === 'arrow') {
        stroke.arrow_vector = arrowVector(stroke.from, stroke.to, active.first?.selector ?? null)
      }
      this.live.clearRect(0, 0, innerWidth, innerHeight)
      drawStroke(this.live, stroke)
    }
  }

  private end(e: PointerEvent) {
    if (e.pointerId !== this.drawing?.id) return
    const { shiftStart, shiftTarget } = this.drawing
    if (shiftStart && Math.hypot(point(e).x - shiftStart.x, point(e).y - shiftStart.y) < 4) {
      this.cancelStroke()
      if (shiftTarget) void this.toggleScrubber(shiftTarget)
      return
    }
    this.move(e)
    const { stroke, first, origin } = this.drawing
    this.cancelStroke()
    if (stroke.type !== 'pen' && Math.hypot(stroke.from.x - stroke.to.x, stroke.from.y - stroke.to.y) < 3) return
    this.commit(stroke, origin, first)
  }

  private cancelStroke() {
    if (!this.drawing) return
    this.drawing = undefined
    this.live.clearRect(0, 0, innerWidth, innerHeight)
  }

  private commit(stroke: Stroke, origin: ScrollOrigin, first?: DomFingerprint) {
    this.submission = undefined
    this.redos = []
    const targets = collectTargets(stroke, first)
    this.drafts.push({ stroke, targets, origin })
    this.paintDrafts()
    this.sync()
  }

  private finishNote(save = true) {
    if (!this.editing) return
    const { anchor, first, origin, replaceIndex } = this.editing
    const text = this.ui.textarea.value.trim()
    this.editing = undefined
    this.ui.editor.hidden = true
    if (save && text) {
      if (replaceIndex !== undefined && this.drafts[replaceIndex]) {
        this.submission = undefined
        this.drafts[replaceIndex] = {
          ...this.drafts[replaceIndex]!,
          stroke: makeNote(this.ctx, anchor, text),
        }
        this.paintDrafts()
      } else {
        this.commit(makeNote(this.ctx, anchor, text), origin, first)
      }
    }
    this.sync()
  }

  private undo() {
    if (this.busy) return
    if (this.editing) return this.finishNote(false)
    if (this.drawing) return this.cancelStroke()
    const popped = this.drafts.pop()
    if (!popped) return
    this.submission = undefined
    this.redos.push(popped)
    this.redraw()
  }

  private redo() {
    if (this.busy || this.editing || this.drawing) return
    const item = this.redos.pop()
    if (!item) return
    this.submission = undefined
    this.drafts.push(item)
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
    restoreContainers(this.drafts.map((item) => item.origin))
    const scrollable = this.drafts.filter((item) => !item.origin.fixed)
    if (scrollable.length) {
      const docStrokes = scrollable.map((item) => shiftStroke(item.stroke, item.origin.x, item.origin.y))
      const framed = frameViewport(
        inkBounds(docStrokes),
        { width: innerWidth, height: innerHeight, scrollX, scrollY },
        maxDocumentScroll(),
      )
      if (!framed.fits) {
        this.message(tr('批注跨度超过当前一屏，请按区域分批发送。', 'Marks span more than one viewport. Send them in smaller regions.'), true)
        return
      }
      if (framed.moved) {
        window.scrollTo({ left: framed.scrollX, top: framed.scrollY, behavior: 'instant' })
        this.paintDrafts()
      }
    }
    const current = { x: scrollX, y: scrollY }
    const strokes: Stroke[] = []
    const hits: DomFingerprint[] = []
    for (const draft of this.drafts) {
      const { dx, dy } = scrollDelta(draft.origin, current)
      strokes.push(shiftStroke(draft.stroke, dx, dy))
      for (const target of draft.targets) {
        const live = document.querySelector(target.selector)?.getBoundingClientRect()
        const expected = { x: target.rect.x + dx, y: target.rect.y + dy, width: target.rect.width, height: target.rect.height }
        if (!live || Math.max(Math.abs(expected.x - live.x), Math.abs(expected.y - live.y),
          Math.abs(expected.width - live.width), Math.abs(expected.height - live.height)) > 4) {
          this.message(tr('目标位置已变化。请恢复原布局，或清空后重新标记。', 'Target layout shifted. Restore the layout or clear and mark again.'), true)
          return
        }
        hits.push({ ...target, rect: { x: live.x, y: live.y, width: live.width, height: live.height } })
      }
    }
    const targets = [...new Map(hits.map((t) => [t.selector, t])).values()].slice(0, 64)
    const pageUrl = location.href
    const data = await capture(strokes)
    return JSON.stringify(AnnotationRequestSchema.parse({
      requestId: crypto.randomUUID(),
      ...(this.priority !== 'normal' ? { priority: this.priority } : {}),
      pageUrl, strokes, targets, ...data,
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
      this.redos = []
      this.priority = 'normal'
      this.redraw()
      if (record.status === 'resolved') { this.message(tr('这条批注已完成', 'Annotation already resolved')); return }
      const partial = record.capture === 'fallback'
      this.message(partial
        ? tr('已保存到本地待处理队列 · 截图使用简化渲染', 'Saved to local queue · Simplified screenshot')
        : tr('已保存到本地待处理队列', 'Saved to local queue'), partial)
    } catch (error) {
      console.warn('Redline', error instanceof Error ? error.message : 'Save failed')
      this.message(tr('保存失败，批注已保留。请检查代理连接和截图大小后重试。', 'Save failed; draft kept. Check proxy connection and retry.'), true)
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
