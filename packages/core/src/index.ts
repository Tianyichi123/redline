import { realpath, stat } from 'node:fs/promises'
import { annotationApi } from './annotations/index.js'
import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { ProxyConfigSchema, type ProxyOptions } from '@redline/protocol'
import { createResolver, HOST, listen } from './proxy/target.js'
import { handleHttp } from './proxy/http.js'
import { createOverlaySocket, upgrade } from './proxy/upgrade.js'
import { advertise, hasVisualPeer, stdioActions } from './mcp/session.js'
import { Studio } from './timemachine/studio.js'
import { studioApi } from './timemachine/api.js'
import { VisualHub } from './timemachine/visual.js'

export { TARGET_PORTS, detectTarget } from './proxy/target.js'
export { ShadowGit } from './timemachine/shadow-git.js'
export { layoutDiff } from './timemachine/layout-diff.js'
export {
  ShieldEngine, UnknownFreezeZone, appendShieldGuardrail, detectFreezeViolations,
  normalizeLockedFiles, regionDistance, regionHash,
} from './shield/index.js'
export {
  detectStyleSystem, enrichStyleScrub, enrichTailwindHints, styleScrubGuardrail, toTailwindHint,
} from './scrubber/index.js'
export { createMcpServer } from './mcp/server.js'
export { startStdio } from './mcp/start.js'
export { Studio }
export { inspectWorkspaceProxy, stdioActions } from './mcp/session.js'

export async function captureVisualSnapshot(workspace: string, label: string) {
  const root = await realpath(workspace)
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a project directory')
  return stdioActions(new Studio(root)).capture({ label })
}

export async function startProxy(options: ProxyOptions = {}, overlay?: URL) {
  const config = ProxyConfigSchema.parse(options)
  const root = await realpath(config.root ?? process.cwd())
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a directory for --root')
  const server = createServer()
  const sockets = new Set<Socket>()
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })

  const port = await listen(server, config)
  const resolver = createResolver(config, port)
  const wss = createOverlaySocket((ws, visible) => hub.visibility(ws, visible))
  const hub: VisualHub = new VisualHub(wss)
  const studio = new Studio(root, hub)
  const session = await advertise(root, port).catch((error: unknown) => {
    server.close()
    wss.close()
    throw error
  })
  const api = studioApi(studio, session.id)
  const annotations = annotationApi(root, (message) => hub.notify(message))
  server.on('request', (req, res) => {
    void handleHttp(req, res, resolver, port, annotations, api, overlay).catch(() => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' })
      res.end('Redline: cannot serve this request. Check the target and run pnpm build.')
    })
  })
  server.on('upgrade', (req, socket, head) => {
    void upgrade(req, socket, head, wss, resolver).catch(() => socket.destroy())
  })

  let closing: Promise<void> | undefined
  const close = () => closing ??= (async () => {
    const stopped = new Promise<void>((resolve) => server.close(() => resolve()))
    for (const ws of wss.clients) ws.terminate()
    wss.close()
    for (const socket of sockets) socket.destroy()
    await Promise.all([stopped, studio.close(), session.close()])
  })()
  try { await Promise.all([resolver.resolve(), studio.watch(() => hasVisualPeer(root, session.id))]) }
  catch (error) { await close(); throw error }
  return {
    root, proxyPort: port,
    url: `http://${HOST}:${port}`,
    get target() { return resolver.current },
    close,
  }
}
