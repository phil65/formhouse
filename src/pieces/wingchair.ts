/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.75,
    maximum: 1.05,
    multipleOf: 0.05,
    default: 0.85,
  },
  height: {
    type: 'number',
    minimum: 0.9,
    maximum: 1.2,
    multipleOf: 0.05,
    default: 0.9,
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
    description: 'Colour of the pillow',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An upholstered armchair with high wings, a deep seat and a loose pillow',
  roles: ['armchair'],
  tags: ['cosy', 'cloth', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.75, maximum: 1.05, multipleOf: 0.05, default: 0.85 },
  height: { type: 'number', minimum: 0.9, maximum: 1.2, multipleOf: 0.05, default: 0.9 },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  pillow: { type: 'boolean', default: true },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Colour of the pillow' },
} as const

export default function wingchair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height } = set
  const cover = set.cloth + ':' + set.fabric
  const arm = Math.min(0.16, width * 0.17)
  const x = (width - arm) / 2
  const seat = width - 2 * arm
  const pillow = Math.min(0.42, seat * 0.7)
  return {
    as: 'armchair',
    parts: [
      part('feet', { shape: 'cylinder', size: [0.032, 0.032, 0.12], top: 1.6, at: [x, 0.33, 0], mirror: 'xy', surface: 'wood:' + set.wood }),
      part('base', { shape: 'box', size: [width - 0.04, 0.8, 0.19], at: [0, 0.01, 0.1], round: 0.04, surface: cover, material: 'upholstery' }),
      part('back', { shape: 'cushion', size: [width - arm, 0.22, height - 0.15], at: [0, 0.315, 0.15], surface: cover }),
      part('arms', { shape: 'cushion', size: [arm, 0.79, 0.51], at: [x, 0.01, 0.1], mirror: 'x', surface: cover }),
      part('wings', {
        shape: 'cushion', size: [arm * 0.8, 0.36, height - 0.43], at: [x - 0.01, 0.23, 0.4], mirror: 'x', surface: cover,
      }),
      part('seat', { shape: 'cushion', size: [seat - 0.006, 0.62, 0.19], at: [0, -0.115, 0.28], surface: cover, rest: true }),
      set.pillow && part('pillow', {
        shape: 'cushion', size: [pillow, 0.15, pillow], at: [0, 0.08, 0.43],
        rotate: [-18, dice.between('tilt', -6, 6), 0], surface: 'fabric:' + set.accent,
      }),
    ],
  }
}
`

export default text
