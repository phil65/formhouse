/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.35,
    maximum: 0.6,
    multipleOf: 0.05,
    default: 0.45,
  },
  height: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.7,
    multipleOf: 0.05,
    default: 0.5,
  },
  drawers: {
    type: 'integer',
    minimum: 0,
    maximum: 2,
    default: 1,
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square feet',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of the knobs',
  },
  book: {
    type: 'boolean',
    default: true,
    description: 'Something to read in it',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A small chest beside a bed: drawers above, open below',
  roles: ['nightstand'],
  tags: ['wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.35, maximum: 0.6, multipleOf: 0.05, default: 0.45 },
  height: { type: 'number', minimum: 0.4, maximum: 0.7, multipleOf: 0.05, default: 0.5 },
  drawers: { type: 'integer', minimum: 0, maximum: 2, default: 1 },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square feet' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the knobs' },
  book: { type: 'boolean', default: true, description: 'Something to read in it' },
} as const

const FOOT = 0.13
const DEEP = 0.38
const FEET: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.022, 0.022, FOOT], top: 1.5 },
  classic: { shape: 'turned', size: [0.05, 0.05, FOOT], profile: [[0.5, 0], [1, 0.4], [0.6, 0.65], [1, 0.9], [1, 1]] },
  rustic: { shape: 'box', size: [0.05, 0.05, FOOT], round: 0.006 },
}

export default function nightstand(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { height, drawers } = set
  const overhang = set.era === 'modern' ? 0 : 0.03
  const width = set.width - overhang
  const wood = \`wood:\${set.wood}\`
  const high = height - FOOT
  const drawer = Math.min(0.15, (high - 0.05) / (drawers + 0.6))
  const board = (name: string, z: number, more: number, thick = 0.018, rest = false) =>
    part(name, { shape: 'box', size: [width + more, DEEP + more, thick], at: [0, 0, z], round: 0.004, surface: wood, rest })
  const free = high - 0.04 - drawers * drawer
  return {
    name: 'Bedside table',
    parts: [
      part('foot', { ...FEET[set.era]!, at: [width / 2 - 0.045, DEEP / 2 - 0.045, 0], mirror: 'xy', surface: wood }),
      board('bottom', FOOT, -0.004, 0.018, !set.book && free > 0.12),
      board('top', height - 0.02, overhang, 0.02, true),
      part('side', { shape: 'box', size: [0.018, DEEP, high - 0.02], at: [width / 2 - 0.009, 0, FOOT], mirror: 'x', surface: wood }),
      part('back', { shape: 'box', size: [width - 0.02, 0.01, high - 0.02], at: [0, DEEP / 2 - 0.008, FOOT], surface: wood }),
      drawers > 0 && board('shelf', FOOT + free, -0.02),
      Array.from({ length: drawers }, (_, i) => {
        const z = height - 0.02 - (i + 1) * drawer
        return [
          part(\`drawer \${i + 1}\`, {
            shape: 'box', size: [width - 0.04, 0.03, drawer - 0.004], at: [0, -DEEP / 2 + 0.01, z + 0.002], round: 0.004, surface: wood,
          }),
          part(\`knob \${i + 1}\`, {
            shape: 'sphere', size: [0.026, 0.026, 0.026], at: [0, -DEEP / 2 - 0.014, z + drawer / 2 - 0.013], surface: \`metal:\${set.metal}\`,
          }),
        ]
      }),
      set.book && free > 0.12 &&
        part('book', {
          shape: 'box', size: [0.15, 0.21, 0.03], at: [-width * 0.12, -0.03, FOOT + 0.017], rotate: dice.between('book', -25, 25), round: 0.003,
          surface: dice.pick('cover', ['#33424f', '#8c4a3c', '#7f8c77', '#c9a35c']),
        }),
    ],
  }
}
`

export default text
