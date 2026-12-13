import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const output = process.argv[2]
if (!output) throw new Error('Supply an output directory outside the source checkout')
const out = resolve(output)
const editions = JSON.parse(await readFile(join(root, '.github/releases/v0.1.0.json'), 'utf8'))
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })

for (const { edition } of editions) await mkdir(join(out, edition), { recursive: true })
const main = join(out, 'zh-cn')
const temp = await mkdtemp(join(tmpdir(), 'redline-release-'))
try {
  // Use the tagged commit as the source of truth, excluding local state.
  run('git', ['archive', '--format=zip', '--prefix=redline/', '-o', join(main, 'redline-0.1.0-zh-CN.zip'), 'HEAD'])
  run('npm', ['pack', './packages/cli', '--ignore-scripts', '--pack-destination', main])
  await cp(join(root, 'docs/demo.gif'), join(main, 'redline-demo.gif'))
  await cp(join(root, '.agents'), join(temp, '.agents'), { recursive: true })
  await mkdir(join(temp, 'plugins'))
  await cp(join(root, 'plugins/redline-codex'), join(temp, 'plugins/redline-codex'), { recursive: true })
  await cp(join(root, 'plugins/redline-codex/README.md'), join(temp, 'README.md'))
  run('zip', ['-q', '-r', join(out, 'codex/redline-codex-0.1.0.zip'), '.agents', 'plugins', 'README.md'], temp)
  for (const name of ['dsh', 'antigravity']) {
    run(process.execPath, [join(import.meta.dirname, name, 'build.mjs'), root, join(out, name)])
  }
  for (const { edition, assets } of editions) {
    const dir = join(out, edition)
    const sums = []
    for (const asset of assets.filter(name => name !== 'SHA256SUMS.txt')) {
      sums.push(createHash('sha256').update(await readFile(join(dir, asset))).digest('hex') + '  ' + asset)
    }
    await writeFile(join(dir, 'SHA256SUMS.txt'), sums.join('\n') + '\n')
  }
} finally {
  await rm(temp, { recursive: true, force: true })
}
