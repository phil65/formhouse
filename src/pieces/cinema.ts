/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  seats: {
    type: 'integer',
    minimum: 1,
    maximum: 8,
    default: 4,
  },
  spacing: {
    type: 'number',
    minimum: 0.56,
    maximum: 0.84,
    multipleOf: 0.01,
    default: 0.68,
    description: 'From centre to centre',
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
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the armrests and shells',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A row of cinema seats that tip up separately between shared armrests',
  roles: ['bench', 'armchair'],
  tags: ['cloth', 'art-deco', 'elegant'],
} as const

export const options = {
  seats: { type: 'integer', minimum: 1, maximum: 8, default: 4 },
  spacing: { type: 'number', minimum: 0.56, maximum: 0.84, multipleOf: 0.01, default: 0.68, description: 'From centre to centre' },
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80' },
  cloth: { type: 'string', means: 'material', enum: ['fabric', 'velvet', 'leather', 'checked', 'stripes'], default: 'fabric' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the armrests and shells' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

export default function cinema(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { seats, spacing } = set
  const w = spacing - 0.146
  const cloth = set.cloth + ':' + set.fabric
  const trim = 'leather:' + set.accent
  const metal = 'metal:' + set.metal
  const parts = []
  for (let i = 0; i <= seats; i++) {
    const x = (i - seats / 2) * spacing
    parts.push(group('arm ' + (i + 1), { at: [x, 0, 0], parts: [
      part('shoe', { shape: 'box', size: [0.118, 0.53, 0.032], round: 0.009, surface: metal }),
      part('support', { shape: 'box', at: [0, 0.08, 0.032], size: [0.075, 0.24, 0.25], top: 1.15, round: 0.016, surface: metal }),
      part('side', { shape: 'box', at: [0, -0.02, 0.28], size: [0.112, 0.56, 0.277], round: 0.042, surface: trim }),
      part('band', { shape: 'box', at: [0, -0.02, 0.557], size: [0.11, 0.55, 0.013], round: 0.005, surface: metal }),
      part('rest', { shape: 'box', at: [0, -0.02, 0.57], size: [0.124, 0.568, 0.05], round: 0.018, surface: trim,
        cut: [{ shape: 'cylinder', size: [0.076, 0.076, 0.06], at: [0, -0.221, 0.579] }] }),
      part('cup rim', { shape: 'ring', at: [0, -0.221, 0.619], size: [0.094, 0.094, 0.009], thick: 0.009, surface: metal }),
      part('cup well', { shape: 'cylinder', at: [0, -0.221, 0.579], size: [0.076, 0.076, 0.002], surface: '#251f22' }),
    ] }))
    if (i === seats) break
    const centre = x + spacing / 2
    const name = 'seat ' + (i + 1)
    const joint: Joint = { name, axis: 'x', at: [centre, 0.005, 0.368], turn: -76 }
    parts.push(
      part(name + ' axle', { shape: 'tube', path: [[x + 0.05, 0.005, 0.368], [x + spacing - 0.05, 0.005, 0.368]], thick: 0.036, surface: metal }),
      part(name + ' pan', { shape: 'box', at: [centre, -0.12, 0.329], size: [w, 0.5, 0.055], round: 0.026, surface: trim, joint }),
      part(name + ' pad', { shape: 'cushion', at: [centre, -0.123, 0.384], size: [w, 0.5, 0.105], surface: cloth, joint, rest: true }),
      part(name + ' rail', { shape: 'box', at: [centre, 0.27, 0.298], size: [spacing - 0.1, 0.106, 0.084], round: 0.012, surface: metal }),
      group(name, { at: [centre, 0.3, 0.38], rotate: [-11, 0, 0], parts: [
        part('shell', { shape: 'box', size: [w, 0.045, 0.636], round: 0.021, surface: trim }),
        part('back', { shape: 'cushion', at: [0, -0.076, 0.02], size: [w, 0.118, 0.625], surface: cloth }),
      ] }),
    )
  }
  return { name: 'Cinema seats', parts }
}
`

export default text
