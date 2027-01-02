/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 1.6,
    maximum: 2,
    default: 1.8,
    description: 'Length of mat',
  },
  soft: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e6dac4',
    description: 'Colour of the mat',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Band at the foot',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An exercise mat with a rolled towel and two cork blocks',
  roles: ['exercise'],
  tags: ['plain', 'contemporary'],
} as const

export const options = {
  length: { type: 'number', minimum: 1.6, maximum: 2, default: 1.8, description: 'Length of mat' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4', description: 'Colour of the mat' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Band at the foot' },
} as const

export default function mat(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const end = set.length / 2
  return {
    name: 'Exercise mat',
    parts: [
      part('mat', { shape: 'box', size: [0.7,set.length,0.016], at: [0,0,0], surface: set.soft, material: 'foam', rest: true }),
      part('band', { shape: 'box', size: [0.7,0.035,0.002], at: [0,0.08-end,0.016], surface: set.accent }),
      part('towel', { shape: 'cylinder', size: [0.13,0.13,0.4], at: [-0.29,end-0.1,0.081], rotate: [0,90,0], surface: 'fabric:#faf8ef', material: 'cloth' }),
      [0,1].map(i => part('block ' + i, {
        shape: 'box', size: [0.15,0.22,0.08], at: [0.21,end-0.14,0.016+i*0.08], round: 0.01, surface: '#c99f66', material: 'cork', rest: true,
      })),
    ],
  }
}
`

export default text
