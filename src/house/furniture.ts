import { CATALOG, objectSize } from './catalog.js'
import { slug } from './edit.js'
import { type Keep, forgiving, freeName, readObject } from './keep.js'
import { groupOf } from './names.js'
import {
  atFace,
  depthAt,
  type Face,
  faceOff,
  faceT,
  type Place,
  type Placeable,
  type Placement,
  openingRooms,
  placementWarnings,
  resolvePlace,
  roomFaces,
  slide,
} from './place.js'
import { bounds, floorElevation, groundFloor, pointInPolygon, roomAt } from './plan.js'
import { isMaterial, picturesOf } from './pattern.js'
import { saidByFile } from './props.js'
import { restsOn } from './rests.js'
import type { Floor, House, HouseObject, P2, PhotoMaterial, Room, Side, View } from './schema.js'
import { isRecord } from './shapes.js'
import { validateObject } from './validate.js'

/** A piece of furniture without a place: everything that makes its looks. */
export type Piece = Pick<
  HouseObject,
  | 'type'
  | 'as'
  | 'solid'
  | 'name'
  | 'size'
  | 'surface'
  | 'accent'
  | 'parts'
  | 'recipe'
  | 'from'
  | 'options'
  | 'seed'
  | 'look'
  | 'changes'
  | 'lift'
  | 'species'
  | 'turn'
  | 'power'
  | 'product'
  | 'mass'
  | 'note'
> & {
  /** The drawn patterns and the photos it uses, which belong to a house: so they go along with it. */
  patterns?: Record<string, PhotoMaterial>
  /** It belongs outside, as `outdoor` of the catalog says it of its types. For where it is put first: a thing in a house has no such field. */
  outdoor?: boolean
}

/** The fields of a thing in a house: without what only a piece has. */
export const thingOf = ({ patterns: _, outdoor: __, ...looks }: Piece) => looks

/** One of the person's own pieces, usable in every house. */
export interface Template extends Piece {
  id: string
  name: string
}

/** Whether it belongs outside: as it says itself, else as its type does. */
export const isOutdoor = ({ type, outdoor }: Pick<Piece, 'type' | 'outdoor'>): boolean =>
  outdoor ?? CATALOG[type]?.outdoor === true

const LOOKS = [
  'type',
  'as',
  'solid',
  'size',
  'surface',
  'accent',
  'parts',
  'recipe',
  'from',
  'options',
  'seed',
  'look',
  'changes',
  'lift',
  'species',
  'turn',
  'power',
  'product',
  'mass',
] as const

/** The looks of an object, without where it stands and without its note, which is about that one. A prop goes on naming its file; `freezeHouse` makes a copy of it. */
export function pieceOf(object: HouseObject, house?: House): Piece {
  const piece = structuredClone(
    Object.fromEntries(LOOKS.flatMap((key) => (object[key] === undefined ? [] : [[key, object[key]]]))),
  ) as unknown as Piece
  if (piece.from !== undefined) delete piece.parts
  // What its file says it says again, wherever the copy goes.
  for (const key of saidByFile(object)) delete piece[key as keyof Piece]
  // The height of the table it stands on doesn't belong to it.
  if (house && restsOn(house, object)) delete piece.lift
  const patterns = house && picturesOf(house, object)
  if (patterns && Object.keys(patterns).length) piece.patterns = structuredClone(patterns)
  return piece
}

/** The person's own furniture: one key per piece. Houses have copies, so nothing here ever changes a house. */
export class Furniture {
  #storage: Keep
  /** Before the id of every key. */
  #prefix: string
  #listeners = new Set<() => void>()

  constructor(storage: Keep, prefix = 'formhouse:furniture:') {
    this.#storage = forgiving(storage)
    this.#prefix = prefix
  }

