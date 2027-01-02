import type { Warning } from './problem.js'
import { CATALOG } from './catalog.js'
import { bringPatterns } from './pattern.js'
import { type Found, type Kind, closest, entries, find, listOf, unknownId } from './find.js'
import {
  PLACE_FIELDS,
  type Place,
  type Placeable,
  type Places,
  PlaceError,
  hangAt,
  normalRotation,
  onFootprint,
  placementFaults,
  resolvePlace,
  restFor,
  asWarnings,
  faultsAfter,
} from './place.js'
import { area, dedupeOutline, groundFloor, inOrder, roomAt, wallJunctions, wallLength, floorElevation } from './plan.js'
import { longFaults } from './expanse.js'
import { anchorOf, followAll, followFloors, followLines, isOutlet, isPlug, lineLength, routeStops } from './lines.js'
import { wireFor } from './power.js'
import {
  type Floor,
  type House,
  type HouseObject,
  LINE_TYPES,
  type Opening,
  type P2,
  type P3,
  type Rect,
  type Roof,
  type RoofItem,
  type Room,
  type Scene,
  type Wall,
  type Zone,
} from './schema.js'
import { timeOf } from './sun.js'
import { filled, type FindProp, Guests, refuseFilled, type WrittenHouse } from './props.js'
import { isOver, isUnder, liftOf, readStands, restNamed, restsOf, restsOn, standsOn, topOf } from './rests.js'
import { thingsOfBuild, withoutEmptyBuilds } from './builds.js'
import { RoomGuests } from './rooms.js'
import { RESERVED } from './shapes.js'
import { fitUnderlay, readFit } from './underlay.js'
import { openingsOverlap, validateHouse } from './validate.js'
import { hasRidge, isKinked, lowerRoofs, shiftRoofsForFloor } from './roof.js'
import { rounded } from './text-utils.js'
import { adaptFloorStairs, fitStairs, floorElevations, isStairs, stairsToNowhere } from './stairs.js'
import { closeGaps, outlineAround, toMiddles } from './walls.js'

/** Fields of the house file; `null` removes an optional one. Objects also take a `place`. */
export type Fields = Record<string, unknown> & { place?: Places }

export type Op =
  | ({ op: 'set'; id: string; item?: Fields } & Record<string, unknown>)
  /** `to`: "objects", "lines", "circuits", "roofs", "zones", "floors", "underlays", or the id of a floor, wall or roof. */
  | { op: 'add'; to: string; item: Fields }
  | { op: 'remove'; id: string }

export interface EditResult {
  house: House
  /** Ids of what was added, changed or removed. */
  changed: string[]
  /** One line per change, for the agent. */
  summary: string[]
  /** What was put right about the walls and rooms these ops added: they go up to the middle of the next wall. */
  joined: string[]
  /** Things that are allowed but look wrong. */
  warnings: string[]
  /** The same as data: what each is about, for `warningLines`. */
  wrong: Warning[]
}

/** Nothing was changed; `problems` says why. */
export class EditError extends Error {
  override name = 'EditError'
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
  }
}

type Bag = Record<string, unknown>

const VERBS: Record<string, 'set' | 'add' | 'remove'> = {
  set: 'set',
  update: 'set',
  change: 'set',
  modify: 'set',
  edit: 'set',
  move: 'set',
  add: 'add',
  create: 'add',
  insert: 'add',
  remove: 'remove',
  delete: 'remove',
}
/** Lists that have their own ops, so a `set` can't wipe them out. */
const LISTS = ['floors', 'roofs', 'objects', 'lines', 'circuits', 'zones', 'rooms', 'openings', 'items', 'underlays']

export const OPENING_DEFAULTS: Record<Opening['type'], Partial<Opening>> = {
  window: { width: 1.2, height: 1.3, sill: 0.9, panes: 2 },
  door: { width: 0.9, height: 2.05, sill: 0 },
  glassdoor: { width: 1.8, height: 2.2, sill: 0, panes: 2 },
  passage: { width: 1.2, height: 2.1, sill: 0 },
  garage: { width: 2.5, height: 2.15, sill: 0 },
}
/** Degrees of a roof that comes without them; others 40. */
const USUAL_PITCH: Partial<Record<Roof['type'], number>> = { flat: 0, mansard: 25, gambrel: 25, barrel: 60 }
/** Types of what isn't an object. */
const TYPE_WORDS = [
  ...Object.keys(OPENING_DEFAULTS),
  ...LINE_TYPES,
  'gable',
  'hip',
  'shed',
  'flat',
  'mansard',
  'gambrel',
  'barrel',
  'chimney',
  'skylight',
  'solar',
]
/** What makes the looks of a thing, besides its type, and what it says it is. */
const LOOKS = [
  'size',
  'surface',
  'accent',
  'lift',
  'parts',
  'recipe',
  'from',
  'options',
  'seed',
  'look',
  'changes',
  'species',
  'turn',
  'power',
  'product',
  'mass',
  'as',
  'solid',
] as const
const ROOF_ITEM_SIZES: Record<RoofItem['type'], P2> = { chimney: [0.6, 0.6], skylight: [0.8, 1.2], solar: [3, 1.8] }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Looks up one of the person's own pieces by the id or name that was given as a `type`. */
export type FindPiece = (type: string) => Partial<HouseObject> | undefined

export interface EditOptions {
  /** The `lift` in the ops is the lower edge above the floor for what hangs from the ceiling, too: so the agent has it. */
  fromFloor?: boolean
  /**
   * What the props of the house are (`of` of `fillProps`): so things stand on them and beside them as large as they are.
   * The ones that ops name for the first time are known to nobody yet: `editWithProps` runs those.
   */
  props?: FindProp
}

/** The house with its things' parts left out, each at its place among the fields. */
const withoutParts = <T extends Pick<WrittenHouse, 'objects'>>(house: T): T =>
  Array.isArray(house.objects)
    ? { ...house, objects: house.objects.map((one) => (one?.parts ? { ...one, parts: undefined } : one)) }
    : house

/**
 * Parts are most of a house, and never changed in place: a piece gets another list. So a copy of the house has the same
 * lists, and what is known of each (its size, the boxes it fills) needn't be worked out again after every change.
 */
function shareParts(from: Pick<WrittenHouse, 'objects'>, to: House) {
  if (!Array.isArray(from.objects)) return
  for (const [i, one] of from.objects.entries()) if (one?.parts) to.objects[i]!.parts = one.parts
}

