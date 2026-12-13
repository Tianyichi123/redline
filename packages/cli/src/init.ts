import { readFile, readlink } from 'node:fs/promises'
import { stripVTControlCharacters } from 'node:util'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { jsonObject, mergeCodex, mergeDsh, mergeMcp, table } from './config.js'
import { applyChanges, inspect, readConfig, type Change } from './transaction.js'

type InitOptions = {
  host: string | undefined, dryRun: boolean, root: string, port: number, cli: string, adapters: string,
  plugin?: boolean, replace?: boolean,
}

export const hosts = ['dsh', 'antigravity', 'codex'] as const
export type Host = typeof hosts[number]
const pretty = (value: unknown) => JSON.stringify(value, null, 2)
const exists = async (path: string) => !!(await inspect(path))
async function profileFor(base: string, env: NodeJS.ProcessEnv) {
  if (env.DSH_PROFILE_DIR) return resolve(env.DSH_PROFILE_DIR)
  if (env.DSH_PROFILE) {
    if (!/^[\w-]+$/.test(env.DSH_PROFILE)) throw new Error('Invalid DSH_PROFILE')
    return join(base, 'profiles', env.DSH_PROFILE)
  }
  for (const name of ['desktop', 'web', 'headless']) {
    const path = join(base, 'profiles', name)
    if (await exists(join(path, 'package.json'))) return path
  }
  return join(base, 'profiles', 'desktop')
}

