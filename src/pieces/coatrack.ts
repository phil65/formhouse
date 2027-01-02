/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  hooks: {
    type: 'integer',
    minimum: 3,
    maximum: 8,
    default: 5,
    description: 'Hooks at 16 cm centres',
  },
  shelf: {
    type: 'boolean',
    default: true,
    description: 'Hat shelf on two brackets',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Rail and shelf',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Hooks and brackets',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Ends of the hooks',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wall rail with upturned coat hooks, a hat shelf and a choice of coloured tips',
  roles: ['coatrack', 'shelf'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  hooks: { type: 'integer', minimum: 3, maximum: 8, default: 5, description: 'Hooks at 16 cm centres' },
  shelf: { type: 'boolean', default: true, description: 'Hat shelf on two brackets' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Rail and shelf' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Hooks and brackets' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Ends of the hooks' },
} as const

export default function coatrack(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const w = set.hooks * 0.16
  const x = w / 2 - 0.08
  const y = set.shelf ? 0.1 : 0.04
  return {
    name: 'Coat rack', lift: 1.54,
    parts: [
      part('rail', { shape: 'box', size: [w, 0.024, 0.135], at: [0, y, 0], bevel: 0.004, surface: wood }),
      part('hook', {
        shape: 'tube', path: [[-x, y, 0.053], [-x, y - 0.093, 0.035], [-x, y - 0.122, 0.113]],
        bend: 0.03, thick: 0.014, repeat: { count: set.hooks, step: [0.16, 0, 0] }, surface: metal,
      }),
      part('tip', {
        shape: 'sphere', size: [0.032, 0.032, 0.032], at: [-x, y - 0.122, 0.098],
        repeat: { count: set.hooks, step: [0.16, 0, 0] }, surface: set.accent,
      }),
      set.shelf && [
        part('bracket', {
          shape: 'tube', path: [[x - 0.08, y, 0.074], [x - 0.08, y, 0.244], [x - 0.08, y - 0.185, 0.244]],
          bend: 0.012, thick: [0.024, 0.016], mirror: 'x', surface: metal,
        }),
        part('shelf', { shape: 'box', size: [w, 0.24, 0.021], at: [0, y - 0.108, 0.25], bevel: 0.003, surface: wood, rest: true }),
      ],
    ],
  }
}
`

export default text
