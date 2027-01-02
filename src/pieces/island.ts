/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.2,
    maximum: 2,
    multipleOf: 0.1,
    default: 1.6,
    description: 'Length of the worktop',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Square, turned or braced legs',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame, drawers and shelf',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Handles and towel rails',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A kitchen island with a thick chopping block, drawers and a pot shelf',
  roles: ['counter'],
  tags: ['wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.2, maximum: 2, multipleOf: 0.1, default: 1.6, description: 'Length of the worktop' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Square, turned or braced legs' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame, drawers and shelf' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Handles and towel rails' },
} as const

export default function island(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, era } = set
  const x = width / 2 - 0.096
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const w = x - 0.046
  return {
    as: 'counter',
    parts: [
      part('worktop', { shape: 'box', size: [width, 0.8, 0.07], at: [0, 0, 0.85], surface: era === 'classic' ? 'marble' : 'planks:' + set.wood, rest: true }),
      era === 'classic' ? part('legs', { shape: 'turned', profile: [[1, 0], [1, 0.18], [0.54, 0.29], [0.82, 0.58], [0.72, 0.65], [1, 0.72], [1, 1]],
        size: [0.086, 0.086, 0.85], at: [x, 0.32, 0], mirror: 'xy', surface: wood })
        : part('legs', { shape: 'box', size: [0.086, 0.086, 0.85], at: [x, 0.32, 0], mirror: 'xy', surface: wood }),
      part('shelf', { shape: 'box', size: [2 * x, 0.67, 0.04], at: [0, 0, 0.13], surface: wood, rest: true }),
      era === 'rustic' && part('braces', { shape: 'tube', path: [[x, -0.32, 0.16], [x, 0.32, 0.61]], thick: [0.045, 0.06], mirror: 'x', surface: wood }),
      part('rails', { shape: 'tube', path: [[x, -0.32, 0.72], [x + 0.075, -0.32, 0.72], [x + 0.075, 0.32, 0.72], [x, 0.32, 0.72]], bend: 0.035, mirror: 'x', thick: 0.02, surface: metal }),
      part('runners', { shape: 'box', size: [2 * x, 0.72, 0.03], at: [0, 0, 0.605], surface: wood }),
      part('back', { shape: 'box', size: [2 * x, 0.03, 0.22], at: [0, 0.34, 0.63], surface: wood }),
      [-1, 1].map(s => {
        const name = s === 1 ? 'right' : 'left'
        const joint: Joint = { name, by: [0, -0.48, 0] }
        const at = s * w / 2
        return [
          part(name, { shape: 'box', size: [w - 0.005, 0.024, 0.21], at: [at, -0.346, 0.637], surface: wood, joint }),
          part(name + ' pull', { shape: 'box', size: [0.17, 0.03, 0.02], at: [at, -0.372, 0.74], surface: metal, joint }),
          part(name + ' base', { shape: 'box', size: [w - 0.028, 0.62, 0.018], at: [at, -0.024, 0.65], surface: wood, rest: true, joint }),
          part(name + ' rear', { shape: 'box', size: [w - 0.028, 0.018, 0.14], at: [at, 0.277, 0.668], surface: wood, joint }),
          part(name + ' sides', { shape: 'box', size: [0.018, 0.61, 0.14], at: [at - w / 2 + 0.023, -0.029, 0.668], repeat: { count: 2, step: [w - 0.046, 0, 0] }, surface: wood, joint }),
        ]
      }),
    ],
  }
}
`

export default text
