import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const [directory] = process.argv.slice(2)
const { GITHUB_REPOSITORY, GITHUB_SHA } = process.env
if (!directory || GITHUB_REPOSITORY !== 'Tianyichi123/redline' || !/^[a-f0-9]{40}$/.test(GITHUB_SHA ?? '')) {
  throw new Error('Publishing requires the Redline repository and a pinned GitHub Actions commit')
}
const root = resolve(import.meta.dirname, '../..')
const editions = JSON.parse(await readFile(join(root, '.github/releases/v0.2.0.json'), 'utf8'))
const run = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const repo = ['--repo', GITHUB_REPOSITORY]
const published = JSON.parse(run('release', 'list', ...repo, '--limit', '20', '--json', 'tagName,isDraft'))
for (const { tag, title, edition, assets } of editions) {
  const existing = published.find(release => release.tagName === tag)
  if (existing && !existing.isDraft) {
    process.stdout.write('Already published ' + tag + '\n')
    continue
  }
  if (!existing) {
    run('release', 'create', tag, ...repo, '--draft', '--target', GITHUB_SHA, '--title', title,
      '--notes-file', join(import.meta.dirname, 'notes', edition + '.md'))
  }
  const current = JSON.parse(run('release', 'view', tag, ...repo, '--json', 'assets,isDraft,targetCommitish'))
  if (!current.isDraft || current.targetCommitish !== GITHUB_SHA) throw new Error('Unexpected target for ' + tag)
  const present = new Set(current.assets.map(asset => asset.name))
  for (const name of assets) {
    if (!present.has(name)) run('release', 'upload', tag, join(directory, edition, name), ...repo)
  }
  const stored = JSON.parse(run('release', 'view', tag, ...repo, '--json', 'assets')).assets
  for (const name of assets) {
    const artifact = stored.find(asset => asset.name === name)
    const bytes = (await readFile(join(directory, edition, name))).length
    if (!artifact || artifact.size !== bytes || artifact.state !== 'uploaded') throw new Error('Incomplete upload: ' + name)
  }
  process.stdout.write(run('release', 'edit', tag, ...repo, '--draft=false', '--latest=' + (edition === 'unified')))
}
