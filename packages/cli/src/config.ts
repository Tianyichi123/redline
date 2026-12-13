import { isDeepStrictEqual } from 'node:util'
import { applyEdits, modify, visit, type JSONPath } from 'jsonc-parser'
import { parse, stringify } from 'smol-toml'

type Table = Record<string, unknown>
export type Launcher = { command: string, args: string[] }
export function table(value: unknown, location: string): Table {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Date) {
    throw new Error('Expected a table in ' + location)
  }
  return value as Table
}

export function jsonObject(source: string, path: string) {
  // JSON.parse enforces strict JSON syntax. Also reject duplicate keys before
  // editing by position, even when two different escapes decode to the same key.
  let data: unknown
  try { data = JSON.parse(source) }
  catch { throw new Error('Invalid JSON in ' + path) }
  const keys: Set<string>[] = []
  visit(source, {
    onObjectBegin: () => { keys.push(new Set()) },
    onObjectProperty: key => {
      const seen = keys.at(-1)!
      if (seen.has(key)) throw new Error('Duplicate JSON key in ' + path)
      seen.add(key)
    },
    onObjectEnd: () => { keys.pop() },
  })
  return table(data, path)
}

function add(source: string, path: JSONPath, value: unknown) {
  // Insert only the missing node. Existing values (including large integers),
  // indentation and escaping are never round-tripped through JSON.stringify.
  return applyEdits(source, modify(source, path, value, {}))
}

function conflict(path: string): never {
  throw new Error('Existing Redline configuration differs in ' + path + '. Review it before retrying.')
}

export function mergeMcp(source: string | null, path: string, launcher: Launcher) {
  const config = jsonObject(source ?? '{}', path)
  const servers = config.mcpServers === undefined ? {} : table(config.mcpServers, path)
  if (servers.redline !== undefined && !isDeepStrictEqual(servers.redline, launcher)) conflict(path)
  const after = source === null ? JSON.stringify({ mcpServers: { redline: launcher } }, null, 2) + '\n'
    : servers.redline === undefined ? add(source, ['mcpServers', 'redline'], launcher) : source
  jsonObject(after, path)
  return after
}

export function mergeDsh(source: string, path: string, dependency: string) {
  const name = '@redline/dsh'
  const config = jsonObject(source, path)
  const dependencies = config.dependencies === undefined ? {} : table(config.dependencies, path)
  const dsh = config.dsh === undefined ? {} : table(config.dsh, path)
  const profile = dsh.profile === undefined ? {} : table(dsh.profile, path)
  const bundles = profile.bundles === undefined ? [] : profile.bundles
  if (!Array.isArray(bundles) || bundles.some(item => typeof item !== 'string')) {
    throw new Error('Invalid dsh.profile.bundles in ' + path)
  }
  if (dependencies[name] !== undefined && dependencies[name] !== dependency) conflict(path)
  if (dependencies[name] === undefined && bundles.includes(name)) conflict(path)
  let after = dependencies[name] === undefined ? add(source, ['dependencies', name], dependency) : source
  if (!bundles.includes(name)) {
    const fields = ['dsh', 'profile', 'bundles']
    after = profile.bundles === undefined ? add(after, fields, [name]) : add(after, [...fields, -1], name)
  }
  jsonObject(after, path)
  return after
}

export function mergeCodex(source: string | null, path: string, launcher: Launcher) {
  const read = (text: string) => {
    try { return parse(text, { integersAsBigInt: 'asNeeded' }) }
    catch { throw new Error('Invalid TOML in ' + path) }
  }
  const text = source ?? ''
  const config = read(text)
  const servers = config.mcp_servers === undefined ? {} : table(config.mcp_servers, path)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const snippet = stringify({ mcp_servers: { redline: launcher } }).trim().replaceAll('\n', eol) + eol
  if (servers.redline !== undefined) {
    const existing = table(servers.redline, path)
    if (existing.command !== launcher.command || !isDeepStrictEqual(existing.args, launcher.args)) conflict(path)
    return { after: text, snippet }
  }
  const after = text + (text.length ? (text.endsWith('\n') ? eol : eol + eol) : '') + snippet
  // Appending to an inline TOML table, for example, is forbidden. Reparse
  // before staging a single file and preserve the original bytes on failure.
  const added = table(table(read(after).mcp_servers, path).redline, path)
  if (added.command !== launcher.command || !isDeepStrictEqual(added.args, launcher.args)) conflict(path)
  return { after, snippet }
}
