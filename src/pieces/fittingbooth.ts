/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Partition finish',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Curtain cloth',
  },
  open: {
    type: 'number',
    minimum: 0,
    maximum: 0.8,
    multipleOf: 0.1,
    default: 0.3,
    description: 'How far the curtain is drawn',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A changing booth with a curtain on a rail, a mirror and a hook inside',
  roles: ['curtain', 'mirror'],
  tags: ['cloth', 'wood'],
} as const

export const options = {
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Partition finish' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Curtain cloth' },
  open: { type: 'number', minimum: 0, maximum: 0.8, multipleOf: 0.1, default: 0.3, description: 'How far the curtain is drawn' },
} as const

export default function fittingbooth(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const wood = 'wood:' + set.wood
  return {
    name: 'Fitting booth',
    parts: [
      box('back',1.18,0.04,2.28,0,0.56,0,wood),
      part('return', { shape: 'box', size: [0.04,1.12,2.28], at: [0.57,-0.02,0], mirror: 'x', surface: wood }),
      box('rail',1.1,0.06,0.13,0,-0.405,2.15,wood),
      box('peg',0.09,0.036,0.036,0.512,0.2,1.72,'metal:#bf934c'),
      put('curtain', { from: 'curtain', options: { width: 1.06, open: set.open, drop: 2.1, soft: set.soft }, at: [0,-0.5,0.09] }),
      put('glass', { from: 'mirror', options: { width: 0.6, length: 'full', ledge: false }, at: [0,0.526,0.35] }),
    ],
  }
}
`

export default text
