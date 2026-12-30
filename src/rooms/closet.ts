/** Written by `bun scripts/pieces.ts` from rooms/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  serves: {
    type: 'string',
    enum: ['boxes', 'food', 'laundry', 'clothes', 'toilet'],
    default: 'boxes',
    description: 'What is kept or done in there',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.6,
    description: 'How much of the walls is used',
  },
}

const text: string = `import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const meta = {
  about: 'The small rooms of a home: a pantry, a utility room, a dressing room, a storeroom, a toilet for guests',
  roles: ['closet'],
  tags: [],
} as const

export const options = {
  serves: { type: 'string', enum: ['boxes', 'food', 'laundry', 'clothes', 'toilet'], default: 'boxes', description: 'What is kept or done in there' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.6, description: 'How much of the walls is used' },
} as const

export default function closet(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { zones, area } = where
  const walls = zones.flatMap((zone) => zone.walls).toSorted((a, b) => b.free - a.free)
  const corners = zones.flatMap((zone) => zone.corners)
  const wood = dice.pick('wood', ['#b38a5e', '#cbb092', '#8d6a48'])
  const along = (clear: number, only = walls): Place[] => only.flatMap(({ place }) => [0, 1, 0.5].map((at) => ({ ...place, along: at, clear })))
  const longest = Math.max(0.4, Math.min(1.4, Math.floor(((walls[0]?.free ?? 0.5) - 0.1) * 10) / 10))
  const count = Math.max(1, Math.round(area * (0.15 + set.full * 0.4)))
  const more = (name: string, one: (i: number) => object) =>
    Array.from({ length: Math.min(8, count) }, (_, i) => thing(i ? \`\${name}-\${i + 1}\` : name, { ...one(i), extra: true, place: along(0.55) }))

  if (set.serves === 'toilet')
    return {
      things: [
        thing('toilet', { from: 'toilet', extra: true, place: [...along(0.45), ...along(0.3)] }),
        thing('basin', { from: 'washstand', extra: true, place: [...along(0.45), ...along(0.25)] }),
        thing('mirror', { type: 'mirror', extra: true, surface: \`wood:\${wood}\`, place: { above: 'basin' } }),
      ],
    }
  if (set.serves === 'laundry')
    return {
      things: [
        thing('washer', { from: 'washer', extra: true, options: { dryer: true }, place: corners.map((place) => ({ ...place, clear: 0.6 })) }),
        thing('sink', { from: 'basin', extra: true, place: along(0.6) }),
        ...more('cupboard', () => ({ from: 'cubes', options: { columns: 2, rows: 5, inserts: 'doors', wood } })),
      ],
    }
  if (set.serves === 'clothes')
    return {
      things: [
        ...more('wardrobe', (i) => ({ from: 'wardrobe', options: { width: Math.max(0.6, longest), mirror: i === 0, wood } })),
        area > 5 && thing('mirror', { type: 'mirror', extra: true, surface: \`wood:\${wood}\`, place: along(0.5) }),
      ],
    }
  if (set.serves === 'food')
    return { things: more('shelf', () => ({ from: 'display', options: { goods: 'groceries', width: Math.min(1.2, Math.max(0.8, longest)), levels: 4 } })) }
  return {
    things: [
      ...more('shelf', () => ({ from: 'cubes', options: { columns: longest > 1 ? 3 : 2, rows: 5, inserts: 'baskets', wood } })),
      area > 5 && thing('crates', { from: 'crates', extra: true, options: { produce: false }, place: along(0.5) }),
    ],
  }
}
`

export default text
