/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  dryer: {
    type: 'boolean',
    default: false,
    description: 'Stack a dryer on a front loader',
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Touch panel, dial controls or a top loader when unstacked',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Hinges and trim',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Program marker and buttons',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A washing machine with a glass porthole or a top lid, with an optional tumble dryer',
  roles: ['washer'],
  tags: ['metal', 'glass'],
} as const

export const options = {
  dryer: { type: 'boolean', default: false, description: 'Stack a dryer on a front loader' },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Touch panel, dial controls or a top loader when unstacked' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Hinges and trim' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Program marker and buttons' },
} as const

export default function washer(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { dryer, era, accent } = set
  const metal = 'metal:' + set.metal
  const enamel = 'lacquer:#e4e6e2'
  const dark = '#22323b'
  const plain = era === 'modern'
  const drawer: Joint = { name: 'detergent', by: [0, -0.14, 0] }
  const machine = (id: string, z: number) => {
    const top = era === 'rustic' && !dryer
    const door: Joint = top ? { name: id, at: [0, 0.144, z + 0.83], axis: 'x', turn: -90 }
      : { name: id, at: [-0.217, -0.29, z + 0.4], turn: -93 }
    return [
      part(id + ' foot', { shape: 'box', size: [0.55, 0.54, 0.04], at: [0, 0, z], surface: metal }),
      part(id + ' shell', {
        shape: 'box', size: [0.6, 0.56, 0.78], at: [0, 0.02, z + 0.04], surface: enamel, round: plain ? 0.01 : 0.025,
        cut: [{ shape: 'cylinder', size: [0.382, 0.382, 0.5], at: top ? [0, -0.035, z + 0.36] : [0, 0.19, z + 0.38],
          rotate: top ? 0 : [90, 0, 0] }],
      }),
      top ? [
        part(id, { shape: 'box', size: [0.595, 0.44, 0.03], at: [0, -0.075, z + 0.82], surface: metal, joint: door, rest: true }),
        part('console', { shape: 'box', size: [0.6, 0.15, 0.03], at: [0, 0.225, z + 0.82], surface: enamel }),
        part('knobs', { shape: 'cylinder', size: [0.06, 0.06, 0.025], at: [0.17, 0.225, z + 0.85], mirror: 'x', surface: metal }),
        part('agitator', { shape: 'cylinder', size: [0.12, 0.12, 0.3], top: 0.65, at: [0, -0.035, z + 0.36], surface: 'chrome' }),
      ] : [
        part(id + ' top', { shape: 'box', size: [0.6, 0.585, 0.03], at: [0, 0.0075, z + 0.82], surface: enamel, rest: true }),
        part(id + ' drum', { shape: 'cylinder', size: [0.38, 0.38, 0.015], at: [0, 0.19, z + 0.38], rotate: [90, 0, 0], surface: metal }),
        part(id + ' seal', { shape: 'ring', size: [0.42, 0.014, 0.42], at: [0, -0.264, z + 0.17], thick: 0.044, surface: dark }),
        part(id, { shape: 'ring', size: [0.445, 0.03, 0.445], at: [0, -0.285, z + 0.1575], thick: 0.048, surface: plain ? metal : 'chrome', joint: door }),
        part(id + ' window', { shape: 'cylinder', size: [0.355, 0.355, 0.012], at: [0, -0.28, z + 0.38], rotate: [90, 0, 0], surface: 'glass:#527387', joint: door }),
        part(id + ' controls', { shape: 'box', size: [0.59, 0.025, 0.14], at: [0, -0.27, z + 0.675], surface: plain ? dark : 'metal' }),
        part(id + ' dial', { shape: 'cylinder', size: [0.087, 0.087, 0.018], at: [0, -0.282, z + 0.745], rotate: [90, 0, 0], surface: plain ? 'chrome' : metal }),
        part(id + ' lights', { shape: 'box', size: [0.015, 0.006, 0.015], at: [0.11, -0.285, z + 0.74], repeat: { count: 4, step: [0.032, 0, 0] }, surface: accent }),
        !z && [
          part('detergent', { shape: 'box', size: [0.18, 0.17, 0.055], at: [-0.173, -0.2, 0.712], surface: enamel, joint: drawer,
            cut: [{ shape: 'box', size: [0.16, 0.15, 0.06], at: [-0.173, -0.2, 0.72] }] }),
          part('pull', { shape: 'box', size: [0.15, 0.014, 0.022], at: [-0.173, -0.287, 0.732], surface: metal, joint: drawer }),
        ],
      ],
    ]
  }
  return { as: 'washer', parts: [machine('door', 0), dryer && machine('dryer', 0.85)] }
}
`

export default text
