/**
 * Suites of furniture: named arrangements between a single piece and a whole room. Each says how much floor it needs
 * (with space to sit down and walk past), what to leave out when there is less room, and the things that make it up.
 */
import { closest } from '../house/find.js'
import { checkPlace, type Place, PlaceError, type Places } from '../house/place.js'
import { readStands } from '../house/rests.js'
import type { P2 } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { chance, type Dice } from '../sandbox/dice.js'
import {
  optionFaults,
  type Options,
  type OptionsOf,
  type OptionsSchema,
  type OptionValues,
  schemaOf,
  valuesOf,
} from '../sandbox/options.js'
import type { Thing } from './room.js'

const cm = (n: number) => Math.round(n * 100) / 100 + 0
/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

/** What can be left out when there is less floor, and the size needed once these (and earlier ones) are gone. */
export interface SuiteStep {
  drop: string[]
  /** [width, depth] in metres. */
  size: P2
}

/** One suite in a list of all suites, with its sizes at default options. */
export interface SuiteSummary {
  name: SuiteName
  about: string
  /** Full floor [width, depth] in metres, with space to sit down and walk past. */
  size: P2
  /** Core floor [width, depth] in metres, when everything in `spare` is left out. */
  minSize: P2
}

/** Everything a suite says about itself for a set of options. */
export interface SuiteInfo extends SuiteSummary {
  options: OptionsSchema
  /** What to leave out when there is less room, first to go first. */
  spare: SuiteStep[]
}

/** What a room program or `suiteThings` hands to a suite. */
export interface SuiteWish {
  /** Where the main piece goes, in words; a list tries each in order. */
  place: Places
  options?: OptionValues
  seed?: number | string
  /** Put before every id, such as "lounge" -> "lounge-sofa". Empty string for bare names. */
  prefix?: string
}

interface FloorSpec {
  size: P2
  minSize: P2
  spare: SuiteStep[]
}

interface SuiteDef<Own extends Options = Options> {
  about: string
  options: Own
  floor(set: OptionsOf<Own>): FloorSpec
  /** Things in placement order: core first, then spareable items from most important to most spareable. */
  build(places: readonly Place[], dice: Dice, set: OptionsOf<Own>): Thing[]
}

interface AnySuite {
  about: string
  options: Options
  floor(set: OptionValues): FloorSpec
  build(places: readonly Place[], dice: Dice, set: OptionValues): Thing[]
}

const defineSuite = <Own extends Options>(def: SuiteDef<Own>): AnySuite => ({
  about: def.about,
  options: def.options,
  floor: (set) => def.floor(set as OptionsOf<Own>),
  build: (places, dice, set) => def.build(places, dice, set as OptionsOf<Own>),
})

const diceOf = (roll: (name: string) => number): Dice => ({
  between: (name, from, to) => from + (to - from) * roll(name),
  whole: (name, from, to) => from + Math.floor(roll(name) * (to - from + 1)),
  pick: (name, list) => list[Math.floor(roll(name) * list.length)]!,
  chance: (name, share) => roll(name) < share,
})

/** Adds default clearance fallbacks on anchor places that do not specify `clear`. */
const withClear = (places: readonly Place[], clears: readonly number[]): Place[] =>
  places.flatMap((one) => (one.clear === undefined ? clears.map((clear) => ({ ...one, clear })) : [one]))

// ---------------------------------------------------------------- seating (from rooms/living.room.ts)

const SEATING_OPTIONS = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 7,
    default: 4,
    description: 'Sofa and armchairs around the low table',
  },
  shape: {
    type: 'string',
    enum: ['oblong', 'round'],
    default: 'oblong',
    description: 'Of the low table',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight everything stands',
  },
} as const

/** Width of the sofa for a total seat count: remainder become armchairs around the low table. */
const sofaWidthFor = (seats: number): number => {
  if (seats <= 2) return 1.4
  if (seats === 3) return 2
  if (seats === 4) return 2.1
  if (seats === 5) return 2.2
  return 2.6
}