/** Applies all ops to a copy of the house, or none: throws `EditError` with everything that is wrong. */
export function applyOps(
  house: WrittenHouse,
  ops: unknown,
  findPiece?: FindPiece,
  { fromFloor = false, props }: EditOptions = {},
): EditResult {
  refuseFilled(house)
  // The pictures in it are large and never changed in place: all steps to undo share them.
  const { materials, ...rest } = house
  // In the same order as before: two houses are the same when their texts are.
  const draft: House = { ...house, ...structuredClone(withoutParts(rest)), materials: { ...materials } }
  shareParts(house, draft)
  // While it is changed the parts of its props are in it.
  const fromRooms = new RoomGuests(draft, props)
  const guests = new Guests(props)
  for (const object of draft.objects) guests.enter(object)
  const changed: string[] = []
  const summary: string[] = []
  const problems: string[] = []
  const repositioned = new Set<string>()
  let structural = false
  const added = new Set<string>()
  /** Where the cables of what stands on something end, until an op moves it. */
  const ends = new Map(
    draft.lines && Array.isArray(draft.objects)
      ? draft.objects.flatMap((o) => (o.stands === undefined ? [] : [[o.id, anchorOf(draft, o)] as const]))
      : [],
  )

  const list = readOps(ops)
  /** The eaves these ops give: they stay so, also when a floor below gets higher after that. */
  const givenEaves = new Map<Roof, number>()
  for (const [i, raw] of list.entries()) {
    try {
      const given = readOp(draft, raw)
      const op = withPatterns(draft, withPiece(draft, given, findPiece))
      // What a kept piece brings along counts from the ceiling already.
      if (fromFloor && typeof given.item.lift === 'number') op.height = given.item.lift
      const done =
        op.op === 'set'
          ? set(draft, op, repositioned, guests, ends)
          : op.op === 'add'
            ? add(draft, op, guests)
            : remove(draft, op)
      changed.push(...done.ids)
      // It is where it was put, whatever had its id before.
      if (op.op === 'add' && done.kind === 'object') {
        repositioned.add(done.ids[0]!)
        ends.delete(done.ids[0]!)
      }
      if (op.op === 'add' && (done.kind === 'wall' || done.kind === 'room')) added.add(done.ids[0]!)
      summary.push(done.text)
      const roof = op.item.eaves !== undefined && draft.roofs.find((one) => one.id === done.ids[0])
      if (roof) givenEaves.set(roof, roof.eaves)
      if (done.kind !== 'object' && done.kind !== 'scene' && !['line', 'circuit', 'underlay'].includes(done.kind))
        structural = true
    } catch (error) {
      if (!(error instanceof PlaceError || error instanceof OpError)) {
        // An op before this one broke the house; the check at the end says how.
        if (error instanceof EditError || !validateHouse(draft).length) throw error
        continue
      }
      problems.push(list.length > 1 ? `op ${i + 1}: ${error.message}` : error.message)
    }
  }
  for (const [roof, eaves] of givenEaves) roof.eaves = eaves
  problems.push(...validateHouse(draft), ...fromRooms.lost(house, draft))
  if (problems.length) throw new EditError(problems)
  const joined = join(draft, added)

  const was = props ? filled(house, props) : house
  carryResting(was, draft, repositioned, changed)
  const ids = [...new Set(changed)]
  // Stairs are open to the floor above.
  const stairs = [house, draft].some((one) => one.objects.some((o) => isStairs(o.type) && ids.includes(o.id)))
  const wrong = [
    ...asWarnings(structural || stairs ? faultsAfter(was, draft, ids) : placementFaults(draft, ids)),
    ...stairsToNowhere(house, draft).map((message): Warning => ({ kind: 'stairs', message })),
    ...asWarnings(longFaults(was, draft, ids)),
  ]
  for (const object of draft.objects) guests.leave(object)
  // What was changed about a thing of a room is a change of that.
  const others = fromRooms.leave(draft)
  // As it is written now: the check above saw the things, not the changes.
  const unwritten = others.length ? validateHouse(draft) : []
  if (unwritten.length) throw new EditError(unwritten)
  ids.push(...others.filter((id) => !ids.includes(id)))
  return {
    house: withoutEmptyBuilds(draft),
    changed: ids,
    summary,
    joined,
    warnings: wrong.map(({ message }) => message),
    wrong,
  }
}

class OpError extends Error {}

/** New walls that stop just short of the next one go up to it, new rooms to the middle of their walls. What was done. */
function join(house: House, ids: Set<string>): string[] {
  if (!ids.size) return []
  const was = structuredClone(house.floors)
  const done = house.floors.flatMap((floor) => [
    ...closeGaps(floor, ids),
    ...floor.rooms.flatMap((room) => {
      if (!ids.has(room.id)) return []
      const outline = toMiddles(floor, room.outline)
      if (outline === room.outline) return []
      room.outline = outline
      return [`the outline of ${room.id} ran along the faces of its walls: it goes along their middles now`]
    }),
  ])
  if (!done.length || !validateHouse(house).length) return done
  house.floors = was
  return []
}

// ---------------------------------------------------------------- reading what a model sent

function parsed(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value
  try {
    return JSON.parse(value)
  } catch {
    throw new EditError([`This is not valid JSON: ${value.slice(0, 80)}`])
  }
}

function readOps(input: unknown): unknown[] {
  let ops = parsed(input)
  if (isBag(ops) && 'ops' in ops) ops = parsed(ops.ops)
  if (isBag(ops)) ops = [ops]
  if (!Array.isArray(ops) || !ops.length) {
    throw new EditError(['ops must be a list such as [{"op": "set", "id": "front-door", "item": {"surface": "#a33"}}]'])
  }
  return ops.map(parsed)
}

interface CleanOp {
  op: 'set' | 'add' | 'remove'
  id: string
  to: unknown
  item: Bag
  /** Of its lower edge above the floor, when the `lift` was given so. */
  height?: number
}

/** What was handed in stays as it is, and nobody can change the house through it later. */
function copyOf(raw: Bag): Bag {
  try {
    return structuredClone(raw)
  } catch {
    throw new OpError('an op is plain data: texts, numbers, lists and objects, no functions')
  }
}

/** One op in its normal form; the fields may be in `item` or next to `op`. */
function readOp(house: House, raw: unknown): CleanOp {
  if (!isBag(raw)) throw new OpError(`must be an object with "op", got ${JSON.stringify(raw)}`)
  const { op: verb, ...rest } = copyOf(raw)
  const word = String(verb).toLowerCase()
  let op = Object.hasOwn(VERBS, word) ? VERBS[word] : undefined
  if (verb !== undefined && !op) throw new OpError(`op must be "set", "add" or "remove", got ${JSON.stringify(verb)}`)
  const wrapper = ['item', 'fields', 'changes', 'set'].find((key) => isBag(parsed(rest[key])))
  const nested = wrapper ? (parsed(rest[wrapper]) as Bag) : undefined
  if (!op) {
    const known = typeof rest.id === 'string' && find(house, rest.id)
    if (known) op = 'set'
    else if (typeof rest.to === 'string' || 'type' in { ...rest, ...nested }) op = 'add'
    else if (typeof rest.id === 'string') throw new OpError(unknownId(house, rest.id))
    else throw new OpError('op is missing: "set", "add" or "remove"')
  }
  let item: Bag = { ...rest }
  let to: unknown
  if (wrapper) delete item[wrapper]
  if (op === 'add' || (nested && typeof item.to === 'string')) {
    to = item.to
    delete item.to
  }
  const id = op === 'add' ? '' : (item.id ?? nested?.id)
  if (op !== 'add') delete item.id
  item = { ...item, ...nested }
  if (op !== 'add') delete item.id
  if (op !== 'add' && typeof id !== 'string') throw new OpError(`"${op}" needs the id of a thing`)
  // Written by a program with sines in it, a third of a house can be decimals nobody sees. A recipe makes its parts itself.
  const parts = parsed(item.parts)
  if (Array.isArray(parts) && !item.recipe) item.parts = rounded(parts)
  return { op, id: id as string, to, item }
}

/** An own piece named as the type of an object: its looks go into the house, what the op says itself wins. */
function withPiece(house: House, op: CleanOp, findPiece: FindPiece | undefined): CleanOp {
  const { type } = op.item
  if (op.op === 'remove' || typeof type !== 'string' || TYPE_WORDS.includes(type)) return op
  if (Object.hasOwn(CATALOG, type) || (op.op === 'set' && find(house, op.id)?.kind !== 'object')) return op
  const piece = findPiece?.(type)
  if (!piece) return op
  const { id: _, ...looks } = piece as Bag
  // What the op asks for itself, not what the piece has.
  checkEffectiveFields('object', type, op.item, piece.type)
  const blank = op.op === 'set' ? Object.fromEntries(LOOKS.map((key) => [key, null])) : {}
  return { ...op, item: { ...blank, ...structuredClone(looks), ...op.item, type: looks.type } }
}

