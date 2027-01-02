/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  running: {
    type: 'boolean',
    default: true,
    description: 'A stream from the spout and water in the log',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'The hollowed trunk and upright post',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Spout and straps',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A mountain spring running from a wooden post into a hollowed log',
  roles: ['fountain'],
  tags: ['central-european', 'wood', 'rustic', 'village'],
} as const

export const options = {
  running: { type: 'boolean', default: true, description: 'A stream from the spout and water in the log' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'The hollowed trunk and upright post' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Spout and straps' },
} as const

export default function spring(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const iron = 'metal:' + set.metal
  const water = 'lacquer:#55989b'
  const log: [number, number][] = [[-0.34, 0.72], [-0.38, 0.49], [-0.27, 0.26], [-0.13, 0.19],
    [0.13, 0.19], [0.27, 0.26], [0.38, 0.49], [0.34, 0.72]]
  const bowl: [number, number][] = [[0.24, 0.72], [0.25, 0.48], [0.13, 0.36], [-0.13, 0.36], [-0.25, 0.48], [-0.24, 0.72]]
  return {
    name: 'Log spring',
    parts: [
      part('trunk', { shape: 'outline', at: [0, -0.14, 0], rest: true, outline: [...log, ...bowl], thick: 2.12, rotate: 90, surface: wood }),
      [-1, 1].map(s => [
        part('end ' + s, { shape: 'outline', at: [s * 1.12, -0.14, 0], outline: log, thick: 0.12, rotate: 90, surface: wood, rest: true }),
        part('stone ' + s, { shape: 'box', at: [s * 0.79, -0.14, 0], size: [0.31, 0.81, 0.2], top: 0.83, surface: 'stone' }),
        part('strap ' + s, { shape: 'tube', path: log.map(([y, z]) => [s * 0.96, y - 0.14, z]),
          thick: [0.052, 0.018], sharp: true, surface: iron }),
      ]),
      part('post', { shape: 'cylinder', at: [-0.62, 0.4, 0], size: [0.29, 0.29, 1.58], surface: wood, rest: true }),
      part('spout', { shape: 'tube', thick: 0.078, path: [[-0.62, 0.36, 1.27], [-0.62, -0.12, 1.21]], surface: iron }),
      set.running ? [
        part('pool', { shape: 'box', at: [0, -0.14, 0.49], size: [2.12, 0.496, 0.15], surface: water }),
        part('stream', { shape: 'tube', thick: 0.044, top: 0.58, surface: '#a4e0ea',
          path: [[-0.62, -0.116, 1.21], [-0.62, -0.205, 1.14], [-0.62, -0.27, 0.94], [-0.62, -0.32, 0.63]] }),
        part('ripple', { shape: 'ring', at: [-0.62, -0.32, 0.636], size: [0.12, 0.12, 0.009], surface: '#b7e5df' }),
      ] : [],
    ],
  }
}
`

export default text
