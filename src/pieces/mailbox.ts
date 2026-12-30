/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.9,
    maximum: 1.5,
    multipleOf: 0.05,
    default: 1.25,
  },
  width: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.9,
    multipleOf: 0.02,
    default: 0.56,
  },
  paint: {
    type: 'string',
    format: 'color',
    default: '#2d4f86',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  word: {
    type: 'boolean',
    default: true,
    description: 'It says what it is for',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A mailbox for a pavement: a box with a round top on four short legs, one posts at its front',
  roles: ['mailbox'],
  tags: ['city', 'american', 'metal'],
  mass: 45,
} as const

export const options = {
  height: { type: 'number', minimum: 0.9, maximum: 1.5, multipleOf: 0.05, default: 1.25 },
  width: { type: 'number', minimum: 0.4, maximum: 0.9, multipleOf: 0.02, default: 0.56 },
  paint: { type: 'string', format: 'color', default: '#2d4f86' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  word: { type: 'boolean', default: true, description: 'It says what it is for' },
} as const

const LOW = 0.16

export default function mailbox(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, width, metal } = set
  const paint = \`lacquer:\${set.paint}\`
  const half = 0.28
  const round = height - half
  const curve = Array.from({ length: 13 }, (_, i): [number, number] => [half * Math.cos((i * Math.PI) / 12), round + half * Math.sin((i * Math.PI) / 12)])
  return {
    name: 'Mailbox',
    parts: [
      part('box', { shape: 'outline', outline: [[-half, LOW], [half, LOW], ...curve], thick: width, rotate: [0, 0, 90], surface: paint }),
      part('edge', { shape: 'box', size: [width + 0.03, 2 * half + 0.03, 0.05], at: [0, 0, LOW], surface: paint }),
      part('leg', { shape: 'box', size: [0.06, 0.06, LOW + 0.02], at: [width / 2 - 0.06, half - 0.07, 0], surface: metal, mirror: 'xy' }),
      part('flap', { shape: 'box', size: [width - 0.1, 0.03, 0.2], at: [0, -half * 0.93, round + 0.02], rotate: [-22, 0, 0], surface: paint }),
      part('handle', { shape: 'box', size: [width * 0.5, 0.05, 0.025], at: [0, -half - 0.02, round + 0.05], surface: metal }),
      part('note', { shape: 'box', size: [width * 0.42, 0.012, 0.13], at: [0, -half - 0.006, round - 0.4], surface: '#ece7da' }),
      set.word && part('word', { shape: 'text', text: 'MAIL', size: [width * 0.6, 0.012, 0.11], at: [0, -half - 0.006, round - 0.18], surface: '#ece7da' }),
    ],
  }
}
`

export default text
