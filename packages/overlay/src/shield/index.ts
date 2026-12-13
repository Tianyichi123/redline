import {
  FreezeZoneSchema, ListFreezeZonesOutputSchema, RestoreFreezeZoneOutputSchema,
  type DomFingerprint, type FreezeViolation, type FreezeZone, type Point, type Rect,
} from '@redline/protocol'
import { clamp } from '../geometry.js'
import { tr } from '../i18n.js'
import { elementAt, fingerprint, uniqueSelector } from '../locator.js'
import css from './shield.css'
import type { ShieldBridge, ShieldController } from './types.js'

const api = '/__redline/api/shields'
const containerSelector = 'section,article,header,footer,nav,aside,main,form,[role],[data-testid],button,a[href]'
const lockIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4"/></svg>'
const shieldIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z"/><path d="m9.5 12 1.8 1.8 3.4-3.6"/></svg>'
const closeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>'
const alertIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z"/><path d="M12 8v4m0 3.5v.1"/></svg>'

function containerAt(p: Point): Element | null {
  const hit = elementAt(p)
  if (!hit) return null
  const region = hit.closest(containerSelector)
  if (region && region !== document.body && region !== document.documentElement) {
    const r = region.getBoundingClientRect()
    if (r.width < innerWidth * .96 || r.height < innerHeight * .92) return region
  }
  return hit
}

function labelFor(el: Element | null, fallback: string) {
  if (!el) return fallback
  const aria = el.getAttribute('aria-label')?.trim()
  if (aria) return aria.slice(0, 36)
  const heading = el.querySelector('h1,h2,h3,h4')?.textContent?.trim()
  if (heading) return heading.slice(0, 36)
  const text = (el instanceof HTMLElement ? el.innerText : el.textContent ?? '').trim().replace(/\s+/g, ' ')
  if (text) return text.slice(0, 28)
  return [el.localName, ...el.classList].slice(0, 2).join('.') || fallback
}

function reasonText(violation: FreezeViolation): string {
  if (violation.reason === 'element_missing') return tr('锁定元素已消失', 'Locked element disappeared')
  if (violation.reason === 'visual_changed') return tr('锁定区画面发生变化', 'Locked region visual changed')
  const { dx = 0, dy = 0, dw = 0, dh = 0 } = violation.deltaMetrics
  return tr(
    `锁定区布局偏移 (${dx}px, ${dy}px, Δ${dw}×${dh})`,
    `Locked layout shifted (${dx}px, ${dy}px, Δ${dw}×${dh})`,
  )
}

function collectInRect(rect: Rect): { primary: Element | null, targets: DomFingerprint[] } {
  const seen = new Set<Element>()
  const cols = Math.min(6, Math.max(2, Math.ceil(rect.width / 48)))
  const rows = Math.min(6, Math.max(2, Math.ceil(rect.height / 36)))
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const el = elementAt({
        x: clamp(rect.x + rect.width * (i + .5) / cols, 0, innerWidth - 1),
        y: clamp(rect.y + rect.height * (j + .5) / rows, 0, innerHeight - 1),
      })
      if (el) seen.add(el)
    }
  }
  const list = [...seen]
  const primary = list.find((el) => {
    const r = el.getBoundingClientRect()
    return r.x >= rect.x - 16 && r.y >= rect.y - 16 && r.right <= rect.x + rect.width + 16 && r.bottom <= rect.y + rect.height + 16
  }) ?? list[0] ?? null
  const targets = list.slice(0, 16).map((el) => fingerprint(el)).filter((fp): fp is DomFingerprint => fp !== undefined)
  return { primary, targets }
}

class ShieldRuntime implements ShieldController {
  private layer = document.createElement('div')
  private pick = document.createElement('div')
  private hover = document.createElement('div')
  private drag = document.createElement('div')
  private alert = document.createElement('aside')
  private zones: FreezeZone[] = []
  private violations = new Map<string, FreezeViolation>()
  private _picking = false
  private busy = false
  private hovered: Element | null = null
  private dragStart: { id: number, x: number, y: number } | undefined
  private sheet = new CSSStyleSheet()

