import { execFile } from 'node:child_process'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { promisify } from 'node:util'
import { cleanGitEnv } from '../annotations/git.js'
import { blobEntries, saveBlobs, stageBlobs } from './blobs.js'
import { applyCheckout, gitBlobHash as blobHash } from './checkout.js'
import {
  checkedEntries, directory, disposableDirs, entrySchema, inspect, nestedRepo, protectedNames, readLeaf, type Entry,
} from './files.js'

export type CodeTree = { backend: 'git' | 'blobs', treeHash: string }
const run = promisify(execFile)
const excluded = protectedNames.flatMap((name) => [
  ':(exclude,icase,glob)**/' + name, ':(exclude,icase,glob)**/' + name + '/**',
])

// Git owns the object format, but shadow trees never need a ref, the real
// index, or even a write into the user's object database. Host GC cannot
// expire a snapshot. Discard inherited routing from Git hooks and IDEs.
async function plumbing(root: string) {
  const local = join(root, '.redline')
  const index = join(local, 'shadow.index')
  if ((await inspect(index))?.isSymbolicLink()) throw new Error('Unsafe shadow index')
  const objects = await directory(join(local, 'objects'))
  const env = { ...cleanGitEnv(), GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: objects, GIT_ATTR_NOSYSTEM: '1' }
  const options = ['-C', root, '-c', 'core.fsmonitor=false', '-c', 'core.splitIndex=false',
    '-c', 'core.untrackedCache=false', '-c', 'core.hooksPath=' + join(local, 'no-hooks'),
    '-c', 'core.autocrlf=false', '-c', 'core.filemode=true', '-c', 'core.safecrlf=false',
    '-c', 'core.sparseCheckout=false', '-c', 'core.ignorecase=false']
  return async (...args: string[]) => (await run('git', [...options, ...args],
    { env, encoding: 'buffer', maxBuffer: 128 * 1024 * 1024 })).stdout
}
type Git = Awaited<ReturnType<typeof plumbing>>

async function gitEntries(git: Git, hash: string) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash)) throw new Error('Invalid Git tree')
  const entries: Entry[] = []
  const raw = await git('ls-tree', '-rz', '--full-tree', hash)
  for (const record of new TextDecoder('utf-8', { fatal: true }).decode(raw).split('\0')) {
    if (!record) continue
    const tab = record.indexOf('\t')
    const [mode, kind, oid] = record.slice(0, tab).split(' ')
    if (kind !== 'blob' || tab < 0) throw new Error('Unexpected Git tree entry')
    entries.push(entrySchema.parse({ mode, hash: oid, path: record.slice(tab + 1) }))
  }
  return checkedEntries(entries)
}

async function saveGit(root: string) {
  const git = await plumbing(root)
  // Rebuild the private index so a new ignore rule never leaves sticky entries.
  await git('read-tree', '--empty')
  // With an empty index ls-files reports an embedded repository as one
  // trailing-slash entry, even when it has no first commit. Git add would
  // otherwise either fail on it or introduce a gitlink that we cannot own.
  const candidates = await git('ls-files', '--others', '--exclude-standard', '-z', '--', '.', ...excluded)
  const nested = new TextDecoder('utf-8', { fatal: true }).decode(candidates).split('\0')
    .filter((name) => name.endsWith('/')).map((name) => ':(exclude,literal)' + name.slice(0, -1))
  await git('add', '-A', '--', '.', ...excluded, ...nested)
  const files = (await git('ls-files', '--stage', '-z')).toString().split('\0')
  for (const record of files) {
    if (!record) continue
    const tab = record.indexOf('\t')
    const [mode, oid] = record.slice(0, tab).split(' ')
    const path = record.slice(tab + 1)
    if (mode === '160000') {
      await git('update-index', '--force-remove', '--', path)
    } else if (mode !== '120000' && oid) {
      // .gitattributes can normalize line endings. Preserve the original bytes.
      const bytes = await readLeaf(join(root, path), false)
      if (blobHash(bytes, oid.length) !== oid) {
        const raw = (await git('hash-object', '-w', '--no-filters', '--', path)).toString().trim()
        await git('update-index', '--add', '--cacheinfo', mode!, raw, path)
      }
    }
  }
  const hash = (await git('write-tree')).toString().trim()
  await gitEntries(git, hash)
  return hash
}

export async function saveCodeTree(root: string): Promise<CodeTree> {
  const marker = await inspect(join(root, '.git'))
  if (marker?.isSymbolicLink()) throw new Error('Unsafe Git directory')
  return marker
    ? { backend: 'git', treeHash: await saveGit(root) }
    : { backend: 'blobs', treeHash: await saveBlobs(root) }
}

