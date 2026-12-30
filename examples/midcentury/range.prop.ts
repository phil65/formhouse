import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'An enamel cooker on short legs, with coil rings, an oven and a clock above the knobs',
  roles: ['stove'],
  tags: ['midcentury', 'metal'],
} as const

export const options = {
  enamel: { type: 'string', format: 'color', default: '#599991', description: 'Side panels and oven surround' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Cooking surface' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Control knobs and legs' },
} as const

export default function range(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const enamel = 'lacquer:' + set.enamel
  const metal = 'metal:' + set.metal
  const door: Joint = { name: 'door', axis: 'x', at: [0, -0.275, 0.205], turn: 90 }
  return {
    as: 'stove', name: 'Coil range',
    parts: [
      part('feet', { shape: 'cylinder', size: [0.048, 0.048, 0.117], at: [0.245, 0.22, 0], mirror: 'xy', top: 1.6, surface: metal }),
      part('shell', { shape: 'box', size: [0.6, 0.544, 0.745], at: [0, 0.038, 0.11], surface: enamel, round: 0.03,
        cut: [{ shape: 'box', size: [0.51, 0.58, 0.47], at: [0, -0.045, 0.225] }] }),
      part('racks', { shape: 'box', size: [0.52, 0.02, 0.014], at: [0, -0.2, 0.43], repeat: { count: 10, step: [0, 0.047, 0] }, surface: 'chrome', rest: true }),
      part('door', { shape: 'box', size: [0.58, 0.045, 0.52], at: [0, -0.256, 0.202], round: 0.016, surface: enamel, joint: door,
        cut: [{ shape: 'box', size: [0.41, 0.12, 0.248], at: [0, -0.25, 0.318], round: 0.041 }] }),
      part('window', { shape: 'box', size: [0.42, 0.009, 0.26], at: [0, -0.25, 0.315], surface: 'glass:#415563', joint: door }),
      part('pull', { shape: 'box', size: [0.5, 0.032, 0.035], at: [0, -0.294, 0.623], round: 0.01, surface: 'chrome', joint: door }),
      part('fascia', { shape: 'box', size: [0.593, 0.046, 0.122], at: [0, -0.255, 0.73], surface: 'chrome' }),
      part('knobs', { shape: 'cylinder', size: [0.069, 0.069, 0.031], at: [-0.21, -0.278, 0.79], rotate: [90, 0, 0], repeat: { count: 5, step: [0.105, 0, 0] }, surface: metal }),
      part('hob', { shape: 'box', size: [0.6, 0.62, 0.045], at: [0, 0, 0.855], round: 0.015, surface: 'lacquer:' + set.soft, rest: true }),
      [0.2, 0.125, 0.058].map((r, i) => part('coils ' + i, { shape: 'ring', size: [r, r, 0.02], at: [0.14, 0.126, 0.9], thick: 0.018, mirror: 'xy', surface: 'iron' })),
      part('panel', { shape: 'box', size: [0.59, 0.064, 0.15], at: [0, 0.278, 0.9], round: 0.023, surface: enamel }),
      part('clock', { shape: 'cylinder', size: [0.11, 0.11, 0.012], at: [0, 0.247, 0.975], rotate: [90, 0, 0], surface: 'ceramic' }),
      part('hands', { shape: 'tube', path: [[-0.032, 0.234, 0.989], [0, 0.234, 0.975], [0.026, 0.234, 1.009]], thick: 0.006, sharp: true, surface: 'iron' }),
    ],
  }
}