const seating: SuiteDef<typeof SEATING_OPTIONS> = {
  about: 'A sofa with a low table, armchairs, a rug and lamps',
  options: SEATING_OPTIONS,
  floor(set) {
    const sofaW = sofaWidthFor(set.seats)
    const isRound = set.shape === 'round'
    const tableW = step(isRound ? 0.8 : sofaW * 0.55, 0.05, 0.6, 1.3)
    const tableD = isRound ? tableW : Math.min(0.62, cm(tableW * 0.56))
    const chairs = Math.max(0, set.seats - Math.floor(sofaW / 0.65))
    const rugW = step(sofaW + 0.4, 0.1, 1.2, 3.4)
    const rugD = chairs >= 3 ? 2.3 : 2

    const core: P2 = [cm(sofaW + 0.2), cm(0.95 + 0.34 + tableD + 0.45)]
    const oneChair: P2 = [
      cm(Math.max(sofaW + 0.5, tableW / 2 + 0.42 + 0.85 + Math.max(sofaW / 2, tableW / 2) + 0.25)),
      cm(0.95 + 0.42 + tableD + 0.6),
    ]
    const twoChairs: P2 = [cm(Math.max(sofaW + 0.9, tableW + 2 * (0.42 + 0.85) + 0.2)), oneChair[1]]
    const threeChairs: P2 = [twoChairs[0], cm(0.95 + 0.42 + tableD + 0.5 + 0.85 + 0.5)]

    const forChairs = (n: number): P2 => (n >= 3 ? threeChairs : n === 2 ? twoChairs : n === 1 ? oneChair : core)
    const base = forChairs(chairs)
    const withRug: P2 = [
      cm(Math.max(base[0], rugW + 0.2)),
      cm(Math.max(base[1], 0.95 + 0.42 + tableD / 2 + rugD / 2 + 0.1)),
    ]
    const withLamp: P2 = [cm(Math.max(withRug[0], sofaW + 0.1 + 0.42 + 0.15)), withRug[1]]
    const full: P2 = [cm(Math.max(withLamp[0], sofaW + 0.1 + 0.42 + 0.06 + 0.4 + 0.15)), withLamp[1]]

    const spare: SuiteStep[] = [
      { drop: ['sidetable', 'tablelamp'], size: withLamp },
      { drop: ['floorlamp'], size: withRug },
      { drop: ['rug'], size: base },
    ]
    for (let i = chairs; i >= 1; i--) spare.push({ drop: [`chair-${i}`], size: forChairs(i - 1) })
    return { size: full, minSize: core, spare }
  },
  build(places, dice, set) {
    const sofaW = sofaWidthFor(set.seats)
    const isRound = set.shape === 'round'
    const tableW = step(isRound ? 0.8 : sofaW * 0.55, 0.05, 0.6, 1.3)
    const chairs = Math.max(0, set.seats - Math.floor(sofaW / 0.65))
    const rugW = step(sofaW + 0.4, 0.1, 1.2, 3.4)
    const rugD = chairs >= 3 ? 2.3 : 2
    const turn = (name: string, most: number) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
    const first = dice.pick('first', ['left', 'right'] as const)
    const second = first === 'left' ? 'right' : 'left'
    const spots = {
      left: { next_to: 'coffeetable', side: 'left', distance: 0.42, facing: 'coffeetable' },
      right: { next_to: 'coffeetable', side: 'right', distance: 0.42, facing: 'coffeetable' },
      across: { next_to: 'coffeetable', side: 'front', distance: 0.5, facing: 'coffeetable' },
    } as const
    const order = [first, second, 'across'] as const
    const list: Thing[] = [
      {
        id: 'sofa',
        from: 'sofa',
        options: { width: sofaW },
        place: withClear(places, [1.05, 0.8, 0.6]),
      },
      {
        id: 'coffeetable',
        from: 'coffeetable',
        options: { width: tableW, shape: isRound ? 'round' : 'oblong' },
        place: [0.42, 0.34].map((distance) => ({ next_to: 'sofa', side: 'front', distance, turn: turn('table', 4) })),
      },
    ]
    for (let i = 0; i < chairs; i++) {
      const name = order[i]!
      const fallbacks = order.slice(i).map((side) => ({ ...spots[side], turn: turn(name, 14) }))
      list.push({ id: `chair-${i + 1}`, from: 'armchair', extra: true, place: fallbacks })
    }
    list.push(
      {
        id: 'rug',
        from: 'rug',
        extra: true,
        options: { width: rugW, depth: rugD },
        place: { beneath: 'coffeetable' },
      },
      {
        id: 'floorlamp',
        from: 'floorlamp',
        extra: true,
        place: [
          { next_to: 'sofa', side: first, distance: 0.1 },
          { next_to: 'sofa', side: second, distance: 0.1 },
        ],
      },
      {
        id: 'sidetable',
        from: 'coffeetable',
        extra: true,
        options: { width: 0.4, height: 0.5, shape: 'round', laid: false },
        place: [
          { next_to: 'sofa', side: second, distance: 0.06 },
          { next_to: 'sofa', side: first, distance: 0.06 },
        ],
      },
      {
        id: 'tablelamp',
        from: 'tablelamp',
        extra: true,
        place: { on: 'sidetable' },
      },
    )
    return list
  },
}

