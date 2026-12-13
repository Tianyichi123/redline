import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, readlink, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { parse } from 'smol-toml'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mergeCodex, mergeDsh, mergeMcp } from '../src/config.js'
import { planInit } from '../src/init.js'
import { applyChanges } from '../src/transaction.js'

const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url))
const adapters = fileURLToPath(new URL('../../../adapters', import.meta.url))
const launcher = { command: 'node', args: ['redline', '--mcp-only'] }
const paths = {
  dsh: '.dsh/profiles/desktop/package.json', agy: '.gemini/config/plugins/redline/mcp_config.json',
  codex: '.codex/config.toml', skill: '.agents/skills/redline/SKILL.md',
}
let home: string
beforeEach(async () => { home = await mkdtemp(join(tmpdir(), 'redline init $& 测试-')) })
afterEach(async () => { await rm(home, { recursive: true, force: true }) })
const file = (name: string) => join(home, name)
async function put(name: string, contents: string) {
  await mkdir(dirname(file(name)), { recursive: true })
  await writeFile(file(name), contents)
}
const get = (name: string) => readFile(file(name), 'utf8')
const plan = (host?: string) => planInit({ host, cli, adapters, root: home, port: 4522, dryRun: true }, home, {})
const invoke = (...args: string[]) => promisify(execFile)(process.execPath, [cli, ...args], {
  cwd: home, env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH },
})

