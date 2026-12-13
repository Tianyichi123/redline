import { execFile } from 'node:child_process'
import { readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'
import { promisify, stripVTControlCharacters } from 'node:util'
import { inspectWorkspaceProxy } from '@redline/core'
import { planAvailable, planInit } from './init.js'
import { checkProject } from './preview.js'
import { applyChanges, readConfig, type Change } from './transaction.js'
import { VERSION } from './version.js'

type Location = { cli: string, adapters: string, port: number }
const execute = promisify(execFile)
const print = (message: string) => process.stdout.write(stripVTControlCharacters(message) + '\n')

async function chooseDirectory() {
  if (process.platform === 'darwin') {
    const dialog = 'try\nreturn POSIX path of (choose folder with prompt "Redline · 选择前端项目文件夹")\non error number -128\nreturn ""\nend try'
    return (await execute('/usr/bin/osascript', ['-e', dialog])).stdout.trimEnd()
  }
  if (process.platform === 'win32') {
    const script = [
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$dialog.Description = "Redline - Choose your project folder"',
      'if ($dialog.ShowDialog() -eq "OK") { $dialog.SelectedPath }',
    ].join('\n')
    return (await execute('powershell.exe', ['-NoProfile', '-STA', '-Command', script])).stdout.trimEnd()
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try { return (await terminal.question('请选择前端项目，输入文件夹路径 › ')).trim() }
  finally { terminal.close() }
}

// Persist only text assets needed by the plugin. Include the runtime in the
// same preflight and rollback transaction as the host-specific settings.
async function runtimeFiles(source: string, destination: string) {
  const changes: Change[] = []
  async function stage(name: string, after: string) {
    const path = join(destination, name)
    const before = await readConfig(path)
    if (before === after) return
    if (before !== null) throw new Error('已安装的文件内容不同，保留原文件 ' + path)
    changes.push({ path, before, after })
  }
  await stage('package.json', '{"private":true,"type":"module"}\n')
  for (const file of await readdir(source, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue
    const path = join(file.parentPath, file.name)
    const name = relative(source, path)
    if (!/^((chunk-[\w-]+|bridge|index|overlay|shield|scrubber)\.js|THIRD_PARTY_NOTICES\.txt)$/.test(name)
      && !name.startsWith('adapters' + sep)) continue
    const text = await readConfig(path)
    if (text === null) throw new Error('Missing runtime asset ' + name)
    await stage(name, text)
  }
  return changes
}

export async function setup(
  location: Location, input: string | undefined, host: string | undefined, dryRun: boolean,
  update = false, assumeYes = false,
) {
  const selected = input ?? (dryRun ? process.cwd() : await chooseDirectory())
  if (!selected) return
  const root = await realpath(resolve(selected))
  if (!(await stat(root)).isDirectory()) throw new Error('请选择项目目录')
  const source = dirname(location.cli)
  await checkProject(root, pathToFileURL(source))
  const destination = join(await realpath(homedir()), '.redline-plugin', VERSION)
  if (destination.startsWith(root + sep) || root === destination || root.startsWith(destination + sep)) {
    throw new Error('请选择独立的项目目录')
  }
  const port = (await inspectWorkspaceProxy(root))?.port ?? location.port
  const base = { ...location, root, port, host, dryRun, plugin: true, cli: join(destination, 'index.js'), replace: update }
  const planFor = (replace: boolean) => host
    ? planInit({ ...base, replace }).then(plan => ({ ...plan, skipped: [] as string[] }))
    : planAvailable({ ...base, replace })
  let config = await planFor(update).catch(error => {
    if (update || dryRun || input || assumeYes) throw error
    return planFor(true)
  })
  const runtime = await runtimeFiles(source, destination)
  let changes = [...runtime, ...config.changes]
  print('\n  ╱ Redline  ' + VERSION + '  安装插件\n')
  print('  项目    ' + root)
  print('  接入    ' + config.integrations.map(item => item.name).join(' · '))
  print('  目录    ' + destination)
  for (const warning of config.skipped) print(warning)
  if (dryRun) {
    print(config.preview.join('\n'))
    print('  仅预览，未写入文件。')
    return
  }
  const interactive = !input && !assumeYes
  if (interactive && config.skipped.length && !update) {
    const terminal = createInterface({ input: process.stdin, output: process.stdout })
    try {
      const answer = (await terminal.question('  检测到旧版或其他项目的 Redline 配置，是否直接更新为当前项目？ [Y/n] › ')).trim()
      if (!answer || /^y(es)?$/i.test(answer)) {
        config = await planFor(true)
        changes = [...runtime, ...config.changes]
        print('  更新    ' + config.integrations.map(item => item.name).join(' · '))
      }
    } finally { terminal.close() }
  }
  if (changes.length && interactive) {
    const terminal = createInterface({ input: process.stdin, output: process.stdout })
    try {
      print('  仅更新选中的宿主中的 Redline 条目，其他插件配置保持不变。')
      const answer = (await terminal.question('  确认安装？ [Y/n] › ')).trim()
      if (answer && !/^y(es)?$/i.test(answer)) return
    } finally { terminal.close() }
  }
  await applyChanges(changes, true)
  print(changes.length ? '\n  安装完成。重载宿主，打开这个项目。' : '\n  已安装，无需重复配置。')
  const manual = config.integrations.find(item => item.manual)
  if (manual) print('  DSH 尚未初始化。请在插件管理中添加 ' + manual.bundle + '。')
  print('  让项目原有的开发服务保持运行，在对话中说「打开 Redline」。\n')
}