  constructor(private bridge: ShieldBridge) {
    this.sheet.replaceSync(css)
    bridge.root.adoptedStyleSheets = [...bridge.root.adoptedStyleSheets, this.sheet]
    this.layer.className = 'sh-layer'
    this.pick.className = 'sh-pick'
    this.pick.hidden = true
    this.hover.className = 'sh-hover'
    this.hover.hidden = true
    this.drag.className = 'sh-drag'
    this.drag.hidden = true
    const tip = document.createElement('div')
    tip.className = 'sh-tip'
    tip.innerHTML = shieldIcon + '<span>' + tr('绿盾锁定：点击吸附容器或拖拽框选区域 · Esc 退出', 'Freeze Shield: click a container or drag a box · Esc to exit') + '</span>'
    this.pick.append(this.hover, this.drag, tip)

    this.alert.className = 'sh-alert'
    this.alert.hidden = true
    this.alert.setAttribute('role', 'alert')

    bridge.root.append(this.layer, this.pick, this.alert)

    this.pick.onpointermove = (e) => this.onMove(e)
    this.pick.onpointerdown = (e) => this.onDown(e)
    this.pick.onpointerup = (e) => { void this.onUp(e) }
    this.pick.onpointercancel = this.pick.onlostpointercapture = () => this.resetDrag()
    this.pick.oncontextmenu = (e) => e.preventDefault()
  }

  get picking() { return this._picking }

  private notify() {
    this.bridge.onState(this._picking, this.zones.length)
  }

  toggle() {
    if (this._picking) this.deactivate()
    else this.activate()
  }

  private activate() {
    this._picking = true
    this.pick.hidden = false
    this.hover.hidden = true
    this.drag.hidden = true
    this.notify()
  }

  deactivate() {
    if (!this._picking) return
    this._picking = false
    this.pick.hidden = true
    this.hover.hidden = true
    this.resetDrag()
    this.notify()
  }

  private resetDrag() {
    this.dragStart = undefined
    this.drag.hidden = true
  }

