/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  serving: {
    type: 'string',
    enum: ['meal', 'plates', 'dough'],
    default: 'meal',
    description: 'What is on the board',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Board and pin',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Glaze of the bowls',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A kitchen board with dough and a rolling pin, a plated meal or a stack of crockery',
  roles: ['cooking', 'ornament'],
  tags: ['wood', 'plain'],
} as const

export const options = {
  serving: { type: 'string', enum: ['meal', 'plates', 'dough'], default: 'meal', description: 'What is on the board' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Board and pin' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Glaze of the bowls' },
} as const

export default function dishes(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const wood = 'wood:' + set.wood
  const cream = 'ceramic:#fff4da'
  const dough = set.serving === 'dough'
  const meal = set.serving === 'meal'
  return {
    name: 'Kitchen board',
    parts: [
      box('board',0.71,0.45,0.032,0,0,0,wood,true),
      dough ? [
        part('dough', { shape: 'sphere', size: [0.43,0.248,0.14], at: [0,0.067,0.032], surface: '#f5da99' }),
        part('pin', { shape: 'tube', thick: 0.083, path: [[-0.23,-0.134,0.0735],[0.23,-0.134,0.0735]], surface: wood }),
        part('grips', { shape: 'tube', thick: 0.038, path: [[-0.33,-0.134,0.0735],[0.33,-0.134,0.0735]], surface: '#814329' }),
      ] : [
        part('plates', { shape: 'cylinder', size: [0.285,0.285,0.026], top: 1.1, at: [-0.166,0,0.032], surface: cream,
          repeat: { count: meal ? 2 : 8, step: [0,0,0.026] }, rest: true }),
        part('bowl', { shape: 'body', hollow: 0.012, at: [0.167,0,0.032], surface: 'ceramic:' + set.accent,
          sections: [[0,0.14,0.14],[0.07,0.224,0.224],[0.135,0.25,0.25]] }),
        meal && [
          disc('soup',0.202,0.064,0.167,0,0.077,'#c87a28'),
          [-1,1].map(s => part('roll ' + s, { shape: 'sphere', size: [0.11,0.18,0.092],
            at: [-0.166+s*0.055,0,0.084], surface: '#b87130' })),
        ],
      ],
    ],
  }
}
`

export default text
