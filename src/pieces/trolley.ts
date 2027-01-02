/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  trays: {
    type: 'integer',
    minimum: 2,
    maximum: 3,
    default: 3,
    description: 'Number of trays',
  },
  width: {
    type: 'number',
    minimum: 0.69,
    maximum: 0.99,
    multipleOf: 0.01,
    default: 0.79,
    description: 'Including the handle',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Trays and grip',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Tubular frame',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Tray rims',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A serving trolley with lipped trays, a bent handle and four castors',
  roles: ['trolley', 'shelf'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  trays: { type: 'integer', minimum: 2, maximum: 3, default: 3, description: 'Number of trays' },
  width: { type: 'number', minimum: 0.69, maximum: 0.99, multipleOf: 0.01, default: 0.79, description: 'Including the handle' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Trays and grip' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Tubular frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Tray rims' },
} as const

export default function trolley(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { trays, accent } = set
  const width = set.width - 2 * (0.105 + 0.016 - 0.026)
  const metal = \`metal:\${set.metal}\`
  const wood = \`wood:\${set.wood}\`
  const x = width / 2 - 0.026
  return {
    name: 'Serving trolley',
    parts: [
      part('castor', { shape: 'wheel', size: [0.076, 0.028, 0.076], at: [x, 0.16, 0], spokes: 0, mirror: 'xy', surface: '#292828', accent: metal }),
      part('fork', { shape: 'box', size: [0.022, 0.01, 0.07], at: [x, 0.179, 0.03], mirror: 'xy', surface: metal }),
      part('mount', { shape: 'box', size: [0.031, 0.044, 0.012], at: [x, 0.164, 0.092], mirror: 'xy', surface: metal }),
      part('post', { shape: 'cylinder', size: [0.022, 0.022, 0.68], at: [x, 0.16, 0.1], mirror: 'xy', surface: metal }),
      part('handle', {
        shape: 'tube', path: [[x, 0.16, 0.77], [x, 0.16, 0.873], [x + 0.105, 0.16, 0.873], [x + 0.105, 0, 0.873]],
        bend: 0.038, thick: 0.022, mirror: 'y', surface: metal,
      }),
      part('grip', { shape: 'cylinder', size: [0.032, 0.032, 0.232], at: [x + 0.105, 0.116, 0.873], rotate: [90, 0, 0], surface: wood }),
      Array.from({ length: trays }, (_, i) => {
        const z = 0.124 + i * 0.61 / (trays - 1)
        return [
          part('tray ' + (i + 1), { shape: 'box', size: [width, 0.4, 0.02], at: [0, 0, z], surface: wood, rest: true }),
          part('rail ' + i, { shape: 'box', size: [width, 0.016, 0.045], at: [0, 0.192, z + 0.02], mirror: 'y', surface: accent, material: 'steel' }),
          part('end ' + i, { shape: 'box', size: [0.016, 0.368, 0.045], at: [width / 2 - 0.008, 0, z + 0.02], mirror: 'x', surface: accent, material: 'steel' }),
        ]
      }),
    ],
  }
}
`

export default text
