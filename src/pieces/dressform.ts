/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  fabric: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#6f8a80',
    description: 'Linen cover',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Base and turned neck cap',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Measuring tape',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A linen dress form with a waist tape on an adjustable stand',
  roles: ['sewing'],
  tags: ['cloth', 'elegant'],
} as const

export const options = {
  fabric: { type: 'string', means: 'color', format: 'color', default: '#6f8a80', description: 'Linen cover' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Base and turned neck cap' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Measuring tape' },
} as const

export default function dressform(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const wood = 'wood:' + set.wood
  return {
    name: 'Dress form',
    parts: [
      disc('foot',0.44,0.056,0,0,0,wood),
      disc('socket',0.115,0.16,0,0,0.056,wood),
      disc('stem',0.042,0.6,0,0,0.216,'metal:#ab864d'),
      part('form', {
        shape: 'body', surface: 'fabric:' + set.fabric, material: 'foam',
        sections: [[0.81,0.36,0.25],[0.98,0.4,0.29],[1.14,0.265,0.2],[1.33,0.365,0.29],
          [1.435,0.415,0.2],[1.49,0.36,0.173],[1.54,0.135,0.135],[1.61,0.125,0.125]],
      }),
      part('tape', { shape: 'cylinder', size: [0.305,0.23,0.035], at: [0,0,1.125], surface: set.accent }),
      disc('cap',0.138,0.032,0,0,1.61,wood),
      part('finial', { shape: 'sphere', size: [0.083,0.083,0.083], at: [0,0,1.637], surface: wood }),
    ],
  }
}
`

export default text
