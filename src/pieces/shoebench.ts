/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  pairs: {
    type: 'integer',
    minimum: 2,
    maximum: 5,
    default: 3,
    description: 'Pairs of shoes per shelf',
  },
  pad: {
    type: 'boolean',
    default: true,
    description: 'Upholstered seat',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Seat board and slats',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'End frames',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'Seat pad',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Hall bench with two slatted shoe racks and a loose seat pad',
  roles: ['bench', 'shelf'],
  tags: ['wood', 'plain'],
} as const

export const options = {
  pairs: { type: 'integer', minimum: 2, maximum: 5, default: 3, description: 'Pairs of shoes per shelf' },
  pad: { type: 'boolean', default: true, description: 'Upholstered seat' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Seat board and slats' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'End frames' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Seat pad' },
} as const

export default function shoebench(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const width = set.pairs * 0.25 + 0.1
  const x = width / 2 - 0.035
  const frame = (name: string, at: number) => [
    part(name + ' leg', { shape: 'box', size: [0.026, 0.026, 0.412], at: [at, 0.155, 0], mirror: 'y', surface: metal }),
    [0.04, 0.212, 0.386].map((z, i) => part(name + ' crossbar ' + i, {
      shape: 'box', size: [0.026, 0.284, 0.026], at: [at, 0, z], surface: metal,
    })),
  ]
  return {
    name: 'Shoe bench',
    parts: [
      frame('left', -x), frame('right', x), set.pairs > 4 && frame('middle', 0),
      [0.066, 0.238].map((z, i) => part('rack ' + (i + 1), {
        shape: 'box', size: [width - 0.04, 0.042, 0.018], at: [0, -0.116, z],
        repeat: { count: 5, step: [0, 0.058, 0] }, surface: wood, rest: true,
      })),
      part('seat', { shape: 'box', size: [width, 0.37, 0.028], at: [0, 0, 0.412], bevel: 0.005, surface: wood, rest: true }),
      set.pad && part('pad', { shape: 'box', size: [width - 0.05, 0.35, 0.05], at: [0, 0, 0.44], round: 0.021, surface: \`fabric:\${set.fabric}\`, material: 'foam', rest: true }),
    ],
  }
}
`

export default text
