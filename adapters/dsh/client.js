window.__ModuleLoader__.load({
  id: '@redline/dsh',
  factory(require) {
    const { createElement: h, useState } = require('react')
    const id = '@redline/dsh'
    const kind = 'redline-studio'
    const defaultPort = 4399
    const title = () => 'Redline'
    const icon = () => h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': true },
      h('path', { d: 'M4 20 7 13 17 3 21 7 11 17Z', fill: '#ff453a' }),
      h('path', { d: 'M11 20H21', stroke: 'currentColor', strokeWidth: 2 }))
    const glyph = d => h('svg', {
      width: 15, height: 15, viewBox: '0 0 24 24', 'aria-hidden': true,
      stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none',
    }, h('path', { d }))
    const styles = `
      .redline-dsh { display:flex; flex-direction:column; height:100%; min-height:0; container-type:inline-size;
        background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary) }
      .redline-dsh form { display:flex; align-items:center; gap:4px; padding:5px 8px; margin:0;
        border-bottom:1px solid var(--dsw-alias-border-l3); font:var(--dsw-font-xxs-12) }
      .redline-dsh :is(label,button,a) { display:flex; align-items:center; gap:6px; height:28px; box-sizing:border-box;
        padding:0 8px; border-radius:var(--dsw-radius-sm); color:var(--dsw-alias-label-secondary) }
      .redline-dsh label { flex:1; min-width:0; gap:0; border:1px solid var(--dsw-alias-border-l2);
        background:var(--dsw-alias-bg-layer-1); font-variant-numeric:tabular-nums }
      .redline-dsh label svg { margin-right:7px; flex:none }
      .redline-dsh input { font:inherit; color:var(--dsw-alias-label-primary); background:transparent;
        flex:1; min-width:0; padding:0; border:0; outline:none }
      .redline-dsh :is(button,a) { font:inherit; cursor:pointer; text-decoration:none; background:transparent; border:0 }
      .redline-dsh button { color:var(--dsw-alias-state-business-primary); font-weight:500 }
      .redline-dsh :is(button,a):hover { background:var(--dsw-alias-interactive-bg-hover) }
      .redline-dsh :is(label:focus-within,button:focus-visible,a:focus-visible) {
        outline:1px solid var(--dsw-alias-state-business-primary); outline-offset:-1px }
      .redline-dsh iframe { display:block; flex:1; width:100%; min-height:0; border:0 }
      @container (max-width:400px) { .redline-dsh a span { display:none } }
      @container (max-width:270px) { .redline-dsh label svg, .redline-dsh button span { display:none } }
    `
    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind('redline')
        ctx.effect(() => ctx.locale.register('redline', {
          en: { subtitle: 'Preview and rewind local UI', port: 'Proxy port', go: 'Connect', open: 'Open in browser' },
          zh: { subtitle: '本地预览与视觉回滚', port: '代理端口', go: '连接', open: '浏览器打开' },
        }))
        function Preview() {
          const [port, setPort] = useState(defaultPort)
          const [revision, reload] = useState(0)
          const src = 'http://127.0.0.1:' + port + '/'
          return h('section', { className: 'redline-dsh' },
            h('style', null, styles),
            h('form', {
              onSubmit(event) {
                event.preventDefault()
                const next = Number(event.currentTarget.elements.port.value)
                if (!Number.isInteger(next) || next < 1 || next > 65535) return
                setPort(next)
                reload(n => n + 1)
              } },
            h('label', { title: t('port') },
              glyph('M4 4H20Q22 4 22 6V15Q22 17 20 17H4Q2 17 2 15V6Q2 4 4 4ZM12 17V21M8 21H16'),
              '127.0.0.1:', h('input', { name: 'port', type: 'number', required: true, min: 1, max: 65535,
                'aria-label': t('port'), defaultValue: port, inputMode: 'numeric' })),
            h('button', { type: 'submit', title: t('go'), 'aria-label': t('go') },
              h('span', null, t('go')), glyph('M4 12H20M13 5L20 12L13 19')),
            h('a', { href: src, target: '_blank', rel: 'noopener noreferrer', title: t('open'), 'aria-label': t('open') },
              glyph('M13 4H20V11M20 4L10 14M10 5H5Q4 5 4 6V19Q4 20 5 20H18Q19 20 19 19V14'),
              h('span', null, t('open')))),
            h('iframe', { key: revision, src, title: 'Redline', referrerPolicy: 'no-referrer',
              sandbox: 'allow-forms allow-scripts allow-same-origin allow-modals' }))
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