// ---------------------------------------------------------------- dining (from rooms/dining.room.ts)

const DINING_OPTIONS = {
  seats: {
    type: 'integer',
    minimum: 2,
    maximum: 10,
    default: 6,
    description: 'Chairs around the table (up to 6 for a round one)',
  },
  shape: {
    type: 'string',
    enum: ['oblong', 'round'],
    default: 'oblong',
    description: 'Of the table',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'How straight the chairs stand',
  },
} as const

function diningDimensions(set: OptionsOf<typeof DINING_OPTIONS>) {
  const isRound = set.shape === 'round'
  const seats = isRound ? Math.min(set.seats, 6) : set.seats
  const tableW = isRound
    ? seats <= 4
      ? step(0.5 + seats * 0.15, 0.1, 0.9, 1.3)
      : 1.6
    : step((Math.ceil((seats - 2) / 2) || 1) * 0.62 + 0.45, 0.1, 0.8, 2.8)
  const tableD = isRound ? tableW : 0.85
  const many = Math.max(1, Math.floor((tableW - 0.3) / 0.62))
  const rugW = isRound ? step(tableW + 1.4, 0.1, 2, 3) : step(tableW + 1.4, 0.1, 1.8, 4)
  const rugD = isRound ? rugW : 2.3
  return { isRound, seats, tableW, tableD, many, rugW, rugD }
}