describe('redline init', () => {
  it('installs a self-contained plugin for all detected hosts without a global command or permanent download path', async () => {
    await put('project/index.html', '<body>App</body>')
    await put(paths.codex, '# keep this')
    await put(paths.dsh, '{}')
    await put(paths.agy, '{}')
    const args = ['setup', '--root', file('project')]
    const before = await readdir(home, { recursive: true })
    expect((await invoke(...args, '--dry-run')).stdout).toContain('--plugin')
    expect(await readdir(home, { recursive: true })).toEqual(before)
    expect((await invoke(...args)).stdout).toContain('打开 Redline')
    const runtime = file('.redline-plugin/0.3.0/index.js')
    const server = { command: process.execPath, args: [await realpath(runtime), '--plugin', '--root', await realpath(file('project'))] }
    expect(parse(await get(paths.codex)).mcp_servers).toMatchObject({ redline: server })
    expect(JSON.parse(await get(paths.agy)).mcpServers.redline).toEqual(server)
    expect(await get('.dsh/profiles/desktop/redline-bundle/cordis.patch.yml')).toContain(JSON.stringify(server.args))
    expect((await promisify(execFile)(process.execPath, [runtime, '--version'])).stdout.trim()).toBe('0.3.0')
    expect((await invoke(...args)).stdout).toContain('无需重复配置')
    expect((await promisify(execFile)(process.execPath, [runtime, 'doctor', '--json'], {
      cwd: file('project'), env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH },
    })).stdout.match(/"status": "matched"/g)).toHaveLength(3)
  })

  it('upgrades existing Redline entries and switches projects cleanly with setup <dir> --update', async () => {
    await put('app-a/index.html', 'A')
    await put('app-b/index.html', 'B')
    await put(paths.codex, '# keep comment\n[mcp_servers.other]\ncommand = "keep"\n')
    await put(paths.dsh, '{"dependencies":{"abc":"1.0.0"},"dsh":{"profile":{"bundles":["abc"]}}}')
    await put(paths.agy, '{"mcpServers":{"other":{"command":"keep"}}}')
    await invoke('setup', file('app-a'))
    const upgraded = await invoke('setup', file('app-b'), '--update')
    expect(upgraded.stdout).toContain('安装完成')
    const runtime = await realpath(file('.redline-plugin/0.3.0/index.js'))
    const expected = { command: process.execPath, args: [runtime, '--plugin', '--root', await realpath(file('app-b'))] }
    const toml = await get(paths.codex)
    expect(toml).toContain('# keep comment')
    expect(parse(toml).mcp_servers).toEqual({ other: { command: 'keep' }, redline: expected })
    expect(JSON.parse(await get(paths.agy)).mcpServers).toEqual({ other: { command: 'keep' }, redline: expected })
    expect(await get('.dsh/profiles/desktop/redline-bundle/cordis.patch.yml')).toContain(JSON.stringify(expected.args))
  })

  it('retains a different host installation and only offers compatible hosts in automatic setup', async () => {
    await put('project/index.html', 'preview')
    await put(paths.codex, '# codex')
    await put(paths.dsh, '{}')
    const existing = '.dsh/profiles/desktop/redline-bundle/package.json'
    await put(existing, '{"version":"0.1.0"}')
    const preview = await invoke('init', '--host', 'all', '--dry-run')
    expect(preview.stdout).toContain('跳过 dsh')
    expect(await get(paths.codex)).toBe('# codex')
    const result = await invoke('setup', '--root', file('project'))
    expect(result.stdout).toContain('跳过 dsh')
    expect(await get(existing)).toBe('{"version":"0.1.0"}')
    expect(await get(paths.dsh)).toBe('{}')
    expect(await get(paths.codex)).toContain('--plugin')
  })

  it('previews real launcher paths, without creating directories or disclosing existing config', async () => {
    await put(paths.codex, '# keep me\n[other]\ntoken = "DO-NOT-PRINT"')
    const original = await stat(file(paths.codex))
    const run = await invoke('init', '--host', 'all', '--dry-run')
    expect(run.stderr).toBe('')
    expect(run.stdout).toContain('Dry run')
    expect(run.stdout).toContain('antigravity')
    expect(run.stdout).toContain('redline-mcp')
    expect(run.stdout).toContain('[mcp_servers.redline]')
    expect(run.stdout).toContain('--mcp-only')
    expect(run.stdout).not.toContain('DO-NOT-PRINT')
    expect((await stat(file(paths.codex))).mtimeMs).toBe(original.mtimeMs)
    expect(await readdir(home)).toEqual(['.codex'])
  })

  it('merges existing hosts without changing unrelated JSON bytes, TOML comments or the shared Gemini file', async () => {
    const original = '# keep me\r\n[mcp_servers.notes]\r\ncommand = "other" # important'
    await put(paths.codex, original)
    await put(paths.dsh, '{"dependencies":{"abc":"1.0.0"},"meta":90071992547409935,"dsh":{"profile":{"bundles":["abc"]}}}')
    await put(paths.agy, '{"mcpServers":{"other": { "command" : "my-server" }},"extra":true}')
    await put('.gemini/config/mcp_config.json', '')
    const first = await invoke('init', '--host', 'all', '--port', '4411')
    expect(first.stderr).toBe('')
    const toml = await get(paths.codex)
    expect(toml.startsWith(original + '\r\n')).toBe(true)
    const root = await realpath(home)
    const server = { command: process.execPath, args: [cli, '--mcp-only', '--root', root] }
    expect(parse(toml).mcp_servers).toEqual({ notes: { command: 'other' }, redline: server })
    expect(await get(paths.skill)).toContain('$redline')
    expect(await get(paths.agy)).toContain('"other": { "command" : "my-server" }')
    expect(JSON.parse(await get(paths.agy))).toMatchObject({ extra: true, mcpServers: { redline: server } })
    expect(await get('.gemini/config/mcp_config.json')).toBe('')
    expect(await get(paths.dsh)).toContain('90071992547409935')
    expect(JSON.parse(await get(paths.dsh))).toMatchObject({
      dependencies: { abc: '1.0.0', '@redline/dsh': 'link:./redline-bundle' },
      dsh: { profile: { bundles: ['abc', '@redline/dsh'] } },
    })
    const bundle = '.dsh/profiles/desktop/redline-bundle'
    expect(await readlink(file('.dsh/profiles/desktop/node_modules/@redline/dsh'))).toBe(file(bundle))
    expect(await get(bundle + '/client.js')).toContain('defaultPort = 4411')
    expect(await get(bundle + '/cordis.patch.yml')).toContain(JSON.stringify(root))
    const twice = await invoke('init', '--host', 'all', '--port', '4411')
    expect(twice.stdout).toContain('Already configured')
    expect(await get(paths.codex)).toBe(toml)
  })

  it.each([
    [paths.dsh, '{"dependencies":'],
    [paths.dsh, '{"dsh":{"profile":{"bundles":"a"}}}'],
    [paths.dsh, '{"dependencies":{},"dependencies":{}}'],
    [paths.agy, ''],
    [paths.agy, '{"mcpServers": []}'],
    [paths.agy, '{"mcpServers":{"redline":{"command":"custom"}}}'],
    [paths.codex, '[mcp_servers\ntoken="private"'],
    [paths.codex, '[mcp_servers.redline]\ncommand = "my-existing-server"'],
    [paths.skill, '# My skill'],
  ])('fails the whole plan on malformed or conflicting %s', async (name, content) => {
    await put(name, content)
    const before = await readdir(home, { recursive: true })
    await expect(invoke('init', '--host', 'all')).rejects.toMatchObject({ code: 1, stdout: '' })
    expect(await get(name)).toBe(content)
    expect(await readdir(home, { recursive: true })).toEqual(before)
  })

  it('chooses detected hosts by default and never follows an unexpected parent symlink', async () => {
    await expect(plan()).rejects.toThrow(/No host/)
    await put(paths.codex, '# ok')
    const { changes } = await plan()
    expect(changes.map(c => c.path)).toEqual([file(paths.codex), file(paths.skill)])
    await symlink(home, file('.agents'), 'dir')
    await expect(applyChanges(changes, true)).rejects.toThrow(/Unsafe parent/)
    await expect(plan()).rejects.toThrow(/Unsafe parent/)
    expect(await get(paths.codex)).toBe('# ok')
  })

  it('respects explicit profile and Codex home paths without touching the defaults', async () => {
    await put('my profile/package.json', '{"dsh":{"profile":{"bundles":["another"]}}}')
    await put('codex home/config.toml', 'model = "existing"\n')
    await put(paths.codex, '# default')
    await put(paths.dsh, '{}')
    const env = { DSH_PROFILE_DIR: file('my profile'), CODEX_HOME: file('codex home') }
    const options = { host: undefined, cli, adapters, root: home, port: 4399, dryRun: false }
    const { changes } = await planInit(options, home, env)
    await applyChanges(changes, true)
    expect(JSON.parse(await get('my profile/package.json')).dsh.profile.bundles).toEqual(['another', '@redline/dsh'])
    expect(parse(await get('codex home/config.toml')).model).toBe('existing')
    expect(await get(paths.codex)).toBe('# default')
    expect(await get(paths.dsh)).toBe('{}')
    expect((await planInit(options, home, env)).changes).toHaveLength(0)
  })

  it('prepares a loadable bundle without inventing a profile on a machine without DSH', async () => {
    const { changes } = await plan('dsh')
    await applyChanges(changes, true)
    expect(JSON.parse(await get('.dsh/profiles/desktop/redline-bundle/package.json')).dsh.bundle.patch).toBe('./cordis.patch.yml')
    await expect(get(paths.dsh)).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await plan('dsh')).changes).toHaveLength(0)
  })

  it('merges new tables, refuses inline or duplicate TOML and validates JSON before changing it', () => {
    expect(mergeCodex(null, 'c', launcher).after).toContain('[mcp_servers.redline]')
    expect(() => mergeCodex('mcp_servers = {other = {command="x"}}', 'c', launcher)).toThrow()
    expect(() => mergeCodex('[a]\nx=1\nx=1', 'c', launcher)).toThrow()
    expect(() => mergeMcp('{"a":2,}', 'm', launcher)).toThrow()
    expect(JSON.parse(mergeMcp('{}', 'm', launcher))).toEqual({ mcpServers: { redline: launcher } })
    const result = mergeDsh('{}', 'd', 'link:./redline-bundle')
    expect(JSON.parse(result).dsh.profile.bundles).toEqual(['@redline/dsh'])
  })
})
