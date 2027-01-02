/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.26,
    maximum: 1.2,
    default: 0.46,
  },
  reach: {
    type: 'number',
    minimum: 0.12,
    maximum: 0.32,
    default: 0.18,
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
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A picture light on twin bent arms with a rolled metal hood open below',
  roles: ['lamp'],
  tags: ['metal', 'elegant'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.26, maximum: 1.2, default: 0.46 },
  reach: { type: 'number', minimum: 0.12, maximum: 0.32, default: 0.18 },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function picturelight(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, reach } = set
  const metal = 'metal:' + set.metal
  const wall = (reach + 0.032) / 2
  const y = wall - reach
  const x = width * 0.24
  const arc = (radius: number) => arcPoints({ radius, from: -5, to: 205, steps: 24 })
  return {
    name: 'Picture light', lift: 2.12,
    parts: [
      part('plate', { shape: 'box', size: [2 * x + 0.06, 0.018, 0.055], round: 0.006, at: [0, wall - 0.009, 0], surface: metal }),
      part('arm', {
        shape: 'tube', thick: 0.011, bend: 0.024, mirror: 'x', surface: metal,
        path: [[x, wall - 0.018, 0.028], [x, wall - 0.046, 0.028], [x, y + 0.05, 0.084], [x, y + 0.03, 0.084]],
      }),
      part('collar', {
        shape: 'cylinder', size: [0.021, 0.021, 0.017], rotate: [90, 0, 0], at: [x, y + 0.046, 0.084],
        mirror: 'x', surface: metal,
      }),
      part('hood', {
        shape: 'outline', outline: [...arc(0.032), ...arc(0.029).toReversed()], thick: width - 0.02,
        at: [0, y, 0.084], rotate: 90, surface: metal,
      }),
      part('end', {
        shape: 'cylinder', size: [0.067, 0.067, 0.01], rotate: [0, 90, 0], at: [width / 2 - 0.01, y, 0.084],
        mirror: 'x', surface: metal,
      }),
      part('lamp', {
        shape: 'cylinder', size: [0.035, 0.035, width - 0.02], rotate: [0, 90, 0], at: [0.01 - width / 2, y, 0.078],
        surface: set.light, glow: true,
      }),
    ],
  }
}
`

export default text
