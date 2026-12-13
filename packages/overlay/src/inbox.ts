import {
  AnnotationListSchema, AnnotationRecordSchema, PriorityUpdateSchema, type AnnotationRecord,
} from '@redline/protocol'
import { batchHandoff, choose, exportNotes, handoff, note, priorities, source, title } from './review-model.js'
import { isZh, tr } from './i18n.js'
import { icon } from './ui.js'
import css from './inbox.css'

type Actions = {
  closed: () => void
  compare: (id?: string) => void
  message: (text: string, warning?: boolean) => void
}

const api = '/__redline/api/annotations'
const priorityLabel = (p: keyof typeof priorities) =>
  isZh() ? priorities[p] : p === 'high' ? 'High' : p === 'low' ? 'Low' : 'Normal'
const buildMarkup = () => {
  const options = (['high', 'normal', 'low'] as const).map(key =>
    '<option value="' + key + '">' + priorityLabel(key) + '</option>').join('')
  return `
  <div class="inbox-panel">
    <div class="inbox-bar">
      <button id="inbox-back" aria-label="${tr('返回列表', 'Back to list')}">${icon('back')}</button>
      <strong>${icon('inbox')}${tr('批注中心', 'Review inbox')}</strong>
      <div class="inbox-export">
        <span role="status"></span>
        <button id="inbox-md" title="${tr('导出筛选结果为 Markdown', 'Export filtered notes as Markdown')}" disabled>${icon('download')}Markdown</button>
        <button id="inbox-json" title="${tr('导出筛选结果为 JSON', 'Export filtered notes as JSON')}" disabled>${icon('download')}JSON</button>
      </div>
      <button id="inbox-close" aria-label="${tr('关闭批注中心', 'Close inbox')}" title="${tr('关闭 · Esc', 'Close · Esc')}">${icon('close')}</button>
    </div>
    <div class="inbox-browser">
      <div class="inbox-filters">
        <label>${icon('search')}<input id="inbox-search" type="search" placeholder="${tr('搜索便签、源码、选择器…', 'Search notes, source, selector…')}" aria-label="${tr('搜索批注', 'Search annotations')}" autocomplete="off"></label>
        <select id="inbox-filter" aria-label="${tr('筛选优先级', 'Filter priority')}"><option value="">${tr('全部优先级', 'All priorities')}</option>${options}</select>
      </div>
      <div role="group" class="inbox-status" aria-label="${tr('批注状态', 'Status')}">
        <button data-status="" aria-pressed="true">${tr('全部', 'All')}<span></span></button>
        <button data-status="pending">${tr('待处理', 'Pending')}<span></span></button>
        <button data-status="resolved">${tr('已完成', 'Resolved')}<span></span></button>
      </div>
      <div class="inbox-list" role="group" aria-label="${tr('批注列表', 'Annotation list')}" aria-keyshortcuts="ArrowUp ArrowDown"></div>
      <div class="inbox-batch">
        <span>${tr('↑ ↓ 切换批注', '↑ ↓ Switch notes')}</span>
        <button id="inbox-copy-all" title="${tr('复制所有筛选结果给 AI', 'Copy all filtered notes for AI')}" disabled>${icon('copy')}<b></b></button>
      </div>
    </div>
    <div class="inbox-empty">
      ${icon('inbox')}<strong></strong><span></span>
      <button id="inbox-retry" hidden>${tr('重试', 'Retry')}</button>
    </div>
    <div class="inbox-detail" hidden>
      <div class="inbox-scroll">
        <div class="inbox-meta">
          <b></b><time></time>
          <label>${tr('优先级', 'Priority')}<select id="inbox-priority">${options}</select></label>
        </div>
        <div class="inbox-note"></div>
        <div class="inbox-image"></div>
        <div class="inbox-caption"><code></code><span></span></div>
        <div class="inbox-resolution" hidden><b>${tr('处理结果', 'Resolution')}</b><div></div><code></code></div>
        <div class="inbox-targets"></div>
        <code class="inbox-id"></code>
        <textarea id="inbox-manual" aria-label="${tr('手动复制给 AI', 'Copy manually for AI')}" readonly hidden rows="5"></textarea>
      </div>
      <div class="inbox-actions">
        <button id="inbox-locate" title="${tr('在当前页面找到并高亮批注目标', 'Locate and highlight target on page')}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/></svg>
          ${tr('定位到页面', 'Locate')}
        </button>
        <button id="inbox-compare">${icon('compare')}<span></span></button>
        <button id="inbox-copy">${icon('copy')}${tr('复制给 AI', 'Copy for AI')}</button>
      </div>
    </div>
  </div>`
}

