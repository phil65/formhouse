/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  columns: {
    type: 'integer',
    minimum: 6,
    maximum: 14,
    default: 10,
    description: 'Billets along the bottom row',
  },
  rows: {
    type: 'integer',
    minimum: 3,
    maximum: 7,
    default: 5,
    description: 'Rows of split wood',
  },
  cover: {
    type: 'string',
    enum: ['none', 'cap', 'roof'],
    default: 'cap',
  },
  snow: {
    type: 'boolean',
    default: false,
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Stakes, bearers and cover',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A winter supply of split firewood between two stakes with an optional cap or roof',
  roles: ['storage', 'hearth'],
  tags: ['village', 'wood', 'rustic'],
} as const

export const options = {
  columns: { type: 'integer', minimum: 6, maximum: 14, default: 10, description: 'Billets along the bottom row' },
  rows: { type: 'integer', minimum: 3, maximum: 7, default: 5, description: 'Rows of split wood' },
  cover: { type: 'string', enum: ['none', 'cap', 'roof'], default: 'cap' },
  snow: { type: 'boolean', default: false },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Stakes, bearers and cover' },
} as const

export default function firewood(_: Where, dice: Dice, { columns, rows, wood, cover, snow }: OptionsOf<typeof options>) {
  const frame = 'wood:' + wood
  const wide = columns * 0.19
  const high = 0.14 + rows * 0.16
  const roof = cover === 'roof'
  const span = wide + (roof ? 0.42 : 0.31)
  const depth = roof ? 0.84 : 0.68
  const white = '#f7fafd'
  const parts = [
    cover !== 'none' && part('cover', { shape: 'box', at: [0, 0, high + (roof ? 0.12 : 0)], size: [span, depth, 0.06],
      surface: frame, ...(roof ? { rotate: [-12, 0, 0] as [number, number, number], round: 0.008 } : { rest: true }) }),
    snow && cover !== 'none' && part('snow', { shape: 'box', size: [span - 0.02, depth - 0.02, 0.09],
      at: [0, 0, high + (roof ? 0.181 : 0.06)], rotate: [roof ? -12 : 0, 0, 0], round: 0.043, surface: white }),
    roof && part('cheeks', { shape: 'outline', outline: [[-0.31, 0], [0.31, 0], [0.31, 0.054], [-0.31, 0.186]],
      thick: 0.08, at: [wide / 2 + 0.04, 0, high], rotate: 90, surface: frame, mirror: 'x' }),
    snow && cover === 'none' && part('stake snow', { shape: 'box', size: [0.08, 0.28, 0.05],
      at: [wide / 2 + 0.04, 0, high], round: 0.02, surface: white, mirror: 'x' }),
    [-1, 1].map(s => [
      part('stake ' + s, { shape: 'box', at: [s * (wide / 2 + 0.04), 0, 0], size: [0.08, 0.28, high], surface: frame }),
      part('bearer ' + s, { shape: 'box', at: [0, s * 0.16, 0], size: [wide, 0.09, 0.09], surface: frame }),
    ]),
  ]
  // Shorter rows nest in the hollows of the longer ones.
  for (let j = 0; j < rows; j++) {
    const n = columns - j % 2
    for (let i = 0; i < n; i++) {
      const key = j + '-' + i
      const x = (i - (n - 1) / 2) * 0.19
      const z = 0.09 + j * 0.16
      const y = dice.between('cut' + key, -0.035, 0.035)
      const cut = dice.between('split' + key, -0.024, 0.024)
      const outline: [number, number][] = [[cut, 0], [0.095, 0.05], [0.095, 0.159], [-cut, 0.216], [-0.095, 0.159], [-0.095, 0.05]]
      const end = dice.pick('grain' + key, ['#dfa963', '#b8804b', '#efc687', '#cf975e'])
      if (snow && cover === 'none' && j === rows - 1)
        parts.push(part('snow ' + i, { shape: 'cushion', at: [x, y, z + 0.166], size: [0.195, 0.52, 0.11], surface: white }))
      parts.push(part('log ' + key, { shape: 'outline', at: [x, y, z], outline, thick: 0.52, surface: 'wood:#67412a' }),
        part('end ' + key, { shape: 'outline', at: [x, y - 0.26, z + 0.009],
          outline: outline.map(([u, v]) => [u * 0.89, v * 0.89]), thick: 0.012, surface: end }))
    }
  }
  return { name: 'Firewood', parts }
}
`

export default text
