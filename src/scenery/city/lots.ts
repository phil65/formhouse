/** What is on a piece of land beyond the last ways of a city, by its kind. */
import type { P2, Surface } from '../../house/schema.js'
import { onPlan } from '../box.js'
import { cm, mm } from '../dice.js'
import type { GroundKind } from '../kinds.js'
import { CROPS } from '../outside/land.js'
import type { Bay, Box, Field, Lot } from '../schema.js'
import type { Low, Manner } from './low.js'

/** The room for a car, and between two rows of them. */
const BAY: P2 = [2.7, 5.4]
const AISLE = 6
type Border = Omit<NonNullable<Lot['border']>, 'lines'>
const HEDGE: Border = { surface: 'grass:#7d9f5c', wide: 0.7, high: 1.2 }
/** Around a garden: something else where no hedge grows. */
const GARDENS: Partial<Record<GroundKind, Border>> = {
  beach: { surface: 'plaster:#e6d8bc', wide: 0.24, high: 1.1 },
  desert: { surface: 'plaster:#d3aa80', wide: 0.3, high: 1.3 },
  snow: { surface: '#7a624c', wide: 0.08, high: 1.1 },
}
const FENCES: Border[] = [
  { surface: '#8b9296', wide: 0.08, high: 1.7 },
  { surface: 'concrete', wide: 0.2, high: 1.5 },
]
const GATES = ['#5f7a86', '#8c5a44', '#6f7a5a', '#a9a59a']
/** Walls of sheds in a city with flat roofs; under other roofs they are barns. */
const SHEETS = ['#aab2b3', '#94a5ad', '#b9ad95']
const PLANKS = ['planks:#8a6c4e', 'planks:#76604c']

/** From 0 to 1, always the same for a name. */
export type Dice = (name: string) => number

/** What decides about a lot. */
interface About {
  box: Box
  manner: Manner
  /** From 0 at the last pavement to 1 where the belt ends. */
  out: number
  dice: Dice
  ground: GroundKind
  way: Surface
  walk: Surface
}
interface Made {
  lot: Omit<Lot, keyof Box>
  /** Its house, with the middle of that as the lot sees it. */
  low?: Low & { at: P2 }
  trees?: P2[]
}

const between = (from: number, to: number, share: number) => cm(from + (to - from) * share)
const oneOf = <T>(list: readonly T[], share: number): T => list[Math.floor(share * list.length)]!
const on = (lot: Pick<Box, 'at' | 'rotation'>, x: number, y: number) => onPlan(lot, [x, y]).map(mm) as P2

/** Two rows of bays with an aisle between them, as often as there is room for that. */
function baysIn({ half: [w, d], ...lot }: Box): Bay[] {
  const count = Math.floor((2 * w - 1.6) / BAY[0])
  const pairs = Math.max(1, Math.floor((2 * d) / (2 * BAY[1] + AISLE)))
  return Array.from({ length: pairs }, (_, k) =>
    [-1, 1].flatMap((side) => {
      const y = ((2 * k + 1) / pairs - 1) * d + side * (d / pairs - BAY[1] / 2 - 0.2)
      return Array.from({ length: count }, (__, i) => ({
        at: on(lot, (i - (count - 1) / 2) * BAY[0], y),
        rotation: (lot.rotation + (side < 0 ? 0 : 180)) % 360,
      }))
    }),
  ).flat()
}

/** Around a lot. In its front one comes in: that is open, or, `isShut`, all but a gap. */
function aroundOf({ half, ...lot }: Box, isShut = false): P2[][] {
  const [w, d] = [half[0] - 0.4, half[1] - 0.4]
  const back = [on(lot, -w, -d), on(lot, -w, d), on(lot, w, d), on(lot, w, -d)]
  return isShut ? [back, [on(lot, w, -d), on(lot, -w + 5.5, -d)]] : [back]
}

