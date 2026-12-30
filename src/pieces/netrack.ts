/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wide: {
    type: 'number',
    minimum: 1.8,
    maximum: 3.2,
    default: 2.4,
    description: 'Distance between the uprights in metres',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Timber frame and feet',
  },
  net: {
    type: 'string',
    format: 'color',
    default: '#326f72',
    description: 'Twine in the net',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Cork floats',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A fishing net drying on a wooden rack, with cork floats on the headrope',
  roles: ['tools'],
  tags: ['coast', 'harbour', 'wood', 'rustic'],
} as const

export const options = {
  wide: { type: 'number', minimum: 1.8, maximum: 3.2, default: 2.4, description: 'Distance between the uprights in metres' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Timber frame and feet' },
  net: { type: 'string', format: 'color', default: '#326f72', description: 'Twine in the net' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Cork floats' },
} as const

export default function netrack(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const x = set.wide / 2
  const wood = 'wood:' + set.wood
  const cells = Math.round(set.wide / 0.2)
  const drop = dice.between('slack', 0.12, 0.31)
  // Pull the knots down towards the middle. Both families of diagonals share the same knots.
  const knot = (i: number, j: number): [number, number, number] => {
    const t = i / cells
    return [x * (2 * t - 1), -0.07, 1.64 - j * 0.19 - 4 * drop * t * (1 - t)]
  }
  const lines = Array.from({ length: cells + 1 }, (_, i) => i)
  return {
    name: 'Net rack',
    parts: [
      part('foot', { shape: 'box', at: [x, 0, 0], size: [0.14, 0.72, 0.09], surface: wood, mirror: 'x', rest: true }),
      part('post', { shape: 'box', at: [x, 0, 0.09], size: [0.09, 0.11, 1.71], surface: wood, mirror: 'x' }),
      part('rail', { shape: 'box', at: [0, 0, 1.61], size: [set.wide + 0.31, 0.09, 0.08], surface: wood, rest: true }),
      [0, 6].map(j => part('rope ' + j, { shape: 'tube', path: lines.map(i => knot(i, j)), sharp: true, thick: 0.029, surface: set.net })),
      lines.filter(i => i % 2).map(i => part('float ' + i, { shape: 'box', at: knot(i, 0), size: [0.12, 0.085, 0.073], surface: set.accent })),
      Array.from({ length: cells + 5 }, (_, i) => {
        const path = []
        for (let j = 0; j <= 6; j++) if (i + j >= 5 && i + j <= cells + 5) path.push(knot(i + j - 5, j))
        return part('mesh ' + i, { shape: 'tube', path, thick: [0.012, 0.018], sharp: true, surface: set.net, mirror: 'x' })
      }),
    ],
  }
}
`

export default text
