/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  hull: {
    type: 'string',
    format: 'color',
    default: '#233949',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
  },
  cabin: {
    type: 'string',
    format: 'color',
    default: '#f5e4bd',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A canal boat with a low cabin, brass portholes, a painted gunwale and a tiller at the stern',
  roles: ['boat'],
  tags: ['harbour', 'wood'],
} as const

export const options = {
  hull: { type: 'string', format: 'color', default: '#233949' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c' },
  cabin: { type: 'string', format: 'color', default: '#f5e4bd' },
} as const

export default function barge(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const rim: [number, number][] = [
    [0, -4.35],
    [0.68, -3.9],
    [1.04, -3.15],
    [1.04, 3.35],
    [0.77, 4],
    [-0.77, 4],
    [-1.04, 3.35],
    [-1.04, -3.15],
    [-0.68, -3.9],
  ]
  const deck = (name: string, scale: number, z: number, thick: number, surface: string) =>
    part(name, {
      shape: 'outline',
      flat: true,
      thick,
      at: [0, 0, z],
      outline: rim.map(([x, y]): [number, number] => [x * scale, y * scale]),
      surface,
    })
  const wood = 'wood:#b58961'
  const rail = '#30302e'
  return {
    name: 'Canal boat',
    parts: [
      deck('keel', 0.92, 0, 0.35, set.hull),
      deck('hull', 1, 0.32, 0.44, set.hull),
      deck('stripe', 1.01, 0.75, 0.1, set.accent),
      deck('deck', 0.96, 0.84, 0.045, wood),
      part('cabin', { shape: 'box', size: [1.77, 4.9, 1.05], at: [0, 0.2, 0.86], surface: set.cabin }),
      part('roof', { shape: 'box', size: [1.94, 5.08, 0.12], at: [0, 0.2, 1.9], surface: set.accent }),
      part('skylight', { shape: 'box', size: [0.8, 1.1, 0.11], at: [0, 0.4, 2.02], surface: rail }),
      part('chimney', { shape: 'cylinder', size: [0.24, 0.24, 0.56], at: [0.42, 1.9, 2], surface: rail }),
      part('stack cap', { shape: 'cylinder', size: [0.32, 0.32, 0.09], at: [0.42, 1.9, 2.54], surface: set.accent }),
      part('door', { shape: 'box', size: [0.62, 0.06, 0.99], at: [0, 2.66, 0.88], surface: wood }),
      part('windshield', { shape: 'box', size: [1.46, 0.04, 0.55], at: [0, -2.25, 1.2], surface: '#203542' }),
      [-1.6, -0.4, 0.8, 2].map((y, i) => [
        part('frame ' + i, {
          shape: 'cylinder',
          size: [0.56, 0.56, 0.04],
          rotate: [0, 90, 0],
          at: [0.87, y, 1.48],
          surface: '#d5984f',
          mirror: 'x',
        }),
        part('porthole ' + i, {
          shape: 'cylinder',
          size: [0.45, 0.45, 0.05],
          rotate: [0, 90, 0],
          at: [0.88, y, 1.48],
          surface: '#203542',
          mirror: 'x',
        }),
      ]),
      part('cleat', {
        shape: 'cylinder',
        size: [0.17, 0.17, 0.24],
        at: [0.56, -3.1, 0.87],
        surface: rail,
        mirror: 'x',
      }),
      part('tiller', {
        shape: 'tube',
        path: [
          [0, 3.85, 0.85],
          [0, 3.85, 1.48],
          [0.36, 3.15, 1.52],
        ],
        thick: 0.09,
        surface: wood,
      }),
    ],
  }
}
`

export default text
