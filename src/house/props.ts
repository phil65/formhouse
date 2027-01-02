/**
 * Pieces in files of their own, "armchair.prop.ts": a house names them, and somebody else runs their programs
 * (`fillProps`). Here is what comes out of that, and how it gets into a house for everything that only looks at one.
 */
import type { Fault, ModelProblem, Problem } from './problem.js'
import { isPlug } from './lines.js'
import { isPutIn, markPutIn, propOf } from './put-in.js'
import { type FindRoom, idIn, isFilledRoom, isFurnished, thingsOf, withRooms } from './rooms.js'
import type {
  Control,
  House,
  HouseObject,
  Look,
  Part,
  PatternMaterial,
  PhotoMaterial,
  Product,
  Room,
} from './schema.js'

/** What is wrong with a prop, said behind the name of its file: "stopped: part "leg", shape …". */
export interface PropFault {
  /** `warning`: the piece is as it should be, but its file has something in it that does nothing. */
  severity: 'error' | 'warning'
  message: string
  /** In its file. */
  line?: number
  /** The one of the house's `options` it is about. */
  option?: string
  /** The change by hand it is about: the names that lead to it. */
  change?: string[]
  /** It was stopped because it took too long. */
  endless?: true
  /** A piece put on this one did not fit the room given in `within` and was left out. */
  fit?: true
  /** About a finished 3D model: what it is, as data. */
  model?: ModelProblem
}

/** What a prop is with some options. Without parts it has errors. */
export interface Prop {
  parts?: Part[]
  /** What can be set, with the values of now: from the options of its file. */
  controls: Control[]
  /** Catalog type whose name, power, use and rules of placing this custom piece shares. */
  as?: string
  name?: string
  /** Its lower edge above the floor, where the house says nothing else. */
  lift?: number
  /** What the file says it is in a shop, with any options. */
  product?: Product
  /** What the file says it weighs, in kilograms, with any options. */
  mass?: number
  /** The files of what it puts on itself, and of what those do; also those that nobody has read. */
  puts?: string[]
  /** The one it came out of, where a look says which one stands for the kind. */
  file?: string
  /** The look it stood in, one of each list. */
  look?: Look
  faults: PropFault[]
}

/** What decides how a prop is made: its seed, or else its id, and where it stands: how high the room is, and the looks there. */
export type NamedProp = Pick<HouseObject, 'from' | 'options' | 'seed' | 'look' | 'changes' | 'floor'> &
  Partial<Pick<HouseObject, 'id' | 'position'>>
/** Finds what a thing of a house is; undefined when that is not known (yet). */
export interface FindProp {
  /** Wood named by pieces without a material of that name in the house. */
  woods?: Record<string, PatternMaterial>
  pattern?: (name: string, source: PatternMaterial) => { material?: PhotoMaterial; problems: PropFault[] } | undefined
  (object: NamedProp): Prop | undefined
  /** What the file of a room made of it; when it has changed since, what it made the last time. */
  room?: FindRoom
}

/** What patterns have drawn: it belongs to no written house. */
const drawn = new WeakSet<object>()

declare const FILLED: unique symbol
/**
 * A house with the parts of its props in it: to draw it, to measure it, to read it. It is no file: what changes, keeps or
 * checks one takes the house that was written, and refuses this one.
 */
export interface FilledHouse extends House {
  readonly [FILLED]: true
}
/** Any house but a filled one. */
export type WrittenHouse = House & { readonly [FILLED]?: never }

/** A house whose props have run. */
export interface Props {
  house: FilledHouse
  /** Errors at the things whose prop has one; the rest of the house can be shown. */
  problems: Problem[]
  of: FindProp
  /** The files that its props put on themselves (`puts` of each), which `filesOf` can't know. */
  puts: string[]
}

export { isPutIn }

/** What of a thing in a filled house its file says and not the thing itself. */
export function saidByFile(object: HouseObject): (keyof HouseObject)[] {
  const prop = object.from !== undefined && object.parts && propOf(object.parts)
  if (!prop) return []
  return (['as', 'lift', 'product', 'mass'] as const).filter(
    (key) => object[key] !== undefined && JSON.stringify(object[key]) === JSON.stringify(prop[key]),
  )
}

/** Boards keep their joints over the material named after the colon. */
export function* partMaterials(parts: Part[] = []) {
  for (const part of parts)
    for (const surface of [part.surface, part.accent])
      if (surface) yield surface.startsWith('planks:') ? surface.slice(7) : surface
}

