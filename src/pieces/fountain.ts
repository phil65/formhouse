/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2.7,
    maximum: 5.7,
    multipleOf: 0.1,
    default: 4.1,
    description: 'Across the step around the basin',
  },
  height: {
    type: 'number',
    minimum: 1.4,
    maximum: 3.4,
    multipleOf: 0.1,
    default: 2.3,
  },
  bowls: {
    type: 'integer',
    minimum: 0,
    maximum: 2,
    default: 1,
    description: 'On the column, above each other',
  },
  jets: {
    type: 'integer',
    minimum: 0,
    maximum: 8,
    default: 6,
    description: 'From the edge of the lowest bowl, or from the column',
  },
  stone: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cbc1ad',
  },
  water: {
    type: 'string',
    format: 'color',
    default: '#5f97a3',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A fountain for a square: a round basin with a column, from whose bowl the water falls',
  roles: ['fountain'],
  tags: ['city', 'stone'],
} as const

export const options = {
  width: { type: 'number', minimum: 2.7, maximum: 5.7, multipleOf: 0.1, default: 4.1, description: 'Across the step around the basin' },
  height: { type: 'number', minimum: 1.4, maximum: 3.4, multipleOf: 0.1, default: 2.3 },
  bowls: { type: 'integer', minimum: 0, maximum: 2, default: 1, description: 'On the column, above each other' },
  jets: { type: 'integer', minimum: 0, maximum: 8, default: 6, description: 'From the edge of the lowest bowl, or from the column' },
  stone: { type: 'string', means: 'color', format: 'color', default: '#cbc1ad' },
  water: { type: 'string', format: 'color', default: '#5f97a3' },
} as const

export default function fountain(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, bowls, jets } = set
  const width = set.width - 0.7
  const stone = \`concrete:\${set.stone}\`
  const water = \`lacquer:\${set.water}\`
  const edge = 0.62
  const bowl = Math.min(0.24, (height - edge) * 0.16)
  const all = Array.from({ length: bowls }, (_, i) => ({
    wide: width * (0.42 - i * 0.17), at: edge + (height - edge - bowl) * (bowls === 1 ? 0.56 : 0.34 + i * 0.46),
  }))
  const spout = all[0] ? { far: all[0].wide / 2 - 0.02, at: all[0].at + bowl } : { far: 0.105, at: height * 0.83 }
  return {
    name: 'Fountain',
    parts: [
      part('step', { shape: 'cylinder', size: [set.width, set.width, 0.12], at: [0, 0, 0], surface: stone }),
      part('basin', {
        shape: 'turned', size: [width, width, edge], at: [0, 0, 0.02], surface: stone,
        profile: [[0.95, 0], [0.95, 0.24], [0.92, 0.3], [0.92, 0.76], [1, 0.86], [1, 1], [0.84, 1], [0.84, 0.3]],
      }),
      part('water', { shape: 'cylinder', size: [width * 0.85, width * 0.85, 0.02], at: [0, 0, edge - 0.14], surface: water }),
      part('column', {
        shape: 'turned', size: [0.46, 0.46, height - 0.3], at: [0, 0, 0.3], surface: stone,
        profile: [[1, 0], [1, 0.14], [0.62, 0.22], [0.48, 0.6], [0.6, 0.8], [0.4, 0.86], [0.55, 0.93], [0.34, 1]],
      }),
      all.map(({ wide, at }, i) => [
        part(\`bowl \${i + 1}\`, {
          shape: 'turned', size: [wide, wide, bowl], at: [0, 0, at], surface: stone,
          profile: [[0.2, 0], [0.62, 0.22], [0.94, 0.7], [1, 0.86], [1, 1], [0.9, 1], [0.8, 0.7]],
        }),
        part(\`water \${i + 1}\`, { shape: 'cylinder', size: [wide * 0.88, wide * 0.88, 0.015], at: [0, 0, at + bowl * 0.84], surface: water }),
      ]),
      Array.from({ length: jets }, (_, i) => {
        const angle = ((i + 0.5) / jets) * Math.PI * 2
        const [c, s] = [Math.cos(angle), Math.sin(angle)]
        const fall = spout.at - edge + 0.14
        const path = [0, 0.17, 0.35, 0.56, 0.78, 1].map((t) => {
          const out = spout.far + (width * 0.35 - spout.far) * t
          return [c * out, s * out, spout.at + 0.32 * t * (1 - t) - fall * t * t] as [number, number, number]
        })
        return part(\`jet \${i + 1}\`, { shape: 'tube', path, thick: 0.035, bend: 0, top: 0.72, surface: '#dcecf0' })
      }),
    ],
  }
}
`

export default text
