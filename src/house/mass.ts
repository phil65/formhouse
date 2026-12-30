/** How heavy a thing is: as it says, else worked out from its parts, else as heavy as such things usually are. */
import { CATALOG, extentOfParts, objectSize, partSize, turnedPart } from './catalog.js'
import { DENSITY, materialOf, WALL } from './material.js'
import type { HouseObject, P3, Part } from './schema.js'
import { volumesOf } from './volumes.js'

export interface Mass {
  /** Kilograms. */
  kg: number
  /**
   * How that is known. stated: the thing or the file of its piece says it. parts: from the volume and the material of its
   * parts. guess: what is as large usually weighs so much, or parts of it are taken as hollow, or say no material.
   */
  by: 'stated' | 'parts' | 'guess'
  /** Its middle of gravity in its own frame, as its parts are: [right, back, up] in metres, with all doors shut. Where it isn't known, there is none. */
  center?: P3
}

/**
 * What the types of the catalog usually weigh in their usual size, in kilograms, empty but for the books of the shelf. Not there:
 * what grows or lies in the ground.
 */
const USUAL: Record<string, number> = {
  sofa: 75,
  armchair: 30,
  coffeetable: 20,
  table: 45,
  roundtable: 35,
  chair: 6,
  bed: 90,
  wardrobe: 130,
  dresser: 50,
  shelf: 150,
  desk: 40,
  tv: 45,
  rug: 10,
  floorlamp: 5,
  pendant: 2.5,
  plant: 12,
  picture: 3,
  mirror: 8,
  wallshelf: 7,
  kitchen: 200,
  counter: 110,
  stove: 50,
  fridge: 75,
  basin: 30,
  toilet: 30,
  bathtub: 45,
  shower: 60,
  washer: 70,
  fireplace: 400,
  tiledstove: 800,
  stairs: 150,
  cornerstairs: 180,
  windingstairs: 180,
  spiralstairs: 200,
  piano: 220,
  clock: 1,
  socket: 0.1,
  lightswitch: 0.1,
  lampoutlet: 0.05,
  fusebox: 6,
  cat: 4.5,
  dog: 28,
  fence: 40,
  gate: 15,
  bench: 25,
  gardentable: 60,
  parasol: 25,
  gardenshed: 250,
  greenhouse: 90,
  car: 1400,
  pickup: 2400,
  bicycle: 15,
  mailbox: 10,
  birdhouse: 6,
  streetlamp: 40,
  swing: 60,
  christmastree: 15,
  presents: 5,
  snowman: 150,
  sled: 5,
  wreath: 1,
  candles: 0.6,
  reindeer: 8,
}

/** As such things are, in proportion to the room it takes. */
function usual(type: string, size: P3): number | undefined {
  const kg = Object.hasOwn(USUAL, type) ? USUAL[type] : undefined
  return kg && size.reduce((all, one, i) => (all * one) / CATALOG[type]!.size[i]!, kg)
}

type Weighed = Omit<Mass, 'by'> & { by: 'parts' | 'guess'; isSaid: boolean }
/** So much of the volume may say no material: it is taken to be as the rest. */
const UNKNOWN = 0.2
/** So much of the mass may be guessed before all of it is a guess. */
const GUESSED = 0.1

/** Things together: how much in all, and where their middle is. */
class Heap {
  all = 0
  readonly #turning: P3 = [0, 0, 0]
  add(much: number, center: P3): void {
    this.all += much
    for (const k of [0, 1, 2] as const) this.#turning[k] += much * center[k]
  }
  get center(): P3 {
    return this.#turning.map((v) => (this.all ? v / this.all : 0)) as P3
  }
}

/**
 * From the parts, each of them whole: where two of them overlap, that counts twice. Nothing when too many of them say no
 * material.
 */