/** The same house with the parts of its props, as far as they are known. */
export function filled(house: WrittenHouse, of: FindProp): FilledHouse {
  refuseFilled(house)
  let whole = withRooms(house, of)
  const objects = whole.objects.map((object) => {
    const prop = object.from === undefined ? undefined : of(object)
    if (!prop?.parts) return object
    const { name, as, lift, product, mass, parts } = prop
    markPutIn(parts, prop)
    return {
      ...(name !== undefined && { name }),
      ...(as !== undefined && { as }),
      ...(product !== undefined && { product: { ...product } }),
      ...(mass !== undefined && { mass }),
      ...(lift !== undefined && object.stands === undefined && { lift }),
      ...object,
      parts,
    }
  })
  if (of.pattern) {
    const materials = { ...whole.materials }
    // An edit may have tried more than one wood before it settled on these parts.
    if (of.woods)
      for (const { parts } of objects)
        for (const name of partMaterials(parts)) if (Object.hasOwn(of.woods, name)) materials[name] ??= of.woods[name]!
    for (const [name, source] of Object.entries(materials)) {
      if (!('from' in source)) continue
      const made = of.pattern(name, source)?.material
      if (made) {
        drawn.add(made)
        materials[name] = made
      }
    }
    whole = { ...whole, materials }
  }
  const same = objects.every((object, i) => object === whole.objects[i])
  return (same ? whole : { ...whole, objects }) as House as FilledHouse
}

/**
 * The errors in the props of a house, at the things and rooms that name them. The warnings are about changes by hand that do
 * nothing, and what there was no room for in a room; others are for who writes the file.
 */
export const propFaults = (house: House, of: FindProp, severity: PropFault['severity'] = 'error'): Fault[] => [
  ...objectFaults(house.objects, of, severity),
  ...Object.entries({ ...of.woods, ...house.materials }).flatMap(([name, source]): Fault[] => {
    if (!('from' in source)) return []
    const problems = of.pattern?.(name, source)?.problems ?? []
    return problems
      .filter((f) => f.severity === severity)
      .map(({ message, line, option }) => ({
        message: `material "${name}": the file "${source.from}"${line === undefined ? '' : `, line ${line},`} ${message}`,
        ...(option && source.options ? { item: source.options, key: option } : { item: source, key: 'from' }),
        kind: 'material',
      }))
  }),
  ...house.floors.flatMap(({ rooms }) => rooms.flatMap((room) => roomFaults(house, room, of, severity))),
  ...(severity === 'warning' ? unpluggedIn(house, of) : []),
]

/** What somebody has plugged into a socket that its room, whose file has run, doesn't make any more. */
function unpluggedIn(house: House, of: FindProp): Fault[] {
  const there = new Set(house.objects.map(({ id }) => id))
  const rooms = house.floors.flatMap((floor) => floor.rooms.filter(isFurnished))
  return house.objects.flatMap((object): Fault[] => {
    const { id, outlet } = object
    if (outlet === undefined || there.has(outlet)) return []
    // With rooms "a" and "a.b" it may be of either.
    const meant = rooms.filter((one) => outlet.startsWith(idIn(one, '')))
    const lacks = (room: Room): boolean => {
      const made = of.room?.(house, room)
      // A file that failed says so itself.
      if (!made || made.faults.some((fault) => fault.severity === 'error')) return false
      return !thingsOf(house, room, made).things.some((one) => one.id === outlet && isPlug(one.type))
    }
    if (!meant.length || !meant.every(lacks)) return []
    const room = meant.reduce((a, b) => (b.id.length > a.id.length ? b : a))
    const message = `object "${id}": the room "${room.id}" has no socket "${outlet}" any more: plug it in elsewhere, or take outlet away`
    return [{ message, item: object, key: 'outlet', kind: 'room', id }]
  })
}

/** The same for the file of one room, and for what it names. */
export function roomFaults(house: House, room: Room, of: FindProp, severity: PropFault['severity']): Fault[] {
  const made = isFurnished(room) ? of.room?.(house, room) : undefined
  if (!made) return []
  const { id, from, options, changes } = room
  const { file = from, left } = made
  const { things, faults } = thingsOf(house, room, made)
  const where = `room "${id}"`
  const kind = severity === 'warning' ? { kind: 'room' as const, id } : {}
  const own = [...made.faults, ...faults].flatMap((fault): Fault[] => {
    if (fault.severity !== severity) return []
    const { message, line, option, change } = fault
    if (change)
      return [
        { message: `${where}: changes "${change.join('.')}": ${message}`, item: changes, key: change[0]!, ...kind },
      ]
    // What does nothing in the file is for who writes it.
    if (severity === 'warning' && line !== undefined) return []
    const at = line === undefined ? '' : `, line ${line},`
    return [
      {
        message: `${where}: the file "${file}"${at} ${message}`,
        ...(option === undefined ? { item: room, key: 'from' } : { item: options, key: option }),
        ...kind,
      },
    ]
  })
  const inside = objectFaults(things, of, severity).map((fault) => ({ ...fault, item: room, key: 'from', ...kind }))
  const none: Fault = { message: `${where}: ${NO_ROOM} ${left.join(', ')}`, item: room, key: 'from', ...kind }
  return [...own, ...inside, ...(severity === 'warning' && left.length ? [none] : [])]
}
const NO_ROOM = 'there was no room for'

