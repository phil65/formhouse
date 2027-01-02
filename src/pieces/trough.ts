/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  full: {
    type: 'boolean',
    default: true,
    description: 'Water just below the rim',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Boards and sleepers',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Bands by the ends',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A horse trough of thick boards on two sleepers bound with iron',
  roles: ['water'],
  tags: ['wood', 'rustic', 'village'],
} as const

export const options = {
  full: { type: 'boolean', default: true, description: 'Water just below the rim' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Boards and sleepers' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Bands by the ends' },
} as const

export default function trough(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  return {
    name: 'Horse trough',
    parts: [
      part('bottom', { shape: 'box', size: [1.96, 0.58, 0.07], at: [0, 0, 0.14], surface: wood, rest: true }),
      [-1, 1].map(s => [
        part('foot ' + s, { shape: 'box', size: [0.18, 0.7, 0.14], at: [s * 0.75, 0, 0], surface: wood }),
        part('end ' + s, { shape: 'box', size: [0.07, 0.44, 0.48], at: [s * 0.945, 0, 0.21], surface: wood, rest: true }),
        part('side ' + s, { shape: 'box', size: [1.96, 0.07, 0.48], at: [0, s * 0.255, 0.21], surface: wood, rest: true }),
        part('band ' + s, { shape: 'tube', thick: [0.054, 0.015], sharp: true, surface: 'metal:' + set.metal,
          path: [[s * 0.85, -0.29, 0.68], [s * 0.85, -0.29, 0.15], [s * 0.85, 0.29, 0.15], [s * 0.85, 0.29, 0.68]] }),
      ]),
      set.full ? [part('water', { shape: 'box', size: [1.82, 0.44, 0.36], at: [0, 0, 0.21], surface: 'lacquer:#637e78', material: 'water' })] : [],
    ],
  }
}
`

export default text
