import { demo } from './demo.js'
import { createInterface } from 'node:readline/promises'
import { realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, parse, resolve } from 'node:path'
import { diagnose, formatDiagnosis } from './doctor.js'
import { planInit } from './init.js'
import { applyChanges } from './transaction.js'
import { display, onShutdown } from './terminal.js'
import { startProxy } from '@redline/core'
import { ProxyConfigSchema } from '@redline/protocol'

type Location = { cli: string, adapters: string, port: number }
const hosts = new Map([
  ['1', undefined], ['2', 'all'], ['3', 'codex'], ['4', 'dsh'], ['5', 'antigravity'],
])

export async function wizard(location: Location, overlay: URL, playground: URL) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  const print = (line: string) => process.stdout.write(line + '\n')
  let proxy: Awaited<ReturnType<typeof startProxy>> | undefined
  let running = false
  try {
    print('\n  ╱ Redline    红笔批注与视觉时光机\n')
    const path = (await terminal.question('请粘贴前端项目的绝对路径（拖入文件夹，直接回车体验示例）\n› ')).trim()
      .replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
    if (!path) {
      terminal.close()
      return demo(playground, overlay, true)
    }
    if (!isAbsolute(path)) throw new Error('需要绝对路径，请从文件管理器复制项目目录路径。')
    const root = await realpath(resolve(process.platform === 'win32' ? path : path.replace(/\\(.)/g, '$1')))
    if (!(await stat(root)).isDirectory() || root === parse(root).root || root === await realpath(homedir())) {
      throw new Error('请选择具体的前端项目目录。')
    }
    const report = await diagnose({ ...location, root, plugin: true })
    print(formatDiagnosis(report))
    print('  1  自动识别宿主     2  接入全部三端     3  Codex\n  4  DSH             5  Antigravity      6  仅预览网页\n')
    const choice = (await terminal.question('请选择操作 [1] › ')).trim() || '1'
    if (!hosts.has(choice) && choice !== '6') throw new Error('请选择 1 到 6 之间的选项。')
    const reuse = report.proxy.workspace === 'matched'
    const target = reuse ? '' : (await terminal.question('开发服务地址（回车自动探测）› ')).trim()
    const config = ProxyConfigSchema.parse({ root, target: target || undefined, proxyPort: location.port })
    if (!reuse) proxy = await startProxy(config, overlay)
    const port = proxy?.proxyPort ?? report.proxy.port
    if (choice !== '6') {
      const plan = await planInit({ ...location, root, port, plugin: true, host: hosts.get(choice), dryRun: true })
      if (plan.changes.length) {
        print('\n项目目录  ' + root + '\n')
        print(plan.preview.join('\n'))
        const confirm = await terminal.question('共 ' + plan.changes.length + ' 处更改，写入并启动？[y/N] › ')
        if (!/^y(es)?$/i.test(confirm.trim())) return
        await applyChanges(plan.changes, true)
        print('已写入配置，请重新加载选中的宿主。')
      } else print('现有配置与此项目匹配。')
    }
    if (proxy) {
      onShutdown(proxy.close)
      running = true
      display(proxy, true)
    } else {
      print('正在复用已有预览，停止服务请回到原来的终端。')
      display({ url: 'http://127.0.0.1:' + port, target: report.proxy.target, root }, true)
    }
  } finally {
    terminal.close()
    if (proxy && !running) await proxy.close()
  }
}