const objectFaults = (objects: readonly HouseObject[], of: FindProp, severity: PropFault['severity']): Fault[] =>
  objects.flatMap((object) => {
    const { id, from, options, changes } = object
    const { faults = [], file = from } = (from === undefined ? undefined : of(object)) ?? {}
    return faults.flatMap((fault): Fault[] => {
      if (
        fault.severity !== severity ||
        (severity === 'warning' && !fault.change && fault.option === undefined && !fault.fit)
      )
        return []
      const { message, line, option, change, model } = fault
      // Whoever says how large it is needs no other unit.
      if (model?.kind === 'size' && object.size) return []
      const kind = severity === 'warning' ? { kind: 'piece' as const, id } : {}
      if (change) {
        if (!change.length)
          return [{ message: `object "${id}": changes: ${message}`, item: object, key: 'changes', ...kind }]
        const said = `object "${id}": changes "${change.join('.')}": ${message}`
        return [{ message: said, item: changes, key: change[0]!, ...kind }]
      }
      return [
        {
          message: `object "${id}": the file "${file}"${line === undefined ? '' : `, line ${line},`} ${message}`,
          ...(option === undefined || !options || !Object.hasOwn(options, option)
            ? { item: object, key: 'from' }
            : { item: options, key: option }),
          ...kind,
          ...(model && { model }),
        },
      ]
    })
  })

export const errorsIn = (faults: PropFault[]): PropFault[] => faults.filter(({ severity }) => severity === 'error')

export const namesProps = ({ objects, floors, materials }: House): boolean =>
  Object.values(materials).some((one) => 'from' in one) ||
  objects.some(({ from }) => from !== undefined) ||
  floors.some(({ rooms }) => rooms.some(isFurnished))

/** For whoever has no types: what is filled in must not get into a file. What is no house is somebody else's matter. */
export function refuseFilled(house: unknown): void {
  const { objects, floors, materials } = (house ?? {}) as Partial<House>
  if (
    (materials && Object.values(materials).some((one) => drawn.has(one))) ||
    (Array.isArray(objects) && objects.some((object) => object?.from !== undefined && isPutIn(object.parts))) ||
    (Array.isArray(floors) && floors.some((floor) => Array.isArray(floor?.rooms) && floor.rooms.some(isFilledRoom)))
  )
    throw new TypeError(
      'This house has its programs filled in: change, keep and check the one that was written (to check it with them: checkHouse(house, { props: of }))',
    )
}

/** Puts props into a house while it is changed, thing by thing, and takes them out again. */
export class Guests {
  readonly #put = new Map<HouseObject, { parts: Part[]; lift: number | undefined; as?: string }>()

  constructor(private readonly of: FindProp | undefined) {}

  enter(object: HouseObject): void {
    // Nothing is checked yet while a house is changed.
    if (typeof object.from !== 'string' || object.parts || object.recipe) return
    const prop = this.of?.(object)
    if (!prop?.parts) return
    const { parts, lift, as } = prop
    markPutIn(parts, prop)
    object.parts = parts
    const brought = object.lift === undefined && object.stands === undefined ? lift : undefined
    if (brought !== undefined) object.lift = brought
    const use = object.as === undefined ? as : undefined
    if (use !== undefined) object.as = use
    this.#put.set(object, { parts, lift: brought, as: use })
  }

  /** Whether it is another piece on the floor it came to: it may be as high as the room. */
  isOther(object: HouseObject): boolean {
    const put = this.#put.get(object)
    if (typeof object.from !== 'string' || object.recipe || (object.parts && !put)) return false
    return this.of?.(object)?.parts !== put?.parts
  }

  /** Its height is that of what it was put above: it stays, also when it is what the prop has by itself. */
  placed(object: HouseObject, place: { above?: unknown } | undefined): void {
    const put = this.#put.get(object)
    if (put && place?.above !== undefined) put.lift = undefined
  }

  /** What was changed meanwhile stays. */
  leave(object: HouseObject): void {
    const put = this.#put.get(object)
    if (!put) return
    this.#put.delete(object)
    if (object.parts === put.parts) delete object.parts
    if (put.as !== undefined && object.as === put.as) delete object.as
    if (put.lift !== undefined && object.lift === put.lift) delete object.lift
  }
}
