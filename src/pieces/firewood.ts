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
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Stakes, bearers and cover',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A winter supply of split firewood between two stakes under a plank cap',
  roles: ['storage', 'hearth'],
  tags: ['village', 'wood', 'rustic'],
} as const

export const options = {
  columns: { type: 'integer', minimum: 6, maximum: 14, default: 10, description: 'Billets along the bottom row' },
  rows: { type: 'integer', minimum: 3, maximum: 7, default: 5, description: 'Rows of split wood' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Stakes, bearers and cover' },
} as const

export default function firewood(_: Where, dice: Dice, { columns, rows, wood }: OptionsOf<typeof options>) {
  const frame = 'wood:' + wood
  const wide = columns * 0.19
  const high = 0.14 + rows * 0.16
  const parts = [
    part('cover', { shape: 'box', at: [0, 0, high], size: [wide + 0.31, 0.68, 0.06], surface: frame, rest: true }),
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
      parts.push(part('log ' + key, { shape: 'outline', at: [x, y, z], outline, thick: 0.52, surface: 'wood:#67412a' }),
        part('end ' + key, { shape: 'outline', at: [x, y - 0.26, z + 0.009],
          outline: outline.map(([u, v]) => [u * 0.89, v * 0.89]), thick: 0.012, surface: end }))
    }
  }
  return { name: 'Firewood', parts }
}
`

export default text