function house({ box, manner, out, dice, ground, way }: About): Made {
  const [w, d] = box.half
  const wide = Math.min(2 * w - 5.5, between(9, 16, (0.35 + 0.65 * dice('wide')) * (1 - 0.6 * out)))
  // Under a steep roof a deep one would be as high as those in the city.
  const deep = Math.min(2 * d - 8, between(7.5, manner.roof.type === 'flat' ? 11 : 9, dice('deep')))
  const aside = -w + 4.4 + wide / 2 + (2 * w - 5.2 - wide) * dice('aside') * 0.5
  const storeys = Math.min(manner.storeys, Math.max(1, Math.round(4.3 - 4.2 * out - 1.4 * dice('high'))))
  const front = -d + between(3, 6.5, dice('back'))
  const drive: Box = { at: on(box, -w + 2, -d + 4.5), rotation: box.rotation, half: [1.5, 4.5] }
  return {
    low: {
      ...manner,
      name: 'Low house',
      wide,
      deep,
      storeys,
      isShop: out < 0.3 && dice('shop') < 0.4,
      at: [aside, front + deep / 2],
    },
    lot: {
      kind: 'house',
      paved: [{ ...drive, surface: way }],
      bays: [{ at: drive.at, rotation: box.rotation }],
      ...(dice('hedge') < 0.55 && { border: { ...(GARDENS[ground] ?? HEDGE), lines: aroundOf(box) } }),
    },
    trees: [-0.5, 0.55]
      .filter((x) => dice(`tree ${x}`) < 0.45)
      .map((x): P2 => [w * x, d - 3.6 - 2 * dice(`tree ${x} back`)])
      // On a short lot there is no garden behind the house.
      .filter(([, y]) => y > front + deep + 1.5)
      .map(([x, y]) => on(box, x, y)),
  }
}

function shed({ box, manner, dice, walk }: About): Made {
  const [w, d] = box.half
  const wide = Math.min(2 * w - 4, between(13, 24, dice('wide')))
  const deep = Math.min(2 * d - 12, between(10, 16, dice('deep')))
  const isFlat = manner.roof.type === 'flat'
  const step = BAY[0] + 0.6
  return {
    low: {
      name: 'Shed',
      wide,
      deep,
      storeys: 1,
      storey: between(4.2, 5.4, dice('high')),
      wall: dice('own') < 0.35 ? manner.wall : oneOf(isFlat ? SHEETS : PLANKS, dice('wall')),
      roof: isFlat ? { type: 'gable', pitch: 9, surface: '#8b9092' } : manner.roof,
      gate: oneOf(GATES, dice('gate')),
      at: [0, d - 1.4 - deep / 2],
    },
    lot: {
      kind: 'shed',
      paved: [{ at: box.at, rotation: box.rotation, half: [w - 0.4, d - 0.4], surface: walk }],
      // Along the fence at the front.
      bays: Array.from({ length: Math.floor((2 * w - 8) / step) }, (_, i) => ({
        at: on(box, -w + 7 + i * step, -d + 4.2),
        rotation: (box.rotation + 180) % 360,
      })),
      border: { ...oneOf(FENCES, dice('fence')), lines: aroundOf(box, true) },
    },
  }
}

function parking({ box, dice, ground, way }: About): Made {
  const border = dice('hedge') < 0.6 && { border: { ...(GARDENS[ground] ?? HEDGE), lines: aroundOf(box) } }
  // At its back there is room for the hedge; at both sides the bays leave it anyway.
  const [w, d] = box.half
  const bays = baysIn({ at: on(box, 0, -0.3), rotation: box.rotation, half: [w, d - 0.3] })
  return { lot: { kind: 'parking', paved: [{ ...box, surface: way }], bays, ...border } }
}

function green({ box, out, dice }: About): Made {
  const [w, d] = [box.half[0] - 2.5, box.half[1] - 2.5]
  const count = Math.round(0.6 + 2.4 * dice('trees') * (1 - 0.4 * out))
  const spot = (_: unknown, i: number) => on(box, w * (2 * dice(`x ${i}`) - 1), d * (2 * dice(`y ${i}`) - 1))
  return { lot: { kind: 'green' }, trees: Array.from({ length: count }, spot) }
}

function field({ box, dice }: About): Made {
  const strips: Field['strips'] = []
  for (let k = 0; k < Math.max(1, Math.round((2 * box.half[0]) / 11)); k++) {
    const others = CROPS.filter((crop) => crop !== strips.at(-1))
    strips.push(oneOf(others, dice(`strip ${k}`)))
  }
  return { lot: { kind: 'field', strips } }
}

export const LOTS: Record<Lot['kind'], (about: About) => Made> = { house, shed, parking, green, field }
