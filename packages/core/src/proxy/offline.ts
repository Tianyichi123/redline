import { TARGET_PORTS } from './target.js'

export function offlinePage(target: string | null, autoRecover = false): string {
  const label = target ?? TARGET_PORTS.join(' · ')
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>等待开发服务 · Redline</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:20px;color:#efeff4;background:radial-gradient(ellipse at top,#281821,transparent 60%),#090a0e;font:16px/1.7 system-ui,sans-serif}
main{background:#141519ee;border:1px solid #ffffff18;border-radius:20px;padding:clamp(24px,5vw,46px);width:min(100%,530px);box-shadow:0 20px 90px #0006}
header{display:flex;align-items:center;gap:9px;font-weight:620;letter-spacing:-.4px}i{width:7px;height:20px;background:#ff3b30;transform:skew(-32deg);margin:0 6px 0 4px}
small{margin-left:auto;color:#efb975;font:11px monospace;letter-spacing:1.4px}
h1{font-size:clamp(24px,5vw,32px);margin:38px 0 8px}
p{color:#acacb8;font-size:14px;margin:0}code{display:block;background:#0b0c10;border-radius:9px;border:1px solid #ffffff12;padding:12px 16px;margin:18px 0;font:15px/1.5 monospace}code:before{content:'$ ';color:#ff614f}
div{font:12px/1.7 monospace;color:#9294a3;overflow-wrap:anywhere}a{display:block;background:#f5f5f6;border-radius:9px;padding:11px;text-align:center;font-weight:600;font-size:14px;color:#101114;text-decoration:none;margin:30px 0 0}a:hover{background:white}
</style>
</head>
<body><main><header><i></i>Redline<small>● WAITING</small></header>
<h1>等待开发服务启动</h1>
<p>代理已就绪。在前端项目目录运行开发命令。${autoRecover ? '检测到服务后会自动返回当前页面。' : '请返回原页面后重试。'}</p>
<code>pnpm dev</code><div>${target ? '目标地址' : '按序探测'} &nbsp; ${label}</div>
<a href="" role="button">↻　重新检测</a></main>${autoRecover ? `<script>
async function probe() {
  if (!document.hidden) {
    try {
      const response = await fetch('/__redline/ready', {
        method: 'HEAD', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000)
      })
      if (response.status === 204) return location.reload()
    } catch {}
  }
  setTimeout(probe, 2000)
}
setTimeout(probe, 1500)
</script>` : ''}</body></html>`
}
