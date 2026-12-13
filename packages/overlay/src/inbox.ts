import {
  AnnotationListSchema, AnnotationRecordSchema, PriorityUpdateSchema, type AnnotationRecord,
} from '@redline/protocol'
import { choose, exportNotes, handoff, note, priorities, source, title } from './review-model.js'
import { icon } from './ui.js'
import css from './inbox.css'

type Actions = {
  closed: () => void
  compare: (id?: string) => void
  message: (text: string, warning?: boolean) => void
}

const api = '/__redline/api/annotations'
const options = Object.entries(priorities).map(([key, name]) =>
  '<option value="' + key + '">' + name + '</option>').join('')
const markup = `
  <div class="inbox-panel">
    <div class="inbox-bar">
      <button id="inbox-back" aria-label="返回列表">${icon('back')}</button>
      <strong>${icon('inbox')}批注中心</strong>
      <div class="inbox-export">
        <span role="status"></span>
        <button id="inbox-md" title="导出筛选结果为 Markdown" disabled>${icon('download')}Markdown</button>
        <button id="inbox-json" title="导出筛选结果为 JSON" disabled>${icon('download')}JSON</button>
      </div>
      <button id="inbox-close" aria-label="关闭批注中心" title="关闭 · Esc">${icon('close')}</button>
    </div>
    <div class="inbox-browser">
      <div class="inbox-filters">
        <label>${icon('search')}<input id="inbox-search" type="search" placeholder="搜索便签、源码、选择器…" aria-label="搜索批注" autocomplete="off"></label>
        <select id="inbox-filter" aria-label="筛选优先级"><option value="">全部优先级</option>${options}</select>
      </div>
      <div role="group" class="inbox-status" aria-label="批注状态">
        <button data-status="" aria-pressed="true">全部<span></span></button>
        <button data-status="pending">待处理<span></span></button>
        <button data-status="resolved">已完成<span></span></button>
      </div>
      <div class="inbox-list" role="group" aria-label="批注列表"></div>
    </div>
    <div class="inbox-empty">
      ${icon('inbox')}<strong></strong><span></span>
      <button id="inbox-retry" hidden>重试</button>
    </div>
    <div class="inbox-detail" hidden>
      <div class="inbox-scroll">
        <div class="inbox-meta">
          <b></b><time></time>
          <label>优先级<select id="inbox-priority">${options}</select></label>
        </div>
        <div class="inbox-note"></div>
        <div class="inbox-image"></div>
        <div class="inbox-caption"><code></code><span></span></div>
        <div class="inbox-resolution" hidden><b>处理结果</b><div></div><code></code></div>
        <div class="inbox-targets"></div>
        <code class="inbox-id"></code>
        <textarea id="inbox-manual" aria-label="手动复制给 AI" readonly hidden rows="5"></textarea>
      </div>
      <div class="inbox-actions">
        <button id="inbox-compare">${icon('compare')}<span></span></button>
        <button id="inbox-copy">${icon('copy')}复制给 AI</button>
      </div>
    </div>
  </div>`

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
    this.el.setAttribute('aria-label', '批注中心')
    this.el.setAttribute('aria-modal', 'true')
    this.el.innerHTML = markup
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
    this.get('#inbox-compare').onclick = () => this.actions.compare(this.selected?.resolution?.snapshotId)
    this.get('#inbox-copy').onclick = () => { if (this.selected) void this.copy(this.selected) }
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
    this.empty('正在读取批注…')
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
    if (e.key === 'Escape') {
      if (this.get('#inbox-back').offsetWidth) this.back()
      else this.close()
    } else if (e.key === 'Tab') {
      const focusable = [...this.el.querySelectorAll<HTMLElement>('button:enabled, input, select:enabled, textarea')]
        .filter(el => el.offsetWidth)
      const current = this.root.activeElement
      if (current && this.el.contains(current) && current !== (e.shiftKey ? focusable[0] : focusable.at(-1))) return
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
      if (this.records.length) this.actions.message('无法刷新批注，显示上次读取的记录。', true)
      else this.empty('无法读取批注', '请检查本地代理连接。', true)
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
      this.actions.message('优先级保存失败，请检查本地连接后重试。', true)
    } finally {
      this.saving.delete(item.id)
      if (this.selected?.id === item.id) this.priority.disabled = false
    }
  }

  private async copy(item: AnnotationRecord) {
    const text = handoff(item)
    try {
      await navigator.clipboard.writeText(text)
      this.actions.message('已复制这条批注，可粘贴给 AI')
    } catch {
      if (!this.opened || this.selected?.id !== item.id) return
      this.manual.hidden = false
      this.manual.value = text
      this.manual.focus()
      this.manual.select()
      this.actions.message('浏览器未允许写入剪贴板，请手动复制选中的文字。', true)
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
    this.get('.inbox-export span').textContent = this.results.length + ' 条'
    this.get<HTMLButtonElement>('#inbox-md').disabled = this.get<HTMLButtonElement>('#inbox-json').disabled = !this.results.length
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
      row.querySelector('small')!.textContent = priorities[priority] + '优先级'
      const state = row.querySelector('b')!
      state.className = item.status
      state.textContent = item.status === 'pending' ? '待处理' : '已完成'
      row.setAttribute('aria-pressed', String(this.selected === item))
      row.onclick = () => {
        this.list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
        row.setAttribute('aria-pressed', 'true')
        this.selected = item
        this.detail(item)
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
      if (this.records.length) this.empty('没有匹配的批注', '试试其他关键词或筛选条件。')
      else this.empty('还没有批注', '按 Alt + R 在页面上标记，发送后会出现在这里。')
    }
  }

  private detail(item: AnnotationRecord, reset = true) {
    this.get('.inbox-empty').hidden = true
    this.get('.inbox-detail').hidden = false
    this.manual.hidden = true
    if (reset) this.get('.inbox-scroll').scrollTop = 0
    const state = this.get('.inbox-meta b')
    state.className = item.status
    state.textContent = item.status === 'pending' ? '待处理' : '已完成'
    this.get('time').textContent = new Date(item.createdAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
    this.priority.disabled = this.saving.has(item.id)
    this.priority.value = item.priority ?? 'normal'
    this.get('.inbox-note').textContent = note(item) || '请查看截图中的红笔标记'
    if (reset) this.get('.inbox-image').replaceChildren(crop(item))
    this.get('.inbox-caption code').textContent = new URL(item.pageUrl).pathname
    this.get('.inbox-caption span').textContent = (item.capture === 'fallback' ? '简化截图 · ' : '') +
      item.viewport.width + ' × ' + item.viewport.height
    this.get('.inbox-id').textContent = 'ID  ' + item.id
    this.get('.inbox-resolution').hidden = !item.resolution
    this.get('.inbox-resolution div').textContent = item.resolution?.summary ?? ''
    const snapshot = item.resolution?.snapshotId
    this.get('.inbox-resolution code').textContent = snapshot ? '快照  ' + snapshot : ''
    this.get('#inbox-compare span').textContent = snapshot ? '对比关联快照' : '对比当前快照'
    const targets = this.get('.inbox-targets')
    targets.replaceChildren()
    for (const target of item.targets) {
      const block = document.createElement('div')
      const file = target.source
      const from = file?.source_confidence === 'heuristic_search' ? '候选源码' : file?.viaAncestor ? '祖先元素' : file ? '源码' : '未定位源码'
      const component = target.componentName ?? file?.componentName
      block.innerHTML = '<span></span><code></code><code></code>'
      block.querySelector('span')!.textContent = [from, component, target.text].filter(Boolean).join(' · ')
      block.querySelector('code')!.textContent = file ? source(target) : ''
      block.lastElementChild!.textContent = target.selector
      targets.append(block)
    }
    if (!item.targets.length) targets.textContent = '自由标记，未关联页面元素。'
  }
}
