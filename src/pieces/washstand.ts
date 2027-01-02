/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 1.5,
    multipleOf: 0.1,
    default: 1.2,
    description: 'Width of vanity',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and doors',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Glass bottles',
  },
  arch: {
    type: 'boolean',
    default: true,
    description: 'Round head of mirror',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A barber basin with a swan neck tap, lotions and a framed mirror',
  roles: ['mirror', 'basin'],
  tags: ['city', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 1.5, multipleOf: 0.1, default: 1.2, description: 'Width of vanity' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and doors' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Glass bottles' },
  arch: { type: 'boolean', default: true, description: 'Round head of mirror' },
} as const

export default function washstand(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const w = set.width, wood = 'wood:' + set.wood
  const chrome = 'metal:#b8c2c4'
  return {
    name: 'Barber washstand',
    parts: [
      box('plinth',w-0.1,0.42,0.1,0,0,0,'#484042'),
      box('vanity',w-0.04,0.48,0.64,0,0,0.1,wood),
      box('marble',w,0.54,0.045,0,0,0.74,'marble',true),
      put('mirror', { from: 'mirror', options: { width: 0.8, arch: set.arch, ledge: false, wood: set.wood }, at: [0,0.245,1.18] }),
      box('panel',w-0.07,0.025,1.32,0,0.264,0.785,wood),
      part('basin', {
        shape: 'body', hollow: 0.018, surface: 'ceramic:#fffaf0', at: [0,-0.055,0.785],
        sections: [[0,0.3,0.22],[0.09,0.51,0.35],[0.16,0.54,0.38]],
      }),
      part('tap', { shape: 'tube', thick: 0.026, surface: chrome,
        path: [[0,0.17,0.78],[0,0.17,1.09],[0,0,1.09],[0,0,1.02]] }),
      [-1,1].map(side => [
        box('door ' + side,w/2-0.03,0.02,0.58,w/4*side,-0.247,0.12,wood),
        face('knob ' + side,0.036,0.04,0.056*side,-0.256,0.63,chrome),
        disc('bottle ' + side,0.078,0.16,(w/2-0.11)*side,0,0.785,side < 0 ? set.accent : '#407778'),
        disc('label ' + side,0.08,0.062,(w/2-0.11)*side,0,0.825,'#fef5e0'),
        disc('stopper ' + side,0.04,0.045,(w/2-0.11)*side,0,0.945,chrome),
        disc('handle ' + side,0.048,0.08,0.12*side,0.18,0.785,chrome),
      ]),
    ],
  }
}
`

export default text
