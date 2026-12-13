import { lstat, mkdir, rmdir, utimes } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

// Keep long-running captures alive while allowing recovery from a crashed writer.
export async function exclusive<T>(path: string, task: () => Promise<T>, timeout = 5000) {
  const deadline = Date.now() + timeout
  for (;;) {
    try {
      await mkdir(path, { mode: 0o700 })
      break
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
      const lock = await lstat(path).catch(() => null)
      if (lock && lock.isDirectory() && Date.now() - lock.mtimeMs > 60_000) {
        // Only remove an empty stale lock left by an interrupted writer.
        await rmdir(path).catch(() => {})
      }
      if (Date.now() >= deadline) throw new Error('Local Redline store busy')
      await delay(15 + Math.random() * 25)
    }
  }
  const heartbeat = setInterval(() => {
    const now = new Date()
    void utimes(path, now, now).catch(() => {})
  }, 10_000).unref()
  try { return await task() }
  finally { clearInterval(heartbeat); await rmdir(path) }
}
