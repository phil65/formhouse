/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Spring and foot',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Wings and bill',
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#ffe169',
    description: 'Body of the duck',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A painted duck on a coil spring, with a foot bar and handles',
  roles: ['play'],
  tags: ['garden', 'wood', 'playful'],
} as const

export const options = {
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Spring and foot' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Wings and bill' },
  paint: { type: 'string', means: 'color', format: 'color', default: '#ffe169', description: 'Body of the duck' },
} as const

export default function springrider(_: Where, _dice: Dice, { metal, accent, paint }: OptionsOf<typeof options>) {
  const steel = 'metal:' + metal
  const coil = Array.from({ length: 49 }, (_, i): [number, number, number] => {
    const t = i * Math.PI / 6
    return [0.095 * Math.cos(t), 0.095 * Math.sin(t), 0.048 + i * 0.0065]
  })
  return {
    name: 'Spring duck',
    parts: [
      part('foot', { shape: 'cylinder', size: [0.3, 0.3, 0.05], surface: steel }),
      part('spring', { shape: 'tube', path: coil, thick: [0.038, 0.038], sharp: true, surface: steel }),
      part('mount', { shape: 'box', size: [0.3, 0.26, 0.05], at: [0, 0, 0.36], surface: steel }),
      part('duck', { shape: 'outline', thick: 0.18, surface: paint, material: 'plastic', smooth: true,
        outline: [[-0.44, 0.66], [-0.25, 0.61], [0.09, 0.58], [0.16, 0.76], [0.15, 0.92], [0.24, 1],
          [0.39, 0.99], [0.47, 0.89], [0.45, 0.71], [0.33, 0.64], [0.31, 0.49], [0.15, 0.39],
          [-0.21, 0.41], [-0.38, 0.51]] }),
      part('wing', { shape: 'outline', at: [-0.09, 0.095, 0.5], mirror: 'y', surface: accent, material: 'plastic', thick: 0.05, smooth: true,
        outline: [[-0.18, 0.067], [0.12, 0.067], [0.15, 0], [0.054, -0.066], [-0.06, -0.06]] }),
      part('seat', { shape: 'box', size: [0.31, 0.29, 0.052], round: 0.022, at: [-0.055, 0, 0.563], surface: steel, rest: true }),
      part('bill', { shape: 'outline', thick: 0.19, surface: accent, material: 'plastic',
        outline: [[0.43, 0.83], [0.6, 0.81], [0.54, 0.75], [0.41, 0.74]] }),
      part('eye', { shape: 'tube', path: [[0.36, -0.095, 0.9], [0.36, 0.095, 0.9]], thick: 0.052, surface: '#252532' }),
      part('handle', { shape: 'tube', path: [[0.23, -0.23, 0.79], [0.23, 0.23, 0.79]], thick: 0.041, surface: steel }),
      part('footrest', { shape: 'tube', path: [[0.22, -0.25, 0.48], [0.22, 0.25, 0.48]], thick: 0.055, surface: steel }),
    ],
  }
}
`

export default text
