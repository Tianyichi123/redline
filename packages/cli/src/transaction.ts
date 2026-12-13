import { randomUUID } from 'node:crypto'
import { link, lstat, mkdir, open, readFile, readlink, realpath, rename, rmdir, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path'
import { isUtf8 } from 'node:buffer'

export type Change = { path: string, before: string | null, after: string, directoryLink?: true }
export async function inspect(path: string) {
  try { return await lstat(path) }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function parents(path: string, created?: string[]) {
  const absolute = resolve(path)
  if (!isAbsolute(path) || path !== absolute || dirname(path) === path) throw new Error('Unsafe path ' + path)
  let current = parse(path).root
  for (const part of dirname(path).slice(current.length).split(sep).filter(Boolean)) {
    current = join(current, part)
    const stat = await inspect(current)
    if (!stat) {
      if (!created) break
      await mkdir(current, { mode: 0o700 })
      created.push(current)
    } else if (!stat.isDirectory()) {
      if ((current === '/tmp' || current === '/var') && await realpath(current) === '/private' + current) continue
      throw new Error('Unsafe parent directory ' + current)
    }
  }
}

export async function readConfig(path: string): Promise<string | null> {
  await parents(path)
  const stat = await inspect(path)
  if (!stat) return null
  if (!stat.isFile()) throw new Error('Unsafe config file ' + path)
  const bytes = await readFile(path)
  if (!isUtf8(bytes)) throw new Error('Invalid UTF-8 in ' + path)
  return bytes.toString('utf8')
}

async function check({ path, before }: Change) {
  if (await readConfig(path) !== before) throw new Error('File changed since preflight ' + path)
}

export async function applyChanges(changes: readonly Change[], createParents = false) {
  const paths = new Set(changes.map(item => item.path))
  if (paths.size !== changes.length) throw new Error('Duplicate target path')
  for (const item of changes) {
    if (changes.some(other => other.path.startsWith(item.path + sep))) throw new Error('Overlapping target paths')
    if (item.directoryLink && (item.before !== null || !isAbsolute(item.after))) throw new Error('Unsafe directory link')
    await check(item)
  }

  const created: string[] = []
  const staged: string[] = []
  const backups = new Map<string, string>()
  const installed: Change[] = []
  const token = randomUUID()
  try {
    // Reserve existing configs using exclusive, same-directory hard links.
    // The old inode is retained until every destination has been installed.
    for (const change of changes) {
      const { path, before, after } = change
      await parents(path, createParents ? created : undefined)
      if (before !== null) {
        const backup = join(dirname(path), '.' + basename(path) + '.redline-init.lock')
        await link(path, backup)
        backups.set(path, backup)
        await check(change)
      }
      if (change.directoryLink) continue
      const temp = join(dirname(path), '.' + basename(path) + '.' + token)
      const handle = await open(temp, 'wx', 0o600)
      staged.push(temp)
      try {
        await handle.writeFile(after)
        if (before !== null) await handle.chmod((await lstat(path)).mode & 0o777)
        await handle.sync()
      } finally { await handle.close() }
    }

    let index = 0
    for (const change of changes) {
      const { path, after, before } = change
      await check(change)
      if (change.directoryLink) {
        await symlink(after, path, process.platform === 'win32' ? 'junction' : 'dir')
      } else {
        const temp = staged[index++]!
        if (before === null) await link(temp, path)
        else await rename(temp, path)
      }
      installed.push(change)
    }
  } catch (error) {
    const conflicts: string[] = []
    for (const { path, after, directoryLink } of installed.reverse()) {
      const backup = backups.get(path)
      try {
        const current = directoryLink ? await readlink(path) : await readConfig(path)
        if (current !== after) throw new Error('Concurrent edit')
        if (backup) await rename(backup, path)
        else await unlink(path)
      } catch {
        // A third party has modified the new file. Leave it and the backup alone.
        conflicts.push(backup ?? path)
        backups.delete(path)
      }
    }
    if (conflicts.length) throw new Error('Review concurrent changes at ' + conflicts.join(', '), { cause: error })
    throw error
  } finally {
    for (const path of [...staged, ...backups.values()]) await unlink(path).catch(() => {})
    // rmdir only removes empty directories. Never recursively remove a host folder.
    for (const dir of created.reverse()) await rmdir(dir).catch(() => {})
  }
}
