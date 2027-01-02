/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  loft: {
    type: 'boolean',
    default: false,
    description: 'Leave the lower bunk out',
  },
  ladder: {
    type: 'string',
    enum: ['right', 'left'],
    default: 'right',
    description: 'End to climb',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Posts and rails',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Quilts',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Cuffs and rungs',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Two bunks or a loft bed with a ladder at either end of the guard rail',
  roles: ['bed'],
  tags: ['wood', 'playful'],
} as const

export const options = {
  loft: { type: 'boolean', default: false, description: 'Leave the lower bunk out' },
  ladder: { type: 'string', enum: ['right', 'left'], default: 'right', description: 'End to climb' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Posts and rails' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Quilts' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Cuffs and rungs' },
} as const

export default function bunkbed(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  const end = set.ladder === 'right' ? 1 : -1
  const high = set.loft ? 1.56 : 1.32
  const bunk = (name: string, z: number) => [
    part(name + ' rails', { shape: 'box', size: [2, 0.032, 0.14], at: [0, 0.469, z - 0.094], mirror: 'y', surface: wood }),
    part(name + ' slats', {
      shape: 'box', size: [0.09, 0.91, 0.02], at: [-0.94, 0, z - 0.02],
      repeat: { count: 15, step: [0.134, 0, 0] }, surface: wood,
    }),
    part(name + ' mattress', { shape: 'box', size: [2, 0.9, 0.136], at: [0, 0, z], round: 0.035, surface: '#fcf7ed', material: 'foam', rest: true }),
    part(name + ' quilt', { shape: 'box', size: [1.5, 0.89, 0.067], at: [end * 0.244, 0, z + 0.124], round: 0.025, surface: \`knit:\${set.soft}\`, material: 'foam' }),
    part(name + ' fold', { shape: 'box', size: [0.2, 0.89, 0.05], at: [-end * 0.42, 0, z + 0.155], round: 0.02, surface: \`fabric:\${set.accent}\`, material: 'foam' }),
    part(name + ' pillow', { shape: 'cushion', size: [0.43, 0.64, 0.13], at: [-end * 0.76, 0, z + 0.13], surface: '#fcf7ed', material: 'foam' }),
  ]
  return {
    name: set.loft ? 'Loft bed' : 'Bunk bed',
    parts: [
      part('post', { shape: 'box', size: [0.06, 0.06, high + 0.46], at: [1.03, 0.466, 0], mirror: 'xy', bevel: 0.004, surface: wood }),
      [0.23, high - 0.08, high + 0.09, high + 0.28].map((z, i) =>
        part('end ' + i, { shape: 'box', size: [0.028, 0.9, 0.135], at: [1.03, 0, z], mirror: 'x', surface: wood })),
      set.loft && part('tie', { shape: 'box', size: [2, 0.03, 0.14], at: [0, 0.47, 0.23], surface: wood }),
      !set.loft && bunk('lower', 0.3), bunk('upper', high),
      [0.09, 0.28].map((dz, i) => [
        part('back ' + i, { shape: 'box', size: [2, 0.024, 0.135], at: [0, 0.47, high + dz], surface: wood }),
        part('guard ' + i, { shape: 'box', size: [1.61, 0.024, 0.135], at: [-end * 0.195, -0.47, high + dz], surface: wood }),
      ]),
      [0.605, 1.03].map((x, i) => part('stile ' + i, {
        shape: 'box', size: [0.05, 0.06, high + 0.45], at: [end * x, -0.511, 0], bevel: 0.004, surface: wood,
      })),
      part('rung', {
        shape: 'box', size: [0.39, 0.054, 0.035], at: [end * 0.817, -0.522, 0.185], bevel: 0.005,
        repeat: { count: set.loft ? 7 : 6, step: [0, 0, 0.22] }, surface: set.accent,
      }),
    ],
  }
}
`

export default text
