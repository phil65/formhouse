/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  junior: {
    type: 'boolean',
    default: false,
    description: 'Lower writing surface and seat for children',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Of the writing surface',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of both frames',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Seat and back',
  },
  book: {
    type: 'boolean',
    default: true,
    description: 'A book open on the desk',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A school desk and matching chair on steel runners, with an exercise book and pencil',
  roles: ['desk', 'chair'],
  tags: ['metal', 'wood'],
} as const

export const options = {
  junior: { type: 'boolean', default: false, description: 'Lower writing surface and seat for children' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Of the writing surface' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of both frames' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Seat and back' },
  book: { type: 'boolean', default: true, description: 'A book open on the desk' },
} as const

export default function schooldesk(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const seat = set.junior ? 0.37 : 0.45
  const top = set.junior ? 0.62 : 0.74
  const surface = 'metal:' + set.metal
  const wood = 'wood:' + set.wood
  const x = dice.between('book', -0.07, 0.04)
  return {
    name: 'School desk',
    parts: [
      part('runner', { shape: 'box', size: [0.035, 0.43, 0.03], at: [0.3, 0.195, 0], mirror: 'x', surface }),
      part('post', { shape: 'box', size: [0.035, 0.045, top - 0.04], at: [0.3, 0.26, 0.015], mirror: 'x', surface }),
      part('rail', { shape: 'box', size: [0.6, 0.03, 0.05], at: [0, 0.26, top - 0.075], surface }),
      part('top', { shape: 'box', size: [0.72, 0.5, 0.025], at: [0, 0.2, top - 0.025], surface: wood, rest: true }),
      part('feet', { shape: 'box', size: [0.028, 0.36, 0.025], at: [0.16, -0.25, 0], mirror: 'x', surface }),
      part('legs', { shape: 'box', size: [0.028, 0.028, seat - 0.04], at: [0.16, -0.14, 0.02], mirror: 'x', surface }),
      part('uprights', { shape: 'box', size: [0.028, 0.028, seat + 0.3], at: [0.16, -0.416, 0.02], mirror: 'x', surface }),
      part('seat', { shape: 'box', size: [0.4, 0.36, 0.03], at: [0, -0.23, seat - 0.03], surface: set.accent, material: 'plywood', rest: true }),
      part('back', { shape: 'box', size: [0.4, 0.025, 0.17], at: [0, -0.4, seat + 0.18], surface: set.accent, material: 'plywood' }),
      set.book && [
        part('paper', { shape: 'box', size: [0.3, 0.2, 0.012], at: [x, 0.11, top], surface: '#fffbed', material: 'paper' }),
        part('crease', { shape: 'box', size: [0.006, 0.2, 0.002], at: [x, 0.11, top + 0.012], surface: '#c4bca7' }),
        part('pencil', { shape: 'box', size: [0.012, 0.16, 0.01], at: [0.24, 0.13, top], rotate: -13, surface: '#ce6225' }),
      ],
    ],
  }
}
`

export default text
