/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  columns: {
    type: 'integer',
    minimum: 3,
    maximum: 8,
    default: 5,
    description: 'Drawers across',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Drawer fronts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Cabinet frame',
  },
  bottles: {
    type: 'boolean',
    default: true,
    description: 'Bottles along the top',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bank of labelled medicine drawers with brass pulls and a top shelf of amber bottles',
  roles: ['dresser', 'shelf'],
  tags: ['victorian', 'wood'],
} as const

export const options = {
  columns: { type: 'integer', minimum: 3, maximum: 8, default: 5, description: 'Drawers across' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Drawer fronts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Cabinet frame' },
  bottles: { type: 'boolean', default: true, description: 'Bottles along the top' },
} as const

export default function apothecary(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const n = set.columns, w = n*0.26+0.06
  const wood = 'wood:' + set.wood
  const brass = 'metal:#ca9a4f'
  const row = (i: number) => {
    const z = 0.12+i*0.186
    const repeat = { count: n, step: [0.26,0,0] as [number,number,number] }
    const x = (1-n)*0.13
    return [
      part('drawer ' + i, { shape: 'box', size: [0.252,0.045,0.177], at: [x,-0.222,z], repeat, surface: wood }),
      part('rim ' + i, { shape: 'box', size: [0.126,0.012,0.05], at: [x,-0.247,z+0.102], repeat, surface: brass }),
      part('label ' + i, { shape: 'box', size: [0.11,0.009,0.037], at: [x,-0.252,z+0.108], repeat, surface: '#fbefd0' }),
      part('pull ' + i, { shape: 'sphere', size: [0.04,0.05,0.04], at: [x,-0.259,z+0.03], repeat, surface: brass }),
    ]
  }
  return {
    name: 'Apothecary drawers',
    parts: [
      box('case',w,0.43,1.8,0,0,0,'metal:' + set.metal),
      box('skirt',w+0.025,0.51,0.1,0,-0.022,0,wood),
      box('cornice',w+0.045,0.53,0.062,0,-0.024,1.8,wood,true),
      Array.from({ length: 9 }, (_,i) => row(i)),
      set.bottles && Array.from({ length: n }, (_,i) => {
        const x = (i-(n-1)/2)*0.26
        const h = dice.between('glass ' + i,0.17,0.255)
        return [
          disc('jar ' + i,0.137,h,x,0,1.862,i%3 ? '#98471d' : '#426b5d'),
          disc('band ' + i,0.14,0.073,x,0,1.92,'#ffefcc'),
          disc('lid ' + i,0.11,0.036,x,0,1.862+h,brass),
        ]
      }),
    ],
  }
}
`

export default text
