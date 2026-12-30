/** How heavy a thing is: as it says, else worked out from its parts, else as heavy as such things usually are. */
import { CATALOG, extentOfParts, objectSize, partSize } from './catalog.js'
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

type Weighed = Omit<Mass, 'by'> & { by: 'parts' | 'guess' }
/** So much of the volume may say no material: it is taken to be as the rest. */
const UNKNOWN = 0.2
/** So much of the mass may be guessed before all of it is a guess. */
const GUESSED = 0.1

/** From the parts, each of them whole: where two of them overlap, that counts twice. Nothing when too many say no material. */
function weighed(parts: readonly Part[], stretch: P3): Weighed | undefined {
  const [sx, sy, sz] = stretch
  const all = sx * sy * sz
  // At least as much as its skin grows.
  const skin = all / Math.min(sx, sy, sz)
  let [kg, guessed, known, unknown] = [0, 0, 0, 0]
  const turning: P3 = [0, 0, 0]
  for (const part of parts) {
    for (const one of volumesOf(part)) {
      const add = (own: number, isGuess: boolean) => {
        kg += own
        if (isGuess) guessed += own
        for (const k of [0, 1, 2] as const) turning[k] += own * one.center[k]
      }
      if (one.part.shape === 'piece') {
        const own = usual(one.part.piece ?? '', partSize(one.part).map((v, k) => v * stretch[k]!) as P3) // prettier-ignore
        if (own === undefined) return undefined
        add(own, true)
        continue
      }
      const volume = one.volume * all
      const made = materialOf(one.part)
      if (!made) {
        unknown += volume
        continue
      }
      known += volume
      const solid = Math.min(volume, one.area * skin * (WALL[made] ?? Infinity))
      add(solid * DENSITY[made], solid < volume * 0.999)
    }
  }
  if (!kg || unknown > UNKNOWN * (known + unknown)) return undefined
  const rest = known ? (kg * unknown) / known : 0
  return {
    kg: kg + rest,
    by: guessed + rest > GUESSED * (kg + rest) ? 'guess' : 'parts',
    center: turning.map((v, k) => (v / kg) * stretch[k]!) as P3,
  }
}

/** The last ones worked out, by the list of parts as `extentOfParts` has it: whoever lifts a thing asks for it again and again. */
const known = new WeakMap<Part[], Map<string, Weighed | undefined>>()
function weightOf(parts: Part[], size: P3 | undefined): Weighed | undefined {
  const own = extentOfParts(parts).size
  const stretch = own.map((v, i) => (size?.[i] ?? v) / v) as P3
  const all = known.get(parts) ?? new Map<string, Weighed | undefined>()
  known.set(parts, all)
  const key = stretch.join(' ')
  if (!all.has(key)) all.set(key, weighed(parts, stretch))
  return all.get(key)
}

const rounded = (n: number, to: number) => Math.round(n * to) / to + 0

/**
 * How heavy a thing is, with nothing on it. What it says itself comes first (`mass`), then its parts when they say what they are
 * made of, then what things of its type usually weigh, then its parts with a guess in it. Undefined where nothing of that is
 * known: for what grows, for a piece whose file wasn't read (`fillProps`), and for parts of bare colors.
 */
export function massOf(
  object: Pick<HouseObject, 'type' | 'as' | 'from' | 'size' | 'parts' | 'mass'>,
): Mass | undefined {
  const { type, as = type, from, parts, mass, size } = object
  const own = type === 'custom' && parts?.length ? weightOf(parts, size) : undefined
  const center = own?.center && { center: own.center.map((v) => rounded(v, 1000)) as P3 }
  if (mass !== undefined) return { kg: mass, by: 'stated', ...center }
  if (own?.by === 'parts') return { kg: rounded(own.kg, 100), by: 'parts', ...center }
  // How large it is isn't known before its file has run.
  const guess = from !== undefined && !parts ? undefined : (usual(as, objectSize(object)) ?? own?.kg)
  return guess === undefined ? undefined : { kg: rounded(guess, 100), by: 'guess', ...center }
}
