/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.2,
    description: 'Length of rails',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'Plain rolls',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Stripes and checks',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Bolts of patterned cloth on two rails with a shelf of folded linen',
  roles: ['sewing', 'shelf'],
  tags: ['cloth', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 1.8, multipleOf: 0.1, default: 1.2, description: 'Length of rails' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Plain rolls' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Stripes and checks' },
} as const

export default function clothrack(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const w = set.width, wood = 'wood:' + set.wood
  const n = Math.floor((w-0.09)/0.18)
  return {
    name: 'Bolts of cloth',
    parts: [
      part('end', { shape: 'box', size: [0.04,0.46,1.92], at: [w/2-0.02,0,0], mirror: 'x', surface: wood }),
      box('back',w-0.08,0.028,1.91,0,0.216,0,wood),
      [0.08,1.46,1.88].map(z => box('board ' + z,w,0.46,0.04,0,0,z,wood,true)),
      [0,1].map(row => Array.from({ length: n }, (_,i) => {
        const id = row + '-' + i
        const x = (i-(n-1)/2)*(w-0.09)/n
        const y = row ? 0.102 : -0.105
        const h = dice.between('length ' + id,0.84,1.23)+row*0.08
        const colour = dice.pick('dye ' + id,[set.fabric,set.accent,'#385879','#a34148','#d0a153','#ebe1cb'])
        const weave = dice.pick('weave ' + id,['stripes','fabric','checked'])
        return [
          disc('bolt ' + id,0.17,h,x,y,0.12,weave + ':' + colour),
          disc('core ' + id,0.05,0.034,x,y,h+0.12,'#b28562'),
          disc('band ' + id,0.172,0.053,x,y,0.44,'#e3cfad'),
        ]
      })),
      (w < 1.1 ? [0] : [-1,1]).map(side => put('linen ' + side, { from: 'linen', options: { count: 4, accent: set.fabric }, at: [side*w*0.24,0,1.5] })),
    ],
  }
}
`

export default text
