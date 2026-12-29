/** The houses and sheds beyond the last ways of a city: a box with a roof, made of what the houses near it are made of. */
import {
  type House,
  type Opening,
  type P2,
  PLINTH,
  type Roof,
  SLAB,
  type Surface,
  type Wall,
} from '../../house/schema.js'
import { cm } from '../dice.js'

const THICK = 0.3
/** Metres of wall a window takes. */
const EACH = 2.9
/** No roof of a low house is as steep as those in an old town. */
const PITCH = [24, 48] as const

/** What the houses of a place have in common, as far as one sees it from some way off. */
export interface Manner {
  wall: Surface
  roof: Pick<Roof, 'type' | 'pitch' | 'surface'>
  /** How high a floor is, and how many there are. */
  storey: number
  storeys: number
}

const areaOf = ({ rect: [west, south, east, north] }: Roof) => (east - west) * (north - south)

/** Nothing for one without walls, such as a tent. */
export function mannerOf({ floors, roofs, materials }: House): Manner | undefined {
  const isKnown = (surface: Surface | undefined): surface is Surface =>
    surface !== undefined && !Object.hasOwn(materials, surface.split(':')[0]!)
  const top = floors.findLast(({ walls }) => walls.some(({ exterior }) => exterior))
  const wall = top?.walls.find(({ exterior, surface }) => exterior && isKnown(surface))?.surface
  const roof = roofs.reduce<Roof | undefined>(
    (most, one) => (most && areaOf(most) >= areaOf(one) ? most : one),
    undefined,
  )
  if (!wall || !roof) return undefined
  const own = { wall, storey: cm(Math.min(3.2, Math.max(2.6, top!.height))), storeys: floors.length }
  // Under a roof that is made of pieces there is a flat one in a plain color: that one says nothing.
  const isMade = roof.type === 'flat' && roof.surface.startsWith('#')
  if (isMade || !isKnown(roof.surface)) return { ...own, roof: { type: 'gable', pitch: 42, surface: 'rooftiles' } }
  const pitch = roof.type === 'flat' ? 0 : cm(Math.min(PITCH[1], Math.max(PITCH[0], roof.pitch)))
  return { ...own, roof: { type: roof.type, pitch, surface: roof.surface } }
}

export interface Low {
  name: string
  /** From wall to wall outside. */
  wide: number
  deep: number
  storeys: number
  storey: number
  wall: Surface
  roof: Manner['roof']
  /** Large windows beside the door. */
  isShop?: boolean
  /** A shed: a gate in this color, and windows only high up. */
  gate?: Surface
}

/** So many of them side by side, with the same room for each. */
const inRow = (long: number, count: number, one: (at: number, i: number) => Opening): Opening[] =>
  Array.from({ length: count }, (_, i) => one(cm((long * (i + 0.5)) / count), i))

export function lowHouse({ name, wide, deep, storeys, storey, wall: surface, roof, isShop, gate }: Low): House {
  const [w, d] = [wide - THICK, deep - THICK]
  const corners: P2[] = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ]
  const front = (id: string): Opening[] => {
    const count = Math.max(2, Math.floor(w / (gate ? 6 : isShop ? 3.6 : EACH)))
    const entry = Math.floor(count / 2)
    return inRow(w, count, (at, i): Opening => {
      const own = `${id}-${i + 1}`
      if (gate)
        return i === entry
          ? { id: own, type: 'garage', at, width: 3.4, height: cm(storey - 0.8), sill: 0, surface: gate }
          : { id: own, type: 'window', at, width: 2.6, height: 1.1, sill: cm(storey - 1.9), panes: 3 }
      if (i === entry) return { id: own, type: 'door', at, width: 1.05, height: 2.1, sill: 0 }
      return isShop
        ? { id: own, type: 'window', at, width: 2.5, height: 2, sill: 0.45, panes: 3 }
        : { id: own, type: 'window', at, width: 1.3, height: 1.4, sill: 0.9, panes: 2 }
    })
  }
  const wall = (floor: number, i: number): Wall => {
    const id = `floor-${floor}-${['front', 'right', 'back', 'left'][i]}`
    const long = [w, d][i % 2]!
    const count = Math.floor(long / (gate ? 6 : EACH)) - (i % 2)
    const others = inRow(long, Math.max(gate ? 0 : 1, count), (at, k): Opening => ({
      id: `${id}-${k + 1}`,
      type: 'window',
      at,
      ...(gate
        ? { width: 2.6, height: 1.1, sill: cm(storey - 1.9), panes: 3 }
        : { width: 1.3, height: 1.4, sill: 0.9, panes: 2 }),
    }))
    return {
      id,
      from: corners[i]!,
      to: corners[(i + 1) % 4]!,
      thickness: THICK,
      exterior: true,
      surface,
      openings: floor || i ? others : front(id),
    }
  }
  const half = THICK / 2
  return {
    version: 1,
    name,
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-2, -2, wide + 2, deep + 2], zones: [] }, // prettier-ignore
    materials: {},
    floors: Array.from({ length: storeys }, (_, floor) => ({
      id: `floor-${floor}`,
      name: `Floor ${floor}`,
      height: storey,
      walls: [0, 1, 2, 3].map((i) => wall(floor, i)),
      rooms: [{ id: `room-${floor}`, name: 'Room', outline: corners, floor: 'planks', walls: '#efe8da' }],
    })),
    roofs: [
      {
        id: 'roof',
        ...roof,
        rect: [-half, -half, w + half, d + half],
        eaves: cm(PLINTH + storeys * (storey + SLAB)),
        overhang: roof.type === 'flat' ? 0.15 : 0.35,
        items:
          roof.type === 'flat'
            ? [{ id: 'vent', type: 'chimney', position: [cm(w * 0.3), cm(d * 0.6)], size: [1.8, 1.4], surface: '#8f9293' }] // prettier-ignore
            : [],
      },
    ],
    objects: [],
  }
}