/** A piece brings the patterns it is drawn with into the house (they are materials, not fields of the thing). */
function withPatterns(house: House, op: CleanOp): CleanOp {
  if (op.op === 'remove') return op
  // Only a piece has it: here its place says that.
  if (typeof op.item.outdoor === 'boolean') {
    const { outdoor: _, ...item } = op.item
    return withPatterns(house, { ...op, item })
  }
  if (!('patterns' in op.item)) return op
  const { patterns, ...item } = op.item
  const brought = bringPatterns(house, patterns, item as Bag & { parts?: [] })
  house.materials = brought.house.materials
  return { ...op, item: brought.thing }
}

/** Moves placing words into `place`, and other names for our fields to the right one. */
function tidy(item: Bag, kind: Kind): { fields: Bag; place: Places | undefined } {
  const fields = { ...item }
  for (const alias of ['color', 'colour', 'material']) {
    if (alias in fields && !('surface' in fields) && kind !== 'scene' && kind !== 'room') {
      fields.surface = fields[alias]
      delete fields[alias]
    }
  }
  // `at` is where an opening is on its wall; for everything else people mean the position.
  if (
    ['object', 'roofItem', 'underlay'].includes(kind) &&
    fields.position === undefined &&
    Array.isArray(parsed(fields.at))
  ) {
    fields.position = parsed(fields.at)
    delete fields.at
  }
  let place = parsed(fields.place)
  delete fields.place
  if (kind !== 'object') {
    if (place !== undefined && place !== null) throw new OpError('only objects take a `place`')
    return { fields, place: undefined }
  }
  if (typeof place === 'string') place = { room: place }
  for (const key of PLACE_FIELDS) {
    if (!isWhere(fields, key)) continue
    const more = { [key]: fields[key] }
    place = Array.isArray(place)
      ? place.map((one: Place) => ({ ...one, ...more }))
      : { ...(place as Place | undefined), ...more }
    delete fields[key]
  }
  return { fields, place: (place ?? undefined) as Places | undefined }
}

// ---------------------------------------------------------------- the ops

interface Done {
  ids: string[]
  text: string
  kind: Kind
}

function set(house: House, op: CleanOp, repositioned: Set<string>, guests: Guests, ends: Map<string, P3>): Done {
  const found = find(house, op.id)
  if (!found) throw new OpError(unknownId(house, op.id))
  const { kind, id } = found
  const target = found.item as unknown as Bag
  const { fields, place } = tidy(op.item, kind)
  if (
    kind === 'object' &&
    (place !== undefined ||
      'position' in fields ||
      'rotation' in fields ||
      'floor' in fields ||
      'lift' in fields ||
      'stands' in fields)
  ) {
    repositioned.add(id)
  }
  const list = Object.keys(fields).find((key) => LISTS.includes(key) || (key === 'walls' && kind === 'floor'))
  if (kind === 'house' && (fields.materials !== undefined || fields.scene !== undefined)) {
    throw new OpError('the photo materials can\'t be changed; season, time and garden are on the id "scene"')
  }
  if (list) throw new OpError(`${id}: "${list}" can't be set; use "add", "remove" and "set" with the ids of its parts`)
  if (!Object.keys(fields).length && !place)
    throw new OpError(`"set" for "${id}" changes nothing: add the fields to change`)

  if (kind === 'scene') {
    const { sun } = fields as Partial<Scene>
    // The one follows from the other; a time that is set by itself is the usual light again.
    if (isBag(sun)) fields.time = timeOf(sun as NonNullable<Scene['sun']>)
    else if (fields.time !== undefined) fields.sun = null
  }
  if (kind === 'line') lay(house, fields, found.item.floor)
  if (kind === 'underlay') fit(fields)
  const wired = kind === 'circuit' ? wireUp(house, fields, id) : []
  // Of what stands on something moved by an op before this one its cables still end where it was.
  const end = kind === 'object' && house.lines ? (ends.get(id) ?? anchorOf(house, found.item)) : undefined
  ends.delete(id)
  if (kind === 'object') guests.leave(found.item)
  const before = { ...target }

  checkEffectiveFields(kind, id, fields, (fields.type ?? target.type) as string | undefined, target.from)
  const rises = kind === 'floor' && (fields.height !== undefined || fields.elevation !== undefined)
  const oldElevs = rises ? floorElevations(house) : undefined
  const oldFloors = kind === 'floor' && house.lines && house.floors.map((f) => ({ ...f }))
  if (fields.type !== undefined && fields.type !== target.type) resetForType(found, fields)
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) delete target[key]
    else if (value !== undefined) target[key] = value
  }
  if (kind === 'object' && isOutlet(String(before.type)) && target.type !== before.type) unplug(house, found.item)
  if (kind === 'roof' && fields.type !== undefined && fields.type !== before.type) {
    if (!hasRidge(found.item)) delete target.ridge
    if (!isKinked(found.item)) {
      delete target.steep
      delete target.kink
    }
    if (target.type !== 'shed') delete target.fall
    if (target.type === 'flat' && fields.pitch === undefined) target.pitch = 0
    else if (before.type === 'flat' && target.type !== 'flat' && fields.pitch === undefined && target.pitch === 0) {
      target.pitch = USUAL_PITCH[found.item.type] ?? 40
    } else if (fields.pitch === undefined) target.pitch = USUAL_PITCH[found.item.type] ?? target.pitch
  }
  if (kind === 'object') {
    keepOneSource(found.item, before as Partial<HouseObject>, fields)
    keepOneHeight(found.item, fields)
  }
  if (kind === 'object') stand(house, found.item, fields, place, op.height, guests)
  if (kind === 'object' && (fields.size === null || fields.type !== undefined)) fitStairs(house, found.item)
  const followed = end && kind === 'object' && before.floor === target.floor ? followLines(house, found.item, end) : []
  if ((kind === 'room' || kind === 'zone') && fields.outline) counterClockwise(found.item)
  if (
    kind === 'floor' &&
    oldElevs &&
    typeof before.height === 'number' &&
    typeof target.height === 'number' &&
    Number.isFinite(before.height) &&
    Number.isFinite(target.height) &&
    target.height > 0
  ) {
    const idx = house.floors.indexOf(found.item)
    const newElevs = floorElevations(house)
    // One that goes below or above another becomes another storey: the roofs stay over the rest.
    if (idx >= 0 && newElevs.every(Number.isFinite) && inOrder(house) === house) {
      followed.push(...shiftRoofsForFloor(house.roofs, oldElevs, newElevs, idx, target.height - before.height))
      // The stairs on it, and those that come up to it.
      for (const i of [idx, idx - 1]) {
        const floor = house.floors[i]
        if (!floor || i + 1 >= house.floors.length) continue
        const [was, is] = [oldElevs[i + 1]! - oldElevs[i]!, newElevs[i + 1]! - newElevs[i]!]
        followed.push(...adaptFloorStairs(house, floor.id, was, is))
      }
    }
  }
  if (kind === 'floor') house.floors = inOrder(house).floors
  // A height or an elevation that is none is told by the check at the end.
  if (oldFloors && target.height && floorElevations(house).every(Number.isFinite))
    followed.push(...followFloors({ ...house, floors: oldFloors }, house))

  if (kind === 'object') guests.leave(found.item)
  const keys = new Set([...Object.keys(before), ...Object.keys(target)])
  const lines = [...keys]
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(target[key]))
    .map((key) => fieldChange(key, before[key], target[key]))
  if (kind === 'object') guests.enter(found.item)
  if (wired.length) lines.push(`outlets ${wired.join(', ')}`)
  return {
    ids: [id, ...followed, ...wired],
    kind,
    text: `changed ${id}: ${lines.join(', ') || 'nothing, it was like that'}`,
  }
}

