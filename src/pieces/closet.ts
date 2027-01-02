/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  pairs: {
    type: 'integer',
    minimum: 1,
    maximum: 2,
    default: 1,
    description: 'Pairs of 80 cm bays',
  },
  doors: {
    type: 'string',
    enum: ['hinged', 'open', 'sliding'],
    default: 'hinged',
    description: 'Front above the drawers',
  },
  inside: {
    type: 'string',
    enum: ['mixed', 'hanging', 'folded'],
    default: 'mixed',
    description: 'Alternate hanging and folded clothes or fit all bays alike',
  },
  drawers: {
    type: 'integer',
    minimum: 0,
    maximum: 3,
    default: 2,
    description: 'Drawers at the foot of each bay',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Cases and drawers',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Door panels',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Rails and grips',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Paired wardrobe bays with hanging rails, shelves, drawers and a choice of hinged or bypass doors',
  roles: ['wardrobe'],
  tags: ['wood', 'contemporary'],
} as const

export const options = {
  pairs: { type: 'integer', minimum: 1, maximum: 2, default: 1, description: 'Pairs of 80 cm bays' },
  doors: { type: 'string', enum: ['hinged', 'open', 'sliding'], default: 'hinged', description: 'Front above the drawers' },
  inside: { type: 'string', enum: ['mixed', 'hanging', 'folded'], default: 'mixed', description: 'Alternate hanging and folded clothes or fit all bays alike' },
  drawers: { type: 'integer', minimum: 0, maximum: 3, default: 2, description: 'Drawers at the foot of each bay' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Cases and drawers' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Door panels' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Rails and grips' },
} as const

type P3 = [number, number, number]

export default function closet(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { pairs, doors, inside, drawers, soft } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const width = pairs * 1.6
  const low = 0.1 + drawers * 0.2
  const slide = doors === 'sliding'
  const y = doors === 'open' && !drawers ? 0 : 0.03
  const front = y - 0.29
  const bay = (i: number) => {
    const x = (i + 0.5) * 0.8 - width / 2
    const id = i + 1
    const board = (name: string, z: number) => part(\`\${name} \${id}\`, {
      shape: 'box', size: [0.764, 0.57, 0.018], at: [x, y - 0.005, z], surface: wood, rest: true,
    })
    const drawer = (j: number) => {
      const z = 0.08 + j * 0.2
      const joint: Joint = { name: \`drawer \${id}.\${j + 1}\`, by: [0, -0.42, 0] }
      const box = (name: string, size: P3, at: P3, surface = wood) =>
        part(name + ' ' + joint.name, { shape: 'box', size, at, surface, joint, rest: name === 'base' })
      return [
        box('front', [0.797, 0.018, 0.197], [x, front - 0.01, z + 0.0015]),
        box('grip', [0.16, 0.028, 0.014], [x, front - 0.032, z + 0.14], metal),
        box('base', [0.744, 0.52, 0.016], [x, front + 0.259, z + 0.03]),
        box('rear', [0.712, 0.016, 0.12], [x, front + 0.511, z + 0.046]),
        [-1, 1].map((s) => box('side ' + s, [0.016, 0.52, 0.12], [x + s * 0.364, front + 0.259, z + 0.046])),
      ]
    }
    const leaf = (s: number) => {
      const name = \`door \${id} \${s < 0 ? 'left' : 'right'}\`
      const joint: Joint = slide ? { name, by: [-s * 0.78, 0, 0] }
        : { name, at: [x + s * 0.397, front - 0.02, 0], turn: s * 87 }
      const track = front - (slide && s === 1 ? 0.044 : 0.012)
      return [
        part(name, {
          shape: 'box', size: [slide ? 0.806 : 0.397, 0.018, 2.177 - low],
          at: [x + s * (slide ? -0.006 : 0.2), track, low + 0.0015], surface: soft, material: 'wood', bevel: 0.002, joint,
        }),
        part('grip ' + name, {
          shape: 'box', size: [0.018, 0.021, 0.36], at: [x + s * (slide ? 0.34 : -0.045), track - 0.019, 0.94], surface: metal, joint,
        }),
      ]
    }
    const hang = inside === 'hanging' || (inside === 'mixed' && i % 2 === 0)
    return [
      [-1, 1].map((s) => part(\`side \${id} \${s}\`, {
        shape: 'box', size: [0.018, 0.58, 2.12], at: [x + s * 0.391, y, 0.08], surface: wood,
      })),
      part(\`back \${id}\`, { shape: 'box', size: [0.764, 0.01, 2.12], at: [x, y + 0.285, 0.08], surface: wood }),
      board('bottom', 0.08), board('top', 2.182), board('hat shelf', 1.86),
      drawers > 0 && board('over drawers', low - 0.02),
      Array.from({ length: drawers }, (_, j) => drawer(j)),
      hang ? part(\`rail \${id}\`, { shape: 'tube', path: [[x - 0.382, y, 1.78], [x + 0.382, y, 1.78]], thick: 0.026, surface: metal })
        : Array.from({ length: 5 }, (_, j) => 1.86 - (j + 1) * 0.32 > low + 0.19 && board(\`shelf \${5 - j}\`, 1.86 - (j + 1) * 0.32)),
      doors !== 'open' && (slide ? leaf(i % 2 ? 1 : -1) : [leaf(-1), leaf(1)]),
    ]
  }
  return {
    name: 'Fitted wardrobe',
    parts: [
      part('plinth', { shape: 'box', size: [width - 0.06, 0.52, 0.08], at: [0, y + 0.02, 0], surface: wood }),
      slide && [low - 0.02, 2.18].map((z, i) => part(\`track \${i + 1}\`, {
        shape: 'box', size: [width, 0.06, 0.02], at: [0, front - 0.03, z], surface: metal,
      })),
      Array.from({ length: pairs * 2 }, (_, i) => bay(i)),
    ],
  }
}
`

export default text
