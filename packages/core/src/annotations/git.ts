import { execFile } from 'node:child_process'
import { appendFile, lstat, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { exclusive } from './lock.js'

const run = promisify(execFile)

export function cleanGitEnv() {
  const env: NodeJS.ProcessEnv = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key]
  return { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' }
}

export function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

// Resolve Git's own path for linked worktrees, submodules and nested project roots.
export async function excludeLocalData(root: string) {
  let dir = root
  while (!(await lstat(join(dir, '.git')).catch((error: unknown) => {
    if (!missing(error)) throw error
    return null
  }))) {
    if (dir === dirname(dir)) return
    dir = dirname(dir)
  }
  if ((await lstat(join(dir, '.git'))).isSymbolicLink()) throw new Error('Unsafe Git directory')
  const git = (...args: string[]) => run('git', ['-C', root, '-c', 'core.fsmonitor=false', ...args], { env: cleanGitEnv() })
  const { stdout } = await git('rev-parse', '--path-format=absolute', '--git-path', 'info/exclude')
  const path = stdout.trimEnd()
  await mkdir(dirname(path), { recursive: true })
  await exclusive(join(dirname(path), 'redline-exclude.lock'), async () => {
    if ((await lstat(path).catch(() => null))?.isSymbolicLink()) throw new Error('Unsafe exclude link')
    const old = await readFile(path, 'utf8').catch((error: unknown) => {
      if (!missing(error)) throw error
      return ''
    })
    if (!old.split(/\r?\n/).includes('.redline/')) {
      await appendFile(path, (old && !old.endsWith('\n') ? '\n' : '') + '.redline/\n')
    }
  })
  // A higher-priority negation in the user's rules must not leave visible files.
  await git('check-ignore', '--quiet', '--', '.redline/annotations/index.json')
  if ((await git('ls-files', '--', '.redline')).stdout) throw new Error('Redline storage cannot be tracked')
}
