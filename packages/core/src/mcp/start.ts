import { realpath, stat } from 'node:fs/promises'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { Studio } from '../timemachine/studio.js'
import { createMcpServer, type PreviewLauncher } from './server.js'
import { stdioActions } from './session.js'

/** Keep stdout reserved for the SDK, including during startup and shutdown. */
export async function startStdio(workspace = process.cwd(), reviewView?: () => Promise<string>, preview?: PreviewLauncher) {
  const root = await realpath(workspace)
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a directory for --root')
  const studio = new Studio(root)
  const server = createMcpServer(studio, stdioActions(studio), reviewView, preview)
  let closing: Promise<void> | undefined
  const close = () => closing ??= (async () => {
    process.stdin.off('end', onEnd)
    process.off('SIGINT', onEnd)
    process.off('SIGTERM', onEnd)
    await Promise.all([server.close(), studio.close(), preview?.close()])
  })()
  function onEnd() {
    void close().catch((error: unknown) => {
      process.stderr.write(String(error) + '\n')
      process.exitCode = 1
    })
  }
  process.stdin.once('end', onEnd)
  process.once('SIGINT', onEnd)
  process.once('SIGTERM', onEnd)
  try { await server.connect(new StdioServerTransport()) }
  catch (error) { await close(); throw error }
  return { close }
}
