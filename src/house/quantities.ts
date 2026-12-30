/**
 * What a house needs of everything: floors, walls, ceilings and roofs by surface, openings and pieces by kind. Worked out
 * when somebody asks, never kept in the house.
 */
import { ceilingsOf, roofAreas } from './ceilings.js'
import { exactMassOf, kilos, type Mass } from './mass.js'
import { roomArea } from './place.js'
import { productKey } from './product.js'
import type { House, HouseObject, Opening, Product, Room, Surface } from './schema.js'
import { storeyOf } from './tops.js'
import { type WallArea, wallAreas } from './wall-areas.js'

/** Square metres by surface, as the house names it: { "parquet": 42.3, "tiles:#ddd": 6.1 }. */
export type Areas = Record<Surface, number>

/** Of one room, or of all of them. */
export interface Inside {
  /** From wall to wall, without the opening of the stairs from below: together what `roomArea` says. Not under doors. */
  floors: Areas
  /** What is seen of them, up to the ceiling or the slope of the roof, without doors, windows and passages. */
  walls: Areas
  /** Square metres of ceiling, along the slope where the roof is lower than the walls are high. */
  ceiling: number
  /** What of the ceiling is slope. */
  sloped: number
  /** Metres of skirting board: along all walls, not across doors and passages nor beside the opening of the stairs. */
  skirting: number
}

export interface RoomQuantities extends Inside {
  id: string
  name: string
  /** The floor it is on. */
  storey: string
}

/** Openings of one kind and size. */
export interface OpeningCount extends Pick<Opening, 'width' | 'height' | 'arch' | 'round'> {
  /** A skylight is as wide as it is along the ridge, and as high as it is up the slope. */
  type: Opening['type'] | 'skylight'
  /** In an outer wall or in the roof. */
  exterior: boolean
  count: number
  ids: string[]
}

/** Pieces of one product, else of one kind. */
export interface PieceCount {
  /** Of the catalog; "custom" for one that is of no kind there. */
  type: string
  /** The file it comes from, or the kind of file. */
  from?: string
  /** Of a designed one, which nothing else tells apart. */
  name?: string
  /** What it is in a shop, if that is said of it. */
  product?: Product
  /** Kilograms of all of them together, and how that is known for the least known one; none when one of them has none. */
  mass?: Pick<Mass, 'kg' | 'by'>
  count: number
  ids: string[]
}

export interface Quantities extends Inside {
  rooms: RoomQuantities[]
  outside: {
    /** Outer walls above the ground, up to the roof, without doors and windows; not the base of stone below the ground floor. */
    walls: Areas
    /** Along the slope, with what the roofs stand out over the walls, without skylights. */
    roofs: Areas
  }
  openings: OpeningCount[]
  /** Everything that is placed, in the house and outside. */
  pieces: PieceCount[]
  /** What the pieces weigh, without the house itself. */
  mass: {
    /** Kilograms of all whose mass is known or can be guessed. */
    kg: number
    /** What of that is a guess. */
    guess: number
    /** Those that are not in it, for nobody knows what they weigh. */
    missing: string[]
  }
}

/** Half a cent that is a hair short of one, as numbers are, is one. */
const cents = (n: number): number => Math.round(n * 100 + 1e-6) / 100 + 0

/** Adds what there is of each surface; one with nothing of it is none. */
function sumOf(list: { surface: Surface; area: number }[]): Areas {
  const sums = new Map<Surface, number>()
  for (const { surface, area } of list) sums.set(surface, (sums.get(surface) ?? 0) + area)
  return Object.fromEntries([...sums].map(([surface, area]) => [surface, cents(area)]).filter(([, area]) => area))
}

/** What there is in one room, not rounded yet. */
interface Measured {
  room: Room
  storey: string
  floor: number
  walls: number
  ceiling: number
  sloped: number
  skirting: number
}

const insideOf = (rooms: Measured[]): Inside => {
  const all = (field: 'ceiling' | 'sloped' | 'skirting') => cents(rooms.reduce((sum, one) => sum + one[field], 0))
  return {
    floors: sumOf(rooms.map(({ room, floor }) => ({ surface: room.floor, area: floor }))),
    walls: sumOf(rooms.map(({ room, walls }) => ({ surface: room.walls, area: walls }))),
    ceiling: all('ceiling'),
    sloped: all('sloped'),
    skirting: all('skirting'),
  }
}

