import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const [source, destination] = process.argv.slice(2)
if (!source || !destination) throw new Error('Usage: node build.mjs <source> <destination>')
const output = resolve(destination)
const temp = await mkdtemp(join(tmpdir(), 'redline-dsh-'))
const bundle = join(temp, 'bundle')
try {
  await mkdir(output, { recursive: true })
  await cp(join(source, 'adapters/dsh'), bundle, { recursive: true })
  const runtime = join(bundle, 'runtime')
  await cp(join(source, 'packages/cli/dist'), runtime, {
    recursive: true,
    filter: path => !path.endsWith('.tgz'),
  })
  await writeFile(join(runtime, 'package.json'), '{"type":"module","private":true}\n')
  const patch = join(bundle, 'cordis.patch.yml')
  // The market edition uses DSH's session directory service, never the
  // desktop process cwd. The combined installer still embeds the fixed-root MCP template.
  await writeFile(patch, "- insert:\n    - id: redline-studio\n      name: '@redline/dsh'\n      config: {}\n")
  const pkgFile = join(bundle, 'package.json')
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8'))
  delete pkg.private
  pkg.exports['.'] = './native.js'
  pkg.files.push('native.js', 'runtime')
  pkg.author = 'Tianyichi123'
  pkg.homepage = 'https://github.com/Tianyichi123/redline'
  pkg.keywords = ['dsh-plugin', 'redline', 'web', 'visual-review']
  await writeFile(pkgFile, JSON.stringify(pkg, null, 2) + '\n')
  const entry = join(bundle, 'index.js')
  const before = await readFile(entry, 'utf8')
  const updated = before.replace('../../packages/cli/dist/bridge.js', './runtime/bridge.js')
  if (updated === before) throw new Error('Expected DSH bridge placeholder')
  await writeFile(entry, updated)
  await cp(join(import.meta.dirname, 'README.md'), join(bundle, 'README.md'))
  execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', output], {
    cwd: bundle, stdio: 'inherit',
  })
} finally {
  await rm(temp, { recursive: true, force: true })
}
