/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Boxed flush, coupled tank or exposed flush pipe',
  },
  porcelain: {
    type: 'boolean',
    default: false,
    description: 'Match the seat and rounded lid to the bowl',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Seat and lid of the older bowls',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Hinges and flush',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A glazed bowl with a lifting lid and a concealed, close coupled or raised cistern',
  roles: ['toilet'],
  tags: ['plain'],
} as const

export const options = {
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Boxed flush, coupled tank or exposed flush pipe' },
  porcelain: { type: 'boolean', default: false, description: 'Match the seat and rounded lid to the bowl' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Seat and lid of the older bowls' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Hinges and flush' },
} as const

export default function toilet(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = set.era === 'modern'
  const high = set.era === 'rustic'
  const metal = 'metal:' + set.metal
  const seat = box || set.porcelain ? 'ceramic:#d3dfe1' : 'wood:' + set.wood
  const lid: Joint = { name: 'lid', axis: 'x', at: [0, 0.12, 0.438], turn: -90 }
  const low = high ? 0.58 : 0.39
  return {
    as: 'toilet',
    parts: [
      part('foot', { shape: 'body', square: box ? 0.75 : 0.15, surface: 'ceramic:#d3dfe1', at: [0, 0.02, 0],
        sections: [[0, 0.26, 0.39], [0.04, 0.26, 0.39], [0.17, box ? 0.28 : 0.17, 0.29], [0.245, 0.25, 0.32]] }),
      part('bowl', { shape: 'body', hollow: 0.026, square: box ? 0.62 : 0, at: [0, -0.084, 0.19],
        sections: [[0, 0.2, 0.28], [0.09, 0.32, 0.42], [0.18, 0.37, 0.48], [0.21, 0.37, 0.48]], surface: 'ceramic:#d3dfe1' }),
      part('water', { shape: 'cylinder', size: [0.24, 0.32, 0.006], at: [0, -0.084, 0.274], surface: 'water:#a3d8d5' }),
      part('seat', { shape: 'ring', size: [0.365, 0.46, 0.025], thick: 0.05, at: [0, -0.09, 0.401], surface: seat, rest: true }),
      part('hinges', { shape: 'cylinder', size: [0.026, 0.026, 0.046], at: [0.068, 0.116, 0.396], mirror: 'x', surface: metal }),
      set.porcelain ? part('lid', { shape: 'body', sections: [[0, 0.36, 0.45], [0.015, 0.37, 0.46], [0.029, 0.34, 0.43], [0.036, 0.26, 0.36]],
        at: [0, -0.09, 0.43], surface: seat, joint: lid, rest: true })
        : part('lid', { shape: 'cylinder', size: [0.37, 0.46, 0.026], at: [0, -0.09, 0.43], surface: seat, joint: lid, rest: true }),
      box ? part('back', { shape: 'box', size: [0.38, 0.172, 0.79], at: [0, 0.239, 0], round: 0.018, surface: 'ceramic:#d3dfe1' }) : [
        part('pipe', { shape: 'tube', path: [[0, 0.08, 0.3], [0, 0.24, 0.3], [0, 0.24, low]], thick: high ? 0.052 : 0.14, bend: 0.05, surface: high ? 'brass' : 'ceramic:#d3dfe1' }),
        part('tank', { shape: 'box', size: [0.36, 0.16, 0.76 - low], at: [0, 0.243, low], round: 0.025, surface: 'ceramic:#d3dfe1' }),
        part('cap', { shape: 'box', size: [0.38, 0.17, 0.03], at: [0, 0.24, 0.76], round: 0.01, surface: 'ceramic:#d3dfe1' }),
      ],
      part('flush', { shape: 'cylinder', size: [0.05, 0.05, 0.01], at: [0, 0.24, 0.79], surface: metal }),
    ],
  }
}
`

export default text
