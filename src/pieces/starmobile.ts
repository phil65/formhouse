/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  stars: {
    type: 'integer',
    minimum: 5,
    maximum: 12,
    default: 8,
  },
  diameter: {
    type: 'number',
    minimum: 0.65,
    maximum: 1.4,
    default: 1,
  },
  drop: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.6,
    default: 1.2,
    axis: 'height',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    means: 'color',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffe2ad',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A star mobile with a moon lamp inside a ring of dangling stars',
  roles: ['pendant'],
  tags: ['fairy-tale', 'playful', 'metal'],
} as const

export const options = {
  stars: { type: 'integer', minimum: 5, maximum: 12, default: 8 },
  diameter: { type: 'number', minimum: 0.65, maximum: 1.4, default: 1 },
  drop: { type: 'number', minimum: 0.8, maximum: 1.6, default: 1.2, axis: 'height' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function starmobile(where: Where, _: Dice, set: OptionsOf<typeof options>) {
  const { stars, diameter, drop } = set
  const metal = 'metal:' + set.metal
  const r = diameter / 2 - 0.01
  const rim = drop * 0.61
  const moon = diameter * 0.28
  const socket = rim - 0.052
  const points = Array.from({ length: 10 }, (_, i): P2 => {
    const angle = i * Math.PI / 5
    const size = i % 2 ? 0.041 : 0.09
    return [size * Math.sin(angle), size * Math.cos(angle)]
  })
  return {
    name: 'Star mobile', lift: Math.max(0, where.high - drop),
    parts: [
      part('rose', { shape: 'cylinder', size: [0.11, 0.11, 0.045], top: 1.3, at: [0, 0, drop - 0.045], surface: metal }),
      part('stem', { shape: 'cylinder', size: [0.015, 0.015, drop - socket - 0.045], at: [0, 0, socket], surface: metal }),
      part('collar', { shape: 'cylinder', size: [0.048, 0.048, 0.037], at: [0, 0, drop - 0.17], surface: metal }),
      part('wire', {
        shape: 'tube', path: [[0.02, 0, drop - 0.15], [r, 0, rim]], thick: 0.007, surface: metal,
        repeat: { count: 3, around: 'z' },
      }),
      part('socket', { shape: 'cylinder', size: [0.086, 0.086, 0.058], top: 0.65, at: [0, 0, socket - 0.011], surface: metal }),
      part('moon', { shape: 'sphere', size: [moon, moon, moon], at: [0, 0, socket - moon], surface: set.light, glow: true }),
      part('ring', { shape: 'ring', size: [diameter, diameter, 0.02], at: [0, 0, rim - 0.01], surface: metal }),
      arcPoints({ radius: r, steps: stars }).map(([x, y], i) => {
        const z = 0.073 + ((i * 3) % 5) * (rim - 0.24) / 5
        return [
          part('thread ' + i, { shape: 'tube', path: [[x, y, rim], [x, y, z + 0.086]], thick: 0.004, surface: metal }),
          part('bead ' + i, { shape: 'sphere', size: [0.023, 0.023, 0.023], at: [x, y, z + 0.077], surface: metal }),
          part('star ' + i, {
            shape: 'outline', outline: points, thick: 0.014, bevel: 0.003, at: [x, y, z],
            rotate: 360 * i / stars + 90, surface: 'metal:' + set.accent,
          }),
        ]
      }),
    ],
  }
}
`

export default text
