/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bodyHeight: {
    type: 'number',
    minimum: 0.1,
    maximum: 0.4,
    multipleOf: 0.01,
    default: 0.2,
  },
  count: {
    type: 'integer',
    minimum: 3,
    maximum: 15,
    default: 9,
  },
  roses: {
    type: 'boolean',
    default: true,
  },
  petals: {
    type: 'string',
    format: 'color',
    default: '#b83449',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Glaze of the vase',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A vase of cut roses or daisies with staggered stems and paired leaves',
  roles: ['vase'],
  tags: [],
} as const

export const options = {
  bodyHeight: { type: 'number', minimum: 0.1, maximum: 0.4, multipleOf: 0.01, default: 0.2 },
  count: { type: 'integer', minimum: 3, maximum: 15, default: 9 },
  roses: { type: 'boolean', default: true },
  petals: { type: 'string', format: 'color', default: '#b83449' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Glaze of the vase' },
} as const

function layer(r: number, tilt: number, count: number, surface: string): PartFields {
  const w = r * (count === 10 ? 0.24 : 0.52)
  return { shape: 'hull', surface, rotate: [0, -tilt, tilt], repeat: { count, around: 'z' },
    points: [[0, 0, 0], [r * 0.57, w, r * 0.26], [r * 0.57, -w, r * 0.26],
      [r * 0.9, -w * 0.72, r * 0.23], [r, 0, r * 0.23], [r * 0.9, w * 0.72, r * 0.23],
      [r * 0.64, 0, 0], [r * 0.47, 0, r * 0.27]] }
}

export default function bouquet(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { bodyHeight: h, count, roses, petals, accent } = set
  const phase = dice.between('turn', 0, 360)
  const flowers = Array.from({ length: count }, (_, i) => {
    const reach = Math.sqrt(i / count)
    const turn = phase + 137.5 * i + dice.between('twist' + i, -9, 9)
    const x = h * reach * (0.36 + count * 0.028)
    const z = h * (2.12 - 0.44 * reach + dice.between('height' + i, -0.08, 0.08))
    const r = h * dice.between('bloom' + i, 0.18, 0.23)
    const surface = i % 4 === 1 ? '#f6c5af' : petals
    const green = i % 2 ? '#4e7943' : '#739642'
    const node = h * dice.between('node' + i, 1.19, 1.46)
    const leaf: PartFields = { shape: 'hull', surface: green, at: [x * 0.48, 0, node],
      points: [[0, 0, 0], [r, r * 0.42, 0], [r, -r * 0.42, 0], [r * 1.83, 0, 0], [r * 0.86, 0, r * 0.32], [r, 0, -r * 0.11]] }
    return group('stem ' + i, { rotate: turn, parts: [
      part('stalk', { shape: 'tube', surface: green, thick: h * 0.027, sharp: true, profile: [[0, 0], [1, 0], [0.5, 1]],
        path: [[-x * 0.12, 0, h * 0.38], [x * 0.08, 0, h], [x * 0.48, 0, node], [x, 0, z]] }),
      part('left', { ...leaf, rotate: [0, -26, 37] }),
      part('right', { ...leaf, rotate: [0, -12, -43] }),
      group('flower', { at: [x, 0, z], rotate: [0, reach * 43, 0], parts: [
        part('outer', layer(r, roses ? 24 : 2, roses ? 7 : 10, surface)),
        roses && part('inner', layer(r * 0.92, 49, 5, surface)),
        roses && part('bud', layer(r * 0.84, 66, 4, surface)),
        part('heart', { shape: 'turned', surface: roses ? surface : '#edb342',
          size: [r * 0.51, r * 0.51, r * (roses ? 0.84 : 0.34)], profile: [[0.36, 0], [1, 0.62], [0.83, 0.92], [0.38, 1]] }),
      ] }),
    ] })
  })
  return { name: 'Bouquet', parts: [
    put('vase', { from: 'vase', at: [0, 0, 0], options: { bodyHeight: h, accent, twigs: 0 } }),
    flowers,
  ] }
}
`

export default text
