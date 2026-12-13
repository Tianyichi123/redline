import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { SidebarRequestSchema } from '@redline/protocol'
import { expect, it, vi } from 'vitest'

// Exercise the actual DSH client factory with a minimal host. The frame
// exposes only postMessage, exactly as it would across origins.
async function mount() {
  const source = await readFile(new URL('../../../adapters/dsh/client.js', import.meta.url), 'utf8')
  const postMessage = vi.fn<(data: unknown, origin: string) => void>()
  const frame = Object.assign(new EventTarget(), { contentWindow: { postMessage }, focus: vi.fn() })
  const writeText = vi.fn().mockResolvedValue(undefined)
  const buttons = new Map<string, () => void>()
  const text: Record<string, string> = {}
  const slots: unknown[] = []
  let index = 0
  let view!: () => void
  let effect!: () => () => void
  const react = {
    useState(value: unknown) {
      const i = index++
      return [slots[i] ??= typeof value === 'function' ? (value as () => unknown)() : value, (next: unknown) => { slots[i] = next }]
    },
    useRef(value: unknown) { return slots[index++] ??= { current: value } },
    useLayoutEffect(cb: typeof effect) { effect = cb },
    createElement(tag: string, props: {
      ref?: { current: unknown }, onClick?: () => void, 'aria-label'?: string,
    } | null, ...children: unknown[]) {
      if (tag === 'iframe' && props?.ref) props.ref.current = frame
      if (tag === 'button' && props?.onClick) buttons.set(props['aria-label'] ?? String(children.at(-1)), props.onClick)
    },
  }
  const host = {
    locale: {
      bind: () => (name: string) => text[name],
      register: (_: string, translations: { zh: Record<string, string> }) => Object.assign(text, translations.zh),
    },
    effect: (install: () => unknown) => install(),
    sidebarRightTabs: { register: () => {} },
    slots: {
      inject: (_: string, init: () => unknown) => init(),
      register: ({ name }: { name: string }, component: typeof view) => {
        if (name === 'sidebar.right.pane.tab') view = component
      },
    },
  }
  const window = Object.assign(new EventTarget(), { __ModuleLoader__: {
    load(plugin: { factory: (require: () => typeof react) => { apply: (ctx: typeof host) => void } }) {
      plugin.factory(() => react).apply(host)
    },
  } })
  runInNewContext(source, { window, URL, location: new URL('http://127.0.0.1:1234/'), crypto,
    navigator: { clipboard: { writeText } }, setTimeout, clearTimeout })
  function render() { index = 0; buttons.clear(); view() }
  render()
  const dispose = effect()
  const load = () => {
    frame.dispatchEvent(new Event('load'))
    render()
    return SidebarRequestSchema.parse(postMessage.mock.lastCall?.[0])
  }
  const reply = (nonce: string, origin = 'http://127.0.0.1:4399', source: object = frame.contentWindow) => {
    window.dispatchEvent(Object.assign(new Event('message'), { origin, source, data: { type: 'redline:ready', nonce } }))
    render()
  }
  return { buttons, load, reply, postMessage, writeText, dispose }
}

it('binds sidebar tools to the current frame, origin and navigation, and copies only on demand', async () => {
  const { buttons, load, reply, postMessage, writeText, dispose } = await mount()
  try {
    const first = load()
    expect(first.action).toBe('ping')
    expect(writeText).not.toHaveBeenCalled()
    await buttons.get('复制「打开 Redline」')?.()
    expect(writeText).toHaveBeenCalledWith('打开 Redline')
    reply(first.nonce, 'https://example.org')
    expect(buttons.has('红笔')).toBe(false)
    reply(first.nonce, undefined, {})
    expect(buttons.has('红笔')).toBe(false)
    reply(crypto.randomUUID())
    expect(buttons.has('红笔')).toBe(false)
    reply(first.nonce)
    for (const name of ['红笔', '绿盾', '微调', '批注中心', '时光机']) buttons.get(name)?.()
    expect(postMessage.mock.calls.map(([data, target]) => {
      const request = SidebarRequestSchema.parse(data)
      expect(request.nonce).toBe(first.nonce)
      expect(target).toBe('http://127.0.0.1:4399')
      return request.action
    })).toEqual(['ping', 'pen', 'shield', 'scrub', 'inbox', 'timeline'])
    const second = load()
    expect(second.nonce).not.toBe(first.nonce)
    reply(first.nonce)
    expect(buttons.has('红笔')).toBe(false)
    reply(second.nonce)
    expect(buttons.has('红笔')).toBe(true)
  } finally { dispose() }
  postMessage.mockClear()
  buttons.get('红笔')?.()
  expect(postMessage).not.toHaveBeenCalled()
})
