import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, readdir, readlink, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it, describe } from 'vitest'
import { TimelineSchema, VisualInputSchema } from '@redline/protocol'
import { ShadowGit } from '../src/timemachine/shadow-git.js'
import { restoreCodeTree } from '../src/timemachine/code-tree.js'
import { annotation, project } from './annotation-fixtures.js'

const run = promisify(execFile)
const git = async (root: string, ...args: string[]) => (await run('git', ['--no-optional-locks', '-C', root, ...args])).stdout

async function fixture(useGit: boolean) {
  const root = await project()
  const file = (path: string) => join(root, path)
  const write = (path: string, text: string) => writeFile(file(path), text)
  const read = (path: string) => readFile(file(path), 'utf8')
  await write('.gitignore', '# unmodified\n*.local\nbuild-cache/\nnode_modules/\ndist/\n')
  await write('.gitattributes', '*.txt text eol=lf\n')
  await write('kept.local', 'private')
  await write('sp ace\n测试.txt', 'red\r\nline\r\n')
  await write('main.ts', 'one')
  await write('remove.ts', 'keep me')
  await write('exec.sh', 'echo ok')
  await chmod(file('exec.sh'), 0o755)
  await symlink('main.ts', file('pointer'))
  if (useGit) {
    await git(root, 'init', '-q')
    await git(root, 'add', '-A')
    await git(root, '-c', 'user.email=tests@example.invalid', '-c', 'user.name=Redline test',
      '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Initial test fixture')
  }
  return { root, file, write, read, engine: new ShadowGit(root) }
}

async function gitState(root: string) {
  return {
    index: await readFile(join(root, '.git/index')),
    head: await readFile(join(root, '.git/HEAD'), 'utf8'),
    log: await git(root, 'log', '-n', '1'), refs: await git(root, 'show-ref'),
    status: await git(root, 'status', '--porcelain', '--untracked-files=all'),
  }
}