async function stageGit(git: Git, treeHash: string, stage: string, files: Entry[], selective = false) {
  await git('read-tree', treeHash)
  if (!files.length) return
  if (selective) {
    await git('checkout-index', '-f', '--prefix=' + stage + sep, '--', ...files.map((file) => file.path))
  } else {
    await git('checkout-index', '-a', '-f', '--prefix=' + stage + sep)
  }
  for (const file of files) {
    const path = join(stage, file.path)
    const bytes = await readLeaf(path, file.mode === '120000')
    if (blobHash(bytes, file.hash.length) !== file.hash) {
      const raw = await git('cat-file', 'blob', file.hash)
      if (file.mode === '120000' || blobHash(raw, file.hash.length) !== file.hash) {
        throw new Error('Invalid Git blob')
      }
      await writeFile(path, raw)
    }
    if (file.mode !== '120000') await chmod(path, file.mode === '100755' ? 0o755 : 0o644)
  }
}

async function preflight(root: string, paths: Entry[], current: Map<string, Entry>) {
  const dirs = new Set<string>()
  for (const file of paths) {
    let relative = ''
    for (const part of file.path.split('/')) {
      relative = relative ? relative + '/' + part : part
      const path = join(root, relative)
      const stat = await inspect(path)
      if (!stat) break
      if (!stat.isDirectory()) {
        if (!current.has(relative)) throw new Error('Restore would overwrite an ignored or new file')
        break // A previously backed-up leaf will be removed before making a directory.
      }
      if (await nestedRepo(path)) throw new Error('Restore would enter a nested repository')
      if (relative === file.path) await disposableDirs(root, relative, current, dirs)
    }
  }
  return dirs
}

// Materialize the target in a brand-new directory. A corrupt tree or ignored
// collision aborts before edits. Only backed-up leaves are removable.
export async function restoreCodeTree(root: string, target: CodeTree, backup: CodeTree, commit: () => Promise<void>) {
  if (target.backend !== backup.backend) throw new Error('Snapshot backend changed')
  const git = target.backend === 'git' ? await plumbing(root) : undefined
  const read = (hash: string) => git ? gitEntries(git, hash) : blobEntries(root, hash)
  const current = await read(backup.treeHash)
  const desired = await read(target.treeHash)
  const changed = new Set([...current.keys(), ...desired.keys()].filter((path) => {
    const a = current.get(path), b = desired.get(path)
    return a?.hash !== b?.hash || a?.mode !== b?.mode
  }))
  const writes = [...desired.values()].filter((file) => changed.has(file.path))
  const stage = await mkdtemp(join(root, '.redline', 'restore-'))
  try {
    if (git) await stageGit(git, target.treeHash, stage, writes)
    else await stageBlobs(root, new Map(writes.map((entry) => [entry.path, entry])), stage)
    const dirs = await preflight(root, writes, current)
    const live = await saveCodeTree(root)
    if (live.backend !== backup.backend || live.treeHash !== backup.treeHash) {
      throw new Error('Files changed after backup. Restore cancelled.')
    }
    const removals = [...current.values()].filter((file) => changed.has(file.path))
    await applyCheckout({
      root, stage, git: !!git, removals, dirs, writes,
      async commit() {
        if (git) await git('read-tree', target.treeHash)
        await commit()
      },
    })
    return changed.size
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Restore ONLY the specified workspace-relative paths from target's treeHash,
 * leaving every other modified or untracked file in the workspace untouched.
 */
export async function restoreSelectedFiles(
  root: string, target: CodeTree, backup: CodeTree, allowedFiles: readonly string[], commit: () => Promise<void>,
): Promise<string[]> {
  if (target.backend !== backup.backend) throw new Error('Snapshot backend changed')
  const allowed = new Set(allowedFiles)
  if (!allowed.size) {
    await commit()
    return []
  }
  const git = target.backend === 'git' ? await plumbing(root) : undefined
  const read = (hash: string) => git ? gitEntries(git, hash) : blobEntries(root, hash)
  const current = await read(backup.treeHash)
  const desired = await read(target.treeHash)
  const changed = new Set([...allowed].filter((path) => {
    const a = current.get(path), b = desired.get(path)
    return a?.hash !== b?.hash || a?.mode !== b?.mode
  }))
  if (!changed.size) {
    await commit()
    return []
  }
  const writes = [...desired.values()].filter((file) => changed.has(file.path))
  const stage = await mkdtemp(join(root, '.redline', 'shield-restore-'))
  try {
    if (git) await stageGit(git, target.treeHash, stage, writes, true)
    else await stageBlobs(root, new Map(writes.map((entry) => [entry.path, entry])), stage)
    const dirs = await preflight(root, writes, current)
    const live = await saveCodeTree(root)
    if (live.backend !== backup.backend || live.treeHash !== backup.treeHash) {
      throw new Error('Files changed after backup. Restore cancelled.')
    }
    const removals = [...current.values()].filter((file) => changed.has(file.path))
    await applyCheckout({
      root, stage, git: !!git, removals, dirs, writes,
      async commit() {
        await commit()
      },
    })
    return [...changed].sort()
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}
