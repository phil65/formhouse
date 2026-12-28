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
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Of the handles',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

// A wardrobe with doors; how many follows from its width

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 3, multipleOf: 0.1, default: 1.5 },
  height: { type: 'number', minimum: 1.7, maximum: 2.4, multipleOf: 0.05, default: 2.05 },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Smooth doors, with panels and a cornice, or of planks' },
  drawers: { type: 'boolean', default: false, description: 'A row of drawers below the doors' },
  mirror: { type: 'boolean', default: false, description: 'On one door' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Of the handles' },
} as const

const DEEP = 0.58

export default function wardrobe(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, era, mirror } = set
  const wood = \`wood:\${set.wood}\`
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
    return [
      Array.from({ length: planks }, (_, j) =>
        part(\`door \${i + 1}.\${j + 1}\`, {
          shape: 'box', size: [wide / planks - 0.006, 0.022, high], at: [x + ((j + 0.5) / planks - 0.5) * wide, front - 0.006, from], round: 0.003,
          surface: wood,
        })),
      era === 'classic' && i !== mirrored &&
        [0.06, 0.55].map((share, j) =>
          part(\`panel \${i + 1}.\${j + 1}\`, {
            shape: 'box', size: [wide - 0.13, 0.018, high * (j ? 0.39 : 0.44)], at: [x, front - 0.022, from + share * high], round: 0.008, surface: wood,
          })),
      era === 'rustic' && i !== mirrored &&
        [0.1, 0.84].map((share, j) =>
          part(\`batten \${i + 1}.\${j + 1}\`, {
            shape: 'box', size: [wide - 0.04, 0.016, 0.07], at: [x, front - 0.022, from + share * high], round: 0.004, surface: wood,
          })),
      i === mirrored &&
        part('mirror', { shape: 'box', size: [wide - 0.1, 0.006, high - 0.16], at: [x, front - 0.018, from + 0.08], surface: 'mirror' }),
      part(\`handle \${i + 1}\`, {
        shape: 'cylinder', size: [0.014, 0.014, era === 'modern' ? 0.32 : 0.12], at: [x + side * (wide / 2 - 0.03), front - 0.035, height * 0.48],
        surface: \`metal:\${set.metal}\`,
      }),
      part(\`mount \${i + 1}\`, {
        shape: 'box', size: [0.01, 0.03, 0.02], at: [x + side * (wide / 2 - 0.03), front - 0.022, height * 0.48 + 0.05], surface: \`metal:\${set.metal}\`,
      }),
      set.drawers && [
        part(\`drawer \${i + 1}\`, {
          shape: 'box', size: [wide - 0.006, 0.022, from - 0.092], at: [x, front - 0.006, 0.084], round: 0.003, surface: wood,
        }),
        part(\`knob \${i + 1}\`, { shape: 'sphere', size: [0.03, 0.03, 0.03], at: [x, front - 0.03, 0.19], surface: \`metal:\${set.metal}\` }),
      ],
    ]
  }
  return {
    name: 'Wardrobe',
    parts: [
      part('body', { shape: 'box', size: [width, DEEP, height - crown - 0.06], at: [0, 0, 0.06], round: 0.004, surface: wood }),
      part('plinth', { shape: 'box', size: [width - 0.04, DEEP - 0.05, 0.07], at: [0, 0.01, 0], surface: wood }),
      Array.from({ length: doors }, (_, i) => door(i)),
      crown > 0 && [
        part('cornice', { shape: 'box', size: [width + 0.04, DEEP + 0.04, 0.04], at: [0, -0.01, height - crown], round: 0.01, surface: wood }),
        part('crown', { shape: 'box', size: [width + 0.09, DEEP + 0.09, 0.032], at: [0, -0.01, height - 0.032], round: 0.012, surface: wood }),
      ],
    ],
  }
}
`

export default text
