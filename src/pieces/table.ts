/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  shape: {
    type: 'string',
    enum: ['oblong', 'round'],
    default: 'oblong',
  },
  width: {
    type: 'number',
    minimum: 0.7,
    maximum: 2.8,
    multipleOf: 0.1,
    default: 1.6,
    description: 'A round one is 1.6 at most',
  },
  depth: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.1,
    multipleOf: 0.05,
    default: 0.85,
    description: 'Of an oblong one',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Splayed, turned or square legs',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  top: {
    type: 'string',
    enum: ['wood', 'marble', 'glass'],
    default: 'wood',
  },
  runner: {
    type: 'boolean',
    default: false,
    description: 'A strip of cloth along the middle',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Of that cloth',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A table to eat at, for two to ten',
  roles: ['table'],
  tags: [],
} as const

export const options = {
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  width: { type: 'number', minimum: 0.7, maximum: 2.8, multipleOf: 0.1, default: 1.6, description: 'A round one is 1.6 at most' },
  depth: { type: 'number', minimum: 0.6, maximum: 1.1, multipleOf: 0.05, default: 0.85, description: 'Of an oblong one' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Splayed, turned or square legs' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  top: { type: 'string', enum: ['wood', 'marble', 'glass'], default: 'wood' },
  runner: { type: 'boolean', default: false, description: 'A strip of cloth along the middle' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of that cloth' },
} as const

const HIGH = 0.75
const LEGS: Record<string, PartFields> = {
  classic: {
    shape: 'turned', size: [0.09, 0.09, HIGH - 0.03],
    profile: [[0.4, 0], [0.7, 0.06], [0.45, 0.14], [0.9, 0.55], [0.5, 0.7], [1, 0.8], [1, 1]],
  },
  rustic: { shape: 'box', size: [0.09, 0.09, HIGH - 0.05] },
}

export default function table(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { era } = set
  const isRound = set.shape === 'round'
  const width = isRound ? Math.min(1.6, set.width) : set.width
  const depth = isRound ? width : set.depth
  const wood = \`wood:\${set.wood}\`
  const top = set.top === 'wood' ? wood : set.top
  const thick = era === 'rustic' ? 0.05 : 0.03
  const [x, y] = isRound ? [width * 0.235, width * 0.235] : [width / 2 - 0.11, depth / 2 - 0.11]
  const leg = (at: number): PartFields => era === 'modern'
    ? { shape: 'tube', path: [[at, y, HIGH - thick], [at ? at + 0.065 : 0, y + 0.055, 0]], thick: 0.068, top: 0.55, foot: true }
    : { ...LEGS[era]!, at: [at, y, 0] }
  return {
    name: 'Table',
    parts: [
      part('leg', { ...leg(x), mirror: 'xy', surface: wood }),
      !isRound && width > 2.2 && part('middle leg', { ...leg(0), mirror: 'y', surface: wood }),
      set.top !== 'glass' && (isRound
        ? part('rim', { shape: 'cylinder', size: [width * 0.76, width * 0.76, 0.07], at: [0, 0, HIGH - thick - 0.07], surface: wood })
        : part('rim', { shape: 'box', size: [2 * x + 0.04, 2 * y + 0.04, 0.065], at: [0, 0, HIGH - thick - 0.065], surface: wood })),
      isRound
        ? part('top', { shape: 'cylinder', size: [width, width, thick], at: [0, 0, HIGH - thick], surface: top, rest: true })
        : part('top', {
            shape: 'box', size: [width, depth, thick], at: [0, 0, HIGH - thick], round: era === 'classic' ? 0.014 : 0.006, surface: top, rest: true,
          }),
      set.runner &&
        part('runner', { shape: 'box', size: [isRound ? Math.sqrt(width ** 2 - 0.32 ** 2) - 0.04 : width * 0.86, 0.32, 0.004], at: [0, 0, HIGH], surface: \`fabric:\${set.soft}\` }),
    ],
  }
}
`

export default text
