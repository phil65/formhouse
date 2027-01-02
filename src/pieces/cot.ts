/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  size: {
    type: 'string',
    enum: ['small', 'large'],
    default: 'small',
    description: 'Mattress of 120 by 60 or 140 by 70 cm',
  },
  raised: {
    type: 'boolean',
    default: false,
    description: 'Use the upper mattress supports',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and slats',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Fitted sheet',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Painted end panels',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A nursery cot with slatted sides, solid ends and a mattress at two levels',
  roles: ['bed'],
  tags: ['wood', 'plain'],
} as const

export const options = {
  size: { type: 'string', enum: ['small', 'large'], default: 'small', description: 'Mattress of 120 by 60 or 140 by 70 cm' },
  raised: { type: 'boolean', default: false, description: 'Use the upper mattress supports' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and slats' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Fitted sheet' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Painted end panels' },
} as const

export default function cot(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  const small = set.size === 'small'
  const w = small ? 1.2 : 1.4
  const d = small ? 0.6 : 0.7
  const count = small ? 15 : 18
  const z = set.raised ? 0.46 : 0.21
  return {
    name: 'Cot',
    parts: [
      part('post', { shape: 'box', size: [0.044, 0.044, 0.92], at: [w / 2 + 0.022, d / 2 + 0.012, 0], mirror: 'xy', bevel: 0.004, surface: wood }),
      part('end', {
        shape: 'outline', thick: 0.022, at: [w / 2 + 0.014, 0, 0.13], rotate: 90, mirror: 'x',
        outline: [[-d / 2, 0], [d / 2, 0], [d / 2, 0.76], [d * 0.32, 0.8], [-d * 0.32, 0.8], [-d / 2, 0.76]], surface: set.accent, material: 'wood',
      }),
      [0.13, 0.86].map((level, i) => part('rail ' + i, {
        shape: 'box', size: [w, 0.034, 0.06], at: [0, d / 2 + 0.017, level], mirror: 'y', round: 0.006, surface: wood,
      })),
      part('slat', {
        shape: 'box', size: [0.026, 0.018, 0.67], at: [w / (count + 1) - w / 2, d / 2 + 0.017, 0.19],
        repeat: { count, step: [w / (count + 1), 0, 0] }, mirror: 'y', surface: wood,
      }),
      part('base', { shape: 'box', size: [w + 0.008, d, 0.025], at: [0, 0, z - 0.025], surface: wood }),
      part('mattress', { shape: 'box', size: [w, d, 0.09], at: [0, 0, z], round: 0.023, surface: \`fabric:\${set.soft}\`, material: 'foam', rest: true }),
    ],
  }
}
`

export default text
