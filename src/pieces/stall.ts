/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 2.1,
    maximum: 3.9,
    multipleOf: 0.1,
    default: 2.9,
    description: 'Across the awning',
  },
  goods: {
    type: 'string',
    enum: ['fruit', 'bread', 'pots', 'flowers', 'none'],
    default: 'fruit',
    description: 'What lies there',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'The stripes of the awning',
  },
  snow: {
    type: 'boolean',
    default: false,
    description: 'It lies on the awning',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A market stall under a striped awning; one buys from its front',
  roles: ['stall'],
  tags: ['village', 'city', 'cloth', 'festive'],
} as const

export const options = {
  width: { type: 'number', minimum: 2.1, maximum: 3.9, multipleOf: 0.1, default: 2.9, description: 'Across the awning' },
  goods: { type: 'string', enum: ['fruit', 'bread', 'pots', 'flowers', 'none'], default: 'fruit', description: 'What lies there' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'The stripes of the awning' },
  snow: { type: 'boolean', default: false, description: 'It lies on the awning' },
} as const

const DEEP = 1.3
const HEAP: [number, number][] = [[0.9, 0], [1, 0.3], [0.72, 0.8], [0, 1]]
const FRUIT = ['#c8402f', '#e08a2c', '#7fa03c', '#d9b43a', '#7a3b56', '#b8552f']

export default function stall(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { goods, snow } = set
  const width = set.width - 0.3
  const wood = \`wood:\${set.wood}\`
  const cloth = \`fabric:\${set.accent}\`
  const x = width / 2 - 0.06
  const [front, back] = [-DEEP / 2 + 0.06, DEEP / 2 - 0.06]
  // Crates stand on the table side by side, a little higher at the back.
  const count = Math.round((width - 0.16) / 0.61)
  const wide = (width - 0.16) / count
  const [lean, high] = [11, 2.28]
  const rise = Math.tan((lean * Math.PI) / 180)
  const ware = (i: number, row: number) => {
    const at = [-width / 2 + 0.08 + (i + 0.5) * wide, row ? -0.02 : -0.4] as const
    const z = 0.87 + row * 0.14
    const name = \`\${row ? 'back' : 'front'} \${i + 1}\`
    if (goods === 'fruit') {
      const step = (wide - 0.07) / 4
      return [
        part(\`crate \${name}\`, { shape: 'box', size: [wide - 0.06, 0.36, 0.13], at: [...at, z], surface: wood }),
        part(\`fruit \${name}\`, {
          shape: 'hull', at: [at[0] - step * 1.5, at[1] - 0.078, z + 0.13],
          points: [[0, 0, 0.12], [0, 0, -0.02], [0.07, 0, 0.04], [0, 0.07, 0.04], [-0.07, 0, 0.04], [0, -0.07, 0.04],
            [0.04, 0.04, 0.09], [0.04, -0.04, 0.09], [-0.04, 0.04, 0.09], [-0.04, -0.04, 0.09]],
          repeat: [{ count: 4, step: [step, 0, 0] }, { count: 2, step: [0, 0.156, 0] }], surface: dice.pick(\`color \${name}\`, FRUIT),
        }),
      ]
    }
    if (goods === 'bread')
      return [-1, 1].map((side) =>
        part(\`loaf \${name} \${side}\`, {
          shape: 'turned', profile: HEAP, size: [wide * 0.4, 0.3, 0.13], at: [at[0] + side * wide * 0.22, at[1], z], rotate: dice.between(\`turn \${name} \${side}\`, -14, 14),
          surface: dice.pick(\`crust \${name} \${side}\`, ['#b9793c', '#c98f4e', '#a4652f']),
        }))
    const tall = dice.between(\`tall \${name}\`, 0.16, 0.3)
    const pot = part(\`pot \${name}\`, {
      shape: 'turned', size: [0.24, 0.24, tall], at: [...at, z], surface: dice.pick(\`glaze \${name}\`, ['#b5683f', '#8c5a3c', '#5f7f86', '#d8c7a4']),
      profile: goods === 'pots' ? [[0.55, 0], [1, 0.45], [0.8, 0.8], [0.55, 0.88], [0.7, 1]] : [[0.62, 0], [0.95, 0.9], [1, 1]],
    })
    const bloom = dice.pick(\`bloom \${name}\`, ['#d9477a', '#e8c53a', '#f1ece0', '#8d5bb0', '#d9523b'])
    return [pot, goods === 'flowers' && [
      part(\`leaves \${name}\`, { shape: 'turned', profile: HEAP, size: [0.34, 0.32, 0.22], at: [...at, z + tall - 0.04], surface: '#5d8a45' }),
      part(\`bloom \${name}\`, { shape: 'turned', profile: HEAP, size: [0.27, 0.26, 0.14], at: [...at, z + tall + 0.1], surface: bloom }),
    ]]
  }
  const roof = high + (DEEP / 2 - 0.14) * rise
  const pairs = Math.round(set.width / 0.48)
  const band = set.width / (2 * pairs + 1)
  const awning = [cloth, 'fabric:#f6ebd0'].map((surface, i) => {
    const count = pairs + 1 - i
    const start = (1 - count) * band
    const repeat = { count, step: [2 * band, 0, 0] as [number, number, number] }
    const half = band / 2
    return [
      part(i ? 'canvas' : 'awning', { shape: 'box', size: [band, DEEP + 0.5, 0.025], at: [start, -0.08, roof], rotate: [lean, 0, 0], repeat, surface }),
      part(i ? 'hem' : 'valance', {
        shape: 'outline', thick: 0.016, at: [start, -0.96, roof - 0.18], repeat, surface,
        outline: [[-half, 0.02], [half, 0.02], [half, -0.14], [0.6 * half, -0.19], [0, -0.205], [-0.6 * half, -0.19], [-half, -0.14]],
      }),
    ]
  })
  return {
    name: 'Market stall',
    parts: [
      part('table', { shape: 'box', size: [width, DEEP - 0.36, 0.05], at: [0, -0.2, 0.82], surface: wood }),
      part('step', { shape: 'box', size: [width - 0.1, 0.42, 0.14], at: [0, -0.02, 0.87], surface: wood }),
      part('apron', { shape: 'box', size: [width - 0.02, 0.02, 0.56], at: [0, front + 0.02, 0.27], surface: cloth }),
      part('leg', { shape: 'box', size: [0.07, 0.07, 0.82], at: [x, 0.2, 0], surface: wood, mirror: 'x' }),
      goods !== 'none' && [0, 1].map((row) => Array.from({ length: count }, (_, i) => ware(i, row))),
      part('post', { shape: 'box', size: [0.07, 0.07, high + 0.01], at: [x, front, 0], surface: wood, mirror: 'x' }),
      part('rear post', { shape: 'box', size: [0.07, 0.07, high + (back - front) * rise + 0.01], at: [x, back, 0], surface: wood, mirror: 'x' }),
      awning,
      snow && part('snow', { shape: 'box', size: [width + 0.24, DEEP + 0.42, 0.1], at: [0, -0.08, roof + 0.022], rotate: [lean, 0, 0], round: 0.04, surface: '#f7fafd' }),
    ],
  }
}
`

export default text
