/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  count: {
    type: 'integer',
    minimum: 1,
    maximum: 24,
    default: 6,
  },
  capSize: {
    type: 'number',
    minimum: 0.08,
    maximum: 0.6,
    multipleOf: 0.01,
    default: 0.23,
  },
  spacing: {
    type: 'number',
    minimum: 0.9,
    maximum: 4,
    multipleOf: 0.1,
    default: 1.1,
    description: 'In cap diameters',
  },
  cap: {
    type: 'string',
    format: 'color',
    means: 'color',
    default: '#c5432d',
  },
  spots: {
    type: 'boolean',
    default: true,
  },
  glowing: {
    type: 'boolean',
    default: false,
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A colony of mushrooms with leaning stems, pale gills and optional spots and glowing caps',
  roles: ['plant'],
  tags: ['garden', 'fairy-tale'],
} as const

export const options = {
  count: { type: 'integer', minimum: 1, maximum: 24, default: 6 },
  capSize: { type: 'number', minimum: 0.08, maximum: 0.6, multipleOf: 0.01, default: 0.23 },
  spacing: { type: 'number', minimum: 0.9, maximum: 4, multipleOf: 0.1, default: 1.1, description: 'In cap diameters' },
  cap: { type: 'string', format: 'color', means: 'color', default: '#c5432d' },
  spots: { type: 'boolean', default: true },
  glowing: { type: 'boolean', default: false },
} as const

export default function mushrooms(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { count, capSize, spacing, cap, spots, glowing } = set
  const phase = dice.between('turn', 0, 6.28)
  const ivory = '#fff2d6'
  const round = arcPoints({ center: [0.5, 0.5], radius: 0.5, steps: 10 })
  const colony = Array.from({ length: count }, (_, i) => {
    const angle = phase + i * 2.4
    const radius = capSize * spacing * Math.sqrt(i ? i + 1.4 : 0) * 0.64
    const d = capSize * (i ? dice.between('size' + i, 0.46, 1) : 1)
    const h = d * dice.between('height' + i, 0.52, 0.91)
    const lean = d * dice.between('lean' + i, -0.12, 0.12)
    return group('mushroom ' + i, { at: [radius * Math.cos(angle), radius * Math.sin(angle), 0],
      rotate: dice.between('angle' + i, 0, 360), parts: [
        part('stem', { shape: 'tube', profile: round, sharp: true, surface: '#e2c99f',
          path: [[0, 0, 0], [0, 0, h * 0.19], [lean * 0.42, 0, h * 0.43], [lean, 0, h * 0.8], [lean, 0, h]],
          widths: [0.28, 0.3, 0.22, 0.15, 0.19].map(w => w * d) }),
        group('hat', { at: [lean, 0, h], rotate: [0, lean * 89 / d, 0], parts: [
          part('gills', { shape: 'turned', profile: [[0.14, 0], [0.75, 0.62], [1, 1]],
            size: [d * 0.93, d * 0.93, d * 0.11], at: [0, 0, -d * 0.09], surface: ivory }),
          part('cap', { shape: 'turned', size: [d, d, d * 0.41], surface: cap, glow: glowing && 0.4,
            profile: [[0.95, 0], [1, 0.09], [0.94, 0.28], [0.81, 0.58], [0.61, 0.82], [0.36, 0.96], [0.1, 1]] }),
          spots && [
            part('spots', { shape: 'tube', sharp: true, profile: round, surface: ivory,
              at: [d * 0.33, 0, d * 0.294], rotate: [0, 43, 0], repeat: { count: 6, around: 'z' },
              path: [[0, 0, 0], [0, 0, d * 0.034], [0, 0, d * 0.046]], widths: [d * 0.14, d * 0.116, d * 0.061] }),
            part('fleck', { shape: 'tube', profile: round, surface: ivory, at: [d * 0.054, 0, d * 0.396],
              path: [[0, 0, 0], [0, 0, d * 0.028]], thick: d * 0.17, top: 0.62 }),
          ],
        ] }),
      ] })
  })
  const { left, right, front, back } = box(colony)
  return { name: 'Mushrooms', parts: group('colony', { at: [-(left + right) / 2, -(front + back) / 2, 0], parts: colony }) }
}
`

export default text
