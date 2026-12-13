import { chmod, cp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

// Bundle runtime dependencies so the tarball installs offline and never needs
// to resolve a private workspace package from a public registry.
await rm('dist', { recursive: true, force: true })
await mkdir('dist')
const { metafile } = await build({
  entryPoints: ['src/index.ts', 'src/bridge.ts'], outdir: 'dist', bundle: true, splitting: true,
  platform: 'node', mainFields: ['module', 'main'], target: 'node22', format: 'esm', minify: true, metafile: true,
  banner: { js: "import { createRequire as createNodeRequire } from 'node:module';const require=createNodeRequire(import.meta.url);" },
  legalComments: 'eof', logLevel: 'info',
})
await chmod('dist/index.js', 0o755)
await cp(new URL(import.meta.resolve('@redline/overlay/bundle')), 'dist/overlay.js')
await cp(new URL(import.meta.resolve('@redline/overlay/shield')), 'dist/shield.js')
await cp(new URL(import.meta.resolve('@redline/overlay/scrubber')), 'dist/scrubber.js')
await cp('../../playground/dist', 'dist/playground', { recursive: true })
await cp('../../adapters', 'dist/adapters', {
  recursive: true, filter: path => !/(?:^|[\\/])(?:node_modules|dist|\.DS_Store|.*\.tgz)$/.test(path),
})

// Distribute the license texts of third parties embedded by esbuild, including
// the browser bundle's Zod runtime. Workspace packages share the source tree.
const notices = new Map()
for (const file of Object.keys(metafile.inputs)) {
  const match = resolve(file).replaceAll('\\', '/').match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
  if (!match || match[1].endsWith('/node_modules/.pnpm')) continue
  const base = match[1]
  if (notices.has(base)) continue
  const pkg = JSON.parse(await readFile(join(base, 'package.json'), 'utf8'))
  const names = (await readdir(base)).filter(name => /^(?:licen[cs]e|notice|copying)(?:[.-].*)?$/i.test(name))
  const texts = await Promise.all(names.sort().map(name => readFile(join(base, name), 'utf8')))
  notices.set(base, [pkg.name + '@' + pkg.version + ' · ' + pkg.license, ...texts].join('\n'))
}
for (const name of ['react', 'react-dom', 'scheduler']) {
  const path = name === 'scheduler'
    ? resolve(await realpath('../../playground/node_modules/react-dom'), '..', name)
    : resolve('../../playground/node_modules', name)
  const pkg = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'))
  notices.set(path, name + '@' + pkg.version + ' · ' + pkg.license + '\n' + await readFile(join(path, 'LICENSE'), 'utf8'))
}
await writeFile('dist/THIRD_PARTY_NOTICES.txt', [...notices.values()].sort().join('\n\n') + '\n')
