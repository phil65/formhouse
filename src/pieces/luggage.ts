/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Folding frame',
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'Leather of the case',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Buckles and clasps',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A travelling case with two straps on a folding luggage rack',
  roles: ['luggage'],
  tags: ['wood', 'elegant'],
  mass: 15,
} as const

export const options = {
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Folding frame' },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'Leather of the case' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Buckles and clasps' },
} as const

export default function luggage(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const strap = 'leather:#462c21'
  return {
    name: 'Luggage rack',
    parts: [
      [-1,1].map(i => part('legs ' + i, {
        shape: 'tube', path: [[0.29+i*0.016,i*0.2,0],[0.29+i*0.016,-i*0.18,0.42]],
        thick: 0.033, foot: true, mirror: 'x', surface: wood,
      })),
      part('rails', { shape: 'box', size: [0.72,0.04,0.04], at: [0,0.18,0.4], mirror: 'y', surface: wood, rest: true }),
      part('webbing', { shape: 'box', size: [0.09,0.4,0.01], at: [0.19,0,0.44], mirror: 'x', surface: strap, rest: true }),
      part('case', { shape: 'box', size: [0.63,0.39,0.235], at: [0,0,0.45], round: 0.025, surface: 'leather:' + set.accent }),
      part('rim', { shape: 'box', size: [0.636,0.396,0.012], at: [0,0,0.59], surface: strap }),
      part('straps', { shape: 'box', size: [0.035,0.406,0.24], at: [0.21,0,0.45], mirror: 'x', surface: strap }),
      part('buckles', { shape: 'box', size: [0.05,0.014,0.05], at: [0.21,-0.205,0.57], mirror: 'x', surface: 'metal:' + set.metal }),
      part('handle', { shape: 'tube', path: [[-0.09,-0.19,0.54],[-0.09,-0.24,0.54],[0.09,-0.24,0.54],[0.09,-0.19,0.54]], bend: 0.02, thick: 0.023, surface: strap }),
    ],
  }
}
`

export default text
