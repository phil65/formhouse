/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  produce: {
    type: 'boolean',
    default: true,
    description: 'Tilted fruit stand instead of stacked shipping crates',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Slats',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'One variety of fruit',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Slatted packing boxes or a sloping greengrocer stand full of produce',
  roles: ['storage', 'display'],
  tags: ['wood', 'village'],
} as const

export const options = {
  produce: { type: 'boolean', default: true, description: 'Tilted fruit stand instead of stacked shipping crates' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Slats' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'One variety of fruit' },
} as const

export default function crates(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const wood = 'wood:' + set.wood
  const crate = (i: number) => {
    const z = i*0.32
    return [
      box('box ' + i,0.8,0.55,0.32,0,0,z,'wood:#795335',true),
      [0,1,2].map(j => part('slat ' + i + '-' + j, {
        shape: 'box', size: [0.8,0.025,0.085], at: [0,0.283,z+j*0.102+0.012], mirror: 'y', surface: wood,
      })),
      part('batten ' + i, { shape: 'box', size: [0.05,0.604,0.314], at: [0.34,0,z], mirror: 'x', surface: wood }),
      box('label ' + i,0.18,0.009,0.086,0.14,-0.3,z+0.14,'#ebe0c0'),
    ]
  }
  if (!set.produce) return { name: 'Packing crates', parts: [crate(0),crate(1),dice.chance('third',0.5) && crate(2)] }
  return {
    name: 'Fruit stand',
    parts: [
      part('side', { shape: 'outline', outline: [[-0.32,0],[0.32,0],[0.32,1.19],[-0.32,0.87]],
        rotate: 90, thick: 0.035, at: [0.57,0,0], mirror: 'x', surface: wood }),
      box('skirt',1.14,0.04,0.58,0,-0.29,0.1,wood),
      part('bed', { shape: 'outline', outline: [[-0.32,0.65],[0.32,0.97],[0.32,1.06],[-0.32,0.74]],
        rotate: 90, thick: 1.14, surface: 'wood:#775138' }),
      box('lip',1.16,0.035,0.16,0,-0.315,0.7,wood),
      box('back',1.16,0.035,0.18,0,0.315,1.02,wood),
      [-1,1].map(s => part('divider ' + s, { shape: 'outline', outline: [[-0.31,0.72],[0.31,1.03],[0.31,1.19],[-0.31,0.88]],
        rotate: 90, thick: 0.02, at: [0.184*s,0,0], surface: wood })),
      [-1,0,1].map(i => {
        const fruit = i < 0 ? '#a6b844' : i ? set.accent : '#cc3f28'
        return Array.from({ length: 15 }, (_,j) => {
          const y = (Math.floor(j/3)-2)*0.116
          return part('fruit ' + i + '-' + j, { shape: 'sphere', size: [0.115,0.119,0.125],
            at: [i*0.375+(j%3-1)*0.114,y,0.898+y*0.5], surface: fruit })
        })
      }),
    ],
  }
}
`

export default text
