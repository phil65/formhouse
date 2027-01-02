/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  lantern: {
    type: 'number',
    minimum: 0.16,
    maximum: 0.32,
    default: 0.22,
    description: 'Width across the glass at the eaves',
  },
  bars: {
    type: 'boolean',
    default: true,
    description: 'Divide each pane down the middle',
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
  about: 'A porch lantern with a swept wall bracket, tapered glass and a hipped cap',
  roles: ['lamp'],
  tags: ['victorian', 'garden', 'metal', 'glass'],
} as const

export const options = {
  lantern: { type: 'number', minimum: 0.16, maximum: 0.32, default: 0.22, description: 'Width across the glass at the eaves' },
  bars: { type: 'boolean', default: true, description: 'Divide each pane down the middle' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  light: { type: 'string', format: 'color', default: '#ffe2ad' },
} as const

export default function walllantern(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.lantern
  const metal = 'metal:' + set.metal
  const wall = w * 0.88
  const y = -w * 0.24
  const eaves = 1.26 * w
  const apex = eaves + 0.55 * w
  const repeat = { count: 4, around: 'z', center: [0, y, 0] as [number, number, number] } as const
  return {
    name: 'Wall lantern', lift: 1.75,
    parts: [
      part('plate', { shape: 'box', size: [0.11, 0.026, 1.4 * w], at: [0, wall - 0.013, 0.44 * w], round: 0.009, surface: metal }),
      part('bracket', {
        shape: 'tube', thick: 0.022, surface: metal,
        path: [[0, wall - 0.022, 1.32 * w], [0, w * 0.44, 1.95 * w], [0, 0, 2.12 * w], [0, y, 2.04 * w], [0, y, apex]],
      }),
      part('knop', { shape: 'sphere', size: [0.046, 0.046, 0.046], at: [0, y, apex - 0.014], surface: metal }),
      part('cap', { shape: 'box', size: [1.19 * w, 1.19 * w, 0.55 * w - 0.016], top: 0.14, at: [0, y, eaves + 0.016], surface: metal }),
      part('eaves', { shape: 'box', size: [1.28 * w, 1.28 * w, 0.016], round: 0.003, at: [0, y, eaves], surface: metal }),
      part('glass', {
        shape: 'box', size: [0.7 * w, 0.7 * w, eaves - 0.034], top: 1 / 0.7, at: [0, y, 0.034], glow: true, surface: set.light,
      }),
      part('corner', {
        shape: 'tube', path: [[0.35 * w, y + 0.35 * w, 0.03], [w / 2, y + w / 2, eaves + 0.003]],
        thick: 0.018, repeat, surface: metal,
      }),
      set.bars && part('bar', {
        shape: 'tube', path: [[0, y + 0.35 * w, 0.032], [0, y + w / 2, eaves + 0.002]], thick: 0.009, repeat, surface: metal,
      }),
      part('sill', { shape: 'box', size: [w * 0.85, w * 0.85, 0.02], round: 0.003, at: [0, y, 0.014], surface: metal }),
      part('base', { shape: 'box', size: [w * 0.64, w * 0.64, 0.014], top: 1.2, at: [0, y, 0], surface: metal }),
    ],
  }
}
`

export default text