function crop(item: AnnotationRecord, thumbnail = false) {
  const img = document.createElement('img')
  img.alt = thumbnail ? '' : '批注局部截图'
  img.decoding = 'async'
  if (thumbnail) img.loading = 'lazy'
  img.onerror = () => img.replaceWith(thumbnail ? '—' : '无法读取局部截图')
  img.src = api + '/' + encodeURIComponent(item.id) + '/crop'
  return img
}

function download(items: AnnotationRecord[], format: 'md' | 'json') {
  const type = format === 'md' ? 'text/markdown' : 'application/json'
  const file = new Blob([exportNotes(items, format)], { type: type + ';charset=utf-8' })
  const link = document.createElement('a')
  link.download = 'redline-' + new Date().toISOString().slice(0, 10) + '.' + format
  link.href = URL.createObjectURL(file)
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

export class Inbox {
  private el = document.createElement('section')
  private list: HTMLElement
  private search: HTMLInputElement
  private filter: HTMLSelectElement
  private priority: HTMLSelectElement
  private manual: HTMLTextAreaElement
  private records: AnnotationRecord[] = []
  private results: AnnotationRecord[] = []
  private selected: AnnotationRecord | undefined
  private status = ''
  private request: AbortController | undefined
  private saving = new Set<string>()

  constructor(private root: ShadowRoot, private actions: Actions) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
    this.el.hidden = true
    this.el.className = 'inbox'
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-label', tr('批注中心', 'Review inbox'))
    this.el.setAttribute('aria-modal', 'true')
    this.el.innerHTML = buildMarkup()
    root.append(this.el)
    this.list = this.get('.inbox-list')
    this.search = this.get<HTMLInputElement>('#inbox-search')
    this.filter = this.get<HTMLSelectElement>('#inbox-filter')
    this.priority = this.get<HTMLSelectElement>('#inbox-priority')
    this.manual = this.get<HTMLTextAreaElement>('#inbox-manual')
    this.el.onclick = e => { if (e.target === this.el) this.close() }
    this.get('#inbox-back').onclick = () => this.back()
    this.get('#inbox-close').onclick = () => this.close()
    this.get('#inbox-retry').onclick = () => { void this.refresh() }
    this.get('#inbox-locate').onclick = () => { if (this.selected) this.locate(this.selected) }
    this.get('#inbox-compare').onclick = () => this.actions.compare(this.selected?.resolution?.snapshotId)
    this.get('#inbox-copy').onclick = () => { if (this.selected) void this.copy(handoff(this.selected), tr('这条批注', 'note')) }
    this.get('#inbox-copy-all').onclick = () => { void this.copy(batchHandoff(this.results), tr(this.results.length + ' 条批注', this.results.length + ' notes')) }
    this.get('#inbox-md').onclick = () => download(this.results, 'md')
    this.get('#inbox-json').onclick = () => download(this.results, 'json')
    this.priority.onchange = () => { if (this.selected) void this.save(this.selected) }
    this.search.oninput = this.filter.onchange = () => this.render(true)
    this.el.querySelectorAll<HTMLButtonElement>('[data-status]').forEach(b => {
      b.onclick = () => { this.status = b.dataset.status!; this.render(true) }
    })
  }

  private get<T extends HTMLElement = HTMLElement>(key: string) { return this.el.querySelector<T>(key)! }
  get opened() { return !this.el.hidden }

  open() {
    this.el.hidden = false
    this.status = this.search.value = this.filter.value = ''
    this.empty(tr('正在读取批注…', 'Loading annotations…'))
    // Avoid raising the virtual keyboard over the mobile list.
    const focus = matchMedia('(pointer: coarse)').matches ? this.get('#inbox-close') : this.search
    focus.focus({ preventScroll: true })
    void this.refresh()
  }

  close() {
    if (!this.opened) return
    this.request?.abort()
    this.el.hidden = true
    this.records = []
    this.render(true)
    this.actions.closed()
  }

  private back() {
    this.el.classList.remove('reading')
    this.list.querySelector<HTMLElement>('[aria-pressed=true]')?.focus()
  }

  key(e: KeyboardEvent) {
    if (e.isComposing) return
    const focus = this.root.activeElement
    if (e.key === 'Escape') {
      if (this.get('#inbox-back').offsetWidth) this.back()
      else this.close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!this.selected || e.ctrlKey || e.shiftKey || e.metaKey || focus instanceof HTMLSelectElement || focus === this.manual) return
      const index = this.results.indexOf(this.selected) + (e.key === 'ArrowDown' ? 1 : -1)
      const row = this.list.querySelectorAll<HTMLButtonElement>('.inbox-item')[index]
      if (row) {
        this.select(row, this.results[index]!)
        if (this.list.contains(focus)) row.focus({ preventScroll: true })
        row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    } else if (e.key === 'Enter' && focus === this.search && this.selected) {
      const row = this.list.querySelector<HTMLButtonElement>('[aria-pressed=true]')!
      row.focus()
      row.click()
    } else if (e.key === 'Tab') {
      const focusable = [...this.el.querySelectorAll<HTMLElement>('button:enabled, input, select:enabled, textarea')]
        .filter(el => el.offsetWidth)
      if (focus && this.el.contains(focus) && focus !== (e.shiftKey ? focusable[0] : focusable.at(-1))) return
      const next = e.shiftKey ? focusable.at(-1) : focusable[0]
      next?.focus()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  async refresh() {
    if (!this.opened) return
    this.request?.abort()
    this.request = new AbortController()
    const { signal } = this.request
    this.el.setAttribute('aria-busy', 'true')
    try {
      const res = await fetch(api, { signal })
      if (!res.ok) throw new Error()
      const data = AnnotationListSchema.parse(await res.json())
      if (signal.aborted) return
      this.records = data.annotations
      this.render()
    } catch {
      if (signal.aborted) return
      if (this.records.length) this.actions.message(tr('无法刷新批注，显示上次读取的记录。', 'Could not refresh; showing cached notes.'), true)
      else this.empty(tr('无法读取批注', 'Could not load annotations'), tr('请检查本地代理连接。', 'Check the local proxy connection.'), true)
    } finally {
      if (!signal.aborted) this.el.removeAttribute('aria-busy')
    }
  }

  private async save(item: AnnotationRecord) {
    this.saving.add(item.id)
    this.priority.disabled = true
    try {
      const res = await fetch(api + '/' + encodeURIComponent(item.id) + '/priority', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(PriorityUpdateSchema.parse({ priority: this.priority.value })),
        signal: AbortSignal.timeout(12_000),
      })
      if (!res.ok) throw new Error()
      const updated = AnnotationRecordSchema.parse(await res.json())
      if (updated.id !== item.id) throw new Error()
      // A WS refresh may already have delivered a more recent resolution.
      const index = this.records.indexOf(item)
      if (index >= 0) {
        this.records[index] = updated
        this.render()
      }
      if (index < 0 || this.el.hasAttribute('aria-busy')) void this.refresh()
    } catch {
      if (this.selected?.id === item.id) this.priority.value = this.selected.priority ?? 'normal'
      this.actions.message(tr('优先级保存失败，请检查本地连接后重试。', 'Failed to save priority. Check connection and retry.'), true)
    } finally {
      this.saving.delete(item.id)
      if (this.selected?.id === item.id) this.priority.disabled = false
    }
  }

  private locate(item: AnnotationRecord) {
    if (item.pageUrl !== location.href) return this.actions.message(tr('请先打开批注记录的原页面，地址需完全一致。', 'Open the exact page URL recorded on this note first.'), true)
    if (!item.targets.length) return this.actions.message(tr('这条自由标记没有关联页面元素。', 'This freehand mark has no bound DOM element.'), true)
    for (const { selector } of item.targets) {
      let matches: NodeListOf<Element>
      try { matches = document.querySelectorAll(selector) } catch { continue }
      const target = matches[0]
      // A previously unique selector can become ambiguous after an edit.
      if (matches.length !== 1 || !target || target === this.root.host) continue
      if (target === document.body || target === document.documentElement) continue
      if (target.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) continue
      const style = getComputedStyle(target)
      const bounds = target.getBoundingClientRect()
      if (!bounds.width || !bounds.height || style.visibility !== 'visible' || style.opacity === '0') continue
      target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const rect = target.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth) continue
      this.close()
      this.highlight(target, item.pageUrl)
      this.actions.message(tr('已定位到批注目标', 'Target highlighted on page'))
      return
    }
    this.actions.message(tr('找不到唯一可见的批注目标。请检查页面内容与选择器。', 'Could not find a unique visible target on this page.'), true)
  }

  private highlight(target: Element, url: string) {
    const marker = document.createElement('div')
    marker.id = 'inbox-highlight'
    marker.setAttribute('aria-hidden', 'true')
    this.root.append(marker)
    const until = performance.now() + 2600
    // Follow scrolling containers and layout shifts without touching the target.
    const paint = () => {
      if (this.opened || !marker.isConnected || !target.isConnected || location.href !== url || performance.now() >= until) {
        marker.remove()
        return
      }
      const rect = target.getBoundingClientRect()
      marker.style.transform = 'translate(' + rect.left + 'px,' + rect.top + 'px)'
      marker.style.width = rect.width + 'px'
      marker.style.height = rect.height + 'px'
      requestAnimationFrame(paint)
    }
    paint()
  }

  private async copy(text: string, description: string) {
    const selected = this.selected
    try {
      await navigator.clipboard.writeText(text)
      this.actions.message(tr('已复制' + description + '，可粘贴给 AI', 'Copied ' + description + ' for AI'))
    } catch {
      if (!this.opened || this.selected !== selected) return
      this.el.classList.add('reading')
      this.manual.hidden = false
      this.manual.value = text
      this.manual.focus()
      this.manual.select()
      this.manual.scrollIntoView({ block: 'nearest' })
      this.actions.message(tr('浏览器未允许写入剪贴板，请手动复制选中的文字。', 'Clipboard blocked — copy the selected text manually.'), true)
    }
  }

  private empty(heading: string, detail = '', retry = false) {
    this.el.classList.remove('reading')
    this.get('.inbox-detail').hidden = true
    this.get('.inbox-empty').hidden = false
    this.get('.inbox-empty strong').textContent = heading
    this.get('.inbox-empty span').textContent = detail
    this.get('#inbox-retry').hidden = !retry
  }

  private render(reset = false) {
    const filtered = choose(this.records, '', this.filter.value, this.search.value)
    this.results = this.status ? filtered.filter(a => a.status === this.status) : filtered
    this.el.querySelectorAll<HTMLButtonElement>('[data-status]').forEach(b => {
      const status = b.dataset.status!
      b.setAttribute('aria-pressed', String(status === this.status))
      b.querySelector('span')!.textContent = String(status ? filtered.filter(a => a.status === status).length : filtered.length)
    })
    this.get('.inbox-export span').textContent = tr(this.results.length + ' 条', this.results.length + ' items')
    this.get('#inbox-copy-all b').textContent = tr('复制 ' + this.results.length + ' 条给 AI', 'Copy ' + this.results.length + ' for AI')
    for (const id of ['#inbox-copy-all', '#inbox-md', '#inbox-json']) this.get<HTMLButtonElement>(id).disabled = !this.results.length
    const current = this.selected
    this.selected = this.results.find(a => a.id === current?.id) ?? this.results[0]
    const focused = this.list.contains(this.root.activeElement)
    // Crops are immutable but served with no-store. Reuse visible rows when
    // users type or change a priority so a filter does not re-download images.
    const rows = new Map([...this.list.querySelectorAll<HTMLButtonElement>('.inbox-item')].map(b => [b.dataset.id, b]))
    const fragment = document.createDocumentFragment()
    for (const item of this.results) {
      const row = rows.get(item.id) ?? document.createElement('button')
      if (!row.dataset.id) {
        row.className = 'inbox-item'
        row.dataset.id = item.id
        row.innerHTML = '<span class="inbox-thumb"></span><span class="inbox-desc"><strong></strong><code></code><span><b></b><small></small></span></span>'
        row.querySelector('.inbox-thumb')!.append(crop(item, true))
        row.querySelector('strong')!.textContent = title(item)
        row.querySelector('code')!.textContent = source(item.targets[0])
      }
      const priority = item.priority ?? 'normal'
      row.dataset.priority = priority
      row.querySelector('small')!.textContent = isZh() ? priorities[priority] + '优先级' : priorityLabel(priority)
      const state = row.querySelector('b')!
      state.className = item.status
      state.textContent = item.status === 'pending' ? tr('待处理', 'Pending') : tr('已完成', 'Resolved')
      row.setAttribute('aria-pressed', String(this.selected === item))
      row.onclick = () => {
        this.select(row, item)
        this.el.classList.add('reading')
        const back = this.get('#inbox-back')
        if (back.offsetWidth) back.focus({ preventScroll: true })
      }
      fragment.append(row)
    }
    this.list.replaceChildren(fragment)
    if (reset) this.list.scrollTop = 0
    if (focused) (this.list.querySelector<HTMLElement>('[aria-pressed=true]') ?? this.search).focus()
    if (this.selected) {
      if (this.selected !== current) this.detail(this.selected, current?.id !== this.selected.id)
    } else {
      this.manual.value = ''
      this.get('.inbox-image').replaceChildren()
      this.get('.inbox-targets').replaceChildren()
      if (this.records.length) this.empty(tr('没有匹配的批注', 'No matching notes'), tr('试试其他关键词或筛选条件。', 'Try another keyword or filter.'))
      else this.empty(tr('还没有批注', 'No annotations yet'), tr('按 Alt + R 在页面上标记，发送后会出现在这里。', 'Press Alt+R to mark up the page and send a note.'))
    }
  }

  private select(row: HTMLButtonElement, item: AnnotationRecord) {
    this.list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    row.setAttribute('aria-pressed', 'true')
    this.selected = item
    this.detail(item)
  }

  private detail(item: AnnotationRecord, reset = true) {
    this.get('.inbox-empty').hidden = true
    this.get('.inbox-detail').hidden = false
    this.manual.hidden = true
    if (reset) this.get('.inbox-scroll').scrollTop = 0
    const state = this.get('.inbox-meta b')
    state.className = item.status
    state.textContent = item.status === 'pending' ? tr('待处理', 'Pending') : tr('已完成', 'Resolved')
    this.get('time').textContent = new Date(item.createdAt).toLocaleString(isZh() ? 'zh-CN' : undefined, { dateStyle: 'short', timeStyle: 'short' })
    this.priority.disabled = this.saving.has(item.id)
    this.priority.value = item.priority ?? 'normal'
    this.get('.inbox-note').textContent = note(item) || tr('请查看截图中的红笔标记', 'See red-pen marks in screenshot')
    if (reset) this.get('.inbox-image').replaceChildren(crop(item))
    this.get('.inbox-caption code').textContent = new URL(item.pageUrl).pathname
    this.get('.inbox-caption span').textContent = (item.capture === 'fallback' ? tr('简化截图 · ', 'Fallback · ') : '') +
      item.viewport.width + ' × ' + item.viewport.height
    this.get('.inbox-id').textContent = 'ID  ' + item.id
    this.get('.inbox-resolution').hidden = !item.resolution
    this.get('.inbox-resolution div').textContent = item.resolution?.summary ?? ''
    const snapshot = item.resolution?.snapshotId
    this.get('.inbox-resolution code').textContent = snapshot ? tr('快照  ', 'Frame  ') + snapshot : ''
    this.get('#inbox-compare span').textContent = snapshot ? tr('对比关联快照', 'Compare frame') : tr('对比当前快照', 'Compare latest')
    const targets = this.get('.inbox-targets')
    targets.replaceChildren()
    for (const target of item.targets) {
      const block = document.createElement('div')
      const file = target.source
      const from = file?.source_confidence === 'heuristic_search' ? tr('候选源码', 'Candidate')
        : file?.viaAncestor ? tr('祖先元素', 'Ancestor') : file ? tr('源码', 'Source') : tr('未定位源码', 'Unmapped')
      const component = target.componentName ?? file?.componentName
      block.innerHTML = '<span></span><code></code><code></code>'
      block.querySelector('span')!.textContent = [from, component, target.text].filter(Boolean).join(' · ')
      const loc = block.querySelector('code')!
      loc.textContent = file ? source(target) : ''
      const sel = block.lastElementChild as HTMLElement
      sel.textContent = target.selector
      for (const code of [loc, sel]) {
        if (!code.textContent) continue
        code.title = tr('点击复制', 'Click to copy')
        code.onclick = () => { void this.copy(code.textContent!.replace(/^≈ /, ''), tr('路径/选择器', 'reference')) }
      }
      targets.append(block)
    }
    if (!item.targets.length) targets.textContent = tr('自由标记，未关联页面元素。', 'Freehand mark with no bound element.')
  }
}