function add(house: House, op: CleanOp, guests: Guests): Done {
  const { list, kind, fields, place, parent } = target(house, op)
  const taken = new Set([...entries(house), ...(house.builds ?? [])].map((e) => e.id))
  if (fields.id === undefined) {
    fields.id = freeId(slug(String(fields.name ?? '')) || slug(String(fields.type ?? '')) || kind, taken)
  } else if (taken.has(String(fields.id))) {
    throw new OpError(
      `the id "${String(fields.id)}" is taken: use "set" to change it, or leave the id out for a new one`,
    )
  }
  for (const key of Object.keys(fields)) if (fields[key] === null) delete fields[key]
  complete(house, kind, fields, parent)
  checkEffectiveFields(kind, String(fields.id), fields, fields.type as string | undefined, fields.from)
  const wired = kind === 'circuit' ? wireUp(house, fields, String(fields.id)) : []
  if (kind === 'object') {
    const object = fields as unknown as HouseObject
    if (!place && object.position === undefined && object.stands === undefined) {
      throw new OpError(`${object.id}: say where with \`place\`, such as {"room": "living", "against": "north"}`)
    }
    // What a prop brings along was not asked for.
    const asked = { ...fields }
    keepOneHeight(object, asked)
    stand(house, object, asked, place, op.height, guests)
    fitStairs(house, object)
  }
  list.push(fields)
  if (kind === 'floor') {
    const lowest = groundFloor({ ...house, floors: house.floors.slice(0, -1) })
    const overGround = lowest && floorElevation(house, lowest.id) >= 0
    // A cellar comes before what stands on it.
    house.floors = inOrder(house).floors
    // A flat begins one storey lower with it.
    if (house.building?.storey && overGround && groundFloor(house)?.id === fields.id) house.building.storey--
    const below = house.floors[house.floors.findIndex((floor) => floor.id === fields.id) - 1]
    for (const o of house.objects) if (o.floor === below?.id) fitStairs(house, o)
  }
  const what = fields.type && fields.type !== fields.id ? `${String(fields.type)} ` : ''
  const where = fields.position
    ? ` at ${brief(fields.position)}${kind === 'object' && fields.floor ? ` on "${String(fields.floor)}"` : ''}`
    : ''
  return { ids: [String(fields.id), ...wired], kind, text: `added ${what}"${String(fields.id)}"${where}` }
}

function remove(house: House, op: CleanOp): Done {
  const found = find(house, op.id)
  if (!found) throw new OpError(unknownId(house, op.id))
  const { kind, id } = found
  const list = listOf(house, found)
  if (!list) throw new OpError(`"${id}" can't be removed`)
  const before = { ...house, floors: [...house.floors], objects: [...house.objects] }
  list.splice(
    list.findIndex((item) => item.id === id),
    1,
  )
  let extra = ''
  const moved: string[] = []
  if (kind === 'floor') {
    if (house.floors.length) moved.push(...lowerRoofs(before, house, found.item))
    // A flat begins one storey higher without its lowest floor, unless the next one comes down in its place.
    const next = house.floors[before.floors.indexOf(found.item)]
    const lowest = groundFloor(before) === found.item && floorElevation(before, id) >= 0
    if (house.building && lowest && next?.elevation !== undefined) house.building.storey++
    const count = house.objects.length
    house.objects = house.objects.filter((o) => o.floor !== id)
    extra = ` with ${count - house.objects.length} objects on it`
    if (house.lines) house.lines = house.lines.filter((line) => line.floor !== id)
    if (house.underlays) house.underlays = house.underlays.filter((one) => one.floor !== id)
    // What somebody had put on another floor is all there is of a build: that is where it is now.
    if (house.builds)
      house.builds = house.builds.flatMap((one) => {
        if (one.floor !== id) return [one]
        const { floor: _, ...rest } = one
        const [left] = thingsOfBuild(house, one)
        return left ? [{ ...rest, ...(left.floor !== undefined && { floor: left.floor }) }] : []
      })
  }
  if (!house.lines?.length) delete house.lines
  if (kind === 'circuit') for (const o of house.objects) if (o.circuit === id) delete o.circuit
  if (!house.circuits?.length) delete house.circuits
  if (!house.underlays?.length) delete house.underlays
  // What was plugged in there looks for the nearest one again.
  const left = new Set(house.objects.map((o) => o.id))
  for (const gone of before.objects) if (!left.has(gone.id) && isOutlet(gone.type)) unplug(house, gone)
  return { ids: [id, ...moved], kind, text: `removed ${id}${extra}` }
}

/** Nothing is plugged into this one any more, unless it still is an outlet. */
function unplug(house: House, outlet: HouseObject) {
  const there = house.objects.includes(outlet)
  if (there && isPlug(outlet.type)) return
  for (const o of house.objects) if (o.outlet === outlet.id) delete o.outlet
  if (there && outlet.type === 'fusebox') delete outlet.circuit
}

/** `outlets` of a circuit are not in the format: every one of them has its circuit. The ids of those that changed. */
function wireUp(house: House, item: Bag, id: string): string[] {
  const { outlets } = item
  delete item.outlets
  if (outlets === undefined) return []
  if (!Array.isArray(outlets) || !outlets.every((one) => typeof one === 'string')) {
    throw new OpError('outlets must be a list of ids of sockets, lightswitches and lampoutlets')
  }
  const wanted = new Set(
    outlets.map((one: string) => {
      const found = find(house, one, 'object')
      if (!found) throw new OpError(unknownId(house, one, 'object'))
      return found.id
    }),
  )
  return house.objects.flatMap((o) => {
    if (wanted.has(o.id) === (o.circuit === id)) return []
    if (wanted.has(o.id)) o.circuit = id
    else delete o.circuit
    return [o.id]
  })
}

/**
 * Moves or drops things that stood on an object which was moved, turned, resized or removed.
 * Walks bottom-to-top so multi-level stacks (candles on presents on a desk) follow together.
 */
