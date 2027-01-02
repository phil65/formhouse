/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  horses: {
    type: 'integer',
    minimum: 6,
    maximum: 8,
    default: 8,
    description: 'Horses in the ring',
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#ac3037',
    description: 'Stripes, drum and saddle cloths',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Boards of the platform',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Gilt trim and poles',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An old fairground carousel with galloping horses, a striped canopy and lights along the scalloped cornice',
  roles: ['play'],
  tags: ['victorian', 'festive', 'wood', 'metal', 'playful'],
} as const

export const options = {
  horses: { type: 'integer', minimum: 6, maximum: 8, default: 8, description: 'Horses in the ring' },
  paint: { type: 'string', means: 'color', format: 'color', default: '#ac3037', description: 'Stripes, drum and saddle cloths' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Boards of the platform' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Gilt trim and poles' },
} as const

type Point = [number, number]
const cream = '#fff0cc'
const dark = '#342334'
const blue = '#19616b'

// The horse runs to the right, with the far legs tucked under the belly.
function horse(i: number, turn: number, coat: string, cloth: string, gold: string) {
  const high = i % 2 ? 0.14 : 0
  const mane = coat === cream ? '#b96732' : dark
  const carve = (name: string, outline: Point[], thick: number, y: number, surface: string, rest = false) =>
    part(name, { shape: 'outline', outline, thick, at: [0, y, 0], surface, rest })
  return group('horse ' + (i + 1), {
    rotate: turn,
    parts: [
      group('at', {
        at: [0, -2.45, high],
        parts: [
          carve('body', [[-0.53, 1.15], [-0.57, 1.35], [-0.42, 1.51], [0.14, 1.46], [0.32, 1.87],
            [0.52, 1.98], [0.56, 2.12], [0.63, 1.97], [0.82, 1.68], [0.77, 1.57], [0.68, 1.57],
            [0.51, 1.7], [0.48, 1.31], [0.32, 1.12], [-0.12, 1.04]], 0.31, 0, coat),
          carve('mane', [[0.08, 1.46], [0.12, 1.64], [0.05, 1.6], [0.24, 1.93], [0.41, 2.01],
            [0.54, 2], [0.38, 1.84], [0.23, 1.47]], 0.33, 0, mane),
          carve('tail', [[-0.42, 1.45], [-0.65, 1.42], [-0.8, 1.18], [-0.92, 1.14], [-0.72, 1.1],
            [-0.84, 1.05], [-0.69, 1.04], [-0.51, 1.28]], 0.13, 0, mane),
          carve('hind leg', [[-0.33, 1.17], [-0.48, 0.89], [-0.51, 0.59], [-0.6, 0.58], [-0.62, 0.94],
            [-0.51, 1.34]], 0.12, -0.09, coat),
          carve('foreleg', [[0.21, 1.2], [0.5, 1.05], [0.83, 0.83], [0.88, 0.92], [0.56, 1.23],
            [0.37, 1.38]], 0.12, -0.09, coat),
          [-1, 1].map((s) => part('bent leg ' + s, { shape: 'tube', path: [[0.34 * s, 0, 1.24],
            [0.47 * s, 0, 0.98], [0.25 * s, 0, 0.74]], bend: 0.07, thick: [0.14, 0.14], top: 0.59, at: [0, 0.1, 0], surface: coat })),
          [-1, 1].map((s) => part('shoe ' + s, { shape: 'box', size: [0.11, 0.11, 0.1], at: [0.25 * s, 0.1, 0.68], surface: dark })),
          part('hoof', { shape: 'box', size: [0.14, 0.14, 0.12], at: [-0.55, -0.09, 0.51], surface: dark }),
          part('toe', { shape: 'box', size: [0.14, 0.14, 0.12], at: [0.91, -0.09, 0.83], rotate: [0, -50, 0], surface: dark }),
          carve('cloth', [[-0.31, 1.48], [-0.24, 1.24], [-0.06, 1.14], [0.1, 1.25], [0.16, 1.46]], 0.34, 0, cloth),
          carve('saddle', [[-0.3, 1.44], [-0.35, 1.62], [-0.27, 1.61], [-0.2, 1.55], [0.11, 1.55],
            [0.16, 1.63], [0.21, 1.6], [0.14, 1.44]], 0.37, 0, dark, true),
          part('eye', { shape: 'cylinder', size: [0.05, 0.05, 0.33], at: [0.577, 0.165, 1.865], rotate: [90, 0, 0], surface: dark }),
          part('bridle', { shape: 'box', size: [0.05, 0.33, 0.22], at: [0.61, 0, 1.61], rotate: [0, 43, 0], surface: gold }),
          part('rein', { shape: 'tube', path: [[0.67, 0.02, 1.66], [0.39, 0, 1.52], [0.17, 0, 1.58]],
            sharp: true, thick: [0.027, 0.027], at: [0, -0.176, 0], surface: gold }),
        ],
      }),
    ],
  })
}

