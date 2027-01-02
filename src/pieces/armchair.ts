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
    maximum: 1.13,
    multipleOf: 0.01,
    default: 0.87,
    description: 'Of its back',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    means: 'material',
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
  height: { type: 'number', minimum: 0.75, maximum: 1.13, multipleOf: 0.01, default: 0.87, description: 'Of its back' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillow: { type: 'boolean', default: true },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the pillow' },
} as const

export default function armchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  // The upper front edge of the tilted cushion is higher than its centre line.
  const height = set.height - 0.023
  const wood = \`wood:\${set.wood}\`
  const cover = \`\${set.cloth}:\${set.fabric}\`
  const x = width / 2 - 0.036
  const seat = width - 0.11
  // The rear legs continue up behind the cushion to carry the back rail.
  const rail = height - 0.14
  const rear = (z: number) => 0.303 + (z - 0.4) * 0.25
  const frame = [
    part('front leg', {
      shape: 'tube', path: [[x, -0.33, 0], [x, -0.25, 0.595]], thick: 0.033, top: 1.4, foot: true, mirror: 'x', surface: wood,
    }),
    part('back leg', {
      shape: 'tube', path: [[x, 0.37, 0], [x, rear(0.28), 0.28], [x, rear(rail), rail]], thick: 0.044, bend: 0.05, foot: true, mirror: 'x', surface: wood,
    }),
    part('arm', {
      shape: 'tube', path: [[x, -0.36, 0.575], [x, -0.11, 0.61], [x, rear(0.57), 0.57]], thick: [0.072, 0.032], mirror: 'x', surface: wood,
    }),
    part('side', { shape: 'tube', path: [[x, -0.29, 0.29], [x, 0.28, 0.25]], thick: [0.04, 0.07], mirror: 'x', surface: wood }),
    part('front rail', { shape: 'box', size: [2 * x, 0.56, 0.042], at: [0, -0.01, 0.252], rotate: [-4, 0, 0], surface: wood }),
    part('back rail', { shape: 'box', size: [2 * x, 0.032, 0.1], at: [0, rear(rail) - 0.02, rail - 0.08], rotate: [-14, 0, 0], round: 0.01, surface: wood }),
  ]
  return {
    name: 'Armchair',
    parts: [
      frame,
      part('seat', {
        shape: 'cushion', size: [seat, 0.62, 0.16], at: [0, -0.05, 0.29], rotate: [-4, 0, 0], surface: cover, rest: true,
      }),
      part('back', { shape: 'cushion', size: [seat, 0.19, (height - 0.38) * 1.03], at: [0, 0.215, 0.38], rotate: [-14, 0, 0], surface: cover }),
      set.pillow &&
        part('pillow', {
          shape: 'cushion', size: [Math.min(0.48, seat * 0.62), 0.14, 0.26], at: [dice.between('pillow', -0.05, 0.05), 0.025, 0.416],
          rotate: [-24, dice.between('pillow tilt', -12, 12), dice.between('pillow turn', -12, 12)], surface: \`fabric:\${set.accent}\`,
        }),
    ],
  }
}
`

export default text