function carryResting(before: House, after: House, repositioned: Set<string>, changed: string[]): void {
  const bases = new Map(
    before.objects.flatMap((o) => (standsOn(before, o) ? [[o.id, standsOn(before, o)!] as const] : [])),
  )
  if (!bases.size) return

  const afterById = new Map(after.objects.map((o) => [o.id, o]))
  const heights = new Map(before.objects.flatMap((o) => (bases.has(o.id) ? [[o, liftOf(before, o)] as const] : [])))
  const ordered = [...heights].sort((a, b) => a[1] - b[1])

  const round2 = (n: number) => Math.round(n * 100) / 100 + 0
  /** Where the cables of the object at hand end before it moves; they follow it as with a `set`. */
  let end: P3 | undefined
  const moved = (o: HouseObject, floor: string | undefined) => {
    changed.push(o.id, ...(end && o.floor === floor ? followLines(after, o, end) : []))
  }
  const drop = (o: HouseObject) => {
    const def = CATALOG[o.type]?.lift
    delete o.stands
    if (def === undefined) delete o.lift
    else o.lift = def
    moved(o, o.floor)
  }
  /** Turned and moved with what is under it. False: it isn't over that any more. */
  const follow = (cur: HouseObject, was: HouseObject, old: HouseObject, base: HouseObject, anyway = false): boolean => {
    const turn = ((base.rotation - old.rotation) * Math.PI) / 180
    const [dx, dy] = [was.position[0] - old.position[0], was.position[1] - old.position[1]]
    const position: P2 = [
      round2(base.position[0] + dx * Math.cos(turn) - dy * Math.sin(turn)),
      round2(base.position[1] + dx * Math.sin(turn) + dy * Math.cos(turn)),
    ]
    if (!anyway && !onFootprint(position, base)) return false
    if (same([old.position, old.rotation], [base.position, base.rotation])) return true
    cur.position = position
    cur.rotation = normalRotation(was.rotation + base.rotation - old.rotation)
    return true
  }
  /** Says what it stands on: the same surface as before, or the one nearest to that when it is gone. */
  const putOn = (cur: HouseObject, base: HouseObject, stands: string | undefined, height: number) => {
    if (base.floor === undefined) delete cur.floor
    else cur.floor = base.floor
    const name = stands === undefined ? undefined : readStands(stands).name
    if (stands !== undefined && restNamed(base, name)) cur.stands = stands
    else {
      // By its height alone nobody knows on what of it: on its top, as always.
      const rests = stands === undefined ? [] : restsOf(base)
      const next = rests.sort((a, b) => Math.abs(a.height - height) - Math.abs(b.height - height))[0]
      cur.stands = next?.name === undefined ? base.id : `${base.id}/${next.name}`
    }
    delete cur.lift
  }

  for (const [oldObj, height] of ordered) {
    if (repositioned.has(oldObj.id)) continue
    const cur = afterById.get(oldObj.id)
    if (!cur) continue
    const { base: oldBase, stands } = bases.get(oldObj.id)!
    const newBase = afterById.get(oldBase.id)
    const { floor } = cur
    end = after.lines && anchorOf(before, oldObj)

    if (newBase) {
      const above = height - liftOf(before, oldBase)
      // A piece from a file that nobody has read here: how large it is and what boards it has is known later.
      if (cur.stands !== undefined && isUnread(newBase)) {
        const was = structuredClone(cur.position)
        follow(cur, oldObj, oldBase, newBase, true)
        if (!same(was, cur.position) || newBase.floor !== oldBase.floor) {
          if (newBase.floor === undefined) delete cur.floor
          else cur.floor = newBase.floor
          moved(cur, floor)
        }
        continue
      }
      if (!follow(cur, oldObj, oldBase, newBase)) {
        drop(cur)
        continue
      }
      const rest = restNamed(newBase, stands === undefined ? undefined : readStands(stands).name)
      const now = liftOf(after, newBase) + (rest?.height ?? 0)
      // Without a word it may lie at a height it had in an older version.
      const was = stands === undefined ? topOf(before, oldBase) : height
      const isMoved = !same(
        [newBase.position, newBase.rotation, newBase.floor],
        [oldBase.position, oldBase.rotation, oldBase.floor],
      )
      if (rest && !isMoved && Math.abs(now - was) < 1e-6) continue
      putOn(cur, newBase, stands, above)
      moved(cur, floor)
      continue
    }

    // The direct base was removed: land on the nearest surviving ancestor under it, or on the floor.
    // Flat things that lie in each other each count as the base of the other.
    const seen = new Set([oldObj.id, oldBase.id])
    let ancestor = bases.get(oldBase.id)
    while (ancestor && !seen.has(ancestor.base.id) && !afterById.has(ancestor.base.id)) {
      seen.add(ancestor.base.id)
      ancestor = bases.get(ancestor.base.id)
    }
    const surviving = ancestor && !seen.has(ancestor.base.id) && afterById.get(ancestor.base.id)
    if (surviving && follow(cur, oldObj, ancestor!.base, surviving)) {
      putOn(cur, surviving, ancestor!.stands, 0)
      moved(cur, floor)
    } else drop(cur)
  }
}

/**
 * After some things were made anew (`own`): what stood on them goes along or comes down, and what was plugged in there looks for another
 * outlet. `changed`: the ids of those; `dropped`: of the things of their own whose base is gone.
 */
export function settled(before: House, after: House, own: ReadonlySet<string>) {
  const house: House = {
    ...after,
    objects: after.objects.map((one) => ({ ...one })),
    ...(after.lines && { lines: structuredClone(after.lines) }),
  }
  const changed = followAll(before, house, own)
  carryResting(before, house, new Set(own), changed)
  const there = new Set(house.objects.map(({ id }) => id))
  for (const { id, type } of before.objects)
    if (!there.has(id) && isOutlet(type))
      for (const one of house.objects)
        if (one.outlet === id) {
          delete one.outlet
          changed.push(one.id)
        }
  const dropped = house.objects.filter(({ id, stands }) => stands !== undefined && own.has(id) && !there.has(readStands(stands).id)) // prettier-ignore
  for (const one of dropped) delete one.stands
  return { house, changed: [...new Set(changed)], dropped: dropped.map(({ id }) => id) }
}

/** The kinds of things an `add` can name; anything else in `kind` is meant as the type. */
const KIND_WORDS = [
  'line',
  'circuit',
  'wall',
  'room',
  'zone',
  'floor',
  'roof',
  'opening',
  'roofItem',
  'object',
  'underlay',
]

/** "kind": "door" says the type, too; when both are there and differ, nobody can know which is meant. */
function withType(item: Bag): Bag {
  const { kind, type } = item
  if (typeof kind !== 'string' || KIND_WORDS.includes(kind)) return item
  if (type !== undefined && type !== kind) {
    throw new OpError(`"kind": "${kind}" and "type": ${JSON.stringify(type)} don't go together: only give the type`)
  }
  const { kind: _, ...rest } = item
  return { ...rest, type: kind }
}

/** What says by itself where something goes. */
const WHERE = ['room', 'under', 'next_to', 'on', 'above', 'outside'] satisfies (keyof Place)[]
/** "on" a table is a place; on: true is a lamp. */
const isWhere = (item: Bag, key: string): boolean => key in item && (key !== 'on' || typeof item.on === 'string')

/** What something can be added to. */
const PARENTS = ['floor', 'wall', 'roof', 'room', 'zone'] as const