function weighed(parts: readonly Part[], stretch: P3): Weighed | undefined {
  /** Kilograms of all, and cubic metres of what says no material. */
  const [kg, unknown] = [new Heap(), new Heap()]
  let [guessed, made, known, isSaid] = [0, 0, 0, false]
  for (const part of parts) {
    const shapes = volumesOf(part, stretch)
    if (part.mass !== undefined) {
      const own = new Heap()
      for (const { volume, center } of shapes) own.add(volume, center)
      kg.add(part.mass, own.all ? own.center : (turnedPart(part, [0, 0, 0]).map((v, k) => v * stretch[k]!) as P3))
      isSaid = true
      continue
    }
    for (const { part: one, volume, area, center } of shapes) {
      if (one.shape === 'piece') {
        const own = usual(one.piece ?? '', partSize(one))
        if (own === undefined) return undefined
        const now = own * stretch[0] * stretch[1] * stretch[2]
        kg.add(now, center)
        guessed += now
        continue
      }
      const material = materialOf(one)
      if (!material) {
        unknown.add(volume, center)
        continue
      }
      const solid = Math.min(volume, area * (WALL[material] ?? Infinity))
      const own = solid * DENSITY[material]
      kg.add(own, center)
      made += own
      known += volume
      if (solid < volume * 0.999) guessed += own
    }
  }
  if (unknown.all > UNKNOWN * (known + unknown.all)) return undefined
  if (unknown.all) {
    const rest = (made * unknown.all) / known
    kg.add(rest, unknown.center)
    guessed += rest
  }
  if (!kg.all) return undefined
  return { kg: kg.all, by: guessed > GUESSED * kg.all ? 'guess' : 'parts', center: kg.center, isSaid }
}

/** The parts of a piece whose mass is stated, each with its share of that: so it stays theirs among the parts of another piece. */
export function sharing(parts: Part[], mass: number): Part[] {
  const volumes = parts.map((part) => volumesOf(part).reduce((sum, { volume }) => sum + volume, 0))
  const all = volumes.reduce((sum, one) => sum + one, 0)
  return parts.map((part, i) => ({
    ...part,
    mass: Math.round((all ? (mass * volumes[i]!) / all : mass / parts.length) * 1e6) / 1e6,
  }))
}

/** The last ones worked out, by the list of parts as `extentOfParts` has it: whoever lifts a thing asks for it again and again. */
const known = new WeakMap<Part[], Map<string, Weighed | undefined>>()
/** Sizes of one list: things of one file share it, and one that is being stretched has another size every time. */
const MOST_SIZES = 8
function weightOf(parts: Part[], size: P3 | undefined): Weighed | undefined {
  const own = extentOfParts(parts).size
  const stretch = own.map((v, i) => (size?.[i] ?? v) / v) as P3
  const all = known.get(parts) ?? new Map<string, Weighed | undefined>()
  known.set(parts, all)
  const key = stretch.join(' ')
  if (!all.has(key)) {
    const found = weighed(parts, stretch)
    if (all.size === MOST_SIZES) all.delete(all.keys().next().value!)
    all.set(key, found)
  }
  return all.get(key)
}

/** To ten grams, and what is lighter than a kilogram to two digits. */
export const kilos = (kg: number): number => (Math.abs(kg) < 1 ? Number(kg.toPrecision(2)) : Math.round(kg * 100) / 100)

type Weighable = Pick<HouseObject, 'type' | 'as' | 'from' | 'size' | 'parts' | 'mass'>

/** The same as `massOf` to the last digit, for sums. */
export function exactMassOf({ type, as = type, from, parts, mass, size }: Weighable): Mass | undefined {
  const own = type === 'custom' && parts?.length ? weightOf(parts, size) : undefined
  const center = own?.center && { center: own.center }
  if (mass !== undefined) return { kg: mass, by: 'stated', ...center }
  if (own?.by === 'parts') return { kg: own.kg, by: 'parts', ...center }
  // How large it is isn't known before its file has run.
  if (from !== undefined && !parts) return undefined
  // What such things usually weigh knows nothing of a part that says its own mass.
  const guess = own?.isSaid ? own.kg : (usual(as, objectSize({ type, from, parts, size })) ?? own?.kg)
  return guess === undefined ? undefined : { kg: guess, by: 'guess', ...center }
}

/**
 * How heavy a thing is, with nothing on it. What it says itself comes first (`mass`), then its parts when they say what they are
 * made of, then what things of its type usually weigh, then its parts with a guess in it. Undefined where nothing of that is
 * known: for what grows, for a piece whose file wasn't read (`fillProps`), and for parts of bare colors.
 */
export function massOf(object: Weighable): Mass | undefined {
  const found = exactMassOf(object)
  if (!found) return undefined
  const { kg, by, center } = found
  return {
    kg: by === 'stated' ? kg : kilos(kg),
    by,
    ...(center && { center: center.map((v) => Math.round(v * 1000) / 1000 + 0) as P3 }),
  }
}
