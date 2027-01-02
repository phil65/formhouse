/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
    description: 'Leather pads',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Painted frame',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Piping',
  },
  headrest: {
    type: 'boolean',
    default: true,
    description: 'Raised neck cushion',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A hydraulic chair with a headrest, padded arms and a ribbed footplate',
  roles: ['chair'],
  tags: ['midcentury', 'metal'],
  mass: 60,
} as const

export const options = {
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80', description: 'Leather pads' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Painted frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Piping' },
  headrest: { type: 'boolean', default: true, description: 'Raised neck cushion' },
} as const

export default function barberchair(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y+0.135,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y+0.135,z], surface })
  const leather = 'leather:' + set.fabric
  const enamel = 'metal:' + set.metal
  const chrome = 'metal:#b9c3c4'
  const pad = (name: string, w: number, d: number, h: number, x: number, y: number, z: number) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y+0.135,z], surface: leather, round: 0.04, rest: name === 'seat' })
  return {
    name: 'Barber chair',
    parts: [
      disc('rubber',0.61,0.035,0,0,0,'#26232a'),
      part('pedestal', { shape: 'cylinder', size: [0.59,0.59,0.12], top: 0.46, at: [0,0.135,0.035], surface: enamel }),
      disc('collar',0.28,0.055,0,0,0.155,chrome),
      disc('pump',0.17,0.26,0,0,0.21,chrome),
      box('frame',0.58,0.54,0.08,0,0,0.45,enamel),
      box('piping',0.57,0.54,0.018,0,0,0.53,set.accent),
      pad('seat',0.56,0.54,0.13,0,0,0.548),
      pad('back',0.55,0.15,0.48,0,0.25,0.64),
      set.headrest && [
        box('slide',0.08,0.035,0.22,0,0.29,1.1,chrome),
        pad('headrest',0.32,0.155,0.16,0,0.21,1.16),
      ],
      [-1,1].map(side => [
        part('arm ' + side, {
          shape: 'tube', at: [0,0.135,0], thick: 0.04, surface: chrome,
          path: [[0.24*side,-0.17,0.5],[0.32*side,-0.17,0.5],[0.32*side,-0.17,0.82],
            [0.32*side,0.17,0.82],[0.32*side,0.17,0.5],[0.24*side,0.17,0.5]],
        }),
        pad('arm pad ' + side,0.105,0.46,0.085,0.32*side,0,0.81),
        part('brace ' + side, { shape: 'tube', at: [0,0.135,0], thick: 0.033, surface: chrome,
          path: [[0.19*side,-0.2,0.49],[0.19*side,-0.38,0.2],[0.19*side,-0.5,0.2]] }),
      ]),
      box('footplate',0.49,0.21,0.035,0,-0.49,0.2,chrome,true),
      part('rib', { shape: 'box', size: [0.02,0.18,0.009], at: [-0.2,-0.355,0.235],
        repeat: { count: 11, step: [0.04,0,0] }, surface: '#29282a' }),
    ],
  }
}
`

export default text