/** The list an `add` goes to, and what kind of thing it is. */
function target(house: House, { to, item: given }: CleanOp) {
  const item = withType(given)
  const wanted = to === undefined ? undefined : String(to)
  const isObject = typeof item.type === 'string' && Object.hasOwn(CATALOG, item.type)
  const result = (kind: Kind, list: unknown[], parent?: Found, extra: Bag = {}) => {
    const { kind: _, ...rest } = item
    const { fields, place } = tidy({ ...extra, ...rest }, kind)
    return { kind, list: list as Bag[], fields, place, parent }
  }
  if (wanted === 'objects' || wanted === 'outside' || (wanted === undefined && isObject)) {
    return result('object', house.objects)
  }
  const isLine = (LINE_TYPES as readonly unknown[]).includes(item.type)
  if (wanted === 'lines' || (isLine && (wanted === undefined || find(house, wanted, 'floor')))) {
    return result(
      'line',
      (house.lines ??= []),
      undefined,
      isLine && wanted !== 'lines' && wanted ? { floor: wanted } : {},
    )
  }
  if (wanted === 'circuits' || (wanted === undefined && item.kind === 'circuit')) {
    return result('circuit', (house.circuits ??= []))
  }
  // It is no reserved word: a floor in a house from before may have it as its id.
  const listed =
    wanted === 'underlays' &&
    !entries(house).some(({ id, kind }) => id === wanted && PARENTS.some((one) => one === kind))
  if (listed || (item.kind === 'underlay' && (!wanted || find(house, wanted, 'floor')))) {
    const floor = listed ? undefined : wanted
    return result(
      'underlay',
      (house.underlays ??= []),
      undefined,
      floor ? { floor: find(house, floor, 'floor')!.id } : {},
    )
  }
  if (wanted === 'roofs') return result('roof', house.roofs)
  if (wanted === 'zones' || wanted === 'scene') return result('zone', house.scene.zones)
  if (wanted === 'floors') return result('floor', house.floors)

  const parent = wanted === undefined ? undefined : find(house, wanted, ...PARENTS)
  if (!parent) {
    const known =
      'to must be "objects", "lines", "circuits", "roofs", "zones", "underlays", or the id of a floor, a wall (openings) or a roof (items)'
    const near = wanted
      ? closest(
          wanted,
          entries(house).map((e) => e.id),
        )
      : []
    throw new OpError(
      `${known}${wanted ? `, got "${wanted}"` : ''}${near.length ? `; did you mean ${near.join(', ')}?` : ''}`,
    )
  }
  switch (parent.kind) {
    case 'wall':
      return result('opening', parent.item.openings, parent)
    case 'roof':
      return result('roofItem', parent.item.items, parent)
    case 'zone':
    case 'room':
      // "add a chair to the kitchen"
      if (!item.place && !item.position && !item.room && !item.next_to) {
        return result('object', house.objects, undefined, { room: parent.id })
      }
      item.place = parsed(item.place)
      if (isBag(item.place) && !WHERE.some((key) => isWhere(item, key) || key in (item.place as Bag))) {
        item.place = { ...item.place, room: parent.id }
      }
      return result('object', house.objects, undefined, parent.kind === 'room' ? { floor: parent.floor.id } : {})
    case 'floor':
      if (isObject) return result('object', house.objects, undefined, { floor: parent.id })
      if (item.kind === 'wall' || ('from' in item && 'to' in item)) return result('wall', parent.item.walls, parent)
      if (item.kind === 'room' || 'outline' in item) return result('room', parent.item.rooms, parent)
      throw new OpError('on a floor say what to add: "kind": "wall" (from, to) or "room" (outline)')
  }
}

/** Fills in what a new thing needs and nobody said. */
function complete(house: House, kind: Kind, item: Bag, parent: Found | undefined) {
  const fill = (values: object) => {
    for (const [key, value] of Object.entries(values)) if (item[key] === undefined) item[key] = structuredClone(value)
  }
  switch (kind) {
    case 'object':
      return // `settle` does it: the rotation follows from the place
    case 'circuit':
      return fill({ name: item.id, fuse: 16, wire: wireFor(typeof item.fuse === 'number' ? item.fuse : 16) })
    case 'line': {
      const first =
        Array.isArray(item.stops) && typeof item.stops[0] === 'string' && find(house, item.stops[0], 'object')
      fill({ floor: (first && first.item.floor) || groundFloor(house)?.id, state: 'guessed' })
      return lay(house, item, String(item.floor))
    }
    case 'opening': {
      const { item: wall, floor } = parent as Extract<Found, { kind: 'wall' }>
      if (item.type === undefined) {
        throw new OpError(`an opening needs a type: ${Object.keys(OPENING_DEFAULTS).join(', ')}`)
      }
      fill(OPENING_DEFAULTS[item.type as Opening['type']] ?? {})
      return fill({ at: freeAt(floor, wall, item as unknown as Opening) })
    }
    case 'wall': {
      const { walls } = (parent as { item: Floor }).item
      fill({ exterior: false, openings: [] })
      const like = walls.find((w) => w.exterior === item.exterior)
      fill({ thickness: like?.thickness ?? (item.exterior ? 0.3 : 0.12) })
      if (item.exterior && like?.surface) fill({ surface: like.surface })
      return
    }
    case 'room': {
      const { item: floor } = parent as { item: Floor }
      if (item.outline === undefined) item.outline = around(floor, item.at ?? item.position)
      delete item.at
      delete item.position
      const like = floor.rooms[0]
      fill({ name: item.id, floor: like?.floor ?? 'parquet', walls: like?.walls ?? '#f0e6d6' })
      return counterClockwise(item as unknown as Room)
    }
    case 'underlay': {
      fit(item)
      const [w, s, e, n] = house.scene.plot
      return fill({ position: [(w + e) / 2, (s + n) / 2] })
    }
    case 'zone':
      fill({ name: item.id, surface: 'paving' })
      return counterClockwise(item as unknown as Zone)
    case 'floor':
      return fill({ name: item.id, height: 2.5, walls: [], rooms: [] })
    case 'roof': {
      const like = house.roofs[0]
      return fill({
        type: 'gable',
        pitch: USUAL_PITCH[item.type as Roof['type']] ?? 40,
        overhang: 0.4,
        surface: like?.surface ?? 'rooftiles',
        items: [],
      })
    }
    case 'roofItem': {
      const [w, s, e, n] = (parent as { item: Roof }).item.rect
      if (item.position === undefined)
        throw new OpError(`${String(item.id)}: needs a position on the roof, x ${w} to ${e}, y ${s} to ${n}`)
      return fill({ size: ROOF_ITEM_SIZES[item.type as RoofItem['type']] ?? [1, 1] })
    }
  }
}

/** The outline of a room of which only a point inside is given. */
function around(floor: Floor, at: unknown): P2[] | undefined {
  if (at === undefined) return undefined
  const point = parsed(at)
  if (!Array.isArray(point) || point.length !== 2 || !point.every((n) => typeof n === 'number' && Number.isFinite(n)))
    throw new OpError('a room takes an outline, or at: [x, y], a point inside its walls')
  const there = roomAt(floor, point as P2)
  if (there) throw new OpError(`"${there.id}" is at [${point.join(', ')}] already: remove it first, or set its outline`)
  try {
    return outlineAround(floor, point as P2)
  } catch (error) {
    throw new OpError((error as Error).message)
  }
}

/** `stops` are not in the format: the way through them is laid at right angles, in the walls. */
function lay(house: House, item: Bag, floor: string) {
  const { stops, over } = item
  delete item.stops
  delete item.over
  if (stops === undefined) return
  const point = (stop: unknown) =>
    typeof stop === 'string' || (Array.isArray(stop) && stop.length === 3 && stop.every(Number.isFinite))
  if (!Array.isArray(stops) || stops.length < 2 || !stops.every(point)) {
    throw new OpError('stops must be at least 2 ids of things or points [x, y, height above the floor]')
  }
  const own = String(item.floor ?? floor)
  if (!find(house, own, 'floor')) throw new OpError(unknownId(house, own, 'floor'))
  for (const stop of stops) {
    if (typeof stop === 'string' && !find(house, stop, 'object')) throw new OpError(unknownId(house, stop, 'object'))
  }
  item.path = routeStops(house, own, stops as (P3 | string)[], { over: over === 'floor' ? 'floor' : 'ceiling' })
}

