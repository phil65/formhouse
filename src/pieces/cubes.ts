/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  columns: {
    type: 'integer',
    minimum: 1,
    maximum: 5,
    default: 3,
    description: 'Cells across before turning',
  },
  rows: {
    type: 'integer',
    minimum: 1,
    maximum: 5,
    default: 4,
    description: 'Cells high before turning',
  },
  lying: {
    type: 'boolean',
    default: false,
    description: 'Turn the frame on its side and refit the inserts',
  },
  inserts: {
    type: 'string',
    enum: ['mixed', 'open', 'doors', 'drawers', 'baskets', 'below'],
    default: 'mixed',
    description: 'Fit every cell alike, mix them or fill only the bottom row',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and drawer boxes',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Basket cloth and light fronts',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Selected inserts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Finger pulls',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Square shelves with interchangeable doors, pairs of drawers and fabric baskets',
  roles: ['shelf'],
  tags: ['wood', 'contemporary'],
} as const

export const options = {
  columns: { type: 'integer', minimum: 1, maximum: 5, default: 3, description: 'Cells across before turning' },
  rows: { type: 'integer', minimum: 1, maximum: 5, default: 4, description: 'Cells high before turning' },
  lying: { type: 'boolean', default: false, description: 'Turn the frame on its side and refit the inserts' },
  inserts: { type: 'string', enum: ['mixed', 'open', 'doors', 'drawers', 'baskets', 'below'], default: 'mixed', description: 'Fit every cell alike, mix them or fill only the bottom row' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and drawer boxes' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Basket cloth and light fronts' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Selected inserts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Finger pulls' },
} as const

export default function cubes(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { soft, accent, inserts } = set
  const [across, up] = set.lying ? [set.rows, set.columns] : [set.columns, set.rows]
  const wood = \`wood:\${set.wood}\`
  const width = across * 0.35 + 0.036
  const height = up * 0.35 + 0.036
  const cell = (i: number, j: number) => {
    const id = \`\${i + 1}.\${j + 1}\`
    const x = (i - (across - 1) / 2) * 0.35
    const z = 0.027 + j * 0.35
    const kind = inserts === 'below' ? (j ? 'open' : 'baskets')
      : inserts === 'mixed' ? dice.pick(id, ['open', 'open', 'doors', 'drawers', 'baskets']) : inserts
    if (kind === 'open') return []
    const color = dice.chance('paint ' + id, 0.3) ? accent : soft
    if (kind === 'baskets') {
      const joint: Joint = { name: 'basket ' + id, by: [0, -0.26, 0] }
      return [
        part(joint.name, {
          shape: 'body', sections: [[0, 0.299, 0.33], [0.27, 0.316, 0.36], [0.29, 0.32, 0.364]],
          square: 0.94, sharp: true, hollow: 0.008, at: [x, 0, z], surface: \`fabric:\${color}\`, joint,
        }),
        part('loop ' + id, {
          shape: 'tube', path: [[x - 0.04, -0.17, z + 0.23], [x, -0.207, z + 0.21], [x + 0.04, -0.17, z + 0.23]],
          thick: [0.012, 0.022], surface: 'leather:#774630', joint,
        }),
      ]
    }
    const door = kind === 'doors'
    const step = door ? 0.332 : 0.166
    const fronts = Array.from({ length: door ? 1 : 2 }, (_, n) => {
      const bottom = z + step * n
      const joint: Joint = door ? { name: 'door ' + id, at: [x - 0.164, -0.195, 0], turn: -90 }
        : { name: \`drawer \${id}.\${n + 1}\`, by: [0, -0.28, 0] }
      const box = (name: string, w: number, d: number, h: number, dx: number, y: number, dz: number) =>
        part(name + ' ' + joint.name, { shape: 'box', size: [w, d, h], at: [x + dx, y, bottom + dz], surface: wood, joint, rest: name === 'base' })
      return [
        part(joint.name, { shape: 'box', size: [0.329, 0.018, step - 0.003], at: [x, -0.186, bottom + 0.0015], bevel: 0.002, surface: color, material: 'wood', joint }),
        part('pull ' + joint.name, { shape: 'box', size: [0.05, 0.022, 0.012], at: [x + (door ? 0.106 : 0), -0.205, bottom + step * 0.62], surface: \`metal:\${set.metal}\`, joint }),
        !door && [
          box('base', 0.31, 0.34, 0.016, 0, -0.007, 0.01),
          box('back', 0.278, 0.016, 0.1, 0, 0.155, 0.026),
          [-1, 1].map((s) => box('side ' + s, 0.016, 0.34, 0.1, s * 0.147, -0.007, 0.026)),
        ],
      ]
    })
    return [
      part('backing ' + id, { shape: 'box', size: [0.332, 0.008, 0.332], at: [x, 0.191, z], surface: wood }),
      fronts,
    ]
  }
  return {
    name: 'Cube shelf',
    parts: [
      part('side', { shape: 'box', size: [0.027, 0.39, height - 0.054], at: [width / 2 - 0.0135, 0, 0.027], mirror: 'x', surface: wood }),
      Array.from({ length: up + 1 }, (_, j) => {
        const end = j === 0 || j === up
        return part(\`board \${j + 1}\`, {
          shape: 'box', size: [end ? width : width - 0.054, 0.39, end ? 0.027 : 0.018],
          at: [0, 0, j ? 0.009 + j * 0.35 : 0], surface: wood, rest: true,
        })
      }),
      Array.from({ length: up }, (_, j) => [
        across > 1 && part(\`divider \${j + 1}\`, {
          shape: 'box', size: [0.018, 0.39, 0.332], at: [-width / 2 + 0.368, 0, 0.027 + j * 0.35],
          repeat: across > 2 ? { count: across - 1, step: [0.35, 0, 0] } : undefined, surface: wood,
        }),
        Array.from({ length: across }, (_, i) => cell(i, j)),
      ]),
    ],
  }
}
`

export default text
