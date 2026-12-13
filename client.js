window.__ModuleLoader__.load({
  id: '@redline/dsh',
  factory(require) {
    const { createElement: h, useLayoutEffect, useRef, useState } = require('react')
    const id = '@redline/dsh'
    const kind = 'redline-studio'
    const defaultPort = 4399
    const title = () => 'Redline'
    const icon = () => h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': true },
      h('path', { d: 'M4 20 7 13 17 3 21 7 11 17Z', fill: '#ff453a' }),
      h('path', { d: 'M11 20H21', stroke: 'currentColor', strokeWidth: 2 }))
    const glyph = d => h('svg', {
      width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true,
      stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none',
    }, h('path', { d }))
    const tools = [
      ['pen', 'M4 20 6 14 16 4a2.83 2.83 0 0 1 4 4L10 18 4 20Zm10-14 4 4M6 14l4 4m4 2h6', 'Alt+R'],
      ['inbox', 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-6 4v-4H3ZM8 9h8m-8 4h5', 'Alt+Q'],
      ['timeline', 'M3 6v5h5M3 11a9 9 0 1 1 2 7M12 7v5l3 2', 'Alt+T'],
    ]

    // Never read the embedded page. A fresh handshake on each navigation binds
    // the controls to this frame and port. Only UI actions cross this boundary.
    function connect(frame, origin, setStatus) {
      let nonce, retry, timeout
      let ready = false
      const cancel = () => { clearTimeout(retry); clearTimeout(timeout) }
      const post = action => frame.contentWindow?.postMessage({ type: 'redline:dsh', action, nonce }, origin)
      function loaded() {
        cancel()
        ready = false
        nonce = crypto.randomUUID()
        setStatus('checking')
        post('ping')
        retry = setTimeout(() => post('ping'), 650)
        timeout = setTimeout(() => setStatus('waiting'), 2200)
      }
      function receive(event) {
        if (!nonce || !event.source || event.source !== frame.contentWindow || event.origin !== origin ||
            event.data?.type !== 'redline:ready' || event.data.nonce !== nonce) return
        cancel()
        ready = true
        setStatus('ready')
      }
      frame.addEventListener('load', loaded)
      window.addEventListener('message', receive)
      timeout = setTimeout(() => setStatus('waiting'), 4000)
      return {
        open(action) {
          if (!ready || !tools.some(([name]) => name === action)) return
          frame.focus()
          post(action)
        },
        dispose() {
          ready = false
          cancel()
          window.removeEventListener('message', receive)
          frame.removeEventListener('load', loaded)
        },
      }
    }

    const styles = `
      .redline-dsh { display:flex; flex-direction:column; height:100%; min-height:0; container-type:inline-size;
        background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:var(--dsw-font-xxs-12) }
      .redline-dsh :is(button,a,label) { display:inline-flex; align-items:center; justify-content:center;
        box-sizing:border-box; gap:6px; height:30px; padding:0 8px; border:0; border-radius:7px; white-space:nowrap;
        font:inherit; color:var(--dsw-alias-label-secondary); text-decoration:none; background:transparent }
      .redline-dsh :is(button,a) { cursor:pointer; font-weight:500 }
      .redline-dsh :is(button,a):hover { background:var(--dsw-alias-interactive-bg-hover) }
      .redline-dsh :is(label:focus-within,button:focus-visible,a:focus-visible) {
        outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:-1px }
      .redline-dsh .rd-bar, .redline-dsh form, .redline-dsh nav { display:flex; align-items:center; gap:3px; margin:0 }
      .redline-dsh .rd-bar { padding:6px 9px; border-bottom:1px solid var(--dsw-alias-border-l3); flex-wrap:wrap }
      .redline-dsh form { flex:1; min-width:0 }
      .redline-dsh label { flex:1; min-width:0; gap:0; justify-content:flex-start; border:1px solid var(--dsw-alias-border-l2);
        background:var(--dsw-alias-bg-layer-1); font-variant-numeric:tabular-nums }
      .redline-dsh .rd-dot { width:7px; height:7px; background:#d99425; border-radius:50%; margin-right:8px; flex:none }
      .redline-dsh [data-state="ready"] .rd-dot { background:#22ae74 }
      .redline-dsh input { font:inherit; color:var(--dsw-alias-label-primary); background:transparent;
        flex:1; width:50px; min-width:0; padding:0; border:0; outline:none; appearance:textfield }
      .redline-dsh input::-webkit-inner-spin-button { appearance:none }
      .redline-dsh button[type="submit"] { color:var(--dsw-alias-state-business-primary) }
      .redline-dsh nav { gap:2px; border-left:1px solid var(--dsw-alias-border-l3); padding-left:6px }
      .redline-dsh nav button:first-child svg { color:#f04439 }
      .redline-dsh .rd-stage { flex:1; min-height:0; position:relative; overflow:auto }
      .redline-dsh iframe { display:block; position:absolute; inset:0; width:100%; height:100%; border:0 }
      .redline-dsh iframe[aria-hidden="true"] { visibility:hidden }
      .redline-dsh .rd-guide { display:flex; flex-direction:column; justify-content:center; align-items:center;
        min-height:100%; box-sizing:border-box; text-align:center; padding:24px 20px 9cqi; margin:auto; max-width:385px }
      .redline-dsh .rd-guide svg { flex:none }
      .redline-dsh .rd-art { width:min(184px,70%); color:var(--dsw-alias-label-secondary) }
      .redline-dsh .rd-guide h3 { font-size:18px; line-height:1.4; letter-spacing:-.35px; font-weight:600; margin:20px 0 8px }
      .redline-dsh .rd-guide p { margin:0; line-height:1.7; font-size:13px; color:var(--dsw-alias-label-secondary); text-wrap:pretty }
      .redline-dsh .rd-guide button { margin:19px 0 20px; height:37px; padding:0 16px; border-radius:10px;
        background:var(--dsw-alias-label-primary); color:var(--dsw-alias-bg-base); font-size:13px; gap:9px }
      .redline-dsh .rd-guide button:hover { opacity:.86 }
      .redline-dsh .rd-guide small { font-size:12px; line-height:1.65; color:var(--dsw-alias-label-secondary); text-wrap:pretty }
      .redline-dsh .rd-guide code { user-select:all; font-size:13px; padding:4px 8px; margin-bottom:12px }
      @container (max-width:640px) {
        .redline-dsh nav { width:100%; border:0; padding:0 }
        .redline-dsh nav button { flex:1 }
      }
      @container (max-width:355px) {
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
        stroke: '#f04439', strokeWidth: 2.8 }))
    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind('redline')
        ctx.effect(() => ctx.locale.register('redline', {
          en: {
            subtitle: 'Annotate and compare a local preview', port: 'Proxy port', go: 'Connect', open: 'Open in browser',
            refresh: 'Refresh preview', pen: 'Red pen', inbox: 'Inbox', timeline: 'Time machine',
            checking: 'Connecting to Redline…', ready: 'Connected', waiting: 'Waiting for Redline',
            guide: 'Start your project’s development server. Copy this request and send it to your agent in the chat.',
            prompt: 'Open Redline', copy: 'Copy “Open Redline”', copied: 'Copied · Paste into chat', manual: 'Select and copy the text below',
            hint: 'Enter the preview port your agent returns, then click Connect. If embedding is blocked, open it in your browser.',
            invalid: 'Choose a different port from the host.',
          },
          zh: {
            subtitle: '本地预览、红笔批注与视觉回滚', port: '代理端口', go: '连接', open: '在浏览器中打开',
            refresh: '刷新预览', pen: '红笔', inbox: '批注中心', timeline: '时光机',
            checking: '正在连接 Redline…', ready: '已连接', waiting: '等待 Redline 启动',
            guide: '先启动项目的开发服务，再复制下方指令，粘贴到对话中发给 Agent。',
            prompt: '打开 Redline', copy: '复制「打开 Redline」', copied: '已复制，粘贴到对话中', manual: '请手动复制下方指令',
            hint: '在上方填入 Agent 返回的预览端口，点击「连接」。如果页面限制嵌入，可用右上角按钮在浏览器中打开。',
            invalid: '请使用与宿主不同的端口。',
          },
        }))
        function Preview() {
          const [port, setPort] = useState(defaultPort)
          const [revision, reload] = useState(0)
          const [status, setStatus] = useState('checking')
          const [copy, setCopy] = useState('copy')
          const frame = useRef(null)
          const channel = useRef(null)
          const origin = new URL('http://127.0.0.1:' + port).origin
          const self = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
            && Number(location.port || (location.protocol === 'https:' ? 443 : 80)) === port
          const ready = status === 'ready' && !self
          useLayoutEffect(() => {
            if (!frame.current) return
            const link = connect(frame.current, origin, setStatus)
            channel.current = link
            return () => { link.dispose(); channel.current = null }
          }, [origin, revision])
          function refresh(next) {
            setStatus('checking')
            setPort(next)
            reload(n => n + 1)
          }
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
                h('span', null, '127.0.0.1:'), h('input', { name: 'port', type: 'number', required: true, min: 1,
                  max: 65535, 'aria-label': t('port'), defaultValue: port, inputMode: 'numeric' })),
              h('button', { type: 'submit', title: t('go'), 'aria-label': t('go') },
                h('span', null, t('go')), glyph('M4 12H20M13 5L20 12L13 19')),
              h('button', { type: 'button', title: t('refresh'), 'aria-label': t('refresh'), onClick: () => refresh(port) },
                glyph('M20 10a8 8 0 1 0-1 6M20 4v6h-6')),
              !self && h('a', { href: origin + '/', target: '_blank', rel: 'noopener noreferrer',
                title: t('open'), 'aria-label': t('open') },
                glyph('M13 4H20V11M20 4L10 14M10 5H5Q4 5 4 6V19Q4 20 5 20H18Q19 20 19 19V14'))),
              ready && h('nav', { 'aria-label': 'Redline' }, tools.map(([action, path, shortcut]) =>
                h('button', { key: action, type: 'button', title: t(action) + ' · ' + shortcut,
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
                h('small', null, t('hint')))))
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
