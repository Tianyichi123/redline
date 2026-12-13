import { chmod, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import ignore from 'ignore'
import { z } from 'zod'
import {
  checkedEntries, directory, entrySchema, inspect, nestedRepo, protectedName, readLeaf, readRegular,
  sha256, writeOnce, type Entry,
} from './files.js'

type Rules = { base: string, filter: ReturnType<typeof ignore> }
const tree = z.array(entrySchema)

export async function saveBlobs(root: string) {
  const store = await directory(join(root, '.redline', 'blobs'))
  const entries: Entry[] = []
  async function visit(relative: string, parents: Rules[]) {
    const location = join(root, relative)
    const ignorePath = join(location, '.gitignore')
    const rules = [...parents]
    if ((await inspect(ignorePath))?.isFile()) {
      rules.push({ base: relative, filter: ignore().add(await readFile(ignorePath, 'utf8')) })
    }
    for (const item of await readdir(location, { withFileTypes: true })) {
      if (protectedName(item.name)) continue
      const path = relative + item.name
      const absolute = join(root, path)
      const candidate = path + (item.isDirectory() ? '/' : '')
      let skipped = false
      for (const { base, filter } of rules) {
        const result = filter.test(candidate.slice(base.length))
        if (result.ignored) skipped = true
        if (result.unignored) skipped = false
      }
      if (skipped) continue
      if (item.isDirectory()) {
        if (!await nestedRepo(absolute)) await visit(candidate, rules)
      } else if (item.isFile() || item.isSymbolicLink()) {
        const bytes = await readLeaf(absolute, item.isSymbolicLink())
        const hash = sha256(bytes)
        const stat = await inspect(absolute)
        if (!stat) throw new Error('Workspace changed during capture')
        const mode = item.isSymbolicLink() ? '120000' : stat.mode & 0o111 ? '100755' : '100644'
        await writeOnce(join(store, hash), bytes)
        entries.push({ path, hash, mode })
      }
    }
  }
  await visit('', [])
  checkedEntries(entries)
  const data = JSON.stringify(entries.sort((a, b) => a.path < b.path ? -1 : 1))
  const hash = sha256(data)
  await writeOnce(join(store, hash + '.json'), data)
  return hash
}

export async function blobEntries(root: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid blob tree hash')
  const dir = await directory(join(root, '.redline', 'blobs'))
  const bytes = await readRegular(join(dir, hash + '.json'))
  if (sha256(bytes) !== hash) throw new Error('Damaged snapshot tree')
  return checkedEntries(tree.parse(JSON.parse(bytes.toString())))
}

export async function stageBlobs(root: string, entries: Map<string, Entry>, stage: string) {
  for (const { path, mode, hash } of entries.values()) {
    const bytes = await readRegular(join(root, '.redline', 'blobs', hash))
    if (sha256(bytes) !== hash) throw new Error('Damaged snapshot blob')
    const file = join(stage, path)
    await mkdir(dirname(file), { recursive: true })
    if (mode === '120000') await symlink(bytes, file)
    else {
      await writeFile(file, bytes, { flag: 'wx' })
      await chmod(file, mode === '100755' ? 0o755 : 0o644)
    }
  }
}
