/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.46,
    maximum: 0.78,
    default: 0.6,
    description: 'Outside width of screen',
  },
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
    description: 'Casing and stand',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Desktop colour',
  },
  awake: {
    type: 'boolean',
    default: true,
    description: 'An open document on the screen',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A computer screen on a pedestal with keyboard and mouse',
  roles: ['screen'],
  tags: ['contemporary'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.46, maximum: 0.78, default: 0.6, description: 'Outside width of screen' },
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40', description: 'Casing and stand' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Desktop colour' },
  awake: { type: 'boolean', default: true, description: 'An open document on the screen' },
} as const

export default function monitor(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width, h = w * 0.58
  const mouse = Math.min(0.225, (w - 0.065) / 2)
  const keyboard = Math.min(-0.025, mouse - 0.23)
  const surface = 'metal:' + set.metal
  return {
    name: 'Monitor',
    parts: [
      part('foot', { shape: 'box', size: [0.23,0.15,0.014], at: [0,0.14,0], surface }),
      part('stem', { shape: 'box', size: [0.055,0.04,0.29], at: [0,0.16,0.014], surface }),
      part('frame', { shape: 'box', size: [w,0.038,h], at: [0,0.13,0.12], surface }),
      part('screen', { shape: 'box', size: [w-0.024,0.005,h-0.03], at: [0,0.11,0.14], surface: set.awake ? set.accent : '#212937' }),
      set.awake && [
        part('page', { shape: 'box', size: [w*0.52,0.003,h*0.65], at: [-w*0.1,0.106,0.12+h*0.18], surface: '#e5ecee' }),
        [0,1,2].map(i => part('line ' + i, { shape: 'box', size: [w*0.31,0.003,0.01], at: [-w*0.14,0.103,0.12+h*(0.62-i*0.1)], surface: '#849eaf' })),
      ],
      part('keyboard', { shape: 'box', size: [0.36,0.13,0.017], at: [keyboard,-0.15,0], surface }),
      [0,1,2,3].map(i => part('keys ' + i, { shape: 'box', size: [i ? 0.34 : 0.15,0.019,0.006], at: [keyboard,-0.192+i*0.028,0.017], surface: '#929295' })),
      part('mouse', { shape: 'box', size: [0.065,0.1,0.035], at: [mouse,-0.14,0], round: 0.017, surface }),
    ],
  }
}
`

export default text
