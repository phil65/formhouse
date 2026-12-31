/** A house before it is one: its body, and what the rules find on it and put into it. */
import type { P2 } from '../../house/schema.js'
import { PLINTH, SLAB } from '../../house/schema.js'
import { chance, cm, within } from '../dice.js'
import { type Facts, grow, type Thing } from '../rules.js'
import type { StylePlot } from '../style.js'
import { DOOR, GATE, type Mass, type MassName, MASSES, type Options, OPTIONS, RULES, WINDOW } from './look.js'

/** Of the outer walls. */
export const THICK = 0.3

const SIDES = ['street', 'right', 'back', 'left'] as const
type Side = (typeof SIDES)[number]
type FloorName = 'ground' | 'upper' | 'attic'
export type Fill = 'none' | 'window' | 'door' | 'gate' | 'brace' | 'rail'
export type Material = 'plaster' | 'stone' | 'boards'

export interface Bay {
  /** Its middle, from the beginning of the wall. */
  at: number
  fill: Fill
}

export interface Face {
  id: string
  floor: FloorName
  side: Side
  /** 0 south, 1 east, 2 north, 3 west. */
  turn: number
  from: P2
  to: P2
  length: number
  material: Material
  framed: boolean
  /** None where the wall ends at the eaves. */
  bays: Bay[]
  bay: number
  /** How high the wall is so far along it, above its floor. */
  top(at: number): number
}

export interface Plan {
  mass: Mass
  floors: { name: FloorName; height: number; level: number }[]
  /** Between the centre lines of the walls. */
  wide: number
  deep: number
  /** Of the roof, in degrees. */
  pitch: number
  eaves: number
  faces: Face[]
  chimney: boolean
}

/** What has to fit under the ceiling or the roof; beams always do. */
const SIZES: Record<string, { wide: number; high: number; sill?: number }> = { window: WINDOW, door: DOOR, gate: GATE }

/** How high an attic floor's own walls are; the roof cuts them off. */
const ATTIC = 2.4

/** Something of the house that rules find. */
interface Slot {
  takes(what: string): boolean
  put(what: string): void
}

/** What rules `set` are its facts. */
const thing = (id: string, kind: string, facts: Facts, of?: Thing, slot?: Slot): Thing => ({
  id,
  kind,
  facts,
  ...(of && { of }),
  ...(slot && { takes: slot.takes }),
  apply: (deed) => ('put' in deed ? slot?.put(deed.put) : Object.assign(facts, deed.set)),
})

export function planOf(plot: StylePlot, seed: string, options: Options): Plan {
  const { at, number } = plot
  const room: P2 = [plot.wide, plot.deep]
  const chosen = { mass: 'house' as MassName, at, number, room: room[0] }
  grow(RULES, [thing('plot', 'plot', chosen)], seed)
  const mass: Mass = MASSES[chosen.mass]

  // The walls' centre lines, inside the rectangle there is room for.
  const inside = ([low, high]: readonly [number, number], most: number, who: string) =>
    cm(within([Math.min(low, most), Math.min(high, most)], seed, who) - THICK)
  const wide = plot.row ? cm(room[0] - THICK) : inside(mass.wide, room[0], 'wide')
  const deep = inside(mass.deep, room[1], 'deep')
  const pitch = Math.round(within(mass.pitch, seed, 'pitch')) + options.pitch - OPTIONS.pitch.default
  const rise = Math.round(Math.tan((pitch * Math.PI) / 180) * 1e4) / 1e4
  const low = { mixed: mass.low, one: 1, two: mass.low === 1 ? 1 : 0 }[options.storeys]
  const storeys = chance(seed, 'storeys') < low ? 1 : 2
  const names: FloorName[] = storeys === 1 ? ['ground', 'attic'] : ['ground', 'upper', 'attic']
  const floors = names.map((name, i) => ({
    name,
    height: name === 'attic' ? ATTIC : mass.height,
    level: cm(PLINTH + i * (mass.height + SLAB)),
  }))
  const house = {
    mass: chosen.mass,
    floors: storeys,
    pitch,
    above: 'plaster' as Material,
    below: 'plaster' as Material,
  }
  const corners: P2[] = [
    [0, 0],
    [wide, 0],
    [wide, deep],
    [0, deep],
  ]
  const besides = { street: 20, back: plot.free.back + room[1] - deep, left: 0, right: 0 }
  besides.left = plot.free.left + (room[0] - wide) / 2
  besides.right = plot.free.right + (room[0] - wide) / 2

  const faces: Face[] = []
  const whole = thing('house', 'house', house)
  const things = [whole]
  for (const [i, { name: floor, height }] of floors.entries()) {
    for (const [turn, side] of SIDES.entries()) {
      const length = turn % 2 ? deep : wide
      const gable = turn % 2 === (mass.gable === 'front' ? 0 : 1)
      const attic = floor === 'attic'
      const top = (at: number) => (attic ? rise * (Math.min(at, length - at) + THICK / 2) : height)
      const count = attic && !gable ? 0 : Math.max(3, Math.floor(length / mass.bay))
      const bay = length / (count || 1)
      const bays = Array.from({ length: count }, (_, j): Bay => ({ at: cm((j + 0.5) * bay), fill: 'none' }))
      const material = () => (floor === 'ground' ? house.below : house.above)
      const facts = {
        side,
        floor,
        length,
        free: besides[side],
        material,
        framed: false,
        windows: () => bays.filter(({ fill }) => fill === 'window').length,
      }
      const under = faces.find((other) => other.side === side && other.floor === names[i - 1])
      faces.push({
        id: `${floor}-${side}`,
        floor,
        side,
        turn,
        length,
        bays,
        bay,
        top,
        from: corners[turn]!,
        to: corners[(turn + 1) % 4]!,
        get material() {
          return material()
        },
        get framed() {
          return facts.framed
        },
      })
      const takes = (one: Bay, what: string) => {
        if (one.fill !== 'none') return false
        const size = SIZES[what]
        if (!size) return true
        const { wide: w, high, sill = 0 } = size
        if (what !== 'window' && floor !== 'ground') return false
        const low = Math.min(top(one.at - w / 2), top(one.at + w / 2))
        return low >= sill + high + (attic ? 0.25 : 0)
      }
      // Of a wall it is the bay nearest to the middle.
      const middle = (what: string) =>
        bays
          .filter((one) => takes(one, what))
          .sort((a, b) => Math.abs(a.at - length / 2) - Math.abs(b.at - length / 2))[0]
      const wall = thing(`${floor}-${side}`, 'wall', facts, whole, {
        takes: (what) => middle(what) !== undefined,
        put: (what) => void (middle(what)!.fill = what as Fill),
      })
      things.push(wall)
      for (const [j, one] of bays.entries()) {
        const own = {
          place: j === count >> 1 ? 'middle' : j === 0 || j === count - 1 ? 'end' : 'inner',
          beside: () => [bays[j - 1], bays[j + 1]].flatMap((next) => next?.fill ?? []),
          under: () => under?.bays[j]?.fill,
        }
        const slot = {
          takes: (what: string) => takes(one, what),
          put: (what: string) => void (one.fill = what as Fill),
        }
        things.push(thing(`${wall.id}-${j}`, 'bay', own, wall, slot))
      }
    }
  }
  let chimney = false
  const roof = { takes: (what: string) => what === 'chimney' && !chimney, put: () => void (chimney = true) }
  things.push(thing('roof', 'roof', {}, whole, roof))
  grow(RULES, things, seed)
  return { mass, floors, wide, deep, pitch, eaves: floors.at(-1)!.level, faces, chimney }
}