/** `points` of the picture and where they belong are not in the format: size, position and rotation follow from them. */
function fit(item: Bag) {
  const { picture, points, onto, metres, ...rest } = item
  if ([picture, points, onto, metres].every((one) => one === undefined)) return
  for (const key of ['picture', 'points', 'onto', 'metres']) delete item[key]
  try {
    Object.assign(item, fitUnderlay(readFit({ picture, points, onto, metres })), rest)
  } catch (error) {
    throw new OpError((error as Error).message)
  }
}

/** The free middle of an opening nearest to the wall's middle, staying clear of intersecting walls where possible. */
function freeAt(floor: Floor, wall: Wall, opening: Opening): number {
  const length = wallLength(wall)
  const middle = length / 2
  const blocked = wallJunctions(floor, wall)
  const fits = (at: number, checkWalls: boolean) =>
    !wall.openings.some((other) => openingsOverlap({ ...opening, at }, other)) &&
    (!checkWalls ||
      !blocked.some((hit) => at - opening.width / 2 < hit.to - 0.01 && at + opening.width / 2 > hit.from + 0.01))
  for (const checkWalls of [true, false]) {
    for (let off = 0; off <= middle - opening.width / 2 + 1e-6; off += 0.1) {
      for (const at of [middle - off, middle + off]) {
        if (at - opening.width / 2 < -1e-6 || at + opening.width / 2 > length + 1e-6) continue
        if (fits(at, checkWalls)) return Math.round(at * 100) / 100
      }
    }
  }
  return Math.round(middle * 100) / 100
}

/** Applies a place and tidies the rotation. What the op itself says about rotation and height wins. */
function settle(house: House, object: HouseObject, fields: Bag, given: Places | undefined, height?: number) {
  let place = Array.isArray(given) && given.length === 1 ? (given[0] as Place) : (given as Place | undefined)
  // Where it stands says where it is, unless other words do.
  const turns = {
    ...(place?.facing !== undefined && { facing: place.facing }),
    ...(place?.turn !== undefined && { turn: place.turn }),
  }
  const isTurn = !place || Object.keys(place).every((key) => key in turns)
  if (isTurn || (isGiven(fields.stands) && !Array.isArray(place) && place?.on === undefined)) {
    const onto = { ...putOnto(house, object, fields), ...turns }
    place = Object.keys(onto).length ? onto : undefined
  }
  // An exact spot wins over a free one in the room; the room then only says on which floor.
  const exact =
    Array.isArray(fields.position) &&
    place?.room !== undefined &&
    Object.keys(place).every((key) => key === 'room' || key === 'facing')
  if (exact) {
    const found = find(house, String(place!.room), 'room', 'zone')
    if (!found) throw new OpError(`place.room: ${unknownId(house, place!.room, 'room', 'zone')}`)
    if (found.kind === 'room') object.floor = found.floor.id
    else delete object.floor
    place = place!.facing === undefined ? undefined : { facing: place!.facing }
  }
  if (place) {
    if (object.floor !== undefined && !house.floors.some(({ id }) => id === object.floor))
      throw new OpError(
        `${object.id}: ${unknownId(house, object.floor, 'floor')}; a new one is added before what is on it`,
      )
    // A wall and a point: the spot at that wall nearest to it.
    const near = place.against && Array.isArray(fields.position) ? (fields.position as P2) : undefined
    // Only what is wrong with the object itself: a later op may still put the rest right, or bring what it is wired to.
    const probe = { ...object, position: near ?? [0, 0], rotation: 0, outlet: undefined, circuit: undefined }
    const others = validateHouse({ ...house, objects: [] })
    if (validateHouse({ ...house, objects: [probe] }).some((problem) => !others.includes(problem))) {
      // Its size or that point can't be trusted; the check at the end says what is wrong with it.
      object.position ??= [0, 0]
      object.rotation ??= 0
      if (height !== undefined) hangAt(house, object, height)
      return
    }
    const spot = resolvePlace(house, { ...object, rotation: object.rotation ?? 0 } as Placeable, place, near)
    object.position = spot.position
    if (typeof fields.rotation !== 'number') object.rotation = spot.rotation
    if (spot.floor === undefined) delete object.floor
    else object.floor = spot.floor
    if (typeof fields.lift !== 'number') {
      if (spot.lift === undefined) delete object.lift
      else object.lift = spot.lift
      if (spot.stands === undefined) delete object.stands
      else object.stands = spot.stands
    }
  }
  // Only now its floor is known.
  if (height !== undefined) hangAt(house, object, height)
  object.rotation ??= 0
  // A height that is just that of a table means the table.
  if (typeof object.lift === 'number' && isGiven(fields.lift) && Array.isArray(object.position)) {
    const stands = standsOn(house, object)?.stands
    if (stands !== undefined) {
      object.stands = stands
      delete object.lift
    }
  }
  if (typeof object.rotation === 'number') object.rotation = normalRotation(object.rotation)
  // Computed numbers: a tenth of a millimetre means nothing here.
  if (Array.isArray(object.position) && object.position.every((v) => typeof v === 'number')) {
    object.position = object.position.map((v) => Math.round(v * 100) / 100 + 0) as P2
  }
}

/** Places it as large as it is there: on which floor that is, is only known once it has a place. */
function stand(
  house: House,
  object: HouseObject,
  fields: Bag,
  place: Places | undefined,
  height: number | undefined,
  guests: Guests,
) {
  guests.enter(object)
  settle(house, object, fields, place, height)
  if (guests.isOther(object)) {
    guests.leave(object)
    guests.enter(object)
    settle(house, object, fields, place, height)
  }
  for (const one of [place ?? []].flat() as Place[]) guests.placed(object, one)
}

/** How high it is says its `lift` or what it stands on: what is new takes the place of the other. */
function keepOneHeight(object: HouseObject, fields: Bag) {
  if (isGiven(fields.stands)) delete object.lift
  else if ('lift' in fields) delete object.stands
}

/** From a file that has not been read: its size and its boards aren't known. */
const isUnread = ({ from, parts }: HouseObject) => from !== undefined && !parts

/** Puts it on what its `stands` says: where it is on the plan, or in the middle of that. */
function putOnto(house: House, object: HouseObject, fields: Bag): Place | undefined {
  if (typeof object.stands !== 'string') return undefined
  if (['hung', 'ceiling'].includes(CATALOG[object.type]?.stands ?? 'free')) {
    if (isGiven(fields.stands))
      throw new OpError(`${object.id}: a ${object.type} hangs, it stands on nothing: give its lift`)
    delete object.stands
    return undefined
  }
  if (isGiven(fields.stands)) {
    const others = { ...house, objects: house.objects.filter((o) => o !== object) }
    const { base, rest, stands } = restFor(others, object.stands, `${object.id}: stands`)
    if (isUnder(house, object, base)) throw new OpError(`${object.id}: ${base.id} stands on it itself`)
    object.stands = stands
    const isThere = Array.isArray(object.position) && isOver(base, rest, object.position, 0.05)
    if (!isThere) {
      if (isGiven(fields.position))
        throw new OpError(`${object.id}: ${brief(fields.position)} is not over ${stands}, on which it is to stand`)
      return { on: stands }
    }
    if (base.floor === undefined) delete object.floor
    else object.floor = base.floor
    return undefined
  }
  const base = restsOn(house, object)
  if (!base || isUnread(base)) return undefined
  if (onFootprint(object.position, base) && base.floor === object.floor) {
    // Beside its board, but still over the piece: on the next one down.
    const { name } = readStands(object.stands)
    const own = restNamed(base, name)
    if (!own || isOver(base, own, object.position, 0.05)) return undefined
    const lower = restsOf(base).find((one) => one.height < own.height && isOver(base, one, object.position))
    if (lower) object.stands = lower.name === undefined ? base.id : `${base.id}/${lower.name}`
    return undefined
  }
  // Pushed off it: on what is as high beside it, or down to the floor.
  const { stands: _, ...free } = object
  const next = standsOn(house, { ...free, lift: liftOf(house, object) })?.stands
  if (next === undefined) delete object.stands
  else object.stands = next
  return undefined
}

