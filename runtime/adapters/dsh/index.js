import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const inject = ['tools']
const mutations = new Set(['write', 'edit', 'apply_patch', 'write_file', 'edit_file'])

function belongsTo(root, file) {
  if (!file || !isAbsolute(file)) return false
  const path = relative(root, file)
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
}

// Observe the final result after DSH's policy waterfall. Never alter a tool
// decision, wait on a screenshot in the agent's turn, or recurse on MCP calls.
export function apply(ctx, config = {}) {
  const fixed = resolve(config.root ?? process.cwd())
  const bridge = config.bridge ? pathToFileURL(config.bridge) : new URL('../../packages/cli/dist/bridge.js', import.meta.url)
  const timers = new Map()
  let disposed = false
  ctx.on('tools/result', (exec, result) => {
    if (disposed || result.isError !== false || exec.host || !mutations.has(exec.name)) return
    if (result.value?.cancelled) return
    // DSH reports a partially applied patch as a successful tool response.
    // Let the source watcher capture its edits without tagging the patch as complete.
    const operations = result.value?.operations
    if (exec.name === 'apply_patch' && Array.isArray(operations) && operations.some(op => op.status !== 'completed')) return
    const root = config.activeRoot ? config.activeRoot(exec) : fixed
    if (!root) return
    const paths = result.value?.affectedPaths ?? [result.value?.path ?? result.meta?.path ?? exec.arguments?.file_path]
    if (!Array.isArray(paths) || !paths.some(file => typeof file === 'string' && belongsTo(root, file))) return
    const label = 'DSH · ' + exec.name
    clearTimeout(timers.get(root))
    timers.set(root, setTimeout(async () => {
      timers.delete(root)
      try {
        const api = await import(bridge.href)
        if (!disposed) await api.captureVisualSnapshot(root, label)
      } catch (error) {
        if (!disposed) ctx.logger.warn('Redline capture failed · ' + String(error))
      }
    }, 400))
  })
  ctx.effect(() => () => {
    disposed = true
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
  })
}
