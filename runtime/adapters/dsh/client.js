window.__ModuleLoader__.load({
  id: '@redline/dsh',
  factory(require) {
    const { createElement: h, useLayoutEffect, useRef, useState } = require('react')
    const id = '@redline/dsh'
    const kind = 'redline-studio'
    const defaultPort = 4399
    const portStorageKey = 'redline:dsh:port'
    const scanPorts = [4399, 4400, 4401, 4402, 4403]
    const title = () => 'Redline'
    const icon = () => h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': true },
      h('path', { d: 'M12.9 5.2h3.9c2.9 0 4.6 1.7 4.1 4.2-.3 1.8-1.5 3.1-3.2 3.6l2.8 4.6h1.9l-.7 2.3h-3.9l-3.1-5.6h-3.5l.8-2.4h3.9c1.5 0 2.4-.7 2.6-1.9.2-1.2-.5-2-2-2h-2.7z', fill: 'currentColor' }),
      h('path', { d: 'M10.9 3.2 5.4 7.4h2.4L5 16.8l2.8.8 2.8-9.6H13z', fill: '#ff453a' }),
      h('path', { d: 'M5 16.8 4 20.5l3.8-2.9z', fill: '#f6ccc6' }),
      h('path', { d: 'M8.9 18h4.6l.9 2H8.3z', fill: '#ff453a' }))
    const glyph = d => h('svg', {
      width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true,
      stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none',
    }, h('path', { d }))
    const tools = [
      ['pen', 'M4 20 6 14 16 4a2.83 2.83 0 0 1 4 4L10 18 4 20Zm10-14 4 4M6 14l4 4m4 2h6', 'Alt+R'],
      ['shield', 'M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z M9.5 12l1.8 1.8 3.4-3.6', 'Alt+G'],
      ['scrub', 'M4 7h10M18 7h2M14 5v4M4 17h4M12 17h8M8 15v4M4 12h12M20 12h0M16 10v4', 'Alt+S'],
      ['inbox', 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-6 4v-4H3ZM8 9h8m-8 4h5', 'Alt+Q'],
      ['timeline', 'M3 6v5h5M3 11a9 9 0 1 1 2 7M12 7v5l3 2', 'Alt+T'],
    ]

    function savedPort() {
      try {
        const raw = Number(globalThis.localStorage?.getItem(portStorageKey))
        if (Number.isInteger(raw) && raw > 0 && raw <= 65535) return raw
      } catch { /* Ignore storage errors in sandboxed contexts. */ }
      return defaultPort
    }

    function rememberPort(port) {
      try { globalThis.localStorage?.setItem(portStorageKey, String(port)) } catch { /* Ignore */ }
    }

    async function probeProxyPort(preferred, selfPort) {
      if (typeof globalThis.fetch !== 'function') return null
      const candidates = [preferred, ...scanPorts.filter(p => p !== preferred)].filter(p => p !== selfPort)
      for (const candidate of candidates) {
        try {
          const res = await globalThis.fetch('http://127.0.0.1:' + candidate + '/__redline/api/health', {
            cache: 'no-store',
          })
          if (!res.ok) continue
          const data = await res.json()
          if (data && data.status === 'ok') return Number(data.proxyPort) || candidate
        } catch { /* Candidate port offline. */ }
      }
      return null
    }

    // Never read the embedded page. A fresh handshake on each navigation binds
    // the controls to this frame and port. Only UI actions cross this boundary.
    function connect(frame, origin, port, selfPort, setStatus, onLivePort) {
      let nonce, retry, timeout, poll
      let ready = false
      let disposed = false
      const cancel = () => { clearTimeout(retry); clearTimeout(timeout); clearTimeout(poll) }
      const post = action => frame.contentWindow?.postMessage({ type: 'redline:dsh', action, nonce }, origin)
      function scheduleProbe() {
        if (disposed || ready || typeof globalThis.fetch !== 'function') return
        clearTimeout(poll)
        poll = setTimeout(async () => {
          if (disposed || ready) return
          const found = await probeProxyPort(port, selfPort)
          if (disposed || ready) return
          if (found) onLivePort(found)
          else scheduleProbe()
        }, 2200)
      }
      function enterWaiting() {
        if (disposed || ready) return
        setStatus('waiting')
        scheduleProbe()
      }
      function loaded() {
        cancel()
        ready = false
        nonce = crypto.randomUUID()
        setStatus('checking')
        post('ping')
        retry = setTimeout(() => post('ping'), 650)
        timeout = setTimeout(enterWaiting, 2200)
      }
      function receive(event) {
        if (!nonce || !event.source || event.source !== frame.contentWindow || event.origin !== origin ||
            event.data?.type !== 'redline:ready' || event.data.nonce !== nonce) return
        cancel()
        ready = true
        rememberPort(port)
        setStatus('ready')
      }
      frame.addEventListener('load', loaded)
      window.addEventListener('message', receive)
      timeout = setTimeout(enterWaiting, 3200)
      return {
        open(action) {
          if (!ready || !tools.some(([name]) => name === action)) return
          frame.focus()
          post(action)
        },
        dispose() {
          disposed = true
          ready = false
          cancel()
          window.removeEventListener('message', receive)
          frame.removeEventListener('load', loaded)
        },
      }
    }

    const styles = `
      .redline-dsh { --ease:cubic-bezier(.22,1,.36,1); display:flex; flex-direction:column; height:100%; min-height:0;
        container-type:inline-size; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary);
        font:var(--dsw-font-xxs-12) }
      .redline-dsh :is(button,a,label) { display:inline-flex; align-items:center; justify-content:center;
        box-sizing:border-box; gap:5px; height:30px; padding:0 8px; border:0; border-radius:7px; white-space:nowrap;
        font:inherit; color:var(--dsw-alias-label-secondary); text-decoration:none; background:transparent;
        transition:background-color .15s ease, color .15s ease, transform .14s var(--ease), opacity .15s ease }
      .redline-dsh :is(button,a) { cursor:pointer; font-weight:500 }
      .redline-dsh :is(button,a):hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-primary) }
      .redline-dsh :is(button,a):active { transform:scale(.97) }
      .redline-dsh :is(label:focus-within,button:focus-visible,a:focus-visible) {
        outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:-1px }
      .redline-dsh .rd-bar, .redline-dsh form, .redline-dsh nav { display:flex; align-items:center; gap:3px; margin:0 }
      .redline-dsh .rd-bar { padding:6px 9px; border-bottom:1px solid var(--dsw-alias-border-l3); flex-wrap:wrap; row-gap:5px }
      .redline-dsh form { flex:1; min-width:0 }
      .redline-dsh label { flex:1; min-width:0; gap:0; justify-content:flex-start; border:1px solid var(--dsw-alias-border-l2);
        background:var(--dsw-alias-bg-layer-1); font-variant-numeric:tabular-nums }
      .redline-dsh .rd-dot { width:7px; height:7px; background:#d99425; border-radius:50%; margin-right:8px; flex:none;
        transition:background-color .2s ease }
      .redline-dsh [data-state="checking"] .rd-dot { animation:rd-pulse 1.5s ease-in-out infinite }
      .redline-dsh [data-state="ready"] .rd-dot { background:#30d158 }
      @keyframes rd-pulse { 50% { opacity:.4 } }
      .redline-dsh input { font:inherit; color:var(--dsw-alias-label-primary); background:transparent;
        flex:1; width:48px; min-width:0; padding:0; border:0; outline:none; appearance:textfield }
      .redline-dsh input::-webkit-inner-spin-button { appearance:none }
      .redline-dsh button[type="submit"] { color:var(--dsw-alias-state-business-primary) }
      .redline-dsh nav { gap:2px; border-left:1px solid var(--dsw-alias-border-l3); padding-left:6px }
      .redline-dsh nav button[data-tool="pen"] svg { color:#ff453a }
      .redline-dsh nav button[data-tool="shield"] svg { color:#30d158 }
      .redline-dsh nav button[data-tool="scrub"] svg { color:#5e9eff }
      .redline-dsh .rd-stage { flex:1; min-height:0; position:relative; overflow:auto }
      .redline-dsh iframe { display:block; position:absolute; inset:0; width:100%; height:100%; border:0 }
      .redline-dsh iframe[aria-hidden="true"] { visibility:hidden }
      .redline-dsh .rd-guide { display:flex; flex-direction:column; justify-content:center; align-items:center;
        min-height:100%; box-sizing:border-box; text-align:center; padding:24px 20px 9cqi; margin:auto; max-width:396px }
      .redline-dsh .rd-guide svg { flex:none }
      .redline-dsh .rd-art { width:min(184px,70%); color:var(--dsw-alias-label-secondary) }
      .redline-dsh .rd-guide h3 { font-size:18px; line-height:1.4; letter-spacing:-.35px; font-weight:600; margin:18px 0 8px }
      .redline-dsh .rd-guide p { margin:0; line-height:1.68; font-size:13px; color:var(--dsw-alias-label-secondary); text-wrap:pretty }
      .redline-dsh .rd-guide button { margin:18px 0 16px; height:37px; padding:0 16px; border-radius:10px;
        background:var(--dsw-alias-label-primary); color:var(--dsw-alias-bg-base); font-size:13px; gap:9px }
      .redline-dsh .rd-guide button:hover { opacity:.88; color:var(--dsw-alias-bg-base); background:var(--dsw-alias-label-primary) }
      .redline-dsh .rd-guide small { font-size:12px; line-height:1.65; color:var(--dsw-alias-label-secondary); text-wrap:pretty }
      .redline-dsh .rd-guide code { user-select:all; font-size:13px; padding:4px 8px; margin-bottom:10px }
      .redline-dsh .rd-keys { display:flex; flex-wrap:wrap; justify-content:center; gap:6px; margin-top:14px }
      .redline-dsh .rd-keys span { display:inline-flex; align-items:center; gap:5px; padding:3px 8px; border-radius:99px;
        border:1px solid var(--dsw-alias-border-l3); background:var(--dsw-alias-bg-layer-1);
        font-size:11px; color:var(--dsw-alias-label-secondary) }
      .redline-dsh .rd-keys kbd { font:600 10.5px/1 ui-monospace,SFMono-Regular,Menlo,monospace; color:var(--dsw-alias-label-primary) }
      @container (max-width:680px) {
        .redline-dsh nav { width:100%; border:0; padding:0 }
        .redline-dsh nav button { flex:1 }
      }
      @container (max-width:440px) {
        .redline-dsh form button span, .redline-dsh nav button span { display:none }
        .redline-dsh :is(label,a,button) { padding:0 6px }
      }
      @container (max-width:245px) { .redline-dsh label span { display:none } }
    `
    const illustration = () => h('svg', { viewBox: '0 0 200 116', className: 'rd-art', 'aria-hidden': true,
      fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
      h('rect', { x: 18, y: 9, width: 150, height: 96, rx: 10, opacity: .26 }),
      h('path', { d: 'M18 28h150M50 46h65M50 56h37', opacity: .25 }),
      h('path', { d: 'M29 19h.2m7 0h.2m7 0h.2', strokeWidth: 3, opacity: .48 }),
      h('rect', { x: 49, y: 69, width: 52, height: 18, rx: 5, fill: 'currentColor', stroke: 'none', opacity: .17 }),
      h('path', { d: 'M86 61C58 57 34 67 37 81c3 14 48 18 67 5s-7-26-41-22M184 42c-8 24-32 34-59 34m12-9-14 9 12 9',
        stroke: '#ff453a', strokeWidth: 2.8 }))
    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind('redline')
        ctx.effect(() => ctx.locale.register('redline', {
          en: {
            subtitle: 'Red pen, Freeze Shield, live style scrubber & time machine', port: 'Proxy port',
            go: 'Connect', open: 'Open in browser', refresh: 'Refresh preview',
            pen: 'Red pen', shield: 'Shield', scrub: 'Scrub', inbox: 'Inbox', timeline: 'Time machine',
            checking: 'Connecting to Redline…', ready: 'Connected', waiting: 'Waiting for Redline',
            guide: 'Start your project’s dev server, then send “Open Redline” to your agent — this pane auto-connects once the proxy is ready.',
            prompt: 'Open Redline', copy: 'Copy “Open Redline”', copied: 'Copied · Paste into chat', manual: 'Select and copy the text below',
            hint: 'Auto-detecting ports 4399–4403. Or enter a custom port above and click Connect.',
            invalid: 'Choose a different port from the host.',
          },
          zh: {
            subtitle: '红笔批注、绿盾冻结区、实时微调与视觉时光机', port: '代理端口',
            go: '连接', open: '在浏览器中打开', refresh: '刷新预览',
            pen: '红笔', shield: '绿盾', scrub: '微调', inbox: '批注中心', timeline: '时光机',
            checking: '正在连接 Redline…', ready: '已连接', waiting: '等待 Redline 启动',
            guide: '启动项目开发服务后发送下方指令，代理就绪时本侧栏会自动连接并载入预览。',
            prompt: '打开 Redline', copy: '复制「打开 Redline」', copied: '已复制，粘贴到对话中', manual: '请手动复制下方指令',
            hint: '正在自动探测 4399–4403 端口；也可在上方手动输入端口并点击「连接」。',
            invalid: '请使用与宿主不同的端口。',
          },
        }))
        function Preview() {
          const [port, setPort] = useState(savedPort)
          const [revision, reload] = useState(0)
          const [status, setStatus] = useState('checking')
          const [copy, setCopy] = useState('copy')
          const frame = useRef(null)
          const channel = useRef(null)
          const origin = new URL('http://127.0.0.1:' + port).origin
          const selfPort = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
            ? Number(location.port || (location.protocol === 'https:' ? 443 : 80))
            : -1
          const self = selfPort === port
          const ready = status === 'ready' && !self
          function refresh(next) {
            setStatus('checking')
            setPort(next)
            rememberPort(next)
            reload(n => n + 1)
          }
          useLayoutEffect(() => {
            if (!frame.current) return
            const link = connect(frame.current, origin, port, selfPort, setStatus, found => refresh(found))
            channel.current = link
            return () => { link.dispose(); channel.current = null }
          }, [origin, port, selfPort, revision])
          async function copyRequest() {
            try {
              await navigator.clipboard.writeText(t('prompt'))
              setCopy('copied')
            } catch { setCopy('manual') }
          }
          return h('section', { className: 'redline-dsh' },
            h('style', null, styles),
            h('div', { className: 'rd-bar', 'data-state': status },
              h('form', { onSubmit(event) {
                event.preventDefault()
                const next = Number(event.currentTarget.elements.port.value)
                if (Number.isInteger(next) && next > 0 && next <= 65535) refresh(next)
              } },
              h('label', { title: t('port') },
                h('i', { className: 'rd-dot', role: 'status', 'aria-label': t(status), title: t(status) }),
                h('span', null, '127.0.0.1:'), h('input', { key: 'port-' + port, name: 'port', type: 'number', required: true, min: 1,
                  max: 65535, 'aria-label': t('port'), defaultValue: port, inputMode: 'numeric' })),
              h('button', { type: 'submit', title: t('go'), 'aria-label': t('go') },
                h('span', null, t('go')), glyph('M4 12H20M13 5L20 12L13 19')),
              h('button', { type: 'button', title: t('refresh'), 'aria-label': t('refresh'), onClick: () => refresh(port) },
                glyph('M20 10a8 8 0 1 0-1 6M20 4v6h-6')),
              !self && h('a', { href: origin + '/', target: '_blank', rel: 'noopener noreferrer',
                title: t('open'), 'aria-label': t('open') },
                glyph('M13 4H20V11M20 4L10 14M10 5H5Q4 5 4 6V19Q4 20 5 20H18Q19 20 19 19V14'))),
              ready && h('nav', { 'aria-label': 'Redline' }, tools.map(([action, path, shortcut]) =>
                h('button', { key: action, type: 'button', 'data-tool': action, title: t(action) + ' · ' + shortcut,
                  'aria-label': t(action), onClick: () => channel.current?.open(action) },
                glyph(path), h('span', null, t(action)))))),
            h('div', { className: 'rd-stage' },
              !self && h('iframe', { ref: frame, key: revision, src: origin + '/', title: 'Redline', 'aria-hidden': !ready,
                referrerPolicy: 'origin', sandbox: 'allow-forms allow-scripts allow-same-origin allow-modals' }),
              !ready && h('div', { className: 'rd-guide' }, illustration(),
                h('h3', { role: 'status' }, t(self ? 'invalid' : status)), h('p', null, t('guide')),
                h('button', { type: 'button', onClick: copyRequest, 'aria-live': 'polite' },
                  glyph(copy === 'copied' ? 'M4 13l5 5L20 6' : 'M8 8h12v13H8zM4 16V4h12'), t(copy)),
                copy === 'manual' && h('code', null, t('prompt')),
                h('small', null, t('hint')),
                h('div', { className: 'rd-keys' }, tools.map(([action, , shortcut]) =>
                  h('span', { key: action }, h('kbd', null, shortcut), t(action)))))))
        }
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id, kind, title, guide: [{ id: 'open', order: 45, title, description: () => t('subtitle'), icon }],
        }))
        for (const [name, component] of [
          ['sidebar.right.pane.tab', Preview], ['sidebar.right.pane.tab.title', title],
        ]) ctx.effect(() => ctx.slots.inject(name, () => ctx.slots.register({ name, key: id }, component)))
        ctx.effect(() => () => {
          for (const tab of ctx.sidebarRight.openTabs.getSnapshot()) {
            if (tab.kind === kind) ctx.sidebarRight.closeIn(tab.sessionId, tab.tabId)
          }
        })
      },
    }
  },
})
