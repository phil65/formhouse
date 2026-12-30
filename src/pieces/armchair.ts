/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.65,
    maximum: 1.1,
    multipleOf: 0.05,
    default: 0.75,
    description: 'With its arms',
  },
  height: {
    type: 'number',
    minimum: 0.75,
    maximum: 1.1,
    multipleOf: 0.05,
    default: 0.85,
    description: 'Of its back',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
    default: 'fabric',
  },
  pillow: {
    type: 'boolean',
    default: true,
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the pillow',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A light armchair: cushions in an open wooden frame',
  roles: ['armchair'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 0.65, maximum: 1.1, multipleOf: 0.05, default: 0.75, description: 'With its arms' },
  height: { type: 'number', minimum: 0.75, maximum: 1.1, multipleOf: 0.05, default: 0.85, description: 'Of its back' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillow: { type: 'boolean', default: true },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the pillow' },
} as const

export default function armchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height } = set
  const wood = \`wood:\${set.wood}\`
  const cover = \`\${set.cloth}:\${set.fabric}\`
  const x = width / 2 - 0.03
  const seat = width - 0.15

  const frame = [
    part('front leg', {
      shape: 'tube', path: [[x, -0.34, 0], [x, -0.31, 0.3], [x, -0.28, 0.58]], thick: 0.034, mirror: 'x', surface: wood,
    }),
    part('back leg', {
      shape: 'tube', path: [[x, 0.38, 0.008], [x, 0.24, 0.3], [x, 0.2, 0.57]], thick: 0.034, mirror: 'x', surface: wood,
    }),
    part('arm', {
      shape: 'tube', path: [[x, -0.36, 0.585], [x, -0.05, 0.605], [x, 0.28, 0.56]], thick: [0.06, 0.026], mirror: 'x', surface: wood,
    }),
    part('side', { shape: 'tube', path: [[x, -0.31, 0.31], [x, 0.26, 0.27]], thick: 0.03, mirror: 'x', surface: wood }),
    part('front rail', { shape: 'box', size: [width - 0.06, 0.035, 0.05], at: [0, -0.28, 0.26], round: 0.008, surface: wood }),
    part('back rail', { shape: 'box', size: [width - 0.06, 0.035, 0.05], at: [0, 0.25, 0.24], round: 0.008, surface: wood }),
  ]
  return {
    name: 'Armchair',
    parts: [
      frame,
      part('seat', {
        shape: 'cushion', size: [seat, 0.62, 0.17], at: [0, -0.05, 0.29], rotate: dice.between('seat', -1.5, 1.5), surface: cover, rest: true,
      }),
      part('back', { shape: 'cushion', size: [seat, 0.17, height - 0.4], at: [0, 0.24, 0.39], rotate: [-14, 0, 0], surface: cover }),
      set.pillow &&
        part('pillow', {
          shape: 'cushion', size: [0.38, 0.13, 0.36], at: [dice.between('pillow', -0.05, 0.05), 0.06, 0.43],
          rotate: [-24, dice.between('pillow tilt', -12, 12), dice.between('pillow turn', -12, 12)], surface: \`fabric:\${set.accent}\`,
        }),
    ],
  }
}
`

export default text
