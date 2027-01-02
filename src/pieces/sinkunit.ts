/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 3,
    multipleOf: 0.1,
    default: 1.8,
    description: 'Length of the worktop',
  },
  upper: {
    type: 'boolean',
    default: true,
    description: 'Add a splashback and wall cupboards',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Flush doors, framed panels or boarded fronts',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Worktop, boards and frames',
  },
  fronts: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e4e6df',
    description: 'Sliding panels',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pulls and plinth',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A sink and draining board with sliding cupboards below and optional wall cupboards',
  roles: ['sinkunit', 'counter'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 3, multipleOf: 0.1, default: 1.8, description: 'Length of the worktop' },
  upper: { type: 'boolean', default: true, description: 'Add a splashback and wall cupboards' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Flush doors, framed panels or boarded fronts' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Worktop, boards and frames' },
  fronts: { type: 'string', means: 'color', format: 'color', default: '#e4e6df', description: 'Sliding panels' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls and plinth' },
} as const

export default function sinkunit(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, upper, era } = set
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const rustic = era === 'rustic'
  const steel = rustic ? 'copper' : 'chrome'
  const top = upper ? 0.92 : 0.9
  // The same space beside the bowl as in the catalog kitchen.
  const sink = width * 0.16
  const span = Math.min(0.56, width * 0.4)
  const rise = upper ? 0.27 : 0.032
  const tap: Joint = { name: 'tap', at: [sink, 0.23, top + (upper ? 0.08 : 0.025)], turn: -70 }
  const cabinet = (wall: boolean) => {
    const bottom = wall ? 1.48 : 0.1
    const high = wall ? 0.62 : top - bottom - 0.04
    const depth = wall ? 0.3 : 0.62
    const front = 0.31 - depth
    const bays = Math.max(1, Math.round(width / 1.1))
    const w = width / bays
    return Array.from({ length: bays }, (_, i) => {
      const centre = w * (i + 0.5) - width / 2
      const id = (wall ? 'wall ' : 'base ') + (i + 1)
      const board = (name: string, z: number) => part(id + name, {
        shape: 'box', size: [w - 0.04, depth - 0.1, 0.018], at: [centre, 0.344 - depth / 2, bottom + z], surface: wood, rest: true,
      })
      return [
        part(id + ' back', { shape: 'box', size: [w, 0.014, high], at: [centre, 0.303, bottom], surface: wood }),
        board(' bottom', 0), board(' shelf', high * 0.48),
        [-1, 1].map(s => {
          const name = id + (s < 0 ? ' left' : ' right')
          const joint: Joint = { name, by: [-s * (w / 2 - 0.05), 0, 0] }
          const y = front + (s > 0 ? 0.03 : 0.061)
          const x = centre + s * (w / 4 - 0.014)
          const underSink = !wall && Math.abs(centre + s * w / 2 - sink) <= span / 2 + 0.032
          return [
            part(name + ' side', { shape: 'box', size: [0.02, depth - 0.03, underSink ? high - 0.16 : high],
              at: [centre + s * (w / 2 - 0.01), 0.31 - depth / 2, bottom], surface: wood }),
            part(name, { shape: 'box', size: [w / 2 - 0.016, 0.018, high - 0.004], at: [x, y, bottom + 0.002],
              surface: rustic ? 'planks:' + set.wood : set.fronts, joint }),
            era !== 'modern' && part(name + ' panel', { shape: 'box', size: [w / 2 - 0.1, 0.009, high - 0.105], at: [x, y - 0.013, bottom + 0.05], bevel: 0.004, surface: rustic ? set.fronts : wood, joint }),
            part(name + ' pull', { shape: 'box', size: [0.027, 0.02, 0.13], at: [x + s * (w / 4 - 0.05), y - 0.019, bottom + (wall ? 0.08 : high - 0.21)], surface: metal, joint }),
          ]
        }),
      ]
    })
  }
  return {
    as: 'kitchen',
    parts: [
      part('plinth', { shape: 'box', size: [width - 0.06, 0.53, 0.1], at: [0, 0.03, 0], surface: metal }),
      cabinet(false),
      upper && [
        part('tiles', { shape: 'box', size: [width, 0.014, 0.56], at: [0, 0.303, top], surface: rustic ? 'stone' : 'tiles:#b3cbc6' }),
        cabinet(true),
        part('cupboards', { shape: 'box', size: [width, 0.2, 0.018], at: [0, 0.194, 2.082], surface: wood, rest: true }),
      ],
      part('worktop', { shape: 'box', size: [width, 0.62, 0.04], at: [0, 0, top - 0.04], surface: era === 'classic' ? 'marble' : wood, rest: true,
        cut: [{ shape: 'box', size: [span, 0.38, 0.08], at: [sink, -0.035, top - 0.06] }] }),
      part('sink', { shape: 'box', size: [span + 0.025, 0.405, 0.185], at: [sink, -0.035, top - 0.18], surface: era === 'modern' ? 'metal' : 'ceramic:#c0d0cf',
        cut: [{ shape: 'box', size: [span - 0.018, 0.362, 0.205], at: [sink, -0.035, top - 0.166], round: 0.045 }] }),
      part('drain', { shape: 'cylinder', size: [0.066, 0.066, 0.005], at: [sink, -0.035, top - 0.166], surface: metal }),
      part('ribs', { shape: 'box', size: [0.014, 0.32, 0.006], at: [sink - span / 2 - 0.05, -0.035, top], repeat: { count: 6, step: [-0.047, 0, 0] }, surface: steel }),
      part('spout', { shape: 'tube', path: [[sink, 0.23, top], [sink, 0.23, top + rise], [sink, 0, top + rise], [sink, 0, top + rise - (upper ? 0.1 : 0.04)]], thick: 0.026, bend: !upper ? 0.015 : era === 'modern' ? 0.025 : 0.096, surface: steel }),
      part('lever', { shape: 'box', size: [0.11, 0.018, 0.016], at: [sink + 0.05, 0.23, top + (upper ? 0.08 : 0.025)], joint: tap, surface: metal }),
    ],
  }
}
`

export default text
