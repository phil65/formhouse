/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 2,
    multipleOf: 0.1,
    default: 1.4,
  },
  depth: {
    type: 'number',
    minimum: 0.5,
    maximum: 0.9,
    multipleOf: 0.05,
    default: 0.65,
  },
  drawers: {
    type: 'integer',
    minimum: 0,
    maximum: 4,
    default: 3,
    description: 'Below the right end; none: only legs',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square legs',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of the knobs',
  },
  laid: {
    type: 'boolean',
    default: true,
    description: 'Books and a pot of pencils on it',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A desk to sit at from the front, with a chest of drawers under one end',
  roles: ['desk'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 2, multipleOf: 0.1, default: 1.4 },
  depth: { type: 'number', minimum: 0.5, maximum: 0.9, multipleOf: 0.05, default: 0.65 },
  drawers: { type: 'integer', minimum: 0, maximum: 4, default: 3, description: 'Below the right end; none: only legs' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square legs' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the knobs' },
  laid: { type: 'boolean', default: true, description: 'Books and a pot of pencils on it' },
} as const

const HIGH = 0.74
const LEGS: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.026, 0.026, HIGH - 0.03], top: 1.6 },
  classic: {
    shape: 'turned', size: [0.06, 0.06, HIGH - 0.03], profile: [[0.45, 0], [0.8, 0.08], [0.5, 0.16], [0.9, 0.62], [0.55, 0.7], [1, 0.76], [1, 1]],
  },
  rustic: { shape: 'box', size: [0.065, 0.065, HIGH - 0.03], round: 0.008 },
}

export default function desk(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, drawers, era } = set
  const wood = \`wood:\${set.wood}\`
  const [x, y] = [width / 2 - 0.06, depth / 2 - 0.06]
  const chest = 0.4
  const middle = width / 2 - chest / 2 - 0.02
  const high = (HIGH - 0.17) / Math.max(1, drawers)
  const pencils = () => [
    part('pot', { shape: 'cylinder', size: [0.075, 0.075, 0.1], at: [width * 0.36, y - 0.06, HIGH], top: 1.08, surface: \`metal:\${set.metal}\` }),
    ['#cf8a3c', '#33424f', '#8c4a3c', '#7f8c77'].map((color, i) =>
      part(\`pencil \${i + 1}\`, {
        shape: 'cylinder', size: [0.008, 0.008, 0.16], at: [width * 0.36 + (i % 2 ? 0.012 : -0.012), y - 0.06 + (i > 1 ? 0.012 : -0.012), HIGH + 0.01],
        rotate: [dice.between(\`lean \${i}\`, -9, 9), i % 2 ? 9 : -9, 0], surface: color,
      })),
  ]
  return {
    name: 'Desk',
    parts: [
      part('left leg', { ...LEGS[era]!, at: [-x, y, 0], mirror: 'y', surface: wood }),
      part('top', { shape: 'box', size: [width, depth, 0.03], at: [0, 0, HIGH - 0.03], round: 0.008, surface: wood, rest: true }),
      part('back', { shape: 'box', size: [width - 0.1, 0.018, 0.28], at: [0, y, HIGH - 0.3], surface: wood }),
      drawers === 0
        ? part('right leg', { ...LEGS[era]!, at: [x, y, 0], mirror: 'y', surface: wood })
        : [
            part('chest', { shape: 'box', size: [chest, depth - 0.06, HIGH - 0.1], at: [middle, 0.01, 0.07], round: 0.004, surface: wood }),
            part('plinth', { shape: 'box', size: [chest - 0.04, depth - 0.12, 0.08], at: [middle, 0.02, 0], surface: wood }),
          ],
      Array.from({ length: drawers }, (_, i) => [
        part(\`drawer \${i + 1}\`, {
          shape: 'box', size: [chest - 0.03, 0.022, high - 0.01], at: [middle, -depth / 2 + 0.034, 0.1 + i * high], round: 0.005, surface: wood,
        }),
        part(\`knob \${i + 1}\`, {
          shape: 'sphere', size: [0.028, 0.028, 0.028], at: [middle, -depth / 2 + 0.012, 0.1 + (i + 0.5) * high - 0.018], surface: \`metal:\${set.metal}\`,
        }),
      ]),
      set.laid && [pencils(), put('books', { from: 'books', at: [-width * 0.34, y - 0.12, HIGH], turn: dice.between('books', -15, 15) })],
    ],
  }
}
`

export default text