  private onMove(e: PointerEvent) {
    if (this.busy) return
    const p = { x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1) }
    if (this.dragStart && e.pointerId === this.dragStart.id) {
      this.hover.hidden = true
      const x = Math.min(this.dragStart.x, p.x)
      const y = Math.min(this.dragStart.y, p.y)
      const w = Math.abs(p.x - this.dragStart.x)
      const h = Math.abs(p.y - this.dragStart.y)
      this.drag.hidden = w < 6 && h < 6
      Object.assign(this.drag.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
      return
    }
    this.pick.style.pointerEvents = 'none'
    const el = containerAt(p)
    this.pick.style.pointerEvents = 'auto'
    this.hovered = el
    if (!el) { this.hover.hidden = true; return }
    const r = el.getBoundingClientRect()
    this.hover.hidden = false
    Object.assign(this.hover.style, { left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px' })
  }

  private onDown(e: PointerEvent) {
    if (this.busy || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    const p = { x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1) }
    this.dragStart = { id: e.pointerId, ...p }
    this.pick.setPointerCapture(e.pointerId)
  }

  private async onUp(e: PointerEvent) {
    if (!this.dragStart || e.pointerId !== this.dragStart.id) return
    const start = this.dragStart
    this.resetDrag()
    const end = { x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1) }
    const dragged = Math.hypot(end.x - start.x, end.y - start.y) >= 12
    this.pick.style.pointerEvents = 'none'
    let targetEl: Element | null = null
    let rect: Rect
    let targets: DomFingerprint[] = []
    if (dragged) {
      rect = {
        x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
      }
      const found = collectInRect(rect)
      targetEl = found.primary
      targets = found.targets
    } else {
      targetEl = containerAt(end) ?? this.hovered
      if (!targetEl) { this.pick.style.pointerEvents = 'auto'; return }
      const r = targetEl.getBoundingClientRect()
      rect = { x: r.x, y: r.y, width: r.width, height: r.height }
      const fp = fingerprint(targetEl)
      if (fp) targets = [fp]
    }
    this.pick.style.pointerEvents = 'auto'
    const selector = targetEl ? uniqueSelector(targetEl) : targets[0]?.selector
    if (!selector) {
      this.bridge.message(tr('未识别到可锁定的页面容器', 'No lockable container detected'), true)
      return
    }
    const label = labelFor(targetEl, tr('冻结区', 'Freeze zone'))
    await this.createZone({ label, selector, boundingBox: rect, targets })
  }

  private async createZone(payload: { label: string, selector: string, boundingBox: Rect, targets: DomFingerprint[] }) {
    if (this.busy) return
    this.busy = true
    this.deactivate()
    try {
      const res = await fetch(api, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000),
      })
      if (!res.ok) throw new Error('Create shield failed')
      const zone = FreezeZoneSchema.parse(await res.json())
      this.zones = [...this.zones.filter((item) => item.id !== zone.id), zone]
      this.paint()
      this.notify()
      const fileCount = zone.lockedSourceFiles.length
      this.bridge.message(
        fileCount
          ? tr(`已锁定「${zone.label}」· 守护 ${fileCount} 个源码文件`, `Locked "${zone.label}" · guarding ${fileCount} file(s)`)
          : tr(`已锁定「${zone.label}」`, `Locked "${zone.label}"`),
      )
    } catch {
      this.bridge.message(tr('创建绿盾冻结区失败，请检查代理连接', 'Failed to create freeze zone'), true)
    } finally {
      this.busy = false
    }
  }

  private async unlock(zone: FreezeZone) {
    if (this.busy) return
    this.busy = true
    try {
      const res = await fetch(api + '/' + encodeURIComponent(zone.id), {
        method: 'DELETE', signal: AbortSignal.timeout(12_000),
      })
      if (!res.ok) throw new Error()
      this.zones = this.zones.filter((item) => item.id !== zone.id)
      this.violations.delete(zone.id)
      this.paint()
      this.renderAlert()
      this.notify()
      this.bridge.message(tr(`已解除「${zone.label}」锁定`, `Unlocked "${zone.label}"`))
    } catch {
      this.bridge.message(tr('解除锁定失败，请重试', 'Failed to unlock freeze zone'), true)
    } finally {
      this.busy = false
    }
  }

  private async restoreZone(zoneId: string) {
    if (this.busy) return
    this.busy = true
    this.renderAlert()
    try {
      const res = await fetch(api + '/' + encodeURIComponent(zoneId) + '/restore', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) throw new Error()
      const result = RestoreFreezeZoneOutputSchema.parse(await res.json())
      this.violations.delete(zoneId)
      this.renderAlert()
      this.paint()
      this.bridge.restored(result.backup_snapshot_id)
    } catch {
      this.bridge.message(tr('局部还原失败，请检查日志与自动备份', 'Partial restore failed. Check logs and backup.'), true)
    } finally {
      this.busy = false
      this.renderAlert()
    }
  }

  private async acceptZone(zoneId: string) {
    if (this.busy) return
    this.busy = true
    this.renderAlert()
    try {
      const res = await fetch(api + '/' + encodeURIComponent(zoneId) + '/accept', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) throw new Error()
      const updated = FreezeZoneSchema.parse(await res.json())
      this.zones = this.zones.map((item) => item.id === updated.id ? updated : item)
      this.violations.delete(zoneId)
      this.renderAlert()
      this.paint()
      this.bridge.message(tr(`已接受改动并更新「${updated.label}」基线`, `Updated baseline for "${updated.label}"`))
    } catch {
      this.bridge.message(tr('更新基线失败，请重试', 'Failed to update baseline'), true)
    } finally {
      this.busy = false
      this.renderAlert()
    }
  }

  async sync() {
    try {
      const res = await fetch(api, { signal: AbortSignal.timeout(8_000) })
      if (!res.ok) return
      const { zones } = ListFreezeZonesOutputSchema.parse(await res.json())
      this.zones = zones
      for (const id of [...this.violations.keys()]) {
        if (!zones.some((zone) => zone.id === id)) this.violations.delete(id)
      }
      this.paint()
      this.renderAlert()
      this.notify()
    } catch { /* Offline; retry on reconnect. */ }
  }

  onViolation(_snapshotId: string, violations: FreezeViolation[]) {
    for (const v of violations) this.violations.set(v.zoneId, v)
    void this.sync().then(() => {
      this.paint()
      this.renderAlert()
    })
  }

  private renderAlert() {
    const active = [...this.violations.values()][0]
    if (!active) { this.alert.hidden = true; return }
    this.alert.hidden = false
    this.alert.innerHTML = `
      <div class="sh-alert-head">${alertIcon}<b></b><button type="button" class="sh-dismiss" aria-label="${tr('关闭提示', 'Dismiss')}">${closeIcon}</button></div>
      <p></p>
      <div class="sh-alert-actions">
        <button type="button" class="sh-restore">${tr('仅还原锁定区', 'Restore Locked Only')}</button>
        <button type="button" class="sh-accept">${tr('接受改动并更新基线', 'Accept & Update Baseline')}</button>
      </div>`
    this.alert.querySelector('b')!.textContent = tr(`绿盾警报 · ${active.label}`, `Shield alert · ${active.label}`)
    const files = active.affectedFiles.length
      ? tr(`（涉及：${active.affectedFiles.join(', ')}）`, ` (${active.affectedFiles.join(', ')})`)
      : ''
    this.alert.querySelector('p')!.textContent = reasonText(active) + files
    const restoreBtn = this.alert.querySelector<HTMLButtonElement>('.sh-restore')!
    const acceptBtn = this.alert.querySelector<HTMLButtonElement>('.sh-accept')!
    restoreBtn.disabled = acceptBtn.disabled = this.busy
    restoreBtn.onclick = () => { void this.restoreZone(active.zoneId) }
    acceptBtn.onclick = () => { void this.acceptZone(active.zoneId) }
    this.alert.querySelector<HTMLButtonElement>('.sh-dismiss')!.onclick = () => {
      this.violations.delete(active.zoneId)
      this.paint()
      this.renderAlert()
    }
  }

  paint() {
    const fragment = document.createDocumentFragment()
    for (const zone of this.zones) {
      let rect: Rect = zone.boundingBox
      try {
        const el = document.querySelector(zone.selector)
        if (el) {
          const live = el.getBoundingClientRect()
          if (live.width && live.height) rect = { x: live.x, y: live.y, width: live.width, height: live.height }
        }
      } catch { /* Fallback to baseline rect. */ }
      const box = document.createElement('div')
      const violated = this.violations.has(zone.id)
      box.className = violated ? 'sh-zone violated' : 'sh-zone'
      Object.assign(box.style, {
        left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px',
      })
      const badge = document.createElement('div')
      badge.className = 'sh-badge'
      badge.innerHTML = lockIcon + '<span></span><button type="button" aria-label="' + tr('解除锁定', 'Unlock') + '" title="' + tr('解除锁定', 'Unlock') + '">' + closeIcon + '</button>'
      badge.querySelector('span')!.textContent = zone.label
      badge.querySelector('button')!.onclick = (e) => {
        e.stopPropagation()
        void this.unlock(zone)
      }
      box.append(badge)
      fragment.append(box)
    }
    this.layer.replaceChildren(fragment)
  }

  dispose() {
    this.deactivate()
    this.layer.remove()
    this.pick.remove()
    this.alert.remove()
  }
}

window.__redlineShieldFactory = (bridge) => new ShieldRuntime(bridge)
