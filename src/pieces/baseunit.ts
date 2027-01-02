/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 2.4,
    multipleOf: 0.1,
    default: 1.6,
  },
  depth: {
    type: 'number',
    minimum: 0.6,
    maximum: 0.9,
    multipleOf: 0.05,
    default: 0.8,
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Worktop and drawer boxes',
  },
  fronts: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#f1ede4',
    description: 'Paint on the doors and case',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pulls on the doors and drawers',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Kitchen base cupboards with a drawer over each door, a wooden worktop and a finished back',
  roles: ['counter'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 2.4, multipleOf: 0.1, default: 1.6 },
  depth: { type: 'number', minimum: 0.6, maximum: 0.9, multipleOf: 0.05, default: 0.8 },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Worktop and drawer boxes' },
  fronts: { type: 'string', means: 'color', format: 'color', default: '#f1ede4', description: 'Paint on the doors and case' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls on the doors and drawers' },
} as const

export default function baseunit(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth } = set
  const wood = 'wood:' + set.wood
  const paint = 'lacquer:' + set.fronts
  const metal = 'metal:' + set.metal
  const count = Math.round((width - 0.08) / 0.58)
  const span = (width - 0.08) / count
  const front = 0.05 - depth / 2
  const deep = depth - 0.15
  const bay = (i: number) => {
    const side = i % 2 ? -1 : 1
    const hinge = -side * (span / 2 - 0.004)
    const door: Joint = { name: 'door', at: [hinge, front - 0.012, 0], turn: -side * (i === 0 || (side < 0 && i === count - 1) ? 100 : 84) }
    const drawer: Joint = { name: 'drawer', by: [0, -deep * 0.8, 0] }
    const grip = side * (span / 2 - 0.05)
    return group('bay ' + (i + 1), { at: [(i + 0.5 - count / 2) * span, 0, 0], parts: [
      part('panel', { shape: 'box', size: [span - 0.06, 0.014, 0.64], at: [0, -front, 0.17], round: 0.005, surface: paint }),
      part('door', { shape: 'box', size: [span - 0.008, 0.02, 0.6], at: [0, front, 0.108], round: 0.005, surface: paint, joint: door }),
      part('handle', { shape: 'tube', path: [[grip, front, 0.51], [grip, front - 0.034, 0.51], [grip, front - 0.034, 0.66], [grip, front, 0.66]],
        thick: 0.014, bend: 0.009, surface: metal, joint: door }),
      part('drawer', { shape: 'box', size: [span - 0.008, 0.02, 0.154], at: [0, front, 0.716], round: 0.005, surface: paint, joint: drawer }),
      part('pull', { shape: 'tube', path: [[-span * 0.2, front, 0.8], [-span * 0.2, front - 0.034, 0.8], [span * 0.2, front - 0.034, 0.8], [span * 0.2, front, 0.8]],
        thick: 0.014, bend: 0.009, surface: metal, joint: drawer }),
      part('tray', { shape: 'box', size: [span - 0.05, deep, 0.13], at: [0, front + 0.01 + deep / 2, 0.733], surface: wood, joint: drawer,
        cut: [{ shape: 'box', size: [span - 0.08, deep, 0.13], at: [0, front - 0.005 + deep / 2, 0.748] }] }),
    ] })
  }
  return {
    as: 'counter',
    parts: [
      part('plinth', { shape: 'box', size: [width - 0.14, depth - 0.16, 0.1], surface: '#242322' }),
      part('worktop', { shape: 'box', size: [width, depth, 0.042], at: [0, 0, 0.878], round: 0.01, surface: wood, rest: true }),
      part('back', { shape: 'box', size: [width - 0.06, 0.018, 0.778], at: [0, -front - 0.009, 0.1], surface: paint }),
      part('sides', { shape: 'box', size: [0.02, depth - 0.13, 0.778], at: [(width - 0.08) / 2, -0.003, 0.1],
        repeat: { count: count + 1, step: [-span, 0, 0] }, surface: paint }),
      part('shelves', { shape: 'box', size: [width - 0.08, depth - 0.14, 0.02], at: [0, 0, 0.1],
        repeat: { count: 3, step: [0, 0, 0.3] }, surface: paint, rest: true }),
      Array.from({ length: count }, (_, i) => bay(i)),
    ],
  }
}
`

export default text
