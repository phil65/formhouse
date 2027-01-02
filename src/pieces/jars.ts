/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  goods: {
    type: 'string',
    enum: ['preserves', 'potions', 'bottles'],
    default: 'preserves',
  },
  width: {
    type: 'number',
    minimum: 0.12,
    maximum: 3,
    multipleOf: 0.01,
    default: 0.85,
    description: 'Of the row: below 0.2 a single one',
  },
  count: {
    type: 'integer',
    minimum: 2,
    maximum: 10,
    default: 5,
    description: 'Vessels in each row, as far as there is room',
  },
  rows: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 1,
  },
  labels: {
    type: 'boolean',
    default: true,
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'Rows of preserves under checked lids, luminous potion flasks or corked bottles',
  roles: ['ornament', 'storage'],
  tags: ['glass', 'rustic', 'fairy-tale'],
} as const

export const options = {
  goods: { type: 'string', enum: ['preserves', 'potions', 'bottles'], default: 'preserves' },
  width: { type: 'number', minimum: 0.12, maximum: 3, multipleOf: 0.01, default: 0.85, description: 'Of the row: below 0.2 a single one' },
  count: { type: 'integer', minimum: 2, maximum: 10, default: 5, description: 'Vessels in each row, as far as there is room' },
  rows: { type: 'integer', minimum: 1, maximum: 2, default: 1 },
  labels: { type: 'boolean', default: true },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
} as const

const profiles: Record<string, P2[]> = {
  preserves: [[0.84, 0], [1, 0.05], [1, 0.83], [0.98, 0.87], [0.84, 0.93], [0.84, 1]],
  potions: [[0.49, 0], [0.8, 0.07], [0.97, 0.18], [1, 0.34], [0.94, 0.47], [0.43, 0.68], [0.34, 0.74],
    [0.34, 0.91], [0.46, 0.92], [0.46, 0.99], [0.4, 1]],
  bottles: [[0.82, 0], [1, 0.03], [1, 0.57], [0.94, 0.63], [0.44, 0.74], [0.35, 0.79], [0.35, 0.94], [0.44, 0.95], [0.44, 1]],
}

export default function jars(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, rows, goods, accent } = set
  const jam = goods === 'preserves', potion = goods === 'potions'
  const usual = jam ? 0.13 : potion ? 0.148 : 0.092
  const count = width < 0.2 ? 1 : Math.max(2, Math.min(set.count, Math.floor(width / (usual + 0.01))))
  const widest = count === 1 ? width : Math.min(usual, width / 2 - 0.005)
  const spacing = count === 1 ? 0 : (width - widest) / (count - 1)
  const palette = jam ? ['#943c38', '#8d5433', '#75803e', '#73364c'] :
    potion ? ['#5dd4ce', '#a186db', '#ee93b2', '#72acd7'] : ['#415d4b', '#845234', '#707945', '#3c5057']
  return {
    name: jam ? 'Preserve jars' : potion ? 'Potion flasks' : 'Bottles',
    parts: Array.from({ length: count * rows }, (_, i) => {
      const x = (i % count - (count - 1) / 2) * spacing
      const y = (Math.floor(i / count) - (rows - 1) / 2) * 0.17
      const isEnd = i % count === 0 || i % count === count - 1
      const w = widest * dice.between('width ' + i, isEnd ? 0.95 : 0.84, 1)
      const h = (jam ? 0.22 : potion ? 0.263 : 0.303) * dice.between('height ' + i, 0.71, 1) * Math.min(1, widest / usual)
      const color = i % 4 === dice.whole('accent', 0, Math.min(3, count - 1)) ? accent : dice.pick('color ' + i, palette)
      const neck = w * (jam ? 0.95 : potion ? 0.32 : 0.29)
      return [
        part('glass ' + i, {
          shape: 'turned', size: [w, w, h], profile: profiles[goods], at: [x, y, 0],
          surface: color, material: 'glass', glow: potion,
        }),
        part('closure ' + i, {
          shape: 'cylinder', size: [neck, neck, jam ? 0.019 : 0.023], top: jam ? 1 : 1.15, at: [x, y, h],
          surface: jam ? 'checked:' + (i % 2 ? '#a84a40' : '#446c74') : 'wood:#bf945b',
        }),
        part('seal ' + i, {
          shape: 'ring', size: [neck * 1.08, neck * 1.08, 0.007], at: [x, y, h + 0.002],
          surface: jam ? 'metal:#d1ad69' : 'metal:#aa703e',
        }),
        set.labels && part('label ' + i, {
          shape: 'turned', size: [w + 0.002, w + 0.002, h * (potion ? 0.12 : 0.24)],
          profile: [[potion ? 0.973 : 1, 0], [1, 1]],
          at: [x, y, h * (jam ? 0.34 : 0.21)], surface: '#faedce', material: 'paper',
        }),
      ]
    }),
  }
}
`

export default text
