/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.5,
    maximum: 1,
    multipleOf: 0.05,
    default: 0.8,
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b0382b',
  },
  caps: {
    type: 'string',
    format: 'color',
    default: '#d9d3c4',
    description: 'Its top and what closes its three mouths',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A fire hydrant, as it stands at the kerb of a city',
  roles: ['hydrant'],
  tags: ['city', 'american', 'metal'],
  mass: 100,
} as const

export const options = {
  height: { type: 'number', minimum: 0.5, maximum: 1, multipleOf: 0.05, default: 0.8 },
  paint: { type: 'string', means: 'color', format: 'color', default: '#b0382b' },
  caps: { type: 'string', format: 'color', default: '#d9d3c4', description: 'Its top and what closes its three mouths' },
} as const

const ring = (r: number) => Array.from({ length: 6 }, (_, i): [number, number] => [r * Math.sin(((i + 0.5) * Math.PI) / 3), -r * Math.cos(((i + 0.5) * Math.PI) / 3)])

export default function hydrant(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height: high, caps } = set
  const paint = \`lacquer:\${set.paint}\`
  const z = high * 0.62
  return {
    name: 'Fire hydrant',
    parts: [
      part('foot', { shape: 'box', size: [0.32, 0.32, 0.05], at: [0, 0, 0], surface: paint }),
      part('barrel', { shape: 'cylinder', size: [0.22, 0.22, high * 0.76], at: [0, 0, 0.02], surface: paint }),
      part('top', { shape: 'cylinder', size: [0.27, 0.27, high * 0.17], at: [0, 0, high * 0.76], top: 0.45, surface: caps }),
      part('nut', { shape: 'box', size: [0.06, 0.06, high * 0.07], at: [0, 0, high * 0.93], surface: caps }),
      part('collar', { shape: 'box', size: [0.25, 0.25, 0.04], at: [0, 0, high * 0.72], surface: paint }),
      // Its mouths go through, one to the front and two to the sides.
      part('mouth', { shape: 'outline', outline: ring(0.085), thick: 0.12, at: [0, -0.13, z], surface: paint }),
      part('cap', { shape: 'outline', outline: ring(0.1), thick: 0.04, at: [0, -0.2, z], surface: caps }),
      part('side mouths', { shape: 'outline', outline: ring(0.06), thick: 0.34, at: [0, 0, z + 0.03], rotate: 90, surface: paint }),
      part('side cap', { shape: 'outline', outline: ring(0.072), thick: 0.04, at: [0.18, 0, z + 0.03], rotate: 90, surface: caps, mirror: 'x' }),
    ],
  }
}
`

export default text
