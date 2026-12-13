// Publish a prebuilt Git source for DSH's format-1 Discover catalog. A
// separate distribution branch keeps compiled output off the source branch.
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const repo = 'Tianyichi123/redline'
const branch = 'codex/dsh-market'
const source = 'https://github.com/' + repo
const artifact = resolve(process.argv[2])
const rehearsal = process.argv[3]
if (!rehearsal && (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_REF !== 'refs/heads/main' ||
    process.env.GITHUB_ACTIONS !== 'true')) throw new Error('Remote publishing requires the main release job')
const remote = rehearsal ? pathToFileURL(resolve(rehearsal)).href : source + '.git'
const dir = await mkdtemp(join(tmpdir(), 'redline-market-'))
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
const read = async name => JSON.parse(await readFile(join(dir, name), 'utf8'))
try {
  git('init', '-q', '-b', branch)
  git('config', 'user.name', 'github-actions[bot]')
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
  git('remote', 'add', 'origin', remote)
  let versions = []
  if (git('ls-remote', '--heads', 'origin', 'refs/heads/' + branch)) {
    git('fetch', '--quiet', 'origin', 'refs/heads/' + branch)
    git('merge', '--ff-only', 'FETCH_HEAD')
    const previous = await read('index.json')
    if (previous.plugins?.length !== 1 || previous.plugins[0].name !== '@redline/dsh') throw new Error('Unexpected index')
    versions = previous.plugins[0].versions
    // This is a freshly cloned, single-purpose temporary distribution tree.
    git('rm', '-qr', '--', '.')
  }
  execFileSync('tar', ['-xzf', artifact, '--strip-components=1'], { cwd: dir })
  const pkg = await read('package.json')
  if (pkg.private || pkg.name !== '@redline/dsh' || !pkg.dsh?.bundle || pkg.exports['.'] !== './native.js') {
    throw new Error('Expected native public DSH bundle')
  }
  if (versions.some(v => v.version === pkg.version)) {
    process.stdout.write('Already indexed ' + pkg.version + '\n')
  } else {
    git('add', '-f', '--', '.')
    git('commit', '-qm', 'Distribute @redline/dsh ' + pkg.version)
    const commit = git('rev-parse', 'HEAD')
    const icon = 'data:image/svg+xml;base64,' + (await readFile(join(dir, 'icon.svg'))).toString('base64')
    versions.unshift({
      version: pkg.version, publishTimestamp: Number(git('show', '-s', '--format=%ct', 'HEAD')),
      source: { type: 'git', url: source, commit },
    })
    const catalog = {
      format: 1, title: { en: 'Redline', zh: 'Redline 插件源' },
      plugins: [{
        name: pkg.name, icon, title: { en: 'Redline', zh: 'Redline 红笔圈改' },
        description: {
          en: 'Mark up local pages and compare UI changes inside the DSH sidebar.',
          zh: '侧栏圈改网页、定位源码、批量处理批注，按会话隔离视觉快照和回滚。',
        },
        author: pkg.author, homepage: source, repository: { url: source, directory: 'adapters/dsh' }, versions,
      }],
    }
    await writeFile(join(dir, 'index.json'), JSON.stringify(catalog, null, 2) + '\n')
    git('add', 'index.json')
    git('commit', '-qm', 'Index Redline ' + pkg.version + ' for DSH Discover')
    git('push', 'origin', 'HEAD:refs/heads/' + branch)
    process.stdout.write('Published ' + pkg.name + '@' + pkg.version + ' ' + commit + '\n')
  }
} finally {
  await rm(dir, { recursive: true, force: true })
}
