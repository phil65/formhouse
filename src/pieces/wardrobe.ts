/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 3,
    multipleOf: 0.1,
    default: 1.5,
  },
  height: {
    type: 'number',
    minimum: 1.7,
    maximum: 2.4,
    multipleOf: 0.05,
    default: 2.05,
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Smooth doors, with panels and a cornice, or of planks',
  },
  drawers: {
    type: 'boolean',
    default: false,
    description: 'A row of drawers below the doors',
  },
  mirror: {
    type: 'boolean',
    default: false,
    description: 'On one door',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  fronts: {
    type: 'string',
    means: 'color',
    anyOf: [
      {
        enum: ['wood'],
      },
      {
        format: 'color',
      },
    ],
    default: 'wood',
    description: 'Leave the doors and sides wooden or paint them under a wooden top',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of the handles',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wardrobe with doors; how many follows from its width',
  roles: ['wardrobe'],
  tags: ['wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 3, multipleOf: 0.1, default: 1.5 },
  height: { type: 'number', minimum: 1.7, maximum: 2.4, multipleOf: 0.05, default: 2.05 },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Smooth doors, with panels and a cornice, or of planks' },
  drawers: { type: 'boolean', default: false, description: 'A row of drawers below the doors' },
  mirror: { type: 'boolean', default: false, description: 'On one door' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  fronts: { type: 'string', means: 'color', anyOf: [{ enum: ['wood'] }, { format: 'color' }], default: 'wood', description: 'Leave the doors and sides wooden or paint them under a wooden top' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the handles' },
} as const

const DEEP = 0.58
const BOARD = 0.02
type P3 = [number, number, number]

export default function wardrobe(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, era, mirror } = set
  const width = set.width - (era === 'modern' ? 0 : 0.09)
  const wood = \`wood:\${set.wood}\`
  const finish = set.fronts === 'wood' ? wood : 'lacquer:' + set.fronts
  const front = -DEEP / 2
  const doors = Math.max(1, Math.round(width / 0.5))
  const wide = (width - 0.03) / doors
  const planks = era === 'rustic' ? 3 : 1
  const crown = era === 'modern' ? 0 : 0.07
  const from = set.drawers ? 0.32 : 0.08
  const high = height - crown - from - 0.02
  const mirrored = mirror ? Math.floor((doors - 1) / 2) : -1

  const door = (i: number) => {
    const x = -width / 2 + 0.015 + (i + 0.5) * wide
    // In pairs that open from the middle; one alone has it on the right.
    const side = i % 2 || (doors % 2 && i === doors - 1 && doors > 1) ? -1 : 1
    // The outer ones have more room than two that hang side by side.
    const isOuter = side > 0 ? i === 0 : i === doors - 1
    const joint: Joint = { name: \`door \${i + 1}\`, at: [x - side * (wide / 2 - 0.003), front - 0.03, 0], turn: -side * (isOuter ? 100 : 85) }
    const handle = era === 'modern' ? 0.38 : 0.15
    const grip = x + side * (wide / 2 - 0.042)
    const drawer: Joint = { name: \`drawer \${i + 1}\`, by: [0, -0.4, 0] }
    return [
      Array.from({ length: planks }, (_, j) =>
        part(\`door \${i + 1}.\${j + 1}\`, {
          shape: 'box', size: [wide / planks - 0.009, 0.022, high], at: [x + ((j + 0.5) / planks - 0.5) * wide, front - 0.012, from], round: 0.006,
          surface: finish, joint,
        })),
      era === 'classic' && i !== mirrored &&
        [0.06, 0.55].map((share, j) =>
          part(\`panel \${i + 1}.\${j + 1}\`, {
            shape: 'box', size: [wide - 0.13, 0.018, high * (j ? 0.39 : 0.44)], at: [x, front - 0.022, from + share * high], round: 0.008, surface: finish, joint,
          })),
      era === 'rustic' && i !== mirrored &&
        [0.1, 0.84].map((share, j) =>
          part(\`batten \${i + 1}.\${j + 1}\`, {
            shape: 'box', size: [wide - 0.04, 0.016, 0.07], at: [x, front - 0.022, from + share * high], round: 0.004, surface: finish, joint,
          })),
      i === mirrored &&
        part('mirror', { shape: 'box', size: [wide - 0.1, 0.006, high - 0.16], at: [x, front - 0.024, from + 0.08], surface: 'mirror', joint }),
      part(\`handle \${i + 1}\`, {
        shape: 'cylinder', size: [0.019, 0.019, handle], at: [grip, front - 0.05, 1.04 - handle / 2],
        surface: \`metal:\${set.metal}\`, joint,
      }),
      part(\`mount \${i + 1}\`, {
        shape: 'box', size: [0.016, 0.03, 0.016], at: [grip, front - 0.035, 1.06 - handle / 2],
        repeat: { count: 2, step: [0, 0, handle - 0.056] }, surface: \`metal:\${set.metal}\`, joint,
      }),
      set.drawers && [
        part(\`drawer \${i + 1}\`, {
          shape: 'box', size: [wide - 0.006, 0.022, from - 0.092], at: [x, front - 0.012, 0.084], round: 0.003, surface: finish, joint: drawer,
        }),
        // Behind its front, open at the top.
        [
          { size: [wide - 0.06, 0.46, 0.01], at: [x, front + 0.23, 0.1] },
          { size: [wide - 0.06, 0.012, 0.13], at: [x, front + 0.454, 0.1] },
          { size: [0.012, 0.46, 0.13], at: [x - wide / 2 + 0.036, front + 0.23, 0.1] },
          { size: [0.012, 0.46, 0.13], at: [x + wide / 2 - 0.036, front + 0.23, 0.1] },
        ].map((board, j) => part(\`tray \${i + 1}.\${j + 1}\`, { shape: 'box', ...(board as { size: P3; at: P3 }), surface: wood, joint: drawer })),
        part(\`knob \${i + 1}\`, { shape: 'sphere', size: [0.03, 0.03, 0.03], at: [x, front - 0.03, 0.19], surface: \`metal:\${set.metal}\`, joint: drawer }),
      ],
    ]
  }
  // Between every two doors a wall: clothes hang behind the first pair, shelves are behind the next.
  const top = height - crown
  const walls = Array.from({ length: Math.ceil(doors / 2) - 1 }, (_, i) => -width / 2 + 0.015 + (i + 1) * 2 * wide)
  const ends = [-width / 2 + BOARD / 2, ...walls, width / 2 - BOARD / 2]
  const rooms = ends.slice(1).map((end, i) => {
    const [x, w] = [(ends[i]! + end) / 2, end - ends[i]! - BOARD]
    const board = (name: string, z: number) =>
      part(\`\${name} \${i + 1}\`, { shape: 'box', size: [w, DEEP - 0.04, BOARD], at: [x, 0.005, z], surface: wood })
    const shelves = () => [0.25, 0.5, 0.75].map((share, j) => board(\`shelf \${j + 1}\`, from + (top - from) * share))
    const rail = () => part(\`rail \${i + 1}\`, {
      shape: 'tube', path: [[x - w / 2, 0, top - 0.36], [x + w / 2, 0, top - 0.36]], thick: 0.022, surface: \`metal:\${set.metal}\`,
    })
    return i % 2 ? shelves() : [board('hat shelf', top - 0.3), rail()]
  })
  return {
    name: 'Wardrobe',
    parts: [
      ends.map((x, i) => part(\`side \${i + 1}\`, { shape: 'box', size: [BOARD, DEEP, top - 0.06], at: [x, 0, 0.06], surface: finish })),
      part('back', { shape: 'box', size: [width - 0.03, 0.01, top - 0.08], at: [0, DEEP / 2 - 0.006, 0.07], surface: wood }),
      [0.06, ...(set.drawers ? [from - 0.018] : []), top - BOARD].map((z, i, all) =>
        part(\`floor \${i + 1}\`, { shape: 'box', size: [width - 0.03, DEEP - 0.012, BOARD], at: [0, -0.002, z], surface: wood, rest: crown === 0 && i === all.length - 1 })),
      rooms,
      part('plinth', { shape: 'box', size: [width - 0.04, DEEP - 0.05, 0.07], at: [0, 0.01, 0], surface: wood }),
      Array.from({ length: doors }, (_, i) => door(i)),
      crown > 0 && [
        part('cornice', { shape: 'box', size: [width + 0.04, DEEP + 0.04, 0.04], at: [0, -0.01, height - crown], round: 0.01, surface: finish }),
        part('crown', { shape: 'box', size: [set.width, DEEP + 0.09, 0.032], at: [0, -0.01, height - 0.032], round: 0.012, surface: wood, rest: true }),
      ],
    ],
  }
}
`

export default text
