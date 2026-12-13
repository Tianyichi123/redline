import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readlink, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { z } from 'zod'
import { missing } from '../annotations/git.js'

export const protectedNames = ['.git', '.gitignore', '.redline', 'node_modules', 'dist']
export const protectedName = (name: string) => protectedNames.includes(name.toLowerCase())
export const entrySchema = z.strictObject({
  path: z.string().min(1), mode: z.enum(['100644', '100755', '120000']),
  hash: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/),
})
export type Entry = z.infer<typeof entrySchema>

export async function inspect(path: string) {
  return lstat(path).catch((err: unknown) => {
    if (!missing(err)) throw err
    return null
  })
}

export async function directory(path: string) {
  try { await mkdir(path, { mode: 0o700 }) }
  catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'EEXIST')) throw err
  }
  if (!(await lstat(path)).isDirectory()) throw new Error('Unsafe Redline directory')
  return path
}

export async function readRegular(path: string) {
  if (!(await lstat(path)).isFile()) throw new Error('Expected a regular file')
  return readFile(path)
}

export function checkedEntries(entries: Entry[]) {
  const paths = new Map<string, Entry>()
  for (const entry of entries) {
    const name = entry.path
    if (isAbsolute(name) || /[\\\0]/.test(name) || paths.has(name)
      || name.split('/').some((part) => !part || part === '.' || part === '..' || protectedName(part)
        || (process.platform === 'win32' && /:|[. ]$/.test(part)))) {
      throw new Error('Unsafe snapshot path')
    }
    paths.set(name, entry)
  }
  for (const name of paths.keys()) {
    for (let i = name.indexOf('/'); i >= 0; i = name.indexOf('/', i + 1)) {
      if (paths.has(name.slice(0, i))) throw new Error('Snapshot traverses a leaf')
    }
  }
  return paths
}

export function sha256(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function readLeaf(path: string, isLink: boolean) {
  return isLink ? readlink(path, { encoding: 'buffer' }) : readRegular(path)
}

export async function writeOnce(path: string, data: Buffer | string) {
  const stat = await inspect(path)
  if (stat) {
    if (!stat.isFile() || stat.size !== Buffer.byteLength(data)
      || !(await readRegular(path)).equals(Buffer.from(data))) throw new Error('Damaged snapshot object')
    return
  }
  await replaceFile(path, data)
}

export async function replaceFile(path: string, data: Buffer | string) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, data, { mode: 0o600, flag: 'wx', flush: true })
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true }).catch(() => {})
  }
}

export async function nestedRepo(path: string) {
  return !!(await inspect(join(path, '.git')))
}

// A directory may only be replaced by a file if every existing leaf belongs
// to the just-saved backup. In particular, never remove an ignored child.
export async function disposableDirs(root: string, path: string, current: Map<string, Entry>, dirs: Set<string>) {
  const dir = join(root, path)
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const name = path + '/' + item.name
    if (protectedName(item.name)) throw new Error('Restore would overwrite a protected directory')
    if (item.isDirectory()) await disposableDirs(root, name, current, dirs)
    else if (!current.has(name)) throw new Error('Restore would overwrite ignored content')
  }
  dirs.add(path)
}
