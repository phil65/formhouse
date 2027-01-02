/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
    description: 'Upholstery',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Base and fittings',
  },
  arms: {
    type: 'boolean',
    default: true,
    description: 'Short armrests',
  },
  high: {
    type: 'boolean',
    default: false,
    description: 'Shoulder support',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A swivel chair with a padded back and five castors',
  roles: ['chair'],
  tags: ['contemporary', 'metal'],
} as const

export const options = {
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80', description: 'Upholstery' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Base and fittings' },
  arms: { type: 'boolean', default: true, description: 'Short armrests' },
  high: { type: 'boolean', default: false, description: 'Shoulder support' },
} as const

export default function taskchair(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const surface = 'metal:' + set.metal
  const fabric = 'fabric:' + set.fabric
  const height = set.high ? 0.59 : 0.34
  return {
    name: 'Task chair',
    parts: [
      Array.from({ length: 5 }, (_, i) => {
        const a = i * 2 * Math.PI / 5
        const x = 0.27 * Math.cos(a), y = 0.27 * Math.sin(a)
        return [
          part('spoke ' + i, { shape: 'tube', path: [[0,0,0.12],[x,y,0.065]], thick: 0.04, surface }),
          part('castor ' + i, { shape: 'box', size: [0.045,0.06,0.06], round: 0.018, rotate: i * 72, at: [x,y,0], surface: '#292932' }),
        ]
      }),
      part('gas lift', { shape: 'cylinder', size: [0.064,0.064,0.33], at: [0,0,0.08], surface }),
      part('shell', { shape: 'box', size: [0.43,0.44,0.04], at: [0,0,0.39], surface }),
      part('seat', { shape: 'box', size: [0.47,0.46,0.085], at: [0,0,0.42], round: 0.035, surface: fabric, material: 'foam', rest: true }),
      part('spine', { shape: 'tube', path: [[0,0,0.4],[0,0.27,0.4],[0,0.29,0.76]], bend: 0.04, thick: [0.09,0.035], surface }),
      part('back', { shape: 'box', size: [0.44,0.09,height], at: [0,0.21,0.54], rotate: [-9,0,0], round: 0.04, surface: fabric, material: 'foam' }),
      set.arms && [
        part('brackets', { shape: 'tube', path: [[0.17,0,0.41],[0.263,0,0.41],[0.263,0,0.66]], bend: 0.03, thick: 0.03, mirror: 'x', surface }),
        part('rests', { shape: 'box', size: [0.06,0.25,0.035], at: [0.263,0,0.65], mirror: 'x', round: 0.012, surface }),
      ],
    ],
  }
}
`

export default text
