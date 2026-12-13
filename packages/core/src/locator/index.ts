import { execFile } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import type { DomFingerprint } from '@redline/protocol'
import { bestInFile, type Match } from './score.js'

const run = promisify(execFile)
const excluded = new Set(['node_modules', '.git', 'dist', '.redline', '.next', '.nuxt', 'coverage', 'build'])
const extensions = ['tsx', 'jsx', 'vue', 'svelte', 'astro', 'html', 'htm', 'ts', 'js', 'mjs', 'mdx']
const limit = 2 * 1024 * 1024

async function nodeFiles(root: string) {
  const list: string[] = []
  const queue = [root]
  while (queue.length) {
    await Promise.all(queue.splice(0, 12).map(async (parent) => {
      const entries = await readdir(parent, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        const path = join(parent, entry.name)
        if (entry.isDirectory() && !excluded.has(entry.name)) queue.push(path)
        if (entry.isFile() && extensions.includes(entry.name.split('.').pop()!.toLowerCase())) {
          list.push(relative(root, path))
        }
      }
    }))
  }
  return list
}

async function files(root: string, targets: DomFingerprint[], rg: string) {
  const tags = new Set(targets.map((target) => '<' + target.tag))
  try {
    const { stdout } = await run(rg, [
      '--no-config', '--files-with-matches', '--null', '--fixed-strings', '--ignore-case',
      '--hidden', '--no-ignore', '--max-filesize', String(limit),
      '--iglob', '*.{'+ extensions.join(',') + '}',
      ...Array.from(excluded, (dir) => ['--glob', '!**/' + dir + '/**']).flat(),
      ...Array.from(tags, (tag) => ['-e', tag]).flat(), '--', '.',
    ], { cwd: root, maxBuffer: 8 * 1024 * 1024, timeout: 4000 })
    return stdout.split('\0').filter(Boolean).map((path) => path.replace(/^\.([/\\])/, ''))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 1) return []
    return nodeFiles(root)
  }
}

// One pass per batch, with bounded I/O and a deterministic tiebreaker across workers.
export async function locateTargets(root: string, targets: DomFingerprint[], rg = 'rg') {
  const missing = targets.filter((target) => !target.source || target.source.viaAncestor)
  if (!missing.length) return targets
  const paths = await files(root, missing, rg)
  const best = new Map<DomFingerprint, Match>()
  let next = 0
  async function worker() {
    while (next < paths.length) {
      const path = paths[next++]!
      const absolute = join(root, path)
      try {
        if ((await stat(absolute)).size > limit) continue
        const source = await readFile(absolute, 'utf8')
        const results = bestInFile(source, path.split(sep).join('/'), missing)
        results.forEach((candidate, i) => {
          if (!candidate) return
          const target = missing[i]!
          const old = best.get(target)
          if (!old || candidate.score > old.score
            || (candidate.score === old.score && candidate.source.fileName < old.source.fileName)) {
            best.set(target, candidate)
          }
        })
      } catch (error) {
        // Editors may replace or delete a file between discovery and read.
        if (!(error instanceof Error && 'code' in error)) throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(10, paths.length) }, worker))
  return targets.map((target) => {
    const hit = best.get(target)
    return hit ? { ...target, source: hit.source } : target
  })
}
