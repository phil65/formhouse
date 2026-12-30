/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.9,
    description: 'Width and depth of the tray',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Rain plate, brass rose or wooden duckboard',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Duckboard and rustic posts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Tracks and door handle',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A glass enclosure with a sliding door, rain head and mixer over a drained tray',
  roles: ['shower'],
  tags: ['glass', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 1, multipleOf: 0.1, default: 0.9, description: 'Width and depth of the tray' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Rain plate, brass rose or wooden duckboard' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Duckboard and rustic posts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Tracks and door handle' },
} as const

export default function shower(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, era } = set
  const r = width / 2
  const timber = era === 'rustic'
  const metal = 'metal:' + set.metal
  const pipe = era === 'classic' ? 'brass' : 'chrome'
  const door: Joint = { name: 'door', by: [-r + 0.055, 0, 0] }
  const tap: Joint = { name: 'tap', axis: 'y', at: [0, r - 0.1, 1], turn: 70 }
  const back = r - 0.06
  return {
    as: 'shower',
    parts: [
      part('tray', { shape: 'box', size: [width, width, 0.08], round: 0.015, surface: 'ceramic', rest: true,
        cut: [{ shape: 'box', size: [width - 0.09, width - 0.09, 0.08], round: 0.02, at: [0, 0, 0.04] }] }),
      part('drain', { shape: 'cylinder', size: [0.095, 0.095, 0.005], at: [0, r - 0.16, 0.04], surface: metal }),
      timber && part('slats', { shape: 'box', size: [width - 0.13, (width - 0.12) / 10 - 0.01, 0.04], at: [0, -(width - 0.12) * 0.45, 0.04],
        repeat: { count: 10, step: [0, (width - 0.12) / 10, 0] }, surface: 'wood:' + set.wood, rest: true }),
      part('posts', { shape: 'box', size: [0.032, 0.032, 1.92], at: [r - 0.02, r - 0.02, 0.08], mirror: 'xy', surface: timber ? 'wood:' + set.wood : metal }),
      part('tracks', { shape: 'box', size: [width - 0.018, 0.046, 0.023], at: [0, 0.033 - r, 0.08], repeat: { count: 2, step: [0, 0, 1.897] }, surface: metal }),
      part('sides', { shape: 'box', size: [0.01, width - 0.04, 1.9], at: [r - 0.02, 0, 0.08], mirror: 'x', surface: 'glass' }),
      era === 'classic' && [
        part('rails', { shape: 'box', size: [0.022, width - 0.04, 0.03], at: [r - 0.02, 0, 0.95], mirror: 'x',
          repeat: { count: 2, step: [0, 0, 1.02] }, surface: pipe }),
        part('stile', { shape: 'box', size: [0.017, 0.017, 1.88], at: [0.014, 0.049 - r, 0.1], surface: pipe }),
      ],
      part('tiles', { shape: 'box', size: [width - 0.04, 0.02, 1.92], at: [0, r - 0.02, 0.08], surface: timber ? 'stone' : 'tiles:#b8d2cf' }),
      part('pane', { shape: 'box', size: [r, 0.01, 1.88], at: [0.023 - r / 2, 0.049 - r, 0.1], surface: 'glass' }),
      part('door', { shape: 'box', size: [r - 0.036, 0.01, 1.88], at: [r / 2 - 0.018, 0.025 - r, 0.1], surface: 'glass', joint: door }),
      part('grip', { shape: 'box', size: [0.025, 0.023, 0.26], at: [r - 0.085, 0.012 - r, 0.89], surface: metal, joint: door }),
      part('riser', { shape: 'tube', path: [[0, back, 1], [0, back, 1.955], [0, 0.08, 1.955], [0, 0.08, 1.91]], bend: 0.038, thick: 0.024, surface: pipe }),
      era === 'modern' ? part('plate', { shape: 'box', size: [0.24, 0.22, 0.022], at: [0, 0.08, 1.89], surface: pipe })
        : part('rose', { shape: 'cylinder', size: [0.19, 0.19, 0.065], top: 0.3, at: [0, 0.08, 1.85], surface: pipe }),
      part('mixer', { shape: 'box', size: [0.24, 0.07, 0.068], at: [0, back, 0.965], surface: pipe, round: 0.02 }),
      part('lever', { shape: 'box', size: [0.024, 0.022, 0.12], at: [0, r - 0.103, 0.986], surface: metal, joint: tap }),
    ],
  }
}
`

export default text
