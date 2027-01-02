/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.38,
    maximum: 0.54,
    multipleOf: 0.02,
    default: 0.44,
    description: 'Outside of the treads',
  },
  slot: {
    type: 'boolean',
    default: true,
    description: 'Handhold through the top',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Sides and steps',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Grip strips',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A two-step stool with notched cheeks, a hand slot and inset grip strips',
  roles: ['stool', 'ladder'],
  tags: ['wood', 'plain'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.38, maximum: 0.54, multipleOf: 0.02, default: 0.44, description: 'Outside of the treads' },
  slot: { type: 'boolean', default: true, description: 'Handhold through the top' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Sides and steps' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Grip strips' },
} as const

export default function stepstool(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  const w = set.width
  return {
    name: 'Step stool',
    parts: [
      part('side', {
        shape: 'outline', thick: 0.025, rotate: 90, at: [w / 2 - 0.034, 0, 0], mirror: 'x', surface: wood,
        outline: [[-0.18, 0], [-0.116, 0], [-0.08, 0.095], [0.083, 0.095], [0.12, 0], [0.18, 0],
          [0.166, 0.413], [-0.03, 0.413], [-0.03, 0.193], [-0.16, 0.193]],
      }),
      part('tie', { shape: 'box', size: [w - 0.09, 0.021, 0.092], at: [0, 0.151, 0.32], surface: wood }),
      part('step', { shape: 'box', size: [w, 0.16, 0.027], at: [0, -0.115, 0.193], bevel: 0.004, surface: wood, rest: true }),
      part('top', {
        shape: 'box', size: [w, 0.245, 0.027], at: [0, 0.0725, 0.413], bevel: 0.004, surface: wood, rest: true,
        cut: set.slot ? [{ shape: 'box', size: [0.121, 0.037, 0.08], at: [0, 0.088, 0.39], round: 0.017 }] : [],
      }),
      [0.22, 0.44].map((z, i) => part('grip ' + i, {
        shape: 'box', size: [w - 0.052, 0.014, 0.003], at: [0, i ? -0.016 : -0.161, z],
        repeat: { count: 2, step: [0, 0.028, 0] }, surface: set.accent,
      })),
    ],
  }
}
`

export default text
