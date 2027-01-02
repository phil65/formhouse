/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.74,
    maximum: 1,
    multipleOf: 0.01,
    default: 0.84,
  },
  lean: {
    type: 'integer',
    minimum: 12,
    maximum: 36,
    default: 24,
    description: 'Degrees back from upright',
  },
  gap: {
    type: 'number',
    minimum: 0.06,
    maximum: 0.4,
    multipleOf: 0.01,
    default: 0.18,
    description: 'Between chair and footstool',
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
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
  },
  cloth: {
    type: 'string',
    means: 'material',
    enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
    default: 'fabric',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A lounge chair with curved plywood shells and a matching footstool on star bases',
  roles: ['armchair'],
  tags: ['midcentury', 'wood', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.74, maximum: 1, multipleOf: 0.01, default: 0.84 },
  lean: { type: 'integer', minimum: 12, maximum: 36, default: 24, description: 'Degrees back from upright' },
  gap: { type: 'number', minimum: 0.06, maximum: 0.4, multipleOf: 0.01, default: 0.18, description: 'Between chair and footstool' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
} as const

export default function recliner(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width - 0.21
  const x = w / 2 + 0.052
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const surface = set.cloth + ':' + set.fabric
  const base = (name: string, count: number, reach: number, y: number, high: number) =>
    group(name, { at: [0, y, 0], parts: [
      part('hub', { shape: 'cylinder', at: [0, 0, 0.055], size: [0.095, 0.095, 0.062], surface: metal }),
      part('shaft', { shape: 'cylinder', at: [0, 0, 0.117], size: [0.05, 0.05, high - 0.117], surface: 'chrome' }),
      part('mount', { shape: 'cylinder', size: [0.066, 0.066, 0.04], at: [0, 0, high - 0.04], top: 2, surface: metal }),
      part('leg', { shape: 'tube', path: [[0, 0.04, 0.09], [0, reach, 0.025]], thick: 0.04, top: 0.55,
        repeat: { count, around: 'z' }, surface: metal }),
      part('glide', { shape: 'cylinder', at: [0, reach, 0], size: [0.038, 0.038, 0.025],
        repeat: { count, around: 'z' }, surface: '#262526' }),
    ] })
  // Each shell curls up at the edges of its cushion.
  const pad = (name: string, span: number, length: number, deep: number, rest: boolean) => {
    const edge = span / 2
    return group(name, { parts: [
      part('shell', { shape: 'sheet', thick: 0.022, surface: wood,
        lines: [-1, 1].map(s => {
          const y = s * length / 2
          return [[-edge - 0.016, y, 0.05], [-edge + 0.02, y, 0.006], [0, y, 0], [edge - 0.02, y, 0.006], [edge + 0.016, y, 0.05]]
        }) }),
      part('cushion', { shape: 'cushion', at: [0, 0, 0.011], size: [span, length + 0.012, deep], surface, rest }),
    ] })
  }
  const foot = -0.54 - set.gap
  const parts = [
    base('chair', 5, 0.335, 0, 0.306),
    group('seat', { at: [0, 0, 0.309], rotate: [-7, 0, 0], parts: [pad('pan', w, 0.62, 0.143, true)] }),
    part('arm support', { shape: 'tube', thick: [0.066, 0.022], bend: 0.03, surface: metal, mirror: 'x',
      path: [[x - 0.12, 0, 0.302], [x, 0, 0.29], [x, 0, 0.527]] }),
    part('arm', { shape: 'box', at: [x, -0.015, 0.524], size: [0.098, 0.36, 0.025], round: 0.012, surface: wood, mirror: 'x' }),
    part('elbow pad', { shape: 'cushion', at: [x, -0.015, 0.549], size: [0.106, 0.37, 0.069], surface, mirror: 'x' }),
    part('stay', { shape: 'tube', thick: [0.048, 0.02], mirror: 'x', surface: metal, bend: 0.06,
      path: [[0.175, 0.12, 0.283], [0.175, 0.37, 0.253], [0.175, 0.406, 0.42]] }),
    group('back', { at: [0, 0.4, 0.397], rotate: [90 - set.lean, 0, 0], parts: [
      part('spine', { shape: 'box', size: [0.048, 0.55, 0.024], at: [0.175, 0.25, -0.032], round: 0.007, mirror: 'x', surface: metal }),
      group('lower', { at: [0, 0.185, 0], parts: [pad('back', w, 0.37, 0.14, false)] }),
      group('upper', { at: [0, 0.533, 0], parts: [pad('head', w - 0.042, 0.245, 0.137, false)] }),
    ] }),
    base('stool', 4, 0.25, foot, 0.267),
    group('foot', { at: [0, foot, 0.278], parts: [pad('rest', w, 0.44, 0.122, true)] }),
  ]
  const bounds = box(parts)
  return { name: 'Lounge chair and footstool', parts: group('set', { at: [0, -(bounds.front + bounds.back) / 2, 0], parts }) }
}
`

export default text