const dining: SuiteDef<typeof DINING_OPTIONS> = {
  about: 'A dining table with chairs around it, a pendant lamp above and a rug',
  options: DINING_OPTIONS,
  floor(set) {
    const { seats, tableW, tableD, many, rugW, rugD } = diningDimensions(set)
    const coreChairs = Math.min(seats, 2)
    const forChairs = (k: number): P2 => {
      const ends = Math.max(0, k - 2 * many)
      const sidePad = ends === 2 ? 1.7 : ends === 1 ? 1.2 : 0.6
      return [cm(tableW + sidePad), cm(tableD + 1.7)]
    }
    const minSize: P2 = [cm(tableW + 0.4), cm(tableD + 1.2)]
    const withChairs = forChairs(seats)
    const full: P2 = [cm(Math.max(withChairs[0], rugW)), cm(Math.max(withChairs[1], rugD))]
    const spare: SuiteStep[] = [
      { drop: ['rug'], size: withChairs },
      { drop: ['pendant'], size: withChairs },
    ]
    for (let k = seats; k > coreChairs; k--) {
      spare.push({ drop: [`chair-${k}`], size: k === coreChairs + 1 ? minSize : forChairs(k - 1) })
    }
    return { size: full, minSize, spare }
  },
  build(places, dice, set) {
    const { isRound, seats, tableW, rugW, rugD } = diningDimensions(set)
    const coreChairs = Math.min(seats, 2)
    const turn = (name: string) => Math.round(dice.between(name, -12, 12) * (1 - set.tidy))
    const tablePlaces = places.flatMap((one) => {
      if (one.clear !== undefined) return [one]
      const clears = one.against !== undefined ? [0.8, 0.6] : [0.95, 0.8, 0.65]
      return clears.map((clear) => ({ ...one, clear }))
    })
    const lights = isRound || tableW < 1.3 ? 1 : tableW < 2.1 ? 2 : 3
    const list: Thing[] = [
      {
        id: 'table',
        from: 'table',
        options: isRound ? { shape: 'round', width: tableW } : { width: tableW, runner: dice.chance('runner', 0.4) },
        place: tablePlaces,
      },
    ]
    for (let i = 0; i < seats; i++) {
      list.push({
        id: `chair-${i + 1}`,
        from: 'chair',
        ...(i >= coreChairs && { extra: true }),
        place: { around: 'table', turn: turn(`seat ${i}`) },
      })
    }
    list.push(
      {
        id: 'pendant',
        from: 'pendant',
        extra: true,
        options: { lights, drop: 0.75 },
        place: { beneath: 'table' },
      },
      {
        id: 'rug',
        from: 'rug',
        extra: true,
        options: isRound ? { shape: 'round', width: rugW } : { width: rugW, depth: rugD },
        place: { beneath: 'table' },
      },
    )
    return list
  },
}

// ---------------------------------------------------------------- sleeping (from rooms/bedroom.room.ts)

const SLEEPING_OPTIONS = {
  beds: {
    type: 'string',
    enum: ['double', 'single', 'two'],
    default: 'double',
    description: 'One double bed, one single bed, or two singles side by side',
  },
  width: {
    type: 'number',
    minimum: 1.4,
    maximum: 2,
    multipleOf: 0.2,
    default: 1.6,
    description: 'Of a double bed',
  },
} as const

