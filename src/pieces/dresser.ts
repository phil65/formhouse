/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.5,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.1,
  },
  height: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.3,
    multipleOf: 0.05,
    default: 0.85,
  },
  rows: {
    type: 'integer',
    minimum: 2,
    maximum: 5,
    default: 3,
  },
  columns: {
    type: 'integer',
    minimum: 1,
    maximum: 3,
    default: 2,
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square feet',
  },
  handles: {
    type: 'string',
    enum: ['knobs', 'bars', 'none'],
    default: 'knobs',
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
    description: 'Of the handles',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

// A chest of drawers

export const options = {
  width: { type: 'number', minimum: 0.5, maximum: 1.8, multipleOf: 0.1, default: 1.1 },
  height: { type: 'number', minimum: 0.6, maximum: 1.3, multipleOf: 0.05, default: 0.85 },
  rows: { type: 'integer', minimum: 2, maximum: 5, default: 3 },
  columns: { type: 'integer', minimum: 1, maximum: 3, default: 2 },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square feet' },
  handles: { type: 'string', enum: ['knobs', 'bars', 'none'], default: 'knobs' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the handles' },
} as const

const FOOT = 0.13
const DEEP = 0.45
const FEET: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.028, 0.028, FOOT], top: 1.5 },
  classic: { shape: 'turned', size: [0.07, 0.07, FOOT], profile: [[0.5, 0], [1, 0.4], [0.6, 0.65], [1, 0.9], [1, 1]] },
  rustic: { shape: 'box', size: [0.07, 0.07, FOOT], round: 0.008 },
}

export default function dresser(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, rows, columns, era, handles } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const wide = (width - 0.04) / columns
  const room = height - FOOT - 0.06
  // The lower ones are the higher ones.
  const share = (row: number) => 1 + row * 0.12
  const all = Array.from({ length: rows }, (_, row) => share(row)).reduce((sum, one) => sum + one, 0)
  let z = height - 0.04
  const drawers = Array.from({ length: rows }, (_, row) => {
    const high = (room * share(row)) / all
    z -= high
    return Array.from({ length: columns }, (_, column) => {
      const [x, id] = [-width / 2 + 0.02 + (column + 0.5) * wide, \`\${row + 1}.\${column + 1}\`]
      const isWide = wide > 0.55
      return [
        part(\`drawer \${id}\`, {
          shape: 'box', size: [wide - 0.012, 0.024, high - 0.012], at: [x, -DEEP / 2 - 0.004, z + 0.006], round: 0.005, surface: wood,
        }),
        handles === 'knobs' &&
          (isWide ? [-1, 1] : [0]).map((side) =>
            part(\`knob \${id} \${side + 2}\`, {
              shape: 'sphere', size: [0.032, 0.032, 0.032], at: [x + side * wide * 0.27, -DEEP / 2 - 0.028, z + high / 2 - 0.016], surface: metal,
            })),
        handles === 'bars' &&
          part(\`bar \${id}\`, {
            shape: 'box', size: [Math.min(0.3, wide * 0.5), 0.022, 0.012], at: [x, -DEEP / 2 - 0.025, z + high * 0.68], round: 0.004, surface: metal,
          }),
      ]
    })
  })
  return {
    name: 'Chest of drawers',
    parts: [
      part('foot', { ...FEET[era]!, at: [width / 2 - 0.055, DEEP / 2 - 0.055, 0], mirror: 'xy', surface: wood }),
      part('body', { shape: 'box', size: [width, DEEP, height - FOOT - 0.025], at: [0, 0, FOOT], round: 0.004, surface: wood }),
      part('top', {
        shape: 'box', size: [width + (era === 'modern' ? 0.004 : 0.05), DEEP + (era === 'modern' ? 0.02 : 0.05), 0.028], at: [0, 0, height - 0.028],
        round: 0.008, surface: wood,
      }),
      drawers,
    ],
  }
}
`

export default text
