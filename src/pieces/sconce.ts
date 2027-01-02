/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  shade: {
    type: 'string',
    enum: ['globe', 'candle', 'fan', 'star'],
    default: 'globe',
  },
  reach: {
    type: 'number',
    minimum: 0.13,
    maximum: 0.28,
    default: 0.16,
    description: 'From wall to socket',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    means: 'color',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Socket trim and star reflector',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wall lamp with a curved arm and a globe, candle, stepped fan or star',
  roles: ['lamp'],
  tags: ['art-deco', 'metal', 'glass'],
} as const

export const options = {
  shade: { type: 'string', enum: ['globe', 'candle', 'fan', 'star'], default: 'globe' },
  reach: { type: 'number', minimum: 0.13, maximum: 0.28, default: 0.16, description: 'From wall to socket' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Socket trim and star reflector' },
} as const

export default function sconce(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { shade, reach, light } = set
  const metal = 'metal:' + set.metal
  const wall = (reach + (shade === 'globe' || shade === 'star' ? 0.08 : 0.048)) / 2
  const y = wall - reach
  const fan: P2[] = [[0.033, 0], [0.174, 0.165], [0.12, 0.165], [0.12, 0.195], [0.067, 0.195], [0.067, 0.22]]
  return {
    name: 'Wall lamp', lift: 1.65,
    parts: [
      part('plate', { shape: 'box', size: [0.086, 0.02, 0.2], round: 0.009, at: [0, wall - 0.01, 0], surface: metal }),
      part('screw', {
        shape: 'sphere', size: [0.012, 0.008, 0.012], at: [0, wall - 0.02, 0.017],
        repeat: { count: 2, step: [0, 0, 0.155] }, surface: metal,
      }),
      part('arm', {
        shape: 'tube', path: [[0, wall - 0.019, 0.094], [0, y + 0.054, 0.047], [0, y + 0.013, 0.053], [0, y, 0.102]],
        thick: 0.017, surface: metal,
      }),
      part('cup', {
        shape: 'turned', size: [0.092, 0.092, 0.052], at: [0, y, 0.1], surface: metal,
        profile: [[0.26, 0], [0.3, 0.14], [0.85, 0.38], [1, 0.48], [1, 0.59], [0.72, 0.61], [0.78, 1]],
      }),
      part('trim', { shape: 'ring', size: [0.077, 0.077, 0.006], at: [0, y, 0.141], surface: 'metal:' + set.accent }),
      shade === 'globe' && part('globe', { shape: 'sphere', size: [0.16, 0.16, 0.16], at: [0, y, 0.144], surface: light, glow: true }),
      shade === 'candle' && [
        part('sleeve', { shape: 'cylinder', size: [0.045, 0.045, 0.136], at: [0, y, 0.152], surface: '#fff3da' }),
        part('flame', {
          shape: 'turned', size: [0.045, 0.045, 0.084], at: [0, y, 0.288], surface: light, glow: true,
          profile: [[0.45, 0], [0.9, 0.14], [1, 0.35], [0.76, 0.61], [0, 1]],
        }),
      ],
      shade === 'fan' && [
        part('fan', {
          shape: 'outline', outline: [...fan, ...fan.toReversed().map(([x, z]): P2 => [-x, z])],
          at: [0, y, 0.152], thick: 0.024, bevel: 0.004, surface: light, glow: true,
        }),
        [0.064, 0.116].map((x, i) => part('rib ' + i, {
          shape: 'tube', path: [[x * 0.15, y - 0.012, 0.151], [x, y - 0.012, 0.344 - i * 0.03]],
          thick: 0.006, surface: metal, mirror: 'x',
        })),
      ],
      shade === 'star' && [
        part('stem', { shape: 'cylinder', size: [0.015, 0.015, 0.194], at: [0, y + 0.018, 0.152], surface: metal }),
        part('star', {
          shape: 'outline', thick: 0.026, bevel: 0.005, at: [0, y, 0.335], surface: 'metal:' + set.accent,
          outline: Array.from({ length: 10 }, (_, i): P2 => {
            const r = i % 2 ? 0.083 : 0.2
            return [r * Math.sin(i * Math.PI / 5), r * Math.cos(i * Math.PI / 5)]
          }),
        }),
        part('pearl', { shape: 'sphere', size: [0.115, 0.076, 0.115], at: [0, y - 0.044, 0.278], surface: light, glow: true }),
      ],
    ],
  }
}
`

export default text
