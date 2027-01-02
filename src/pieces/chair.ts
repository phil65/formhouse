/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.38,
    maximum: 0.55,
    multipleOf: 0.01,
    default: 0.44,
  },
  height: {
    type: 'number',
    minimum: 0.75,
    maximum: 1.15,
    multipleOf: 0.05,
    default: 0.85,
    description: 'Of its back',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Slim, turned or square legs',
  },
  back: {
    type: 'string',
    enum: ['slats', 'rails', 'panel', 'curved', 'padded'],
    default: 'slats',
    description: 'What is in its back',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  pad: {
    type: 'boolean',
    default: true,
    description: 'A cushion on the seat',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'Of the seat and padded backs',
  },
  cloth: {
    type: 'string',
    enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
    default: 'fabric',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A chair for a table or a desk',
  roles: ['chair'],
  tags: [],
} as const

export const options = {
  width: { type: 'number', minimum: 0.38, maximum: 0.55, multipleOf: 0.01, default: 0.44 },
  height: { type: 'number', minimum: 0.75, maximum: 1.15, multipleOf: 0.05, default: 0.85, description: 'Of its back' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Slim, turned or square legs' },
  back: { type: 'string', enum: ['slats', 'rails', 'panel', 'curved', 'padded'], default: 'slats', description: 'What is in its back' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  pad: { type: 'boolean', default: true, description: 'A cushion on the seat' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Of the seat and padded backs' },
  cloth: { type: 'string', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
} as const

const SEAT = 0.45
const LEGS: Record<string, PartFields> = {
  modern: { shape: 'cylinder', size: [0.028, 0.028, SEAT - 0.02], top: 1.55 },
  classic: {
    shape: 'turned', size: [0.044, 0.044, SEAT - 0.02],
    profile: [[0.5, 0], [0.8, 0.1], [0.5, 0.2], [0.9, 0.6], [0.55, 0.68], [1, 0.76], [1, 1]],
  },
  rustic: { shape: 'box', size: [0.045, 0.045, SEAT - 0.02], round: 0.006 },
}

export default function chair(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, era, back } = set
  const wood = \`wood:\${set.wood}\`
  const x = width / 2 - 0.025
  const high = height - SEAT
  const curved = back === 'curved'
  const lean = 0.17
  const crown = era === 'modern' ? 0.07 : 0.09
  const tilt = (-Math.atan(lean) * 180) / Math.PI
  const behind = (z: number) => 0.2 + lean * (z - SEAT)
  const fabric = \`\${set.cloth}:\${set.fabric}\`
  const tip = height - (back === 'padded' ? 0.065 : 0.035)
  const wrap = Math.min(0.165, high * 0.44)
  const radius = width / 2 - 0.013
  // Only the width of the horseshoe varies. The front ends stay over the middle of the seat.
  const band = (name: string, inset: number, surface: string) => {
    const edge = (r: number, start: number) => arcPoints({
      radius: [radius + r, 0.265 + r], from: start, to: 180 - start, steps: 24,
    })
    const start = inset ? 14 : 0
    return part(name, { shape: 'outline', flat: true, round: 0.007, surface, thick: wrap - inset,
      at: [0, 0, inset / 2], outline: [...edge(0.013 - inset, start), ...edge(-0.013 - inset, start).reverse()] })
  }
  const classic = era === 'classic'
  const oval = (inset: number) => arcPoints({ center: [0, (high - 0.09) / 2],
    radius: [x - 0.01 - inset, (high - 0.09) / 2 - inset], steps: 36 })
  const inBack = {
    curved: () => [
      group('bow', { at: [0, 0, height - wrap - 0.023], rotate: [5, 0, 0],
        parts: [band('rail', 0, wood), set.pad && band('lining', 0.026, fabric)] }),
      part('spindle', { shape: 'tube', thick: 0.021, top: 0.81, mirror: 'x', surface: wood,
        path: [[x + 0.005, 0.06, SEAT], [radius * 0.97, 0.06, height - wrap - 0.01]] }),
    ],
    padded: () => group('back', {
      at: [0, behind(SEAT + 0.045), SEAT + 0.045], rotate: [tilt, 0, 0],
      parts: classic ? [
        part('crest', { shape: 'outline', thick: 0.04, round: 0.007, surface: wood,
          outline: [[-x, high - 0.147], [0, high - 0.09], [x, high - 0.147],
            ...arcPoints({ center: [0, high - 0.115], radius: [x, 0.075], from: 0, to: 180, steps: 16 })] }),
        part('frame', { shape: 'outline', outline: oval(0), holes: [oval(0.025)], thick: 0.036, round: 0.006, surface: wood }),
        part('pad', { shape: 'outline', outline: oval(0.018), thick: 0.065, round: 0.022, at: [0, -0.01, 0], surface: fabric }),
      ] : [
        part('frame', { shape: 'outline', thick: 0.034, round: 0.009, surface: wood,
          outline: [[-x, 0], [x, 0], ...arcPoints({ center: [0, high - 0.105], radius: [x, 0.065], from: 0, to: 180, steps: 16 })] }),
        part('pad', { shape: 'cushion', size: [2 * x - 0.032, 0.068, high - 0.12], at: [0, -0.035, 0.028], surface: fabric }),
      ],
    }),
    slats: () => [-0.27, 0, 0.27].map((side, i) =>
      part(\`slat \${i + 1}\`, {
        shape: 'box', size: [0.042, 0.016, high - crown + 0.026], at: [side * width, behind(SEAT), SEAT - 0.01], rotate: [tilt, 0, 0],
        surface: wood,
      })),
    rails: () => [0.24, 0.53].map((share, i) =>
      part(\`rail \${i + 1}\`, {
        shape: 'box', size: [width - 0.05, 0.018, 0.055], at: [0, behind(SEAT + share * high), SEAT + share * high], rotate: [tilt, 0, 0],
        round: 0.005, surface: wood,
      })),
    panel: () => part('panel', {
      shape: 'box', size: [width - 0.05, 0.018, high - crown - 0.06], at: [0, behind(SEAT + 0.05), SEAT + 0.05],
      rotate: [tilt, 0, 0], round: 0.005, surface: wood,
    }),
  }[back]
  const parts = [
    part('front leg', { ...LEGS[era]!, at: [x, -0.18, 0], mirror: 'x', surface: wood }),
    part('post', {
      shape: 'tube', path: curved ? [[x, 0.25, 0], [radius * 0.66, 0.2, SEAT], [radius * 0.66, 0.2, height - wrap + 0.006]]
        : [[x, 0.25, 0], [x, 0.2, SEAT], [x, behind(tip), tip]],
      thick: curved ? 0.031 : 0.038, bend: 0.04, foot: true, mirror: 'x', surface: wood,
    }),
    part('seat', { shape: 'box', size: [width, 0.43, 0.025], at: [0, 0.005, SEAT - 0.025], round: 0.01, surface: wood, rest: !set.pad }),
    part('rim', { shape: 'box', size: [width - 0.05, 0.38, 0.038], at: [0, 0, SEAT - 0.063], surface: wood }),
    !curved && back !== 'padded' && part('head', {
      shape: 'box', size: [width, 0.045, crown], at: [0, behind(height - crown), height - crown],
      rotate: [tilt, 0, 0], round: 0.009, surface: wood,
    }),
    inBack(),
    set.pad && part('pad', {
      shape: 'cushion', size: [width - (curved ? 0.073 : 0.022), 0.378, 0.042], at: [0, -0.01, SEAT - 0.004], rotate: dice.between('pad', -2, 2),
      surface: fabric, rest: true,
    }),
  ]
  return { name: 'Chair', parts }
}
`

export default text
