import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import {
  FreezeZoneIdSchema, FreezeZoneSchema, ShieldStoreSchema,
  type FreezeZone, type ShieldStore as ShieldStoreData,
} from '@redline/protocol'
import { excludeLocalData } from '../annotations/git.js'
import { exclusive } from '../annotations/lock.js'
import { directory, inspect, protectedNames, readRegular, replaceFile } from '../timemachine/files.js'

const blocked = new Set(protectedNames.map((name) => name.toLowerCase()))

export class UnknownFreezeZone extends Error {
  constructor() { super('Unknown freeze zone') }
}

/** Normalize candidate source paths to safe workspace-relative POSIX paths. */
export function normalizeLockedFiles(root: string, files: readonly string[]): string[] {
  const base = resolve(root)
  const clean = new Set<string>()
  for (const raw of files) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const abs = isAbsolute(trimmed) ? resolve(trimmed) : resolve(base, trimmed)
    const rel = relative(base, abs)
    if (!rel || rel === '.' || rel.startsWith('..') || isAbsolute(rel)) continue
    const posix = rel.split(sep).join('/')
    const parts = posix.split('/')
    if (parts.some((part) => !part || part === '.' || part === '..' || blocked.has(part.toLowerCase()))) continue
    clean.add(posix)
  }
  return [...clean].sort()
}

export class ShieldStore {
  readonly root: string
  private readonly base: string
  private readonly file: string
  private readonly lock: string

  constructor(root: string) {
    this.root = resolve(root)
    this.base = join(this.root, '.redline')
    this.file = join(this.base, 'shields.json')
    this.lock = join(this.base, 'shields.lock')
  }

  async read(): Promise<ShieldStoreData> {
    const dir = await inspect(this.base)
    const empty: ShieldStoreData = { version: 1, zones: [] }
    if (!dir) return empty
    if (!dir.isDirectory()) throw new Error('Unsafe Redline directory')
    if (!await inspect(this.file)) return empty
    return ShieldStoreSchema.parse(JSON.parse((await readRegular(this.file)).toString()))
  }

  private async transaction<T>(work: (store: ShieldStoreData) => Promise<T>): Promise<T> {
    await excludeLocalData(this.root)
    await directory(this.base)
    return exclusive(this.lock, async () => work(await this.read()), 30_000)
  }

  private async persist(store: ShieldStoreData) {
    await replaceFile(this.file, JSON.stringify(ShieldStoreSchema.parse(store), null, 2) + '\n')
  }

  async list(): Promise<FreezeZone[]> {
    return (await this.read()).zones
  }

  async get(id: string): Promise<FreezeZone> {
    const valid = FreezeZoneIdSchema.parse(id)
    const found = (await this.read()).zones.find((zone) => zone.id === valid)
    if (!found) throw new UnknownFreezeZone()
    return found
  }

  async add(zone: FreezeZone): Promise<FreezeZone> {
    const valid = FreezeZoneSchema.parse(zone)
    return this.transaction(async (store) => {
      store.zones.push(valid)
      await this.persist(store)
      return valid
    })
  }

  async remove(id: string): Promise<FreezeZone> {
    const valid = FreezeZoneIdSchema.parse(id)
    return this.transaction(async (store) => {
      const index = store.zones.findIndex((zone) => zone.id === valid)
      if (index < 0) throw new UnknownFreezeZone()
      const [removed] = store.zones.splice(index, 1)
      await this.persist(store)
      return removed!
    })
  }

  async update(id: string, patch: Partial<Pick<FreezeZone, 'baselineSnapshotId' | 'baselineLayoutBox' | 'baselineRegionHash' | 'boundingBox'>>): Promise<FreezeZone> {
    const valid = FreezeZoneIdSchema.parse(id)
    return this.transaction(async (store) => {
      const index = store.zones.findIndex((zone) => zone.id === valid)
      if (index < 0) throw new UnknownFreezeZone()
      const updated = FreezeZoneSchema.parse({ ...store.zones[index]!, ...patch })
      store.zones[index] = updated
      await this.persist(store)
      return updated
    })
  }
}
