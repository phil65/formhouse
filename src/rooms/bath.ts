/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wash: {
    type: 'string',
    enum: ['any', 'tub', 'shower', 'both'],
    default: 'any',
    description: 'Any: what there is room for',
  },
  washer: {
    type: 'boolean',
    default: true,
    description: 'A washing machine in a larger one',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is: a cupboard, a mat, a plant',
  },
  colors: {
    type: 'string',
    enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'],
    default: 'any',
    description: 'Palette for the room',
  },
  wood: {
    type: 'string',
    anyOf: [
      {
        enum: ['any'],
      },
      {
        format: 'color',
      },
    ],
    default: 'any',
    description: 'Under the basin, as the furniture of a look; any: as in the colors',
  },
  paint: {
    type: 'string',
    anyOf: [
      {
        enum: ['none'],
      },
      {
        format: 'color',
      },
    ],
    default: 'none',
    description: 'Of the walls',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Things, Where, Zone } from 'formhouse/room'

export const meta = {
  about: 'A bathroom: a tub or a shower, a basin, a toilet, and a washing machine where there is room',
  roles: ['bath'],
  tags: [],
} as const

export const options = {
  wash: { type: 'string', enum: ['any', 'tub', 'shower', 'both'], default: 'any', description: 'Any: what there is room for' },
  washer: { type: 'boolean', default: true, description: 'A washing machine in a larger one' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is: a cupboard, a mat, a plant' },
  colors: { type: 'string', enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'], default: 'any', description: 'Palette for the room' },
  wood: { type: 'string', anyOf: [{ enum: ['any'] }, { format: 'color' }], default: 'any', description: 'Under the basin, as the furniture of a look; any: as in the colors' },
  paint: { type: 'string', anyOf: [{ enum: ['none'] }, { format: 'color' }], default: 'none', description: 'Of the walls' },
} as const

const COLORS = {
  earth: { fabric: '#b5714a', soft: '#eadfca', accent: '#d9a441', wood: '#a5764a' },
  sea: { fabric: '#54788c', soft: '#e4e6e0', accent: '#d98a5b', wood: '#c39a6b' },
  berry: { fabric: '#8c4a5a', soft: '#ecdcd6', accent: '#c9a35c', wood: '#7a5236' },
  forest: { fabric: '#66785a', soft: '#e9e2cf', accent: '#c4693d', wood: '#94683f' },
  plain: { fabric: '#a8a59c', soft: '#efece4', accent: '#56636b', wood: '#d0b186' },
}
const KINDS = ['earth', 'sea', 'berry', 'forest', 'plain'] as const

export default function bath(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const zones = where.zones as [Zone, ...Zone[]]
  const colors = COLORS[set.colors === 'any' ? dice.pick('colors', KINDS) : set.colors]
  const wood = set.wood === 'any' ? colors.wood : set.wood
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  /** Those with the most room first, and not always the same one of two alike. */
  const walls = zones
    .flatMap((zone) => zone.walls)
    .map((wall) => ({ wall, good: wall.low + dice.between(wall.side, 0, 1) }))
    .toSorted((a, b) => b.good - a.good)
    .map(({ wall }) => wall)
  const corners = zones.flatMap((zone) => zone.corners)
  const start = dice.whole('corner', 0, 7)
  const turned = [...corners.slice(start % corners.length), ...corners.slice(0, start % corners.length)]
  const clear = (more: number): Place[] => turned.map((place) => ({ ...place, clear: more }))

  const tub = thing('tub', { from: 'bathtub', place: [...clear(0.6), ...clear(0.4)] })
  const small = thing('tub', { from: 'bathtub', options: { length: 1.5 }, place: [...clear(0.5), ...clear(0.3)] })
  const shower = thing('shower', { from: 'shower', place: [...clear(0.6), ...clear(0.4)] })
  const tight = thing('shower', { from: 'shower', options: { width: 0.8 }, place: clear(0.3) })
  const fit = where.area > 11 ? 'both' : where.area < 4.5 ? 'shower' : dice.pick('wash', ['tub', 'tub', 'shower'] as const)
  const ways: Record<string, Things[]> = {
    both: [[tub, shower], [small, tight], [tub], [shower]],
    tub: [[tub], [small], [shower], [tight]],
    shower: [[shower], [tight]],
  } // prettier-ignore

  /** What stands on its own at a wall, with nothing before it. */
  const along = (more: number, low = false): Place[] =>
    walls.filter(({ free }) => low || free > 0.5).flatMap(({ place }) => [0.5, 0, 1].map((at) => ({ ...place, along: at, clear: more })))
  return {
    arrangements: ways[set.wash === 'any' ? fit : set.wash]!,
    things: [
      thing('basin', { from: 'basin', ...(set.wood !== 'any' && { options: { wood } }), place: [...along(0.6), ...along(0.4)] }),
      thing('toilet', { from: 'toilet', place: [...along(0.5, true), ...along(0.3, true)] }),
      thing('mirror', { type: 'mirror', extra: true, surface: wood, place: { above: 'basin' } }),
      set.washer && where.area > 5.5 && thing('washer', { from: 'washer', extra: true, place: [...clear(0.6), ...along(0.6, true)] }),
      where.area > 6 && has('cupboard', 0.9) && [
        thing('cupboard', { from: 'dresser', extra: true, options: { width: 0.8, height: 1.1, rows: 4 }, place: along(0.6) }),
        thing('vase', { from: 'vase', extra: true, place: { on: 'cupboard' } }),
      ],
      where.area > 7 && has('mat', 0.9) && thing('mat', { from: 'rug', extra: true, options: { shape: 'round', width: 1.2, depth: 1.2 }, place: { center: true } }),
      where.area > 6 && has('plant', 0.6) && thing('plant', { from: 'plant', extra: true, options: { height: 0.8 }, place: clear(0) }),
    ],
    look: { values: { ...colors, era: dice.pick('era', ['modern', 'classic', 'rustic']) } },
    floor: dice.pick('floor', ['tiles', 'tiles:#cfd6d4', 'tiles:#d8c7ae']),
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
