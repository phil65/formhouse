/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  covered: {
    type: 'boolean',
    default: true,
    description: 'Stretch canvas on five bows over the load',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Bed and side boards',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Tyres and axles',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Paint on spokes and uprights',
  },
  canvas: {
    type: 'string',
    format: 'color',
    default: '#ede0bd',
    description: 'Colour of the tilt',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A freight wagon with high spoked wheels, with or without a canvas tilt on bows',
  roles: ['vehicle'],
  tags: ['american', 'victorian', 'wood', 'cloth'],
} as const

export const options = {
  covered: { type: 'boolean', default: true, description: 'Stretch canvas on five bows over the load' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Bed and side boards' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Tyres and axles' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Paint on spokes and uprights' },
  canvas: { type: 'string', format: 'color', default: '#ede0bd', description: 'Colour of the tilt' },
} as const

export default function wagon(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood
  const iron = 'metal:' + set.metal
  const paint = 'wood:' + set.accent
  const bows = [-1.4, -0.7, 0, 0.7, 1.4]
  const arch: [number, number][] = [[-0.64, 1.11], [-0.73, 1.85], [-0.65, 2.13], [-0.46, 2.34], [-0.23, 2.45],
    [0, 2.48], [0.23, 2.45], [0.46, 2.34], [0.65, 2.13], [0.73, 1.85], [0.64, 1.11]]
  return {
    name: 'Freight wagon',
    parts: [
      part('bed', { shape: 'box', size: [2.94, 1.16, 0.12], at: [0, 0, 0.76], surface: wood, rest: true }),
      [-1, 1].map(s => {
        const d = s < 0 ? 1 : 1.26
        const x = s * 0.99
        return [
          part('axle ' + s, { shape: 'box', size: [0.11, 1.88, 0.11], at: [x, 0, d / 2 - 0.055], surface: iron }),
          part('bolster ' + s, { shape: 'box', size: [0.2, 1.08, 0.76 - d / 2], at: [x, 0, d / 2], surface: paint }),
          part('wheels ' + s, { shape: 'wheel', size: [d, 0.09, d], thick: 0.055, spokes: 12, surface: iron,
            accent: paint, at: [x, 0.83, 0], mirror: 'y' }),
          part('gate ' + s, { shape: 'box', size: [0.07, 1.02, 0.41], at: [s * 1.43, 0, 0.88], surface: wood, rest: true }),
          part('side ' + s, { shape: 'box', size: [2.94, 0.07, 0.41], at: [0, s * 0.545, 0.88], surface: wood, rest: true }),
        ]
      }),
      bows.map((x, i) => [
        part('stake ' + i, { shape: 'box', size: [0.07, 0.072, 0.58], at: [x, 0.61, 0.75], mirror: 'y', surface: paint }),
        ...(set.covered ? [part('bow ' + i, { shape: 'tube', thick: 0.05, sharp: true, surface: wood,
          path: arch.map(([y, z]) => [x, y, z]) })] : []),
      ]),
      ...(set.covered ? [part('tilt', { shape: 'outline', thick: 2.79, rotate: 90, surface: 'fabric:' + set.canvas,
        outline: [...arch, ...arch.slice().reverse().map(([y, z]): [number, number] => [y * 0.968, z - 0.024])] })] : []),
    ],
  }
}
`

export default text