  /** By name; what can't be read is left out. */
  list(): Template[] {
    return this.#storage
      .keys()
      .filter((key) => key.startsWith(this.#prefix))
      .flatMap((key) => {
        const { version: _, ...template } = readObject(this.#storage.getItem(key)) ?? {}
        if (template.id !== key.slice(this.#prefix.length) || typeof template.name !== 'string') return []
        const { id, patterns, ...piece } = template
        if (validateObject(thingOf(piece as Piece)).length) return []
        // A pattern that no house would take is left out; the piece shows without it.
        const good = Object.entries(isRecord(patterns) ? patterns : {}).filter(([name, one]) => isMaterial(name, one))
        return [{ ...piece, id, ...(good.length && { patterns: Object.fromEntries(good) }) } as Template]
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** By id or name. */
  find(ref: string): Template | undefined {
    const wanted = ref.trim().toLowerCase()
    const list = this.list()
    return list.find((t) => t.id === ref) ?? list.find((t) => t.name.toLowerCase() === wanted)
  }

  /** Keeps a piece under a name. `replace`: instead of the one with this name, else it gets a number. */
  add(piece: Piece, name: string, { replace = false } = {}): Template {
    const list = this.list()
    const old = replace ? list.find((t) => t.name.toLowerCase() === name.trim().toLowerCase()) : undefined
    const free =
      old?.name ??
      freeName(
        name.trim() || piece.type,
        list.map((t) => t.name),
      )
    const id = old?.id ?? this.#freeId(free)
    const template = { ...structuredClone(piece), id, name: free }
    this.put(template)
    return template
  }

  /** Writes a template as it is: a new name, or back after `remove`. */
  put(template: Template): void {
    this.#storage.setItem(this.#prefix + template.id, JSON.stringify({ version: 1, ...template }))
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

  /** "my-…", so it is never mistaken for a catalog type. */
  #freeId(name: string): string {
    const base = `my-${slug(name) || 'piece'}`
    let id = base
    for (let i = 2; this.#storage.getItem(this.#prefix + id) !== null; i++) id = `${base}-${i}`
    return id
  }

  #tell() {
    for (const listener of this.#listeners) listener()
  }
}

// ---------------------------------------------------------------- putting a piece into the house

/** What the person looks at. */
export interface Sight {
  view: View
  /** The middle of the picture, on the plan. */
  point: P2
  /** Near enough that the middle means one room. */
  close: boolean
  /** The side of the house they stand on. */
  side: Side
  selected: string | null
  /** The selected thing only is selected because it was put there just now: the next one may belong elsewhere. */
  fresh?: boolean
}

/**
 * A place for a piece that someone picked from the list: near what is selected, else in the room they look at,
 * else in one where such things belong. From outside: in the garden, on their side of the house.
 */
export function placeInSight(house: House, piece: Piece, sight: Sight): Placement {
  const object: Placeable = { ...thingOf(piece), id: 'new' }
  const outdoor = isOutdoor(piece)
  const chosen = house.objects.find((o) => o.id === sight.selected)
  const selected = chosen && sight.fresh && !fitsBeside(house, chosen, piece) ? undefined : chosen
  const inView = house.floors.find((f) => f.id === sight.view)
  // A lamp needs a ceiling.
  const needsRoom = CATALOG[piece.type]?.stands === 'ceiling'
  const floor = outdoor ? undefined : (inView ?? (needsRoom ? groundFloor(house) : undefined))
  const attempt = (place: Place, near?: P2) => {
    const spot = resolvePlace(house, object, place, near)
    const copy = { ...house, objects: [...house.objects, { ...object, ...spot } as HouseObject] }
    return { spot, fine: !placementWarnings(copy, ['new']).length }
  }
  if (selected && selected.floor === floor?.id && (CATALOG[piece.as ?? piece.type]?.stands ?? 'free') === 'free') {
    const beside = attempt({ next_to: selected.id })
    if (beside.fine) return beside.spot
  }
  if (floor) {
    const room = roomInSight(floor, sight, selected, piece)
    const point = selected?.floor === floor.id ? selected.position : sight.point
    if (room) return attempt({ room: room.id }, pointInPolygon(point, room.outline) ? point : undefined).spot
  }
  const near = selected && !selected.floor ? selected.position : sight.point
  const deep = objectSize(object)[1]
  const spots = [2.5, 1.5, 0.8, 4, 6].map((distance) =>
    attempt({ outside: sight.side, distance: deep > 2 ? distance / 2 : distance }, near),
  )
  return (spots.find(({ fine }) => fine) ?? spots[0]!).spot
}

/** Nearer to a wall than this, a piece somebody drags in turns its back to it. */
const TO_WALL = 0.35

/**
 * Where a piece comes to stand that is dragged from the list to a point of a floor, or of the garden. Undefined:
 * not there.
 */
export function spotAt(house: House, piece: Piece, floorId: string | undefined, point: P2): Placement | undefined {
  const floor = house.floors.find((f) => f.id === floorId)
  const room = floor && roomAt(floor, point)
  if (floorId !== undefined && !room) return undefined
  const object: HouseObject = { ...thingOf(piece), id: 'new', floor: floorId, position: point, rotation: 0 }
  const placed = (spot: ReturnType<typeof slide>) => spot && { floor: floorId, ...spot, lift: piece.lift }
  const stands = CATALOG[piece.type]?.stands
  if (stands === 'ceiling' && !room) return undefined
  if (stands === 'hung') {
    const spot = slide(house, object, point)
    // Outside it is meant for the wall it is held to.
    const near = spot && Math.hypot(spot.position[0] - point[0], spot.position[1] - point[1]) < 1
    if (room) return placed(spot)
    // Heights outside count from the ground, not from the floor inside.
    const ground = groundFloor(house)
    const usual = (CATALOG[piece.type]?.lift ?? 0) + (ground ? floorElevation(house, ground.id) : 0)
    return near ? { floor: undefined, ...spot, lift: piece.lift ?? Math.round(usual * 100) / 100 } : undefined
  }
  if (room && stands !== 'ceiling') {
    const [width, depth] = objectSize(object)
    const before = (face: Face) => faceOff(face, point) - depthAt(face, faceT(face, point))
    const walls = roomFaces(floor, room)
      .filter((face) => {
        const t = faceT(face, point)
        const off = before(face)
        // Not one of another wing of the room, which has its back to the point.
        const near = off > -2 * face.depth && off - depth / 2 < TO_WALL
        return near && t > face.lo && t < face.hi && face.hi - face.lo >= width
      })
      .sort((a, b) => before(a) - before(b))
    for (const face of walls) {
      const along = Math.min(face.hi - width / 2, Math.max(face.lo + width / 2, faceT(face, point)))
      const { position, rotation } = atFace(face, along, object)
      const spot = slide(house, { ...object, position, rotation }, position)
      if (spot) return placed(spot)
    }
  }
  return placed(slide(house, object, point))
}

/** Whether a piece belongs into the room of another one, as far as the names of the rooms tell. */
function fitsBeside(house: House, object: HouseObject, piece: Piece): boolean {
  const belongs = groupOf(piece.as ?? piece.type)?.rooms
  const floor = house.floors.find((f) => f.id === object.floor)
  const room = floor && roomAt(floor, object.position)
  const fits = (r: Room) => belongs?.test(r.name) || belongs?.test(r.id)
  return !floor || !room || Boolean(fits(room)) || !floor.rooms.some(fits)
}

function roomInSight(floor: Floor, sight: Sight, selected: HouseObject | undefined, piece: Piece): Room | undefined {
  const { rooms } = floor
  const chosen = rooms.find((r) => r.id === sight.selected) ?? (selected && roomAt(floor, selected.position))
  if (chosen) return chosen
  const beside = floor.walls.flatMap((wall) =>
    wall.openings.filter((o) => o.id === sight.selected).flatMap((o) => openingRooms(floor, wall, o)),
  )[0]
  const middle = roomAt(floor, sight.point)
  if (sight.close && middle) return middle
  const size = (room: Room) => {
    const [w, s, e, n] = bounds(room.outline)
    return (e - w) * (n - s)
  }
  const belongs = groupOf(piece.as ?? piece.type)?.rooms
  return (
    beside ??
    rooms.find((room) => belongs?.test(room.name) || belongs?.test(room.id)) ??
    [...rooms].sort((a, b) => size(b) - size(a))[0]
  )
}
