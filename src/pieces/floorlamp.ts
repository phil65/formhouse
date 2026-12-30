/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 1.2,
    maximum: 1.9,
    multipleOf: 0.05,
    default: 1.55,
  },
  shade: {
    type: 'number',
    minimum: 0.28,
    maximum: 0.6,
    multipleOf: 0.02,
    default: 0.42,
    description: 'How wide the shade is',
  },
  foot: {
    type: 'string',
    enum: ['plate', 'tripod'],
    default: 'tripod',
    description: 'A metal plate, or three legs of wood',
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
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Of the shade',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A floor lamp with a shade of cloth',
  roles: ['floorlamp'],
  tags: ['cloth'],
} as const

export const options = {
  height: { type: 'number', minimum: 1.2, maximum: 1.9, multipleOf: 0.05, default: 1.55 },
  shade: { type: 'number', minimum: 0.28, maximum: 0.6, multipleOf: 0.02, default: 0.42, description: 'How wide the shade is' },
  foot: { type: 'string', enum: ['plate', 'tripod'], default: 'tripod', description: 'A metal plate, or three legs of wood' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Of the shade' },
} as const

export default function floorlamp(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { height, shade, foot } = set
  const metal = \`metal:\${set.metal}\`
  const high = shade * 0.62
  // Where the three legs meet, or where the plate ends.
  const hub = foot === 'tripod' ? height - high - 0.08 : 0.01
  const legs = () =>
    [90, 210, 330].map((degrees, i) => {
      const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
      return part(\`leg \${i + 1}\`, {
        shape: 'tube', path: [[c * 0.22, s * 0.22, 0.008], [-c * 0.02, -s * 0.02, hub + 0.02]], thick: 0.026, surface: \`wood:\${set.wood}\`,
      })
    })
  return {
    name: 'Floor lamp',
    parts: [
      foot === 'tripod'
        ? [legs(), part('hub', { shape: 'cylinder', size: [0.07, 0.07, 0.04], at: [0, 0, hub - 0.02], surface: metal })]
        : part('plate', { shape: 'cylinder', size: [0.3, 0.3, 0.02], at: [0, 0, 0], top: 0.94, surface: metal }),
      part('rod', { shape: 'cylinder', size: [0.018, 0.018, height - high * 0.6 - hub], at: [0, 0, hub], surface: metal }),
      part('bulb', { shape: 'sphere', size: [shade * 0.22, shade * 0.22, shade * 0.22], at: [0, 0, height - high * 0.62], glow: true, surface: '#ffe2ad' }),
      part('shade', {
        shape: 'body', at: [0, 0, height - high], sections: [[0, shade, shade], [high, shade * 0.72, shade * 0.72]], sharp: true, hollow: 0.004,
        surface: \`fabric:\${set.soft}\`,
      }),
      part('spider', { shape: 'cylinder', size: [shade * 0.77, 0.008, 0.006], at: [0, 0, height - high * 0.2], surface: metal }),
    ],
  }
}
`

export default text