const sleeping: SuiteDef<typeof SLEEPING_OPTIONS> = {
  about: 'A bed with bedside tables, lamps and a rug',
  options: SLEEPING_OPTIONS,
  floor(set) {
    if (set.beds === 'single') {
      const noRug: P2 = [1.7, 2.7]
      const minSize: P2 = [1.4, 2.6]
      return {
        size: [2.3, 2.7],
        minSize,
        spare: [
          { drop: ['rug'], size: noRug },
          { drop: ['nightstand', 'lamp'], size: minSize },
        ],
      }
    }
    if (set.beds === 'two') {
      const minSize: P2 = [2.6, 2.6]
      return {
        size: [2.8, 2.7],
        minSize,
        spare: [{ drop: ['lamp'], size: minSize }],
      }
    }
    const w = set.width
    const full: P2 = [cm(w + 1.3), 2.9]
    const oneStand: P2 = [cm(w + 0.8), 2.7]
    const minSize: P2 = [cm(w + 0.5), 2.7]
    return {
      size: full,
      minSize,
      spare: [
        { drop: ['rug'], size: full },
        { drop: ['nightstand-right', 'lamp-right'], size: oneStand },
        { drop: ['nightstand-left', 'lamp-left'], size: minSize },
      ],
    }
  },
  build(places, _dice, set) {
    const lamp: OptionValues = { height: 0.4 }
    if (set.beds === 'single') {
      const list: Thing[] = [
        { id: 'bed', from: 'bed', options: { width: 0.9 }, place: withClear(places, [0.6, 0.5]) },
        {
          id: 'nightstand',
          from: 'nightstand',
          extra: true,
          place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })),
        },
        { id: 'lamp', from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } },
        {
          id: 'rug',
          from: 'rug',
          extra: true,
          options: { shape: 'round', width: 1.2 },
          place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.2 })),
        },
      ]
      return list
    }
    if (set.beds === 'two') {
      // Center the nightstand on the asked spot so both beds sit symmetrically to its left and right.
      const list: Thing[] = [
        { id: 'nightstand', from: 'nightstand', place: withClear(places, [2.3, 2.1]) },
        {
          id: 'bed',
          from: 'bed',
          options: { width: 0.9 },
          place: { next_to: 'nightstand', side: 'left', distance: 0.08 },
        },
        {
          id: 'bed-2',
          from: 'bed',
          options: { width: 0.9 },
          place: { next_to: 'nightstand', side: 'right', distance: 0.08 },
        },
        { id: 'lamp', from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand' } },
      ]
      return list
    }
    const w = set.width
    const list: Thing[] = [
      { id: 'bed', from: 'bed', options: { width: w }, place: withClear(places, [0.8, 0.6]) },
      {
        id: 'nightstand-left',
        from: 'nightstand',
        extra: true,
        place: (['left', 'right'] as const).map((side) => ({ next_to: 'bed', side, distance: 0.05 })),
      },
      { id: 'lamp-left', from: 'tablelamp', extra: true, options: lamp, place: { on: 'nightstand-left', aside: 0.05 } },
      {
        id: 'nightstand-right',
        from: 'nightstand',
        extra: true,
        place: { next_to: 'bed', side: 'right', distance: 0.05 },
      },
      {
        id: 'lamp-right',
        from: 'tablelamp',
        extra: true,
        options: lamp,
        place: { on: 'nightstand-right', aside: 0.05 },
      },
      {
        id: 'rug',
        from: 'rug',
        extra: true,
        options: { width: step(w + 1.3, 0.1, 2, 3), depth: 1.5 },
        place: { beneath: 'bed' },
      },
    ]
    return list
  },
}

// ---------------------------------------------------------------- registry & public helpers

const SUITES = {
  seating: defineSuite(seating),
  dining: defineSuite(dining),
  sleeping: defineSuite(sleeping),
} as const

export type SuiteName = keyof typeof SUITES

/** The suites that come along, with a line each. */
export const STANDARD_SUITES: Readonly<Record<SuiteName, string>> = Object.fromEntries(
  Object.entries(SUITES).map(([name, { about }]) => [name, about]),
) as Record<SuiteName, string>

export const isSuite = (name: string): name is SuiteName => Object.hasOwn(SUITES, name)

function findSuite(name: unknown): { name: SuiteName; def: AnySuite } {
  if (typeof name !== 'string' || !isSuite(name)) {
    const names = Object.keys(SUITES)
    const near = typeof name === 'string' ? closest(name, names, 1)[0] : undefined
    throw new Error(
      `unknown suite ${JSON.stringify(name)}${near ? `; did you mean "${near}"?` : `; there are ${names.join(', ')}`}`,
    )
  }
  return { name, def: SUITES[name] }
}

/** Validates options for a suite and returns full option values with defaults filled in. */
export function resolveSuiteOptions(
  name: unknown,
  given?: unknown,
): {
  name: SuiteName
  def: AnySuite
  set: OptionValues
} {
  const { name: suiteName, def } = findSuite(name)
  if (given !== undefined && !isRecord(given))
    throw new Error(`suite "${suiteName}": options must be an object, got ${typeof given}`)
  const options = (given ?? {}) as OptionValues
  const faults = optionFaults(def.options, options)
  if (faults.length) throw new Error(`suite "${suiteName}": ${faults[0]!.message}`)
  return { name: suiteName, def, set: valuesOf(def.options, options) }
}

