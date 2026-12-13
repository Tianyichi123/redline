import { watch } from 'chokidar'
import { relative } from 'node:path'

const ignored = /(?:^|[\\/])(?:\.redline|\.git|node_modules|dist)(?:[\\/]|$)/
const source = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|css|less|s[ac]ss|styl|pcss|mdx?|json|svg|png|jpe?g|webp|avif|gif|woff2?|py|go|rs|rb|php|java|kt|swift|cs|dart|lua|toml|ya?ml)$/i

export async function watchSources(root: string, capture: () => Promise<unknown>) {
  let timer: NodeJS.Timeout | undefined
  let closing = false
  let paused = false
  const work = new Set<Promise<void>>()
  const watcher = watch(root, {
    ignoreInitial: true, followSymlinks: false,
    ignored: (path, stats) => ignored.test(relative(root, path)) || (!!stats?.isFile() && !source.test(path)),
  })
  const cancel = () => { clearTimeout(timer); timer = undefined }
  watcher.on('all', (event, path) => {
    if (closing || paused || !source.test(path) || (event !== 'add' && event !== 'change' && event !== 'unlink')) return
    cancel()
    timer = setTimeout(() => {
      const job = capture().then(() => {}, (err: unknown) => {
        console.error('Redline auto-capture failed:', err instanceof Error ? err.message : 'Unknown error')
      }).finally(() => work.delete(job))
      work.add(job)
    }, 800)
  })
  await new Promise<void>((resolve, reject) => {
    watcher.once('ready', () => { watcher.off('error', reject); resolve() })
    watcher.once('error', reject)
  }).catch(async (e: unknown) => { await watcher.close(); throw e })
  watcher.on('error', (error) => console.error('Redline watcher:', error))
  return {
    pause(value: boolean) { paused = value; if (paused) cancel() },
    async close() {
      closing = true
      cancel()
      await watcher.close()
      await Promise.allSettled(work)
    },
  }
}
