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
    minimum: 0.6,
    maximum: 4.1,
    multipleOf: 0.1,
    default: 2.5,
  },
  depth: {
    type: 'number',
    minimum: 0.4,
    maximum: 3,
    multipleOf: 0.1,
    default: 1.6,
    description: 'For a circle, set this equal to the width',
  },
  pattern: {
    type: 'string',
    enum: ['plain', 'border', 'bands', 'medallion'],
    default: 'border',
  },
  fringe: {
    type: 'boolean',
    default: true,
    description: 'At both ends of an oblong one',
  },
  soft: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e6dac4',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of its pattern',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A rug',
  roles: ['rug'],
  tags: ['cloth', 'cosy'],
} as const

export const options = {
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  width: { type: 'number', minimum: 0.6, maximum: 4.1, multipleOf: 0.1, default: 2.5 },
  depth: { type: 'number', minimum: 0.4, maximum: 3, multipleOf: 0.1, default: 1.6, description: 'For a circle, set this equal to the width' },
  pattern: { type: 'string', enum: ['plain', 'border', 'bands', 'medallion'], default: 'border' },
  fringe: { type: 'boolean', default: true, description: 'At both ends of an oblong one' },
  soft: { type: 'string', means: 'color', format: 'color', default: '#e6dac4' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of its pattern' },
} as const

export default function rug(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { depth, pattern } = set
  const isRound = set.shape === 'round'
  const fringe = set.fringe && !isRound
  const width = set.width - (fringe ? 0.1 : 0)
  const [soft, accent] = [\`knit:\${set.soft}\`, \`knit:\${set.accent}\`]
  /** One on the other, each a hair higher, and as much smaller on all sides. */
  const layer = (name: string, i: number, less: number, surface: string) => {
    const size = [width - 2 * less, depth - 2 * less, i ? 0.0015 : 0.008] as const
    return part(name, {
      shape: isRound ? 'cylinder' : 'box', size: [...size], at: [0, 0, i && 0.0065 + i * 0.0015], surface, material: 'cloth',
    })
  }
  const edge = Math.min(width, depth) * 0.07
  const bands = () =>
    [-0.36, -0.29, 0, 0.29, 0.36].map((share, i) =>
      part(\`band \${i + 1}\`, {
        shape: 'box', size: [width * (i === 2 ? 0.14 : 0.03), depth - 0.004, 0.0015], at: [share * width, 0, 0.008], surface: accent, material: 'cloth',
      }))
  // Of a round one they are rings.
  const rings = () => [layer('band 1', 1, edge * 2, accent), layer('band 2', 2, edge * 3, soft), layer('band 3', 3, edge * 5, accent)]
  return {
    name: 'Rug',
    parts: [
      layer('rug', 0, 0, soft),
      pattern === 'border' && [layer('border', 1, edge, accent), layer('middle', 2, edge * 1.7, soft)],
      pattern === 'medallion' && [
        layer('border', 1, edge * 0.4, accent), layer('middle', 2, edge * 0.76, soft),
        [5.4, 3.8, 1.65].map((scale, i) => part('diamond ' + (i + 1), {
          shape: 'box', size: [edge * scale, edge * scale, 0.0015], at: [0, 0, 0.011 + i * 0.0015],
          rotate: 45, surface: i === 1 ? soft : accent, material: 'cloth',
        })),
      ],
      pattern === 'bands' && (isRound ? rings() : bands()),
      fringe &&
        part('fringe', { shape: 'box', size: [0.05, depth - 0.02, 0.004], at: [width / 2 + 0.025, 0, 0], mirror: 'x', surface: soft, material: 'cloth' }),
    ],
  }
}
`

export default text
