import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const runtime = join(root, 'packages/cli/dist')
const [release] = JSON.parse(await readFile(join(root, '.github/releases/v0.3.0.json'), 'utf8'))
const version = release.tag.slice(1)
if (!process.argv[2]) throw new Error('Supply an output directory')
const output = resolve(process.argv[2])
const out = join(output, release.edition)
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
const temp = await mkdtemp(join(tmpdir(), 'redline-release-'))
async function zip(path, cwd, ...entries) {
  const archive = join(temp, 'build-' + Math.random().toString(36).slice(2) + '.zip')
  run('zip', ['-q', '-r', archive, ...entries], cwd)
  await cp(archive, path)
}
const copy = (source, to) => cp(source, to, { recursive: true, filter: path => !path.endsWith('.tgz') })
async function bundle(dir) {
  await copy(runtime, dir)
  await writeFile(join(dir, 'package.json'), '{"private":true,"type":"module"}\n')
}
try {
  await mkdir(out, { recursive: true })
  const main = join(temp, 'Redline')
  await bundle(join(main, 'runtime'))
  await cp(join(root, 'docs/quickstart.zh-CN.md'), join(main, '先读我.md'))
  await cp(join(root, 'docs/quickstart.md'), join(main, 'README.md'))
  for (const [cn, en, action] of [['安装', 'Install', 'setup'], ['演示', 'Demo', 'demo']]) {
    const launcher = join(main, cn + ' Redline.command')
    await writeFile(launcher, [
      '#!/bin/sh',
      'export PATH="$HOME/.local/bin:$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"',
      'cd "$(dirname "$0")" || exit 1',
      'if ! node -e "process.exit(Number(process.versions.node.split(\'.\')[0]) < 22 || (Number(process.versions.node.split(\'.\')[0]) == 22 && Number(process.versions.node.split(\'.\')[1]) < 14) ? 1 : 0)" 2>/dev/null; then',
      '  echo "请先安装 Node.js 22.14 或更新版本 https://nodejs.org/"',
      'else',
      '  node runtime/index.js ' + action,
      'fi',
      'printf "\\n按回车键退出…"; read -r reply', '',
    ].join('\n'))
    await chmod(launcher, 0o755)
    await writeFile(join(main, en + ' Redline.cmd'), [
      '@echo off', 'setlocal', 'chcp 65001 >nul', 'pushd "%~dp0" || exit /b 1',
      'where node >nul 2>nul || (echo Install Node.js 22.14+ from https://nodejs.org/ first. & pause & exit /b 1)',
      'node runtime/index.js ' + action, 'popd', 'pause', '',
    ].join('\r\n'))
  }
  await zip(join(out, 'Redline-' + version + '.zip'), temp, 'Redline')
  run('npm', ['pack', './packages/cli', '--ignore-scripts', '--pack-destination', out])
  const plugin = join(temp, 'plugins/redline-codex')
  await copy(join(root, '.agents'), join(temp, '.agents'))
  await copy(join(root, 'plugins/redline-codex'), plugin)
  await bundle(join(plugin, 'scripts'))
  const config = (redline) => writeFile(join(plugin, '.mcp.json'),
    JSON.stringify({ mcpServers: { redline } }, null, 2) + '\n')
  // Older Codex CLI releases pass the literal placeholder. Resolve only a
  // trusted, versioned cache path in that case, never the current workspace.
  const bootstrap = [
    'const path = require("node:path")',
    'const home = process.env.CODEX_HOME || path.join(require("node:os").homedir(), ".codex")',
    'const root = path.isAbsolute(process.argv[1]) ? process.argv[1] : path.join(home, "plugins/cache/redline/redline-codex/' + version + '")',
    'const file = path.join(root, "scripts/index.js")',
    'process.argv = [process.execPath, "--plugin"]',
    'import(require("node:url").pathToFileURL(file).href)',
  ].join(';')
  await config({ command: 'node', args: ['-e', bootstrap, '${PLUGIN_ROOT}'], env_vars: ['CODEX_HOME'] })
  await cp(join(plugin, 'README.md'), join(temp, 'README.md'))
  await zip(join(out, 'redline-codex-' + version + '.zip'), temp, '.agents', 'plugins', 'README.md')
  await config({ command: 'node', type: 'stdio', args: ['${PLUGIN_ROOT}/scripts/index.js', '--plugin'] })
  // The desktop submission package uses the plugin itself as its ZIP root.
  const descriptor = join(plugin, '.codex-plugin/plugin.json')
  const metadata = JSON.parse(await readFile(descriptor, 'utf8'))
  metadata.requires_local_executor = true
  await writeFile(descriptor, JSON.stringify(metadata, null, 2) + '\n')
  await zip(join(output, 'Redline-OpenAI-review.zip'), plugin, '.codex-plugin', '.mcp.json', 'scripts', 'skills', 'README.md')
  for (const name of ['dsh', 'antigravity']) {
    run(process.execPath, [join(import.meta.dirname, name, 'build.mjs'), root, out])
  }
  const sums = []
  for (const asset of release.assets.filter(name => name !== 'SHA256SUMS.txt')) {
    sums.push(createHash('sha256').update(await readFile(join(out, asset))).digest('hex') + '  ' + asset)
  }
  await writeFile(join(out, 'SHA256SUMS.txt'), sums.join('\n') + '\n')
} finally {
  await rm(temp, { recursive: true, force: true })
}
