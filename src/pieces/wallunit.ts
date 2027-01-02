/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bays: {
    type: 'integer',
    minimum: 2,
    maximum: 7,
    default: 5,
    description: 'Number of 60 cm bays including two for a recess',
  },
  levels: {
    type: 'integer',
    minimum: 4,
    maximum: 6,
    default: 6,
    description: 'Rows on a 35 cm pitch',
  },
  centre: {
    type: 'string',
    enum: ['shelves', 'desk', 'television'],
    default: 'shelves',
    description: 'Use two bays together',
  },
  cupboards: {
    type: 'boolean',
    default: true,
    description: 'Doors on the two lowest rows except under a desk',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Uprights and boards',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Painted fronts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pulls and brackets',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Uprights and shelves with optional cupboards and a double bay for a desk or television',
  roles: ['shelf', 'desk'],
  tags: ['wood', 'contemporary'],
} as const

export const options = {
  bays: { type: 'integer', minimum: 2, maximum: 7, default: 5, description: 'Number of 60 cm bays including two for a recess' },
  levels: { type: 'integer', minimum: 4, maximum: 6, default: 6, description: 'Rows on a 35 cm pitch' },
  centre: { type: 'string', enum: ['shelves', 'desk', 'television'], default: 'shelves', description: 'Use two bays together' },
  cupboards: { type: 'boolean', default: true, description: 'Doors on the two lowest rows except under a desk' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Uprights and boards' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Painted fronts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls and brackets' },
} as const

export default function wallunit(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { bays, levels, centre, cupboards, soft } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const height = 0.06 + levels * 0.35
  const y = centre === 'desk' ? 0.125 : cupboards ? 0.022 : 0
  const start = centre === 'shelves' ? -2 : Math.floor((bays - 2) / 2)
  const edge = (i: number) => (i - bays / 2) * 0.6
  const bay = (i: number) => {
    const wide = i === start
    const desk = wide && centre === 'desk'
    const closed = cupboards && !desk
    const w = wide ? 1.176 : 0.576
    const x = edge(i) + (wide ? 0.6 : 0.3)
    const board = (j: number) => {
      const work = desk && j === 2
      const deep = work ? 0.64 : j <= 2 && !desk ? 0.39 : 0.29
      const thick = wide ? 0.036 : 0.024
      return part(\`bay \${i + 1} board \${j + 1}\`, {
        shape: 'box', size: [w, deep, thick], at: [x, y + 0.19 - deep / 2, 0.06 + j * 0.35 - thick], surface: wood, rest: true,
      })
    }
    const door = (n: number) => {
      const left = edge(i + n)
      const side = n ? 1 : -1
      const joint: Joint = { name: \`door \${i + n + 1}\`, at: [left + 0.3 + side * 0.297, y - 0.22, 0], turn: side * 82 }
      return [
        part(joint.name, { shape: 'box', size: [0.597, 0.018, 0.717], at: [left + 0.3, y - 0.21, 0.0375], bevel: 0.002, surface: soft, material: 'wood', joint }),
        part(\`pull \${i + n + 1}\`, { shape: 'box', size: [0.07, 0.025, 0.014], at: [left + 0.3 - side * 0.22, y - 0.231, 0.66], surface: metal, joint }),
      ]
    }
    return [
      desk && part('apron', { shape: 'box', size: [w, 0.024, 0.21], at: [x, y + 0.178, 0.514], surface: wood }),
      !desk && part(\`back \${i + 1}\`, { shape: 'box', size: [w, 0.008, 0.72], at: [x, y + 0.194, 0.04], surface: wood }),
      closed && [door(0), wide && door(1)],
      desk && [-1, 1].map((s) => part(\`brace \${s}\`, {
        shape: 'tube', path: [[x + s * 0.575, y - 0.17, 0.47], [x + s * 0.575, y - 0.385, 0.73]],
        thick: [0.026, 0.026], surface: metal,
      })),
      Array.from({ length: levels + 1 }, (_, j) => !(desk && j < 2) && !(wide && j === 3) && board(j)),
    ]
  }
  return {
    name: 'Storage wall',
    parts: [
      Array.from({ length: bays + 1 }, (_, i) => i !== start + 1 && [
        part(\`upright \${i + 1}\`, { shape: 'box', size: [0.024, 0.4, 0.76], at: [edge(i), y, 0], surface: wood }),
        part(\`standard \${i + 1}\`, { shape: 'box', size: [0.024, 0.3, height - 0.76], at: [edge(i), y + 0.05, 0.76], surface: wood }),
      ]),
      Array.from({ length: bays }, (_, i) => i !== start + 1 && bay(i)),
    ],
  }
}
`

export default text
