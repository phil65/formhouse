/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Induction, gas burners or a wood fire',
  },
  hotplates: {
    type: 'boolean',
    default: false,
    description: 'Four solid electric plates and a row of knobs in place of the usual hob',
  },
  enamel: {
    type: 'string',
    format: 'color',
    default: '#ccd4d2',
    description: 'Enamel around the oven',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pulls, trim and base',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Heat indicators',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A range with an oven below an induction hob, gas burners or a wood-fired iron plate',
  roles: ['stove'],
  tags: ['metal'],
} as const

export const options = {
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Induction, gas burners or a wood fire' },
  hotplates: { type: 'boolean', default: false, description: 'Four solid electric plates and a row of knobs in place of the usual hob' },
  enamel: { type: 'string', format: 'color', default: '#ccd4d2', description: 'Enamel around the oven' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls, trim and base' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Heat indicators' },
} as const

export default function stove(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const fire = !set.hotplates && set.era === 'rustic'
  const gas = !set.hotplates && set.era === 'classic'
  const knobs = gas || set.hotplates
  const metal = 'metal:' + set.metal
  const dark = '#1c2125'
  const casework = fire ? 'iron' : 'lacquer:' + set.enamel
  const trim = fire ? 'brass' : metal
  const door: Joint = { name: 'door', at: [0, -0.286, 0.202], axis: 'x', turn: 90 }
  const hatch: Joint = { name: 'firebox', at: [-0.21, -0.295, 0.715], turn: -90 }
  const box = (name: string, size: [number, number, number], at: [number, number, number], surface: string, joint?: Joint, rest = false) =>
    part(name, { shape: 'box', size, at, surface, joint, rest })
  return {
    as: 'stove',
    parts: [
      fire ? part('feet', { shape: 'box', size: [0.062, 0.068, 0.1], at: [0.236, 0.22, 0], top: 0.7, mirror: 'xy', surface: 'iron' })
        : box('plinth', [0.56, 0.52, 0.1], [0, 0.025, 0], metal),
      box('base', [0.6, 0.57, 0.104], [0, 0.025, 0.1], casework),
      part('sides', { shape: 'box', size: [0.032, 0.57, 0.67], at: [0.284, 0.025, 0.204], mirror: 'x', surface: casework }),
      box('back', [0.54, 0.025, 0.67], [0, 0.296, 0.204], dark),
      box('lining', [0.54, 0.53, 0.018], [0, 0.01, 0.204], dark, undefined, true),
      part('rack', { shape: 'box', size: [0.54, 0.015, 0.01], at: [0, -0.22, 0.45], repeat: { count: 10, step: [0, 0.05, 0] }, surface: 'chrome', rest: true }),
      part('door', { shape: 'box', size: [0.595, 0.026, 0.482], at: [0, -0.273, 0.204], surface: knobs ? casework : dark, joint: door,
        cut: [{ shape: 'box', size: [0.443, 0.06, 0.27], at: [0, -0.27, 0.29] }] }),
      box('window', [0.45, 0.009, 0.284], [0, -0.268, 0.284], 'glass:#415565', door),
      box('pull', [0.46, 0.025, 0.028], [0, -0.297, 0.61], trim, door),
      part('controls', { shape: 'box', size: [0.6, 0.59, 0.184], at: [0, 0.015, 0.688], surface: casework,
        cut: fire ? [{ shape: 'box', size: [0.39, 0.5, 0.117], at: [0, -0.06, 0.72] }] : [] }),
      box('hob', [0.6, 0.62, 0.048], [0, 0, 0.872], gas ? casework : fire ? 'iron' : 'lacquer:#171e25', undefined, true),
      fire ? [
        box('firebox', [0.42, 0.02, 0.132], [0, -0.29, 0.714], dark, hatch),
        part('logs', { shape: 'cylinder', size: [0.085, 0.085, 0.32], at: [-0.11, 0.14, 0.763], rotate: [90, 0, 0], repeat: { count: 3, step: [0.11, 0, 0] }, surface: 'bark' }),
        part('vents', { shape: 'box', size: [0.022, 0.008, 0.072], at: [-0.12, -0.302, 0.74], repeat: { count: 6, step: [0.048, 0, 0] }, surface: trim, joint: hatch }),
        part('plate', { shape: 'ring', size: [0.42, 0.42, 0.008], thick: 0.015, at: [0, -0.045, 0.92], surface: 'metal' }),
        part('flue collar', { shape: 'ring', size: [0.128, 0.128, 0.026], thick: 0.023, at: [0.17, 0.218, 0.92], surface: 'iron' }),
      ] : [
        part('knobs', { shape: 'cylinder', size: [0.064, 0.064, 0.027], at: [-0.225, -0.28, 0.78], rotate: [90, 0, 0], repeat: { count: knobs ? 6 : 2, step: [knobs ? 0.09 : 0.45, 0, 0] }, surface: trim }),
        !knobs && [box('display', [0.17, 0.008, 0.07], [0, -0.282, 0.745], dark), box('indicator', [0.076, 0.004, 0.009], [0, -0.287, 0.78], set.accent)],
        set.hotplates ? Array.from({ length: 4 }, (_, i) => {
          const diameter = i === 0 || i === 3 ? 0.21 : 0.16
          return group('plate ' + (i + 1), { at: [i % 2 ? 0.14 : -0.14, i < 2 ? -0.145 : 0.145, 0.92], parts: [
            part('iron', { shape: 'cylinder', size: [diameter, diameter, 0.009], surface: 'iron', rest: true }),
            part('ring', { shape: 'ring', size: [diameter - 0.05, diameter - 0.05, 0.002], thick: 0.004, at: [0, 0, 0.009], surface: set.accent }),
          ] })
        }) : part('zones', { shape: 'ring', size: [0.2, 0.2, 0.005], thick: 0.006, at: [0.14, 0.145, 0.92], surface: gas ? dark : 'metal', mirror: 'xy' }),
        gas && [
          part('burners', { shape: 'cylinder', size: [0.105, 0.105, 0.02], at: [0.14, 0.145, 0.92], surface: 'iron', mirror: 'xy' }),
          part('grate', { shape: 'box', size: [0.013, 0.55, 0.03], at: [0.068, 0, 0.92], repeat: { count: 2, step: [0.144, 0, 0] }, mirror: 'x', surface: 'iron', rest: true }),
        ],
      ],
    ],
  }
}
`

export default text
