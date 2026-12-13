import { mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applyChanges } from '../src/transaction.js'

const roots: string[] = []
async function sandbox() {
  const root = await mkdtemp(join(tmpdir(), 'redline-transaction-test-'))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('applyChanges', () => {
  it('adds and replaces files while preserving existing mode', async () => {
    const root = await sandbox()
    const existing = join(root, 'existing.txt')
    const added = join(root, 'added.txt')
    await writeFile(existing, 'old', { mode: 0o640 })
    await applyChanges([
      { path: existing, before: 'old', after: 'new' },
      { path: added, before: null, after: 'created' },
    ])
    expect(await readFile(existing, 'utf8')).toBe('new')
    expect((await stat(existing)).mode & 0o777).toBe(0o640)
    expect(await readFile(added, 'utf8')).toBe('created')
  })

  it('rejects stale content before the first write', async () => {
    const root = await sandbox()
    const first = join(root, 'first')
    const stale = join(root, 'stale')
    await writeFile(first, 'first')
    await writeFile(stale, 'current')
    await expect(applyChanges([
      { path: first, before: 'first', after: 'changed' },
      { path: stale, before: 'old', after: 'new' },
    ])).rejects.toThrow(/preflight/)
    expect(await readFile(first, 'utf8')).toBe('first')
  })

  it('restores earlier replacements and drops fresh files if a later install fails', async () => {
    const root = await sandbox()
    const existing = join(root, 'config.toml')
    const original = '# preserve\r\n[host]\r\nvalue = "old"\r\n'
    await writeFile(existing, original)
    // A link is installed only after staging all regular files. A NUL in its
    // destination makes the last filesystem call fail on every platform.
    await expect(applyChanges([
      { path: existing, before: original, after: original + '\n[extra]\n' },
      { path: join(root, 'new', 'plugin.json'), before: null, after: '{}' },
      { path: join(root, 'adapter'), before: null, after: join(root, 'bad\0target'), directoryLink: true },
    ], true)).rejects.toMatchObject({ code: 'ERR_INVALID_ARG_VALUE' })
    expect(await readFile(existing, 'utf8')).toBe(original)
    expect(await readdir(root)).toEqual(['config.toml'])
  })

  it('rejects duplicate paths and symlink targets', async () => {
    const root = await sandbox()
    const file = join(root, 'file')
    const alias = join(root, 'alias')
    await writeFile(file, 'safe')
    await symlink(file, alias)
    await expect(applyChanges([
      { path: file, before: 'safe', after: 'one' },
      { path: file, before: 'safe', after: 'two' },
    ])).rejects.toThrow(/Duplicate/)
    await expect(applyChanges([{ path: alias, before: 'safe', after: 'unsafe' }])).rejects.toThrow(/Unsafe/)
    expect(await readFile(file, 'utf8')).toBe('safe')
  })

  it('serializes overlapping calls and rejects stale second writer', async () => {
    const root = await sandbox()
    const path = join(root, 'file')
    await writeFile(path, 'start')
    const outcomes = await Promise.allSettled([
      applyChanges([{ path, before: 'start', after: 'first' }]),
      applyChanges([{ path, before: 'start', after: 'second' }]),
    ])
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(outcomes.filter((result) => result.status === 'rejected')).toHaveLength(1)
    expect(['first', 'second']).toContain(await readFile(path, 'utf8'))
  })

  it('does not create missing parent directories', async () => {
    const root = await sandbox()
    const existing = join(root, 'existing')
    await writeFile(existing, 'old')
    await expect(applyChanges([
      { path: existing, before: 'old', after: 'new' },
      { path: join(root, 'missing', 'file'), before: null, after: 'x' },
    ]))
      .rejects.toThrow()
    expect(await readFile(existing, 'utf8')).toBe('old')
    expect(await readFile(join(root, 'missing'), 'utf8').catch(() => null)).toBeNull()
  })
})
