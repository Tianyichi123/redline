import { link, mkdir, mkdtemp, rename, rm, rmdir, symlink, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { inspect, nestedRepo, readLeaf, sha256, type Entry } from './files.js'
import { createHash } from 'node:crypto'

export function gitBlobHash(bytes: Buffer, length: number) {
  return createHash(length === 40 ? 'sha1' : 'sha256')
    .update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
}

async function verify(file: string, entry: Entry, git: boolean) {
  const stat = await inspect(file)
  const link = entry.mode === '120000'
  if (!stat || stat.isSymbolicLink() !== link
    || (!link && (!stat.isFile() || !!(stat.mode & 0o111) !== (entry.mode === '100755')))) {
    throw new Error('File type changed during restore')
  }
  const bytes = await readLeaf(file, link)
  const hash = git ? gitBlobHash(bytes, entry.hash.length) : sha256(bytes)
  if (entry.hash !== hash) throw new Error('File content changed during restore')
}

// Never let mkdir or a leaf replacement implicitly follow a link in the
// working tree. New parents are recorded so a failed checkout can undo them.
async function parents(root: string, name: string, created?: string[]) {
  let dir = root
  for (const part of name.split('/').slice(0, -1)) {
    dir = join(dir, part)
    const stat = await inspect(dir)
    if (!stat && created) {
      await mkdir(dir)
      created.push(dir)
    } else if (!stat?.isDirectory() || await nestedRepo(dir)) {
      throw new Error('Destination parent changed during restore')
    }
  }
}

type Plan = {
  root: string, stage: string, git: boolean, removals: Entry[],
  dirs: Set<string>, writes: Entry[], commit: () => Promise<void>,
}

async function publish(source: string, destination: string) {
  // macOS link(2) follows a symlink at the source. Recreate it from its
  // literal target so no file, including a target outside the root, is read.
  const stat = await inspect(source)
  if (stat?.isSymbolicLink()) return symlink(await readLeaf(source, true), destination)
  if (!stat?.isFile()) throw new Error('Expected a staged file')
  await link(source, destination)
}

// This is a file-level transaction, not a recursive cleanup of the project.
// Hold originals until the new timeline pointer is also safely on disk.
// link() publishes a staged leaf exclusively, unlike rename() which can
// overwrite an editor save that raced with the last existence check.
export async function applyCheckout({ root, stage, git, removals, dirs, writes, commit }: Plan) {
  const holding = await mkdtemp(join(root, '.redline', 'originals-'))
  const moved: { path: string, saved: string, relative: string }[] = []
  const installed: Entry[] = []
  const added: string[] = [], removed: string[] = []
  let keep = false
  try {
    for (const entry of removals) {
      const path = join(root, entry.path)
      const saved = join(holding, entry.path)
      await parents(root, entry.path)
      await parents(holding, entry.path, [])
      await verify(path, entry, git)
      await rename(path, saved)
      moved.push({ path, saved, relative: entry.path })
      await verify(saved, entry, git)
    }
    for (const relative of dirs) {
      const path = join(root, relative)
      await parents(root, relative)
      await rmdir(path)
      removed.push(path)
    }
    for (const entry of writes) {
      await parents(root, entry.path, added)
      await publish(join(stage, entry.path), join(root, entry.path))
      installed.push(entry)
    }
    await commit()
  } catch (error) {
    const failures: unknown[] = []
    const attempt = async (undo: () => Promise<unknown>) => {
      try { await undo() } catch (err) { failures.push(err) }
    }
    for (const entry of installed.reverse()) await attempt(async () => {
      const dest = join(root, entry.path)
      await parents(root, entry.path)
      const a = await inspect(dest), b = await inspect(join(stage, entry.path))
      if (entry.mode !== '120000' && (a?.ino !== b?.ino || a?.dev !== b?.dev)) {
        throw new Error('Workspace edited during recovery')
      }
      await verify(dest, entry, git)
      await unlink(dest)
    })
    for (const path of added.reverse()) await attempt(() => rmdir(path))
    for (const path of removed.reverse()) await attempt(() => mkdir(path))
    for (const { path, saved, relative } of moved.reverse()) await attempt(async () => {
      await parents(root, relative)
      await publish(saved, path)
    })
    if (failures.length) {
      keep = true
      throw new AggregateError([error, ...failures], 'Check the persisted backup and original files at ' + holding)
    }
    throw error
  } finally {
    if (!keep) await rm(holding, { recursive: true, force: true }).catch(() => {})
  }
}