describe.each([true, false])('Shadow Git · Git backend = %s', (useGit) => {
  it('keeps an uncommitted embedded Git repository out of the parent snapshot', async () => {
    const { engine, file, read, write } = await fixture(useGit)
    const repo = file('packages/[child]')
    await mkdir(repo, { recursive: true })
    await git(repo, 'init', '-q')
    await write('packages/[child]/nested.ts', 'initial')
    const head = await read('packages/[child]/.git/HEAD')
    const frame = await engine.createSnapshot('before')
    await write('packages/[child]/nested.ts', 'child edit')
    await write('main.ts', 'parent edit')
    expect((await engine.restoreSnapshot(frame.id)).changed_files_count).toBe(1)
    expect(await read('main.ts')).toBe('one')
    expect(await read('packages/[child]/nested.ts')).toBe('child edit')
    expect(await read('packages/[child]/.git/HEAD')).toBe(head)
    await expect(lstat(file('packages/[child]/.git/index'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('returns originals after failure at the final manifest switch, including symlink and directory transitions', async () => {
    const { engine, root, file, write, read } = await fixture(useGit)
    const first = await engine.createSnapshot('leaf')
    await unlink(file('main.ts'))
    await mkdir(file('main.ts/child'), { recursive: true })
    await write('main.ts/child/new.ts', 'new')
    await unlink(file('pointer'))
    await symlink('main.ts/child/new.ts', file('pointer'))
    await write('remove.ts', 'last edit')
    const latest = await engine.createSnapshot('before')
    await expect(restoreCodeTree(root, first, latest, async () => {
      expect(await read('main.ts')).toBe('one')
      throw new Error('Simulated failure writing manifest')
    })).rejects.toThrow('Simulated failure')
    expect(await read('main.ts/child/new.ts')).toBe('new')
    expect(await read('remove.ts')).toBe('last edit')
    expect(await readlink(file('pointer'))).toBe('main.ts/child/new.ts')
    expect((await engine.createSnapshot('after')).treeHash).toBe(latest.treeHash)
  })

  it('preserves files newly covered by ignore rules and refuses to overwrite them', async () => {
    const { engine, write, read } = await fixture(useGit)
    const baseline = await engine.createSnapshot('before')
    await write('.gitignore', (await read('.gitignore')) + 'main.ts\n')
    await write('main.ts', 'now private')
    await engine.createSnapshot('ignored')
    await expect(engine.restoreSnapshot(baseline.id)).rejects.toThrow(/ignored/)
    expect(await read('main.ts')).toBe('now private')
    expect(await read('.gitignore')).toContain('main.ts')
  })

  it('aborts when a writer changes a file between the backup and checkout', async () => {
    const { engine, root, read, write } = await fixture(useGit)
    const initial = await engine.createSnapshot('initial')
    await write('main.ts', 'to back up')
    const conflicting = new ShadowGit(root, async () => { await write('main.ts', 'concurrent edit'); return null })
    await expect(conflicting.restoreSnapshot(initial.id)).rejects.toThrow('Files changed after backup')
    expect(await read('main.ts')).toBe('concurrent edit')
    expect((await engine.timeline()).frames.at(-1)?.label).toBe('Auto-backup before restore')
  })

  it('never follows a link into another workspace during a directory replacement', async () => {
    const { engine, file, read, write } = await fixture(useGit)
    const external = await project()
    const bytes = await readFile(join(external, 'Panel.tsx'))
    await mkdir(file('inner'))
    await write('inner/Panel.tsx', 'local')
    const dir = await engine.createSnapshot('dir')
    await rm(file('inner'), { recursive: true })
    await symlink(external, file('inner'))
    const link = await engine.createSnapshot('link')
    await engine.restoreSnapshot(dir.id)
    expect(await read('inner/Panel.tsx')).toBe('local')
    await engine.restoreSnapshot(link.id)
    expect(await readlink(file('inner'))).toBe(external)
    expect(await readFile(join(external, 'Panel.tsx'))).toEqual(bytes)
  })

  it('restores frame one after three captures, retains a forward branch and leaves Git unchanged', async () => {
    const { engine, root, read, write, file } = await fixture(useGit)
    const before = useGit ? await gitState(root) : null
    const ignore = await read('.gitignore')
    const a = await engine.createSnapshot('first')
    expect(a.backend).toBe(useGit ? 'git' : 'blobs')
    const count = useGit ? 0 : (await readdir(file('.redline/blobs'))).length
    await write('main.ts', 'two')
    const b = await engine.createSnapshot({ label: 'second', prompt_summary: 'edit' })
    if (!useGit) expect(await readdir(file('.redline/blobs'))).toHaveLength(count + 2)
    await write('main.ts', 'three')
    await unlink(file('remove.ts'))
    const c = await engine.createSnapshot('third')
    await write('extra.ts', 'new')
    await write('kept.local', 'still private')
    await write('sp ace\n测试.txt', 'changed')
    await chmod(file('exec.sh'), 0o644)
    await unlink(file('pointer'))
    await symlink('extra.ts', file('pointer'))
    await mkdir(file('node_modules'))
    await write('node_modules/file', 'untouched')
    if (useGit) await git(root, 'gc', '--prune=now')
    const result = await engine.restoreSnapshot(a.id)
    expect(result).toMatchObject({ restored_snapshot_id: a.id, changed_files_count: 6 })
    expect(await read('main.ts')).toBe('one')
    expect(await read('remove.ts')).toBe('keep me')
    expect(await read('sp ace\n测试.txt')).toBe('red\r\nline\r\n')
    expect((await lstat(file('exec.sh'))).mode & 0o111).toBeTruthy()
    expect(await readlink(file('pointer'))).toBe('main.ts')
    expect(await read('kept.local')).toBe('still private')
    expect(await read('node_modules/file')).toBe('untouched')
    expect(await read('.gitignore')).toBe(ignore)
    await expect(read('extra.ts')).rejects.toMatchObject({ code: 'ENOENT' })
    const timeline = TimelineSchema.parse(JSON.parse(await read('.redline/manifest.json')))
    expect(timeline.currentId).toBe(a.id)
    expect(timeline.frames.map((f) => f.parentId)).toEqual([null, a.id, b.id, c.id])
    expect(timeline.frames[3]).toMatchObject({ label: 'Auto-backup before restore', id: result.backup_snapshot_id })
    const d = await engine.createSnapshot('new branch')
    expect(d.parentId).toBe(a.id)
    expect(d.treeHash).toBe(a.treeHash)
    if (useGit) {
      expect(await gitState(root)).toEqual(before)
      expect(before?.status).toBe('')
      expect((await read('.git/info/exclude')).split('\n').filter((s) => s === '.redline/')).toHaveLength(1)
      expect((await lstat(file('.redline/shadow.index'))).isFile()).toBe(true)
    } else expect(await readdir(root)).not.toContain('.git')
    await engine.restoreSnapshot(result.backup_snapshot_id)
    expect(await read('extra.ts')).toBe('new')
    expect(await read('main.ts')).toBe('three')
    await engine.restoreSnapshot(a.id)
    if (useGit) expect(await gitState(root)).toEqual(before)
  }, 30_000)

  it('restores directory/file transitions and refuses to delete untracked ignored children', async () => {
    const { engine, file, write, read } = await fixture(useGit)
    const leaf = await engine.createSnapshot('leaf')
    await unlink(file('main.ts'))
    await mkdir(file('main.ts'))
    await write('main.ts/nested.ts', 'child')
    const dir = await engine.createSnapshot('directory')
    await write('main.ts/secret.local', 'preserve')
    await expect(engine.restoreSnapshot(leaf.id)).rejects.toThrow(/ignored/)
    expect(await read('main.ts/secret.local')).toBe('preserve')
    expect(await read('main.ts/nested.ts')).toBe('child')
    expect((await engine.timeline()).frames.at(-1)?.label).toBe('Auto-backup before restore')
    await unlink(file('main.ts/secret.local'))
    await engine.restoreSnapshot(leaf.id)
    expect(await read('main.ts')).toBe('one')
    await engine.restoreSnapshot(dir.id)
    expect(await read('main.ts/nested.ts')).toBe('child')
  }, 20_000)
})

it('keeps pre-existing staged changes, working changes and the literal index intact', async () => {
  const { root, write, read, engine } = await fixture(true)
  await write('main.ts', 'staged')
  await git(root, 'add', 'main.ts')
  await write('main.ts', 'unstaged')
  const before = await gitState(root)
  const frame = await engine.createSnapshot('dirty')
  await write('main.ts', 'redo')
  await engine.restoreSnapshot(frame.id)
  expect(await read('main.ts')).toBe('unstaged')
  expect(await gitState(root)).toEqual(before)
})

it('serializes writers, rejects unknown frames and does not follow storage symlinks', async () => {
  const root = await project()
  const engine = new ShadowGit(root)
  await Promise.all(Array.from({ length: 5 }, (_, i) => new ShadowGit(root).createSnapshot(String(i))))
  await expect(engine.restoreSnapshot(randomUUID())).rejects.toThrow('Unknown snapshot')
  const { frames } = await engine.timeline()
  expect(frames).toHaveLength(5)
  frames.forEach((frame, i) => expect(frame.parentId).toBe(frames[i - 1]?.id ?? null))
  const outside = await project()
  await rm(join(root, '.redline'), { recursive: true })
  await symlink(outside, join(root, '.redline'))
  await expect(engine.createSnapshot('invalid')).rejects.toThrow(/Unsafe/)
  expect(await readdir(outside)).toEqual(['Panel.tsx'])
})

it('validates and persists screenshot bytes alongside a strict timeline', async () => {
  const { viewport, png, pageUrl, capture } = annotation()
  const visual = VisualInputSchema.parse({ viewport, png, pageUrl, capture, imageScale: 1, layoutBoxes: [] })
  const engine = new ShadowGit(await project(), async () => visual)
  const frame = await engine.createSnapshot('pixel')
  expect(frame.visualCaptured).toBe(true)
  expect(await engine.image(frame.id)).toEqual(Buffer.from(png.split(',')[1]!, 'base64'))
  visual.viewport.width++
  await expect(engine.createSnapshot('invalid')).rejects.toThrow('Invalid snapshot image')
  expect((await engine.timeline()).frames).toHaveLength(1)
})
