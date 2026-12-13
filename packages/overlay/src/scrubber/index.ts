import {
  AnnotationRecordSchema, AnnotationRequestSchema, ApiErrorSchema,
  type ScrubProperty, type Stroke,
} from '@redline/protocol'
import { clamp } from '../geometry.js'
import { tr } from '../i18n.js'
import { elementAt, fingerprint } from '../locator.js'
import {
  COLOR_PROPERTIES, NUMERIC_SPECS, PendingScrubRegistry, ScrubSession,
  formatScrubSummary, normalizeColorHex, parseLineHeight, parseOpacity, parsePx,
  type NumericSpec,
} from './session.js'
import css from './scrubber.css'
import type { ScrubberBridge, ScrubberController } from './types.js'

const SWATCHES = ['#ffffff', '#e5e7eb', '#111827', '#3b82f6', '#ff453a', '#30d158'] as const

const LABELS: Readonly<Record<ScrubProperty, [string, string]>> = {
  padding: ['内边距', 'padding'],
  margin: ['外边距', 'margin'],
  gap: ['间距', 'gap'],
  borderRadius: ['圆角', 'radius'],
  fontSize: ['字号', 'font'],
  lineHeight: ['行高', 'leading'],
  opacity: ['透明度', 'opacity'],
  color: ['文字色', 'color'],
  backgroundColor: ['背景色', 'bg'],
}

function formatNumeric(spec: NumericSpec, value: number): string {
  if (spec.kind === 'px') return `${Math.round(value)}px`
  return String(Number(value.toFixed(2)))
}

function numericValue(spec: NumericSpec, raw: string, fontSize: string): number {
  if (spec.kind === 'px') return parsePx(raw, spec.property === 'fontSize' ? 16 : 0)
  if (spec.kind === 'unitless') return parseLineHeight(raw, fontSize)
  return parseOpacity(raw)
}

