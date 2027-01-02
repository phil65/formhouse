/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 3.6,
    default: 1.8,
  },
  height: {
    type: 'number',
    minimum: 0.9,
    maximum: 2.4,
    default: 1.95,
  },
  boards: {
    type: 'integer',
    minimum: 2,
    maximum: 5,
    default: 4,
    description: 'Rows, limited by the height of the vessels',
  },
  goods: {
    type: 'string',
    enum: ['preserves', 'potions', 'bottles'],
    default: 'preserves',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.9,
  },
  bins: {
    type: 'boolean',
    default: true,
    description: 'Slatted bins on the bottom board',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    means: 'color',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Open pantry shelving with rows of jars, flasks or bottles and optional slatted bins',
  roles: ['shelf'],
  tags: ['wood', 'rustic', 'glass'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 3.6, default: 1.8 },
  height: { type: 'number', minimum: 0.9, maximum: 2.4, default: 1.95 },
  boards: { type: 'integer', minimum: 2, maximum: 5, default: 4, description: 'Rows, limited by the height of the vessels' },
  goods: { type: 'string', enum: ['preserves', 'potions', 'bottles'], default: 'preserves' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.9 },
  bins: { type: 'boolean', default: true, description: 'Slatted bins on the bottom board' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', means: 'color' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

export default function pantry(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, goods, full, accent } = set
  const wood = 'wood:' + set.wood
  const bays = Math.ceil(width / 1.24)
  const span = (width - 0.036) / bays
  const clear = span - 0.036
  const boards = Math.min(set.boards, Math.floor((height - 0.118) / 0.37))
  const step = (height - 0.118) / boards
  const bin = (id: string, x: number, z: number) => {
    const wide = clear - 0.056
    const joint: Joint = { name: id + ' bin', by: [0, -0.235, 0] }
    const sides = { count: 2, step: [wide - 0.022, 0, 0] as [number, number, number] }
    return [
      part(id + ' bottom', { shape: 'box', joint, size: [wide, 0.29, 0.018], at: [x, 0, z], surface: wood }),
      part(id + ' end', {
        shape: 'box', joint, size: [0.022, 0.254, 0.23], at: [x - wide / 2 + 0.011, 0, z + 0.018],
        repeat: sides, round: 0.003, surface: wood,
      }),
      part(id + ' slat', {
        shape: 'box', joint, size: [wide, 0.018, 0.066], round: 0.003, at: [x, 0.136, z + 0.018],
        repeat: [{ count: 3, step: [0, 0, 0.08] }, { count: 2, step: [0, -0.272, 0] }], surface: wood,
      }),
      part(id + ' card', { shape: 'box', joint, size: [0.13, 0.005, 0.046], at: [x, -0.147, z + 0.108], surface: '#f4e3c2' }),
    ]
  }
  return {
    name: 'Pantry shelves',
    parts: [
      part('upright', {
        shape: 'box', size: [0.036, 0.36, height - 0.038], round: 0.004, at: [(0.036 - width) / 2, 0, 0],
        repeat: { count: bays + 1, step: [span, 0, 0] }, surface: wood,
      }),
      part('top', { shape: 'box', size: [width, 0.37, 0.038], round: 0.005, at: [0, 0, height - 0.038], surface: wood, rest: true }),
      Array.from({ length: bays }, (_, b) => {
        const x = (b - (bays - 1) / 2) * span
        const capacity = Math.floor(clear / 0.172)
        return Array.from({ length: boards }, (_, i) => {
          const id = 'bay ' + (b + 1) + ' board ' + (i + 1)
          const z = 0.08 + i * step
          const count = Math.floor(capacity * full + dice.between(id, 0, 0.999))
          return [
            part(id, { shape: 'box', size: [clear, 0.35, 0.028], at: [x, 0, z], surface: wood, round: 0.003, rest: true }),
            part(id + ' stop', { shape: 'box', size: [clear, 0.016, 0.062], at: [x, 0.166, z + 0.028], surface: wood }),
            set.bins && !i ? bin(id, x, z + 0.028) : count > 0 && put('row-' + b + '-' + i, {
              from: 'jars', at: [x, -0.052, z + 0.028],
              options: {
                goods, accent, labels: goods !== 'potions',
                ...(count > 1 ? { count, width: Number(((count - 1) * clear / capacity + 0.15).toFixed(2)) } : { width: 0.13 }),
              },
            }),
          ]
        })
      }),
    ],
  }
}
`

export default text
