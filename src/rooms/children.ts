/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bunk: {
    type: 'boolean',
    default: false,
    description: 'A bunk bed: a loft for one, a bunk for two and a separate bed for a third child',
  },
  children: {
    type: 'integer',
    minimum: 1,
    maximum: 3,
    default: 1,
    description: 'A bed for each, as far as there is room',
  },
  desk: {
    type: 'boolean',
    default: true,
    description: 'A desk for school',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much else there is',
  },
  tidy: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.4,
    description: 'How straight everything stands',
  },
  colors: {
    type: 'string',
    enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'],
    default: 'any',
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
  about: "A children's room: beds along the walls, a low shelf for toys, a desk, and a rug to play on",
  roles: ['children'],
  tags: [],
} as const

export const options = {
  bunk: { type: 'boolean', default: false, description: 'A bunk bed: a loft for one, a bunk for two and a separate bed for a third child' },
  children: { type: 'integer', minimum: 1, maximum: 3, default: 1, description: 'A bed for each, as far as there is room' },
  desk: { type: 'boolean', default: true, description: 'A desk for school' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much else there is' },
  tidy: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.4, description: 'How straight everything stands' },
  colors: { type: 'string', enum: ['any', 'earth', 'sea', 'berry', 'forest', 'plain'], default: 'any' },
  paint: { type: 'string', anyOf: [{ enum: ['none'] }, { format: 'color' }], default: 'none', description: 'Of the walls' },
} as const

const COLORS = {
  earth: { fabric: '#e08a4f', soft: '#f6e7c8', accent: '#e8b83a', wood: '#d2a873' },
  sea: { fabric: '#4f9db8', soft: '#e3f0f0', accent: '#f08c5a', wood: '#dcc09a' },
  berry: { fabric: '#d0708f', soft: '#f7e1e4', accent: '#7fb7a8', wood: '#efe6da' },
  forest: { fabric: '#7da36a', soft: '#eef0d8', accent: '#e39a3c', wood: '#c79a66' },
  plain: { fabric: '#9fb0b8', soft: '#f3f1ea', accent: '#e0c04c', wood: '#e6d8bf' },
}
const KINDS = ['earth', 'sea', 'berry', 'forest', 'plain'] as const

/** The nearest step of an option, between its limits. */
const step = (n: number, by: number, least: number, most: number) =>
  Math.round(Math.min(most, Math.max(least, Math.floor(n / by + 1e-6) * by)) * 100) / 100

export default function children(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const all = where.zones as [Zone, ...Zone[]]
  const [main] = all
  const turn = (name: string, most = 25) => Math.round(dice.between(name, -most, most) * (1 - set.tidy))
  const has = (name: string, share: number) => dice.chance(name, Math.min(1, share * set.full * 1.6))
  const walls = (more: Place = {}): Place[] => all.flatMap((zone) => zone.walls.map(({ place }) => ({ ...place, ...more })))
  const low = (more: Place = {}): Place[] =>
    all.flatMap((zone) => zone.walls).toSorted((a, b) => b.low - a.low).map(({ place }) => ({ ...place, ...more }))

  const corners = all.flatMap((zone) => zone.corners)
  const liked = corners.toSorted((a, b) => dice.between(\`\${b.against} \${b.along}\`, 0, 1) - dice.between(\`\${a.against} \${a.along}\`, 0, 1))
  const stacked = set.bunk && where.high >= 2.3
  /** The first one in this corner, the others in the next ones where there is room. */
  const beds = (first: number): Things =>
    Array.from({ length: stacked ? Math.max(1, set.children - 1) : set.children }, (_, i) => {
      const bed = i ? \`bed-\${i + 1}\` : 'bed'
      return [
        thing(bed, {
          ...(stacked && !i
            ? { from: 'bunkbed', options: { loft: set.children === 1 } }
            : { from: 'bed', options: { width: 0.94, head: 0.7, throw: i % 2 === 0 } }),
          place: [...liked.map((_, at) => ({ ...liked[(at + first) % liked.length]!, clear: 0.4 })), ...walls({ clear: 0.4 })],
        }),
        thing(i ? \`nightstand-\${i + 1}\` : 'nightstand', {
          from: 'nightstand', extra: true, options: { width: 0.35, height: 0.4 },
          place: (['left', 'right'] as const).map((side) => ({ next_to: bed, side, distance: 0.03 })),
        }),
      ]
    })
  const playing = Math.min(...main.size)
  const shape = dice.pick('rug', ['round', 'oblong'])
  const width = step(playing * 0.45, 0.1, 1.2, 2.2)
  return {
    arrangements: liked.map((_, i) => beds(i)).slice(0, 24),
    things: [
      thing('wardrobe', { from: 'wardrobe', options: { width: dice.pick('wardrobe', [1, 1.2]), height: 1.8 }, place: walls({ clear: 0.5 }) }),
      set.desk && [
        thing('desk', { from: 'desk', options: { width: dice.pick('desk', [1, 1.2]), depth: 0.55, drawers: 2 }, place: low({ clear: 0.7 }) }),
        thing('chair', {
          from: 'chair', options: { width: 0.4, height: 0.75 }, place: { next_to: 'desk', side: 'front', distance: 0.02, facing: 'desk', turn: turn('chair') },
        }),
      ],
      thing('toys', { from: 'shelf', options: { width: 1, height: 0.9, boards: 2, full: 0.9 }, place: low({ clear: 0.4 }) }),
      has('shelf', 0.7) && thing('shelf', { from: 'shelf', extra: true, options: { width: 0.7, height: 1.5, boards: 4 }, place: walls({ clear: 0.4 }) }),
      thing('rug', {
        from: 'rug', extra: true,
        options: { shape, width, depth: shape === 'round' ? width : step(playing * 0.35, 0.1, 1, 1.6) },
        place: { center: true, within: main.rect, turn: turn('rug', 20) },
      }),
      has('table', 0.5) && playing > 3.4 && [
        thing('table', {
          from: 'coffeetable', extra: true, options: { shape: 'round', width: 0.7, topHeight: 0.45, laid: false },
          place: { within: main.rect, clear: 0.4 },
        }),
      ],
      has('tablelamp', 1) && thing('tablelamp', { from: 'tablelamp', extra: true, options: { height: 0.3 }, place: { on: 'nightstand' } }),
      has('plant', 0.4) && thing('plant', { from: 'plant', extra: true, options: { height: 0.6 }, place: corners }),
    ],
    look: {
      values: {
        ...COLORS[set.colors === 'any' ? dice.pick('colors', KINDS) : set.colors],
        cover: dice.pick('cover', ['patchwork', 'checked', 'floral', 'fabric']),
        pattern: dice.pick('pattern', ['bands', 'border', 'plain']),
      },
    },
    ...(set.paint !== 'none' && { walls: \`plaster:\${set.paint}\` }),
  }
}
`

export default text
