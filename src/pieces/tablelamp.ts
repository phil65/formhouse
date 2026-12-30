/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.3,
    maximum: 0.7,
    multipleOf: 0.05,
    default: 0.45,
  },
  base: {
    type: 'string',
    enum: ['round', 'slim', 'bottle'],
    default: 'round',
    description: 'The shape of its foot',
  },
  stuff: {
    type: 'string',
    enum: ['ceramic', 'wood', 'metal'],
    default: 'ceramic',
    description: 'What the foot is made of',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of a ceramic one',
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
  },
  shadeShape: {
    type: 'string',
    enum: ['cone', 'drum', 'bell'],
    default: 'cone',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Of the shade',
  },
}

const text: string = `import type { Dice, OptionsOf, PartFields, Where } from 'formhouse/piece'

export const meta = {
  about: 'A small lamp for a table or a chest',
  roles: ['tablelamp'],
  tags: [],
  mass: 2,
} as const

export const options = {
  height: { type: 'number', minimum: 0.3, maximum: 0.7, multipleOf: 0.05, default: 0.45 },
  base: { type: 'string', enum: ['round', 'slim', 'bottle'], default: 'round', description: 'The shape of its foot' },
  stuff: { type: 'string', enum: ['ceramic', 'wood', 'metal'], default: 'ceramic', description: 'What the foot is made of' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of a ceramic one' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  shadeShape: { type: 'string', enum: ['cone', 'drum', 'bell'], default: 'cone' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of the shade' },
} as const

/** From the bottom up: how wide, and how high, both as a share. */
const SHAPES: Record<string, PartFields['profile']> = {
  round: [[0.5, 0], [0.55, 0.05], [0.8, 0.16], [0.96, 0.32], [1, 0.46], [0.93, 0.62], [0.72, 0.78], [0.4, 0.9], [0.22, 1]],
  slim: [[1, 0], [1, 0.06], [0.3, 0.1], [0.24, 0.5], [0.2, 1]],
  bottle: [[0.7, 0], [0.78, 0.03], [0.8, 0.45], [0.74, 0.56], [0.56, 0.68], [0.32, 0.76], [0.24, 0.84], [0.22, 1]],
}

export default function tablelamp(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, stuff } = set
  const surface = { ceramic: \`ceramic:\${set.accent}\`, wood: \`wood:\${set.wood}\`, metal: \`metal:\${set.metal}\` }[stuff]
  const [foot, wide, shade] = [height * 0.52, height * 0.4, height * 0.68]
  const high = height * 0.4
  const top = shade * { cone: 0.7, drum: 1, bell: 0.45 }[set.shadeShape]
  const sections = [[0, shade, shade], [high, top, top]]
  if (set.shadeShape === 'bell') sections.splice(1, 0, [high * 0.4, shade * 0.62, shade * 0.62])
  return {
    name: 'Table lamp',
    parts: [
      part('foot', { shape: 'turned', size: [wide, wide, foot], profile: SHAPES[set.base], surface }),
      part('neck', { shape: 'cylinder', size: [0.018, 0.018, height * 0.2], at: [0, 0, foot - 0.01], surface: \`metal:\${set.metal}\` }),
      part('bulb', { shape: 'sphere', size: [height * 0.13, height * 0.13, height * 0.13], at: [0, 0, height * 0.66], glow: true, surface: '#ffe2ad' }),
      part('shade', {
        shape: 'body', at: [0, 0, height - high], sections, sharp: true, hollow: 0.003,
        surface: \`fabric:\${set.soft}\`,
      }),
      part('spider', { shape: 'box', size: [shade - 0.006, 0.005, 0.005], at: [0, 0, height - high + 0.003], surface: \`metal:\${set.metal}\` }),
    ],
  }
}
`

export default text