/** No file is created (including directories and locks) during planning. */
export async function planInit(options: InitOptions, home = homedir(), env = process.env) {
  const { root, cli, adapters, host, port } = options
  if (host !== undefined && host !== 'all' && !hosts.some(name => name === host)) {
    throw new Error('Expected --host dsh, antigravity, codex or all')
  }
  const changes: Change[] = []
  const preview: string[] = []
  const integrations: { name: Host, detected: boolean, manual: boolean, bundle?: string }[] = []
  const launcher = { command: process.execPath, args: [cli, options.plugin ? '--plugin' : '--mcp-only', '--root', root] }
  const template = (path: string) => readFile(join(adapters, path), 'utf8')
  const stage = (path: string, before: string | null, after: string) => {
    if (before === after) return
    changes.push({ path, before, after })
    preview.push('  ' + (before === null ? '+ ' : '~ ') + path)
  }
  async function install(path: string, content: string) {
    const before = await readConfig(path)
    if (path.endsWith('.json')) {
      if (before !== null) jsonObject(before, path)
      jsonObject(content, path)
    }
    if (before !== null && before !== content && !options.replace) throw new Error('Refusing to overwrite ' + path)
    stage(path, before, content)
  }

  const dsh = resolve(env.DSH_HOME || join(home, '.dsh'))
  const agy = join(home, '.gemini', 'config')
  const codex = resolve(env.CODEX_HOME || join(home, '.codex'))
  const paths = { dsh: env.DSH_PROFILE_DIR || dsh, antigravity: agy, codex }
  for (const platform of hosts) {
    if (host && host !== 'all' && host !== platform) continue
    const path = paths[platform]
    const detected = await exists(path)
    if (!host && !detected) continue
    const integration: (typeof integrations)[number] = { name: platform, detected, manual: false }
    integrations.push(integration)
    preview.push('', '  ' + platform + (detected ? ' · detected' : ' · new') + '    ' + path)
    if (platform === 'codex') {
      const file = join(codex, 'config.toml')
      const before = await readConfig(file)
      const { after, snippet } = mergeCodex(before, file, launcher, options.replace)
      stage(file, before, after)
      await install(join(home, '.agents/skills/redline/SKILL.md'), await template('codex/SKILL.md'))
      preview.push(snippet.trimEnd())
    } else if (platform === 'antigravity') {
      const plugin = join(agy, 'plugins/redline')
      const metadata = jsonObject(await template('antigravity/plugin.json'), 'plugin.json')
      Object.assign(table(table(metadata.extensions, 'plugin.json').redline, 'plugin.json'), launcher)
      await install(join(plugin, 'plugin.json'), pretty(metadata) + '\n')
      for (const file of ['skills/redline/SKILL.md', 'rules/redline-workflow.md', 'mcp-app/index.html', 'icon.svg']) {
        await install(join(plugin, file), await template('antigravity/' + file))
      }
      const file = join(plugin, 'mcp_config.json')
      const before = await readConfig(file)
      stage(file, before, mergeMcp(before, file, launcher, options.replace))
      preview.push(pretty({ mcpServers: { redline: launcher } }))
    } else {
      const profile = await profileFor(dsh, env)
      const file = join(profile, 'package.json')
      const before = await readConfig(file)
      const bundle = join(profile, 'redline-bundle')
      const patch = (await template('dsh/cordis.patch.yml'))
        .replace('config: {}', () => 'config: ' + JSON.stringify({ root, bridge: join(dirname(cli), 'bridge.js') }))
        .replace('command: redline', () => 'command: ' + JSON.stringify(launcher.command))
        .replace('args: ["--mcp-only"]', () => 'args: ' + JSON.stringify(launcher.args))
      for (const entry of ['package.json', 'index.js', 'client.js', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md']) {
        const text = await template('dsh/' + entry)
        await install(join(bundle, entry), entry === 'client.js' ?
          text.replace('const defaultPort = 4399', 'const defaultPort = ' + port) : text)
      }
      await install(join(bundle, 'cordis.patch.yml'), patch)
      preview.push('  DSH preview    http://127.0.0.1:' + port, patch.trimEnd())
      if (before === null) {
        integration.manual = true
        integration.bundle = bundle
        preview.push('  No initialized DSH profile. Load the bundle via Plugins → Add plugin at ' + bundle)
        continue
      }
      const dependency = 'link:./' + relative(profile, bundle)
      const after = mergeDsh(before, file, dependency, options.replace)
      const link = join(profile, 'node_modules', '@redline', 'dsh')
      const installed = await inspect(link)
      if (!installed) {
        changes.push({ path: link, before: null, after: bundle, directoryLink: true })
        preview.push('  + ' + link + ' → ' + bundle)
      } else if (!installed.isSymbolicLink() || resolve(dirname(link), await readlink(link)) !== bundle) {
        throw new Error('Conflicting DSH installation at ' + link)
      }
      stage(file, before, after)
      preview.push(pretty({ dependencies: { '@redline/dsh': dependency }, dsh: { profile: { bundles: ['@redline/dsh'] } } }))
    }
  }
  if (!preview.length) throw new Error('No host found. Choose --host dsh, antigravity, codex or all.')
  return { changes, preview, integrations }
}

// Auto setup may omit an incompatible host, but it never partially applies
// that host's files. Explicit writes to one host or all three remain atomic.
export async function planAvailable(options: InitOptions) {
  const plans: Awaited<ReturnType<typeof planInit>>[] = []
  const skipped: string[] = []
  for (const host of hosts) {
    try {
      const plan = await planInit({ ...options, host })
      if (options.host === 'all' || plan.integrations[0]?.detected) plans.push(plan)
    } catch (error) {
      const reason = error instanceof Error ? stripVTControlCharacters(error.message) : '请检查配置'
      skipped.push('  跳过 ' + host + '，保留已有配置 · ' + reason)
    }
  }
  if (!plans.length) throw new Error(skipped.join('\n') || '未发现宿主。请打开目标编辑器一次，或用 --host 选择宿主。')
  return {
    changes: plans.flatMap(plan => plan.changes),
    preview: plans.flatMap(plan => plan.preview),
    integrations: plans.flatMap(plan => plan.integrations),
    skipped,
  }
}

export async function initialize(options: InitOptions) {
  const { changes, preview, skipped } = options.dryRun && options.host === 'all'
    ? await planAvailable(options) : { ...await planInit(options), skipped: [] as string[] }
  if (!options.dryRun) await applyChanges(changes, true)
  process.stdout.write([
    '', '  ╱ Redline    ' + (options.dryRun ? 'Dry run · no files written' : 'Local integrations'),
    ...preview, ...skipped, '', changes.length ? '  ' + changes.length + ' additions or updates' : '  Already configured',
    skipped.length ? '  Conflicts must be resolved before applying --host all. Select a single host to install separately.'
      : options.dryRun ? '  Run again without --dry-run to apply.' : '  Reload the selected hosts to pick up changes.', '',
  ].join('\n') + '\n')
}