function measured(house: House, index: number, faces: WallArea[]): Measured[] {
  const storey = storeyOf(house, index)
  const { floor } = storey
  const ceilingOf = ceilingsOf(storey)
  return floor.rooms.map((room) => {
    const own = faces.flatMap((face) => ('room' in face && face.room === room ? [face] : []))
    return {
      room,
      storey: floor.id,
      floor: roomArea(house, floor, room),
      walls: own.reduce((sum, { area }) => sum + area, 0),
      // A balcony has none.
      ...(room.open ? { ceiling: 0, sloped: 0 } : ceilingOf(room)),
      skirting: own.reduce((sum, { skirting }) => sum + skirting, 0),
    }
  })
}

/** Those that are the same, as one with how many there are. */
function counted<T extends { id: string }>(
  things: T[],
  keyOf: (what: Omit<T, 'id'>) => string = JSON.stringify,
): (Omit<T, 'id'> & { count: number; ids: string[] })[] {
  const groups = new Map<string, Omit<T, 'id'> & { count: number; ids: string[] }>()
  for (const { id, ...what } of things) {
    const key = keyOf(what)
    const group = groups.get(key) ?? { ...what, count: 0, ids: [] }
    group.count = group.ids.push(id)
    groups.set(key, group)
  }
  return [...groups.values()]
}

const openingsOf = ({ floors, roofs }: House): OpeningCount[] =>
  counted([
    ...floors.flatMap(({ walls }) =>
      walls.flatMap(({ exterior, openings }) =>
        openings.map(({ id, type, width, height, arch, round }) => ({
          id,
          type,
          width,
          height,
          ...(arch && { arch }),
          ...(round && { round }),
          exterior,
        })),
      ),
    ),
    ...roofs.flatMap(({ items }) =>
      items.flatMap(({ id, type, size: [width, height] }) =>
        type === 'skylight' ? [{ id, type, width, height, exterior: true }] : [],
      ),
    ),
  ])

type PieceKind = Omit<PieceCount, 'count' | 'ids' | 'mass'>
function kindOf({ id, type, as = type, from, name, product }: HouseObject): PieceKind & { id: string } {
  const own = from !== undefined ? { from } : type === 'custom' && name !== undefined && { name }
  return { id, type: as, ...own, ...(product && { product: { ...product } }) }
}
/** The same product is one, whatever it is drawn as. */
const samePiece = (piece: PieceKind): string => (piece.product ? productKey(piece.product) : JSON.stringify(piece))

const sumOfAll = (all: readonly Mass[]) => kilos(all.reduce((sum, { kg }) => sum + kg, 0))
const KNOWN = ['guess', 'parts', 'stated'] as const

function piecesOf({ objects }: House): Pick<Quantities, 'pieces' | 'mass'> {
  const masses = new Map(objects.map((object) => [object.id, exactMassOf(object)]))
  const known = (ids: string[]) => ids.flatMap((id) => masses.get(id) ?? [])
  const pieces = counted(objects.map(kindOf), samePiece).map((piece): PieceCount => {
    const own = known(piece.ids)
    if (own.length < piece.count) return piece
    return { ...piece, mass: { kg: sumOfAll(own), by: KNOWN.find((one) => own.some(({ by }) => by === one))! } }
  })
  const all = known(objects.map(({ id }) => id))
  return {
    pieces,
    mass: {
      kg: sumOfAll(all),
      guess: sumOfAll(all.filter(({ by }) => by === 'guess')),
      missing: objects.flatMap(({ id }) => (masses.get(id) ? [] : [id])),
    },
  }
}

/**
 * What to buy for a house, in metres and square metres. It takes one as it is written and one that is filled (`fillProps`):
 * only in that are the pieces and the colors of rooms that furnish themselves.
 */
export function quantities(house: House): Quantities {
  const faces = house.floors.map((_, index) => wallAreas(storeyOf(house, index)))
  const rooms = house.floors.flatMap((_, index) => measured(house, index, faces[index]!))
  return {
    ...insideOf(rooms),
    outside: {
      walls: sumOf(
        faces.flat().flatMap((face) => ('outside' in face ? [{ surface: face.outside, area: face.area }] : [])),
      ),
      roofs: sumOf(roofAreas(house)),
    },
    openings: openingsOf(house),
    ...piecesOf(house),
    rooms: rooms.map((one) => ({ id: one.room.id, name: one.room.name, storey: one.storey, ...insideOf([one]) })),
  }
}
