/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 1.65,
    maximum: 2.15,
    default: 1.9,
    description: 'Total length of deck',
  },
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
    description: 'Frame and console',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Trim on the side steps',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A treadmill with side steps, handrails and a raised control panel',
  roles: ['treadmill'],
  tags: ['contemporary', 'metal'],
  mass: 90,
} as const

export const options = {
  length: { type: 'number', minimum: 1.65, maximum: 2.15, default: 1.9, description: 'Total length of deck' },
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40', description: 'Frame and console' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Trim on the side steps' },
} as const

export default function treadmill(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const d = set.length
  const y = d / 2 - 0.32
  const surface = 'metal:' + set.metal
  const rubber = '#20232a'
  return {
    name: 'Treadmill',
    parts: [
      part('feet', { shape: 'box', size: [0.09,0.15,0.06], at: [0.32,d/2-0.1,0], mirror: 'xy', surface: rubber }),
      part('deck', { shape: 'box', size: [0.8,d,0.11], at: [0,0,0.06], surface }),
      part('belt', { shape: 'box', size: [0.56,d-0.29,0.035], at: [0,-0.13,0.15], surface: rubber, rest: true }),
      part('steps', { shape: 'box', size: [0.1,d,0.04], at: [0.35,0,0.16], mirror: 'x', surface: '#999c9f', rest: true }),
      part('trim', { shape: 'box', size: [0.018,d-0.12,0.005], at: [0.31,0,0.2], mirror: 'x', surface: set.accent }),
      part('motor', { shape: 'box', size: [0.6,0.3,0.12], at: [0,y+0.16,0.17], round: 0.04, surface }),
      part('posts', { shape: 'tube', path: [[0.35,y-0.1,0.16],[0.35,y,1.08],[0.27,y,1.14]], thick: 0.07, bend: 0.06, mirror: 'x', surface }),
      part('grips', { shape: 'tube', path: [[0.35,y,1.06],[0.35,y-0.49,1.01]], thick: 0.055, mirror: 'x', surface: rubber }),
      part('console', { shape: 'box', size: [0.6,0.09,0.34], at: [0,y-0.07,1.04], rotate: [-30,0,0], round: 0.025, surface }),
      part('display', { shape: 'box', size: [0.39,0.01,0.16], at: [0,y-0.045,1.18], rotate: [-30,0,0], surface: '#305973' }),
      [-1,0,1].map(i => part('button ' + i, {
        shape: 'box', size: [0.066,0.014,0.038], at: [i*0.13,y-0.09,1.1], rotate: [-30,0,0], surface: i ? '#d3d9db' : '#db4534',
      })),
    ],
  }
}
`

export default text