export default function carousel(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { horses, paint } = set
  const gold = 'metal:' + set.accent
  const around = (count: number) => ({ count, around: 'z' as const })
  const disk = (name: string, d: number, z: number, h: number, surface: string, rest = false) =>
    part(name, { shape: 'cylinder', size: [d, d, h], at: [0, 0, z], surface, rest })
  const bay = dice.pick('bay', ['#995337', '#784138', '#835036'])
  return {
    name: 'Carousel',
    parts: [
      disk('step', 6.84, 0, 0.14, paint, true),
      disk('edge', 6.48, 0.14, 0.12, gold),
      disk('deck', 6.42, 0.26, 0.06, 'planks:' + set.wood, true),
      disk('drum', 2.1, 0.32, 2.94, blue),
      [0.32, 2.85].map((z, i) => disk('moulding ' + i, 2.31, z, 0.22, gold)),
      part('panel', { shape: 'box', size: [0.65, 0.1, 2.35], at: [0, -1.02, 0.53], surface: paint, repeat: around(10) }),
      part('mirror', { shape: 'cylinder', size: [0.48, 1.68, 0.08], at: [0, -1.05, 1.7],
        rotate: [90, 0, 0], surface: 'metal:#b4d7db', repeat: around(10) }),
      part('pole', { shape: 'cylinder', size: [0.068, 0.068, 2.94], at: [0.15, -2.45, 0.32], surface: gold, repeat: around(horses) }),
      Array.from({ length: horses }, (_, i) => horse(i, (360 * i) / horses, i % 2 ? bay : cream, i % 2 ? blue : paint, gold)),
      disk('ceiling', 6.8, 3.18, 0.19, cream),
      [cream, paint].map((surface, i) => part('stripe ' + i, { shape: 'hull', surface, rotate: i * 22.5,
        points: [[-0.69, -3.46, 3.53], [0.69, -3.46, 3.53], [0, 0, 5.05], [0, 0, 3.28]], repeat: around(8) })),
      part('valance', { shape: 'outline', outline: [[-0.69, 3.58], [-0.69, 3.13], [-0.48, 3.09],
        [-0.29, 2.96], [0, 2.91], [0.29, 2.96], [0.48, 3.09], [0.69, 3.13], [0.69, 3.58]],
        thick: 0.09, at: [0, -3.42, 0], surface: paint, repeat: around(16) }),
      part('border', { shape: 'box', size: [1.4, 0.12, 0.07], at: [0, -3.426, 3.49], surface: gold, repeat: around(16) }),
      part('scroll', { shape: 'tube', path: [[-0.685, -3.47, 3.17], [-0.48, -3.47, 3.14],
        [0, -3.47, 2.97], [0.48, -3.47, 3.14], [0.685, -3.47, 3.17]], sharp: true, thick: [0.048, 0.048], surface: gold, repeat: around(16) }),
      part('lozenge', { shape: 'outline', outline: [[-0.29, 0], [0, 0.18], [0.29, 0], [0, -0.18]],
        thick: 0.05, at: [0, -3.48, 3.24], surface: gold, repeat: around(16) }),
      part('lamps', { shape: 'outline', thick: 0.08, at: [0, -3.52, 3.24],
        outline: [[-0.07, 0], [-0.04, -0.06], [0.04, -0.06], [0.07, 0], [0.04, 0.06], [-0.04, 0.06]],
        surface: '#ffe6ad', glow: true, repeat: around(16) }),
      part('cap', { shape: 'cone', size: [1.14, 1.14, 0.55], at: [0, 0, 4.81], surface: gold }),
      disk('staff', 0.065, 5.12, 0.96, gold),
      part('pennant', { shape: 'outline', outline: [[0, 0], [0.95, 0.22], [0, 0.45]],
        at: [0, 0, 5.54], thick: 0.026, surface: paint }),
    ],
  }
}
`

export default text