const OF_FILE = ['options', 'seed', 'look', 'changes'] as const
/** What a thing says it is. Of which building it is a part is a matter of where it stands. */
const SAID = ['as', 'solid'] as const
/** The looks of a piece come from its programs, from its parts alone or from a file: what is new takes the place of the rest. */
function keepOneSource(object: HouseObject, before: Partial<HouseObject>, fields: Bag) {
  if (isGiven(fields.from)) {
    if (!isGiven(fields.parts)) delete object.parts
    if (!isGiven(fields.recipe)) delete object.recipe
    // Another file has other options and is another product with another mass, and what it makes is another thing.
    if (fields.from !== before.from)
      for (const key of [...OF_FILE, 'product', 'mass', ...SAID] as const)
        if (key !== 'look' && !isGiven(fields[key])) delete object[key]
    return
  }
  // Other parts than its programs make: they would undo that.
  if (fields.parts !== undefined && fields.recipe === undefined) delete object.recipe
  if (isGiven(fields.parts)) delete object.from
  if (object.from === undefined) for (const key of OF_FILE) if (!isGiven(fields[key])) delete object[key]
}
const isGiven = (value: unknown) => value !== undefined && value !== null

/** A new type brings its own size and colors; the old ones would look odd on it. */
function resetForType(found: Found, fields: Bag) {
  if (found.kind === 'object') {
    for (const key of LOOKS) delete found.item[key]
    // Its doors were those of the other type.
    delete found.item.open
    if (isOutlet(String(fields.type))) delete found.item.outlet
    if (fields.type === 'fusebox') delete found.item.circuit
  }
  if (found.kind === 'opening') {
    const nextType = fields.type as Opening['type']
    const defaults = OPENING_DEFAULTS[nextType]
    if (!defaults) return
    const prevType = found.item.type
    const isWindow = nextType === 'window'
    const involvesGarage = prevType === 'garage' || nextType === 'garage'
    if (isWindow !== (prevType === 'window') || involvesGarage) {
      found.item.sill = defaults.sill!
      found.item.height = defaults.height!
    }
    if (involvesGarage && fields.width === undefined && defaults.width !== undefined) {
      const width = defaults.width
      const at = typeof fields.at === 'number' ? fields.at : found.item.at
      const probe: Opening = {
        ...found.item,
        type: nextType,
        at,
        width,
        sill: typeof fields.sill === 'number' ? fields.sill : found.item.sill,
        height: typeof fields.height === 'number' ? fields.height : found.item.height,
      }
      const fitsWall = at - width / 2 >= -0.001 && at + width / 2 <= wallLength(found.wall) + 0.001
      const clear = !found.wall.openings.some((other) => other.id !== found.item.id && openingsOverlap(probe, other))
      if (fitsWall && clear) found.item.width = width
    }
    if (nextType !== 'window') delete found.item.shutters
    if (nextType === 'garage') {
      delete found.item.arch
      delete found.item.round
      delete found.item.trim
    }
    if (nextType !== 'door') delete found.item.hinge
    if (nextType !== 'window' && nextType !== 'glassdoor') delete found.item.panes
    if (nextType === 'window' || nextType === 'passage') delete found.item.open
  }
}

function counterClockwise(item: { outline: P2[] }) {
  // "rect" is not in the format, but a rectangle is what most rooms are.
  const { rect } = item as { rect?: Rect }
  if (!item.outline && Array.isArray(rect) && rect.length === 4) {
    const [w, s, e, n] = rect
    item.outline = [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
    ]
    delete (item as { rect?: Rect }).rect
  }
  if (Array.isArray(item.outline) && item.outline.every((p) => Array.isArray(p) && p.length === 2)) {
    item.outline = dedupeOutline(item.outline)
    if (area(item.outline) < 0) item.outline.reverse()
  }
}

/** Refuses fields that have no effect on the target's type, telling what to do instead. */
function checkEffectiveFields(kind: Kind, id: string, fields: Bag, type: string | undefined, from?: unknown): void {
  if (kind === 'roof') {
    const of = { type: type as Roof['type'] }
    if (isGiven(fields.ridge) && !hasRidge(of)) {
      throw new OpError(
        `${id}: "ridge" only applies to a gable, gambrel or barrel roof (a ${type ?? 'non-gable'} roof has no ridge direction to choose)`,
      )
    }
    for (const key of ['steep', 'kink']) {
      if (isGiven(fields[key]) && !isKinked(of))
        throw new OpError(`${id}: "${key}" only applies to a mansard or gambrel roof; a ${type} roof has its pitch`)
    }
    if (fields.fall !== undefined && fields.fall !== null && type !== 'shed') {
      throw new OpError(`${id}: "fall" only applies to a shed roof`)
    }
  }
  if (kind === 'opening' && type === 'garage' && isGiven(fields.trim) && fields.trim !== 'none') {
    throw new OpError(`${id}: "trim" does not apply to a garage door`)
  }
  if (
    kind === 'object' &&
    type === 'custom' &&
    // A whole piece may still have one from before; its parts have the colors.
    fields.parts === undefined &&
    ((fields.surface !== undefined && fields.surface !== null) ||
      (fields.accent !== undefined && fields.accent !== null))
  ) {
    if (isGiven(from)) throw new OpError(`${id}: its colors are in the file ${brief(from)}: set those of its options`)
    throw new OpError(
      `${id}: the color of a designed ("custom") piece is in its parts; change the surface of its parts instead`,
    )
  }
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function freeId(base: string, taken: Set<string>): string {
  let id = base
  // Also skip "underlays": left out of RESERVED so older houses stay valid, yet new ids shouldn't shadow `to: "underlays"`.
  for (let i = 2; taken.has(id) || RESERVED.includes(id) || id === 'underlays'; i++) id = `${base}-${i}`
  return id
}

const isPath = (value: unknown): value is P3[] =>
  Array.isArray(value) && value.length > 1 && value.every((p) => Array.isArray(p) && p.length === 3)

/** What happened to a field, in a few words: what is long is told by what one can tell apart. */
export function fieldChange(key: string, before: unknown, now: unknown): string {
  if (key === 'path' && isPath(before) && isPath(now)) {
    const [was, is] = [before, now].map((path) => `${Math.round(lineLength(path) * 100) / 100} m`)
    return was === is ? `takes another way, ${is} as before` : `takes another way, ${was} -> ${is}`
  }
  if (key === 'parts' && Array.isArray(before) && Array.isArray(now)) {
    const old = before.map((part) => JSON.stringify(part))
    const other = now.filter((part, i) => JSON.stringify(part) !== old[i]).length
    return before.length === now.length
      ? `${other} of ${now.length} parts changed`
      : `parts ${before.length} -> ${now.length}`
  }
  const [was, is] = [brief(before), brief(now)]
  return was === is ? `${key} changed` : `${key} ${was} -> ${is}`
}

export function brief(value: unknown): string {
  if (value === undefined) return 'default'
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > 60 ? `${text.slice(0, 57)}...` : text
}
