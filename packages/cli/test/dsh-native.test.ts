import { execFile } from 'node:child_process'
import { readdir, realpath, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { OpenPreviewOutputSchema, CaptureOutputSchema, ListSnapshotsOutputSchema } from '@redline/protocol'
import { project } from '../../core/test/annotation-fixtures.js'
import { upstream } from '../../core/test/servers.js'

const run = promisify(execFile)
type Execution = { agent: { session: { cwd: string } }, host?: string }
type Tool = { name: string, execute: (args: unknown, exec: Execution) => Promise<unknown> }
type Host = {
  effect(install: () => () => Promise<void> | void): void
  on(name: string, listen: () => void): void
  tools: { register(tool: Tool): void }
  workingDirectory: { get(session: { cwd: string }): string }
}

it('loads the native market tarball, isolates two DSH project sessions and releases their previews', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await project()
  await run(process.execPath, [join(root, 'scripts/release/dsh/build.mjs'), root, dir])
  const artifact = (await readdir(dir)).find(file => file.endsWith('.tgz'))!
  await run('tar', ['-xzf', artifact], { cwd: dir })
  const pkg = join(dir, 'package')
  const metadata = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'))
  expect(metadata.private).not.toBe(true)
  expect(metadata.exports['.']).toBe('./native.js')
  const plugin: { apply(host: Host): void } = await import(pathToFileURL(join(pkg, 'native.js')).href)
  const hooks: (() => Promise<void> | void)[] = []
  const tools = new Map<string, Tool>()
  plugin.apply({
    on() {}, effect(install) { hooks.push(install()) },
    tools: { register(tool) { tools.set(tool.name, tool) } },
    workingDirectory: { get: session => session.cwd },
  })
  const a = await realpath(await project()), b = await realpath(await project())
  const exec = { agent: { session: { cwd: a } } }
  const invoke = (tool: string, args = {}) => tools.get(tool)!.execute(args, exec)
  const app = await upstream((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('ok'))
  let url: string | undefined
  try {
    expect(tools.size).toBe(8)
    expect(await invoke('list_freeze_zones')).toEqual({ zones: [] })
    await expect(tools.get('open_redline')!.execute({}, { ...exec, host: 'remote' })).rejects.toThrow()
    await expect(invoke('open_redline', { target: 'https://example.org' })).rejects.toThrow()
    const preview = OpenPreviewOutputSchema.parse(await invoke('open_redline', { target: app.url, open_browser: false }))
    url = preview.preview_url
    expect(preview.project).toBe(a)
    expect(await (await fetch(url)).text()).toContain('/__redline/overlay.js')
    expect(await invoke('get_pending_annotations')).toEqual({ annotations: [] })
    const first = CaptureOutputSchema.parse(await invoke('capture_visual_snapshot', { label: 'first' }))
    exec.agent.session.cwd = b
    expect(ListSnapshotsOutputSchema.parse(await invoke('list_visual_snapshots')).snapshots).toHaveLength(0)
    await expect(invoke('rollback_visual_snapshot', { snapshot_id: first.snapshot_id })).rejects.toThrow()
    exec.agent.session.cwd = a
    await writeFile(join(a, 'Panel.tsx'), 'changed')
    expect(await invoke('rollback_visual_snapshot', { snapshot_id: first.snapshot_id })).toMatchObject({
      restored_snapshot_id: first.snapshot_id, changed_files_count: 1,
    })
    expect(await readFile(join(a, 'Panel.tsx'), 'utf8')).toContain('开始体验')
  } finally {
    for (const stop of hooks.reverse()) await stop()
  }
  await expect(invoke('list_visual_snapshots')).rejects.toThrow()
  await expect(fetch(url!)).rejects.toThrow()
}, 30_000)
