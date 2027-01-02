/**
 * The person's own patterns, usable in every house, and the pattern bench of the workshop: a house
 * with nothing in it but the pattern as its one material, so it has undo and keeps itself like the furniture bench.
 */
import { slug } from './edit.js'
import { type Keep, forgiving, freeName, readObject } from './keep.js'
import { isPattern, patternProblem } from './pattern.js'
import type { House, PhotoMaterial } from './schema.js'
import { isRecord, SHAPES } from './shapes.js'

export interface MyPattern {
  id: string
  name: string
  material: PhotoMaterial
}

export interface MyPatternsOptions {
  /** Before the id of every key. */
  prefix?: string
  /** How the ids begin: "my" makes "my-dots". Never without: so none has the name of a material. */
  ids?: string
  /** A pattern without a name gets this one. */
  unnamed?: string
}

const valid = (material: unknown): material is PhotoMaterial => {
  if (!isRecord(material)) return false
  for (const key of Object.keys(material)) if (!Object.hasOwn(SHAPES.material, key)) return false
  for (const [key, rule] of Object.entries(SHAPES.material)) {
    const val = material[key]
    if (val === undefined) {
      if ('optional' in rule) continue
      return false
    }
    const check = 'optional' in rule ? rule.optional : rule
    if (check(val) !== undefined) return false
  }
  const image = material.image as string
  if (!isPattern(image) || patternProblem(image)) return false
  const relief = material.relief as PhotoMaterial['relief']
  if (relief && (!isPattern(relief.image) || patternProblem(relief.image))) return false
  return true
}

export class MyPatterns {
  #storage: Keep
  #prefix: string
  #ids: string
  #unnamed: string
  #listeners = new Set<() => void>()

  constructor(
    storage: Keep,
    { prefix = 'formhouse:pattern:', ids = 'my', unnamed = 'Pattern' }: MyPatternsOptions = {},
  ) {
    this.#storage = forgiving(storage)
    this.#prefix = prefix
    this.#ids = ids
    this.#unnamed = unnamed
  }

  /** By name; what can't be read is left out. */
  list(): MyPattern[] {
    return this.#storage
      .keys()
      .filter((key) => key.startsWith(this.#prefix))
      .flatMap((key) => {
        const saved = readObject(this.#storage.getItem(key))
        const id = key.slice(this.#prefix.length)
        if (!saved || saved.id !== id || typeof saved.name !== 'string' || !valid(saved.material)) return []
        return [{ id, name: saved.name, material: saved.material }]
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** By id or name. */
  find(ref: string): MyPattern | undefined {
    const wanted = ref.trim().toLowerCase()
    const list = this.list()
    return list.find((p) => p.id === ref) ?? list.find((p) => p.name.toLowerCase() === wanted)
  }

  /** Keeps a pattern under a name; `replace`: instead of the one with this name, else it gets a number. */
  add(material: PhotoMaterial, name: string, { replace = false } = {}): MyPattern {
    const list = this.list()
    const old = replace ? list.find((p) => p.name.toLowerCase() === name.trim().toLowerCase()) : undefined
    const free =
      old?.name ??
      freeName(
        name.trim() || this.#unnamed,
        list.map((p) => p.name),
      )
    const pattern = { id: old?.id ?? this.#freeId(free), name: free, material: structuredClone(material) }
    this.put(pattern)
    return pattern
  }

  put(pattern: MyPattern): void {
    this.#storage.setItem(this.#prefix + pattern.id, JSON.stringify({ version: 1, ...pattern }))
    this.#tell()
  }

  remove(id: string): void {
    this.#storage.removeItem(this.#prefix + id)
    this.#tell()
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  /** As a name for a surface: letters, digits and "-", never one of the built-in materials. */
  #freeId(name: string): string {
    const base = `${this.#ids}-${slug(name) || slug(this.#unnamed)}`
    let id = base
    for (let i = 2; this.#storage.getItem(this.#prefix + id) !== null; i++) id = `${base}-${i}`
    return id
  }

  #tell() {
    for (const listener of this.#listeners) listener()
  }
}

/** The name of the pattern on the bench. */
const ON_BENCH = 'pattern'

/** The pattern bench: a house without floors' contents whose one material is the pattern. */
export function patternBench(material?: PhotoMaterial): House {
  return {
    version: 1,
    name: 'pattern',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-1, -1, 1, 1], zones: [] },
    materials: material ? { [ON_BENCH]: structuredClone(material) } : {},
    floors: [{ id: 'bench', name: 'bench', height: 3, walls: [], rooms: [] }],
    roofs: [],
    objects: [],
  }
}

/** The pattern on the bench, whatever it is called there: it is the only one. */
export const onPatternBench = (house: House): PhotoMaterial | undefined =>
  Object.values(house.materials).find((one): one is PhotoMaterial => one.image !== undefined)

/** The bench with another version of its pattern. */
export const withPattern = (house: House, material: PhotoMaterial | undefined): House => ({
  ...house,
  materials: material ? { [ON_BENCH]: material } : {},
})