function createScrubber(bridge: ScrubberBridge): ScrubberController {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  bridge.root.adoptedStyleSheets = [...bridge.root.adoptedStyleSheets, sheet]

  const picker = document.createElement('div')
  picker.className = 'scrubber-picker'
  picker.hidden = true

  const ring = document.createElement('div')
  ring.className = 'scrubber-ring'
  ring.hidden = true
  const ringTag = document.createElement('span')
  ringTag.className = 'scrubber-ring-tag'
  ring.append(ringTag)

  const pop = document.createElement('div')
  pop.className = 'scrubber-pop'
  pop.hidden = true
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', tr('实时样式微调', 'Direct Style Scrubber'))

  bridge.root.append(picker, ring, pop)

  const registry = new PendingScrubRegistry()
  let picking = false
  let activeEl: HTMLElement | undefined
  let activeSession: ScrubSession | undefined
  let applying = false

  function emitState() {
    bridge.onState(picking, !!activeSession && !pop.hidden)
  }

  function placeRing(el: Element | null) {
    if (!el) { ring.hidden = true; return }
    const rect = el.getBoundingClientRect()
    if (!rect.width && !rect.height) { ring.hidden = true; return }
    ring.style.left = rect.left + 'px'
    ring.style.top = rect.top + 'px'
    ring.style.width = rect.width + 'px'
    ring.style.height = rect.height + 'px'
    ringTag.textContent = `<${el.localName}> ${Math.round(rect.width)}×${Math.round(rect.height)}`
    ring.hidden = false
  }

  function positionPopover(el: Element) {
    const view = window.visualViewport
    const left = view?.offsetLeft ?? 0
    const top = view?.offsetTop ?? 0
    const right = left + (view?.width ?? innerWidth)
    const bottom = top + (view?.height ?? innerHeight)
    const rect = el.getBoundingClientRect()
    const w = pop.offsetWidth || 292
    const h = pop.offsetHeight || 420
    const x = rect.right + 14 + w <= right
      ? rect.right + 14
      : rect.left - 14 - w >= left
        ? rect.left - 14 - w
        : rect.left
    const y = rect.top + h <= bottom - 12 ? rect.top : bottom - h - 12
    pop.style.left = clamp(x, left + 10, Math.max(left + 10, right - w - 10)) + 'px'
    pop.style.top = clamp(y, top + 10, Math.max(top + 10, bottom - h - 10)) + 'px'
  }

  function closePopover(discard: boolean) {
    if (discard && activeSession) activeSession.reset()
    activeSession = undefined
    activeEl = undefined
    pop.hidden = true
    pop.replaceChildren()
    if (!picking) ring.hidden = true
    emitState()
  }

  function setPicking(next: boolean) {
    picking = next
    picker.hidden = !next
    if (!next && !activeSession) ring.hidden = true
    emitState()
  }

  function renderPopover(el: HTMLElement, session: ScrubSession) {
    const fp = fingerprint(el)
    const selector = fp?.selector ?? el.localName

    const head = document.createElement('div')
    head.className = 'scrubber-head'
    const meta = document.createElement('div')
    meta.className = 'scrubber-head-meta'
    const title = document.createElement('div')
    title.className = 'scrubber-head-title'
    const dot = document.createElement('i')
    dot.className = 'scrubber-dot'
    const titleText = document.createElement('span')
    titleText.textContent = tr('实时样式微调', 'Style Scrubber')
    title.append(dot, titleText)
    const selEl = document.createElement('span')
    selEl.className = 'scrubber-sel'
    selEl.textContent = selector
    selEl.title = selector
    meta.append(title, selEl)

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'scrubber-close'
    closeBtn.setAttribute('aria-label', tr('关闭微调面板', 'Close scrubber'))
    closeBtn.textContent = '×'
    closeBtn.onclick = () => closePopover(true)
    head.append(meta, closeBtn)

    const body = document.createElement('div')
    body.className = 'scrubber-body'

    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'scrubber-btn-reset'
    resetBtn.textContent = tr('重置 Reset', 'Reset')

    const applyBtn = document.createElement('button')
    applyBtn.type = 'button'
    applyBtn.className = 'scrubber-btn-apply'

    const syncControls: Array<() => void> = []
    function syncFooter() {
      const count = session.changedCount
      resetBtn.disabled = applying || count === 0
      applyBtn.disabled = applying || count === 0
      applyBtn.textContent = applying
        ? tr('正在提交…', 'Applying…')
        : count > 0
          ? tr(`反写代码 (${count})`, `Apply to Code (${count})`)
          : tr('反写代码', 'Apply to Code')
      for (const fn of syncControls) fn()
    }

    function addGroup(heading: string, specs: readonly NumericSpec[]) {
      const group = document.createElement('div')
      group.className = 'scrubber-group'
      const h = document.createElement('div')
      h.className = 'scrubber-group-label'
      h.textContent = heading
      group.append(h)

      for (const spec of specs) {
        const row = document.createElement('div')
        row.className = 'scrubber-row'
        const label = document.createElement('label')
        const [zh, en] = LABELS[spec.property]
        label.textContent = tr(zh, en)
        label.title = spec.property

        const range = document.createElement('input')
        range.type = 'range'
        range.className = 'scrubber-range'
        range.min = String(spec.min)
        range.max = String(spec.max)
        range.step = String(spec.step)

        const readout = document.createElement('span')
        readout.className = 'scrubber-val'

        const refreshRow = () => {
          const val = session.valueOf(spec.property)
          const num = numericValue(spec, val, session.valueOf('fontSize'))
          const clamped = clamp(num, spec.min, spec.max)
          range.value = String(clamped)
          readout.textContent = val
          row.classList.toggle('changed', val !== session.baseline[spec.property])
        }
        syncControls.push(refreshRow)

        const applyNum = (nextNum: number) => {
          const bounded = clamp(nextNum, spec.min, spec.max)
          session.set(spec.property, formatNumeric(spec, bounded))
          syncFooter()
          placeRing(el)
        }
        range.oninput = () => applyNum(Number(range.value))
        const onWheel = (event: WheelEvent) => {
          event.preventDefault()
          event.stopPropagation()
          const dir = event.deltaY < 0 ? 1 : -1
          const current = numericValue(spec, session.valueOf(spec.property), session.valueOf('fontSize'))
          const delta = dir * spec.step * (event.shiftKey ? 5 : 1)
          applyNum(current + delta)
        }
        range.addEventListener('wheel', onWheel, { passive: false })
        readout.addEventListener('wheel', onWheel, { passive: false })

        row.append(label, range, readout)
        group.append(row)
      }
      body.append(group)
    }

    addGroup(tr('间距 · Spacing', 'Spacing'), NUMERIC_SPECS.filter((s) => s.group === 'spacing'))
    addGroup(tr('形态与排版 · Shape & Type', 'Shape & Type'), NUMERIC_SPECS.filter((s) => s.group === 'shape'))

    const colorGroup = document.createElement('div')
    colorGroup.className = 'scrubber-group'
    const colorHeading = document.createElement('div')
    colorHeading.className = 'scrubber-group-label'
    colorHeading.textContent = tr('色彩 · Color', 'Color')
    colorGroup.append(colorHeading)

    for (const prop of COLOR_PROPERTIES) {
      const row = document.createElement('div')
      row.className = 'scrubber-color-row'
      const top = document.createElement('div')
      top.className = 'scrubber-color-top'
      const label = document.createElement('label')
      const [zh, en] = LABELS[prop]
      label.textContent = tr(zh, en)
      label.title = prop

      const colorInput = document.createElement('input')
      colorInput.type = 'color'
      colorInput.className = 'scrubber-swatch-pick'

      const hexInput = document.createElement('input')
      hexInput.type = 'text'
      hexInput.className = 'scrubber-hex'
      hexInput.maxLength = 32
      hexInput.spellcheck = false

      const refreshColor = () => {
        const val = session.valueOf(prop)
        hexInput.value = val
        colorInput.value = /^#[0-9a-f]{6}$/i.test(val) ? val : '#111827'
        row.classList.toggle('changed', val !== session.baseline[prop])
      }
      syncControls.push(refreshColor)

      const commitColor = (next: string) => {
        session.set(prop, normalizeColorHex(next))
        syncFooter()
      }
      colorInput.oninput = () => commitColor(colorInput.value)
      hexInput.onchange = () => {
        const norm = normalizeColorHex(hexInput.value)
        if (/^(?:#[0-9a-f]{6}|transparent)$/i.test(norm)) commitColor(norm)
        else refreshColor()
      }

      top.append(label, colorInput, hexInput)
      const swatches = document.createElement('div')
      swatches.className = 'scrubber-swatches'
      for (const swatch of SWATCHES) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'scrubber-chip'
        chip.style.background = swatch
        chip.title = swatch
        chip.onclick = () => commitColor(swatch)
        swatches.append(chip)
      }
      row.append(top, swatches)
      colorGroup.append(row)
    }
    body.append(colorGroup)

    const foot = document.createElement('div')
    foot.className = 'scrubber-foot'
    resetBtn.onclick = () => {
      session.reset()
      syncFooter()
      placeRing(el)
    }
    applyBtn.onclick = () => { void submitScrub(el, session) }
    foot.append(resetBtn, applyBtn)

    pop.replaceChildren(head, body, foot)
    syncFooter()
    pop.hidden = false
    placeRing(el)
    positionPopover(el)
    emitState()
  }

  async function submitScrub(el: HTMLElement, session: ScrubSession) {
    if (applying) return
    session.flush()
    const changes = session.diff()
    if (!changes.length) return
    applying = true
    const applyBtn = pop.querySelector<HTMLButtonElement>('.scrubber-btn-apply')
    if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = tr('正在提交…', 'Applying…') }
    try {
      const fp = fingerprint(el)
      const rect = el.getBoundingClientRect()
      const summary = formatScrubSummary(changes)
      const boxStroke: Stroke = {
        type: 'box',
        from: { x: clamp(rect.left, 0, innerWidth - 1), y: clamp(rect.top, 0, innerHeight - 1) },
        to: { x: clamp(rect.right, 0, innerWidth - 1), y: clamp(rect.bottom, 0, innerHeight - 1) },
      }
      const noteStroke: Stroke = {
        type: 'note',
        anchor: { x: clamp(rect.left, 0, innerWidth - 1), y: clamp(rect.top, 0, innerHeight - 1) },
        rect: {
          x: clamp(rect.left, 0, innerWidth - 1),
          y: clamp(rect.top, 0, innerHeight - 1),
          width: Math.max(24, Math.min(240, rect.width || 120)),
          height: 28,
        },
        text: summary.slice(0, 1000),
      }
      pop.hidden = true
      ring.hidden = true
      const shot = await bridge.capture([boxStroke])
      const src = fp?.source
      const sourceLocation = src
        ? src.fileName + (src.lineNumber ? ':' + src.lineNumber + (src.columnNumber !== undefined ? ':' + src.columnNumber : '') : '')
        : null
      const payload = AnnotationRequestSchema.parse({
        requestId: crypto.randomUUID(),
        kind: 'style_scrub',
        style_scrub: {
          selector: fp?.selector ?? el.localName,
          source_location: sourceLocation,
          source_confidence: src?.source_confidence ?? 'unknown',
          style_system: 'unknown',
          changes,
        },
        pageUrl: location.href,
        strokes: [boxStroke, noteStroke],
        targets: fp ? [fp] : [],
        ...shot,
      })
      const response = await fetch('/__redline/api/annotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) {
        const err = ApiErrorSchema.safeParse(await response.json().catch(() => null))
        throw new Error(err.data?.error ?? 'Style scrub submit failed')
      }
      const record = AnnotationRecordSchema.parse(await response.json())
      registry.track(record.id, session)
      bridge.submitted(record)
      closePopover(false)
      setPicking(false)
      bridge.message(tr(
        `已提交 ${changes.length} 项样式微调 · 确认后将自动清除临时预览`,
        `Queued ${changes.length} style change(s) · Temporary preview clears on ack`,
      ))
    } catch (error) {
      pop.hidden = false
      placeRing(el)
      bridge.message(tr(
        '样式微调提交失败，请检查本地代理连接',
        error instanceof Error ? error.message : 'Failed to submit style scrub',
      ), true)
    } finally {
      applying = false
      const btn = pop.querySelector<HTMLButtonElement>('.scrubber-btn-apply')
      if (btn && activeSession) {
        btn.disabled = activeSession.changedCount === 0
        btn.textContent = tr(`反写代码 (${activeSession.changedCount})`, `Apply to Code (${activeSession.changedCount})`)
      }
    }
  }

  function openFor(element: Element) {
    if (!(element instanceof HTMLElement)) return
    if (activeSession) closePopover(true)
    setPicking(false)
    const computed = getComputedStyle(element)
    const session = new ScrubSession(element, {
      padding: computed.padding,
      margin: computed.margin,
      gap: computed.gap,
      borderRadius: computed.borderRadius,
      fontSize: computed.fontSize,
      lineHeight: computed.lineHeight,
      opacity: computed.opacity,
      color: computed.color,
      backgroundColor: computed.backgroundColor,
    }, registry.originFor(element))
    activeEl = element
    activeSession = session
    renderPopover(element, session)
  }

  picker.onpointermove = (event) => {
    if (!picking) return
    const prev = picker.style.pointerEvents
    picker.style.pointerEvents = 'none'
    const hit = elementAt({ x: event.clientX, y: event.clientY })
    picker.style.pointerEvents = prev
    placeRing(hit)
  }

  picker.onpointerdown = (event) => {
    if (!picking || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const prev = picker.style.pointerEvents
    picker.style.pointerEvents = 'none'
    const hit = elementAt({ x: event.clientX, y: event.clientY })
    picker.style.pointerEvents = prev
    if (!hit || !(hit instanceof HTMLElement)) return
    openFor(hit)
  }

  picker.onpointerleave = () => {
    if (picking && !activeSession) ring.hidden = true
  }

  return {
    get picking() { return picking },
    get open() { return !!activeSession && !pop.hidden },
    toggle() {
      if (activeSession) { closePopover(true); return }
      setPicking(!picking)
    },
    openFor,
    deactivate() {
      closePopover(true)
      setPicking(false)
    },
    onAcknowledged(annotationId: string) {
      registry.acknowledge(annotationId)
    },
    paint() {
      if (activeEl && activeSession && !pop.hidden) {
        placeRing(activeEl)
        positionPopover(activeEl)
      }
    },
    dispose() {
      closePopover(true)
      setPicking(false)
      registry.clearAll()
      picker.remove()
      ring.remove()
      pop.remove()
    },
  }
}

window.__redlineScrubberFactory = createScrubber
