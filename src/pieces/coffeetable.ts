/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  shape: {
    type: 'string',
    enum: ['oblong', 'round'],
    default: 'oblong',
  },
  width: {
    type: 'number',
    minimum: 0.4,
    maximum: 1.4,
    multipleOf: 0.05,
    default: 1.1,
  },
  topHeight: {
    type: 'number',
    minimum: 0.3,
    maximum: 0.65,
    multipleOf: 0.01,
    default: 0.4,
    description: 'Height of the tabletop',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square legs',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  top: {
    type: 'string',
    means: 'material',
    enum: ['wood', 'marble', 'glass'],
    default: 'wood',
  },
  shelf: {
    type: 'boolean',
    default: false,
    description: 'A lower shelf with magazines below the tabletop',
  },
  laid: {
    type: 'boolean',
    default: true,
    description: 'Books and a vase on it',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low table before a sofa, or a small high one beside a seat',
  roles: ['coffeetable'],
  tags: [],
} as const

export const options = {
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  width: { type: 'number', minimum: 0.4, maximum: 1.4, multipleOf: 0.05, default: 1.1 },
  topHeight: { type: 'number', minimum: 0.3, maximum: 0.65, multipleOf: 0.01, default: 0.4, description: 'Height of the tabletop' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square legs' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  top: { type: 'string', means: 'material', enum: ['wood', 'marble', 'glass'], default: 'wood' },
  shelf: { type: 'boolean', default: false, description: 'A lower shelf with magazines below the tabletop' },
  laid: { type: 'boolean', default: true, description: 'Books and a vase on it' },
} as const

const LEGS: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.024, 0.024, 1], top: 1.6 },
  classic: {
    shape: 'turned', size: [0.055, 0.055, 1], profile: [[0.45, 0], [0.8, 0.12], [0.45, 0.25], [0.9, 0.62], [0.5, 0.7], [1, 0.78], [1, 1]],
  },
  rustic: { shape: 'box', size: [0.07, 0.07, 1], round: 0.008 },
}

export default function coffeetable(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, topHeight: height, era } = set
  const isRound = set.shape === 'round'
  const depth = isRound ? width : Math.min(0.62, width * 0.56)
  const wood = \`wood:\${set.wood}\`
  const top = set.top === 'wood' ? wood : set.top
  const thick = era === 'rustic' ? 0.045 : 0.025
  const under = height - thick
  const leg = LEGS[era]!
  const [x, y] = isRound ? [width * 0.25, width * 0.25] : [width / 2 - 0.06, depth / 2 - 0.06]
  const isLarge = width >= 0.7
  const level = height * 0.3
  const pair = width >= (isRound ? 0.9 : 0.8)
  const scale = Math.min(1, (isRound ? width * 0.44 : 2 * y) / 0.33)
  return {
    name: 'Coffee table',
    parts: [
      part('leg', { ...leg, size: [leg.size![0], leg.size![1], under], at: [x, y, 0], mirror: 'xy', surface: wood }),
      isRound
        ? part('top', { shape: 'cylinder', size: [width, width, thick], at: [0, 0, under], surface: top, rest: true })
        : part('top', { shape: 'box', size: [width, depth, thick], at: [0, 0, under], round: 0.01, surface: top, rest: true }),
      !isRound &&
        part('rim', { shape: 'box', size: [2 * x, 2 * y, 0.05], at: [0, 0, under - 0.05], surface: wood }),
      isRound && part('rim', { shape: 'cylinder', size: [width * 0.8, width * 0.8, 0.03], at: [0, 0, under - 0.03], surface: wood }),
      set.shelf && [
        part('shelf', {
          shape: isRound ? 'cylinder' : 'box', size: isRound ? [width * 0.76, width * 0.76, 0.018] : [2 * x, 2 * y, 0.018],
          at: [0, 0, level], surface: wood, rest: true,
        }),
        ['#bb503b', '#ede4ce'].map((surface, i) => group('magazine ' + (i + 1), {
          at: [pair ? -width * 0.16 : 0, 0, level + 0.018 + i * 0.009], rotate: i ? 5 : -13,
          parts: [
            part('cover', { shape: 'box', size: [0.21 * scale, 0.28 * scale, 0.009], surface, material: 'paper' }),
            part('title', { shape: 'box', size: [0.17 * scale, 0.035 * scale, 0.001], at: [0, 0.1 * scale, 0.009], surface: '#375670' }),
          ],
        })),
        pair && put('book', { from: 'books', options: { count: 1, accent: '#5f8ca3' }, at: [width * 0.16, 0, level + 0.018], turn: -78 }),
      ],
      set.laid && isLarge &&
        put('books', { from: 'books', at: [-width * 0.2, depth * 0.06, height], turn: dice.between('books', -25, 25) }),
      set.laid &&
        put('vase', {
          from: 'vase', options: { bodyHeight: 0.18 }, at: [isLarge ? width * 0.2 : 0, dice.between('vase', -0.05, 0.05), height],
        }),
    ],
  }
}
`

export default text
