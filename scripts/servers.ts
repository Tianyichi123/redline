import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { startProxy } from '@redline/core'

export const root = fileURLToPath(new URL('../playground/', import.meta.url))

export async function startPlayground(workspace = process.cwd(), appRoot = root) {
  const demo = appRoot === root ? {} : {
    cacheDir: join(workspace, 'dist', 'node_modules', '.vite'),
    server: { fs: { allow: [workspace, join(root, '../node_modules')] } },
  }
  const vite = await createServer({ root: appRoot, logLevel: 'warn', clearScreen: false, ...demo })
  try {
    await vite.listen()
    const address = vite.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('Vite did not bind a TCP port')
    const target = `http://127.0.0.1:${address.port}`
    const proxy = await startProxy({ target, root: workspace })
    return {
      vite, proxy, target,
      async close() {
        try { await proxy.close() } finally { await vite.close() }
      },
    }
  } catch (error) {
    await vite.close()
    throw error
  }
}