/** Lists all suites (with default sizes), or returns full details, floor needs and spare order for one suite. */
export function suiteInfo(): SuiteSummary[]
export function suiteInfo(name: string, options?: OptionValues): SuiteInfo
export function suiteInfo(name?: unknown, options?: unknown): SuiteSummary[] | SuiteInfo {
  if (name === undefined || name === null) {
    return (Object.keys(SUITES) as SuiteName[]).map((one) => {
      const def = SUITES[one]
      const { size, minSize } = def.floor(valuesOf(def.options, {}))
      return { name: one, about: def.about, size, minSize }
    })
  }
  const { name: suiteName, def, set } = resolveSuiteOptions(name, options)
  const { size, minSize, spare } = def.floor(set)
  return { name: suiteName, about: def.about, options: schemaOf(def.options), size, minSize, spare }
}

const REF_KEYS = ['next_to', 'on', 'above', 'opposite', 'around', 'facing'] as const

/** Rewrites internal references inside a suite's `Place` to match renamed ids. */
export function renamePlace(place: Place, map: ReadonlyMap<string, string>): Place {
  const idOf = (id: string) => map.get(id) ?? id
  const next: Place = { ...place }
  for (const key of REF_KEYS) {
    const value = next[key]
    if (typeof value !== 'string') continue
    if (key === 'on') {
      const { id, name } = readStands(value)
      next.on = name === undefined ? idOf(id) : `${idOf(id)}/${name}`
    } else {
      next[key] = idOf(value)
    }
  }
  if (next.beneath !== undefined) {
    const ids = [next.beneath].flat().map(idOf)
    next.beneath = Array.isArray(next.beneath) ? ids : ids[0]
  }
  return next
}

/** Normalizes and checks the `place` field of a suite wish. */
export function checkPlaces(place: unknown, suiteName: string): Place[] {
  const list = (Array.isArray(place) ? place : place === undefined ? [] : [place]) as Place[]
  if (!list.length)
    throw new Error(`suite "${suiteName}": place is missing, such as { room: "living", against: "north" }`)
  for (const one of list) {
    try {
      checkPlace(one)
    } catch (error) {
      if (error instanceof PlaceError) throw new Error(`suite "${suiteName}": ${error.message}`, { cause: error })
      throw error
    }
  }
  return list
}

const WISH_KEYS = ['place', 'options', 'seed', 'prefix']

/**
 * Things that make up a suite, ready for a room program or for `placeSuite`.
 * `roll` overrides `seed` when a room program wants the suite to follow the room's own dice.
 */
export function suiteThings(name: unknown, wish: unknown, roll?: (name: string) => number): Thing[] {
  const { name: suiteName, def } = findSuite(name)
  if (!isRecord(wish))
    throw new Error(`suite("${suiteName}", { place, options?, seed?, prefix? }): the fields are missing`)
  const odd = Object.keys(wish).find((key) => !WISH_KEYS.includes(key))
  if (odd) throw new Error(`suite "${suiteName}" has no field "${odd}": there are ${WISH_KEYS.join(', ')}`)
  const { place, options, seed, prefix = '' } = wish as unknown as SuiteWish
  if (typeof prefix !== 'string' || (prefix && !/^[a-z0-9][\w-]*$/i.test(prefix)))
    throw new Error(`suite "${suiteName}": prefix must be letters, digits and "-", got ${JSON.stringify(prefix)}`)
  if (seed !== undefined && !(typeof seed === 'string' || (typeof seed === 'number' && Number.isFinite(seed))))
    throw new Error(`suite "${suiteName}": seed must be a number or text`)
  const places = checkPlaces(place, suiteName)
  const { set } = resolveSuiteOptions(suiteName, options)
  const baseSeed = seed ?? suiteName
  const roller = roll && seed === undefined ? roll : (key: string) => chance(baseSeed, key)
  const raw = def.build(places, diceOf(roller), set)
  if (!prefix) return raw
  const map = new Map(raw.map(({ id }) => [id, `${prefix}-${id}`]))
  return raw.map((one) => ({
    ...one,
    id: map.get(one.id)!,
    place: Array.isArray(one.place) ? one.place.map((p) => renamePlace(p, map)) : renamePlace(one.place as Place, map),
  }))
}
