/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.2,
    multipleOf: 0.1,
    default: 0.9,
  },
  depth: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.2,
    multipleOf: 0.1,
    default: 0.9,
  },
  right: {
    type: 'boolean',
    default: true,
    description: 'Glass on the right, wall on the left',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Frame and handle',
  },
  bottles: {
    type: 'boolean',
    default: true,
    description: 'Shampoo and soap on a shelf',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A corner shower with glass on two sides, a hinged door and a rain head on the back wall',
  roles: ['shower'],
  tags: ['glass', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 1.2, multipleOf: 0.1, default: 0.9 },
  depth: { type: 'number', minimum: 0.8, maximum: 1.2, multipleOf: 0.1, default: 0.9 },
  right: { type: 'boolean', default: true, description: 'Glass on the right, wall on the left' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Frame and handle' },
  bottles: { type: 'boolean', default: true, description: 'Shampoo and soap on a shelf' },
} as const

export default function cornershower(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth } = set
  const side = set.right ? 1 : -1
  const metal = 'metal:' + set.metal
  const x = width / 2 - 0.024
  const front = 0.034 - depth / 2
  const back = depth / 2 - 0.04
  const span = Math.min(0.65, width * 0.6)
  const hinge = -side * (x - 0.02)
  const edge = hinge + side * span
  const door: Joint = { name: 'door', at: [hinge, front, 0], turn: -90 * side }
  const tap: Joint = { name: 'tap', axis: 'y', at: [0, back - 0.038, 0.97], turn: 70 }
  return {
    as: 'shower',
    parts: [
      part('tray', { shape: 'box', size: [width, depth, 0.06], round: 0.014, surface: 'ceramic', rest: true,
        cut: [{ shape: 'box', size: [width - 0.1, depth - 0.1, 0.04], at: [0, 0, 0.04], round: 0.012 }] }),
      part('drain', { shape: 'cylinder', size: [0.09, 0.09, 0.005], at: [0, 0, 0.04], surface: 'chrome' }),
      part('front posts', { shape: 'box', size: [0.026, 0.026, 1.94], at: [x, front, 0.06], mirror: 'x', surface: metal }),
      part('rear post', { shape: 'box', size: [0.026, 0.026, 1.94], at: [side * x, depth / 2 - 0.014, 0.06], surface: metal }),
      part('rail', { shape: 'box', size: [width - 0.02, 0.026, 0.026], at: [0, front, 1.974], surface: metal }),
      part('return', { shape: 'box', size: [0.026, depth - 0.04, 0.026], at: [side * x, 0.01, 1.974], surface: metal }),
      part('side', { shape: 'box', size: [0.008, depth - 0.05, 1.92], at: [side * x, 0.01, 0.06], surface: 'glass:#a7d2df' }),
      part('pane', { shape: 'box', size: [x - edge * side - 0.005, 0.008, 1.92], at: [(side * x + edge) / 2, front, 0.06], surface: 'glass:#a7d2df' }),
      part('door', { shape: 'box', size: [span - 0.006, 0.008, 1.9], at: [(hinge + edge) / 2, front, 0.068], surface: 'glass:#a7d2df', joint: door }),
      part('stile', { shape: 'box', size: [0.014, 0.014, 1.9], at: [edge - side * 0.008, front, 0.068], surface: metal, joint: door }),
      part('hinges', { shape: 'box', size: [0.06, 0.02, 0.08], at: [hinge + side * 0.018, front, 0.29], repeat: { count: 2, step: [0, 0, 1.35] }, surface: metal, joint: door }),
      part('handle', { shape: 'box', size: [0.019, 0.032, 0.25], at: [edge - side * 0.065, front - 0.015, 0.9], round: 0.007, surface: metal, joint: door }),
      part('mounting rail', { shape: 'box', size: [width - 0.03, 0.022, 0.034], at: [0, depth / 2 - 0.013, 0.948], surface: metal }),
      part('riser', { shape: 'tube', path: [[0, back, 0.97], [0, back, 1.94], [0, back - 0.25, 1.94], [0, back - 0.25, 1.915]], thick: 0.022, bend: 0.02, surface: 'chrome' }),
      part('rose', { shape: 'cylinder', size: [0.2, 0.2, 0.034], top: 0.35, at: [0, back - 0.25, 1.89], surface: 'chrome' }),
      part('mixer', { shape: 'box', size: [0.22, 0.08, 0.05], at: [0, back, 0.945], round: 0.014, surface: 'chrome' }),
      part('lever', { shape: 'box', size: [0.024, 0.022, 0.1], at: [0, back - 0.045, 0.956], surface: metal, joint: tap }),
      part('hose', { shape: 'tube', path: [[0.065, back, 0.95], [0.1, back - 0.09, 0.58], [0.2, back - 0.09, 0.6], [0.16, back, 1.16], [0, back, 1.44]], bend: 0.05, thick: 0.012, surface: 'chrome' }),
      set.bottles && group('soap', { at: [-side * 0.27, back, 0.96], parts: [
        part('shelf', { shape: 'box', size: [0.18, 0.08, 0.012], surface: 'chrome', rest: true }),
        part('shampoo', { shape: 'box', size: [0.05, 0.04, 0.16], round: 0.01, at: [-0.03, 0, 0.012], surface: '#5f9ea0' }),
        part('soap', { shape: 'box', size: [0.045, 0.04, 0.13], round: 0.01, at: [0.03, 0, 0.012], surface: '#d98a4b' }),
      ] }),
    ],
  }
}
`

export default text
