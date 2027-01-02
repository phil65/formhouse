/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1,
    maximum: 2.2,
    multipleOf: 0.1,
    default: 1.6,
    description: 'Length of case',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Plinth and trim',
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'Enamel front',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A glass bakery case with brass mullions, iced cakes and fruit tarts',
  roles: ['bakery', 'display'],
  tags: ['glass', 'city'],
} as const

export const options = {
  width: { type: 'number', minimum: 1, maximum: 2.2, multipleOf: 0.1, default: 1.6, description: 'Length of case' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Plinth and trim' },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'Enamel front' },
} as const

export default function cakecase(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const w = set.width, wood = 'wood:' + set.wood
  const n = Math.floor((w-0.1)/0.38)
  const brass = 'metal:#ba9557'
  const cake = (row: number, i: number) => {
    const id = row + '-' + i
    const x = (i-(n-1)/2)*(w-0.1)/n, z = 0.62+row*0.285
    const fruit = dice.pick('topping ' + id,['#bb2934','#413255','#e88123'])
    const h = dice.pick('layers ' + id,[0.065,0.12,0.145])
    return [
      disc('plate ' + id,0.354,0.018,x,0,z,'#fff6df'),
      disc('sponge ' + id,0.303,h,x,0,z+0.018,'#d58a45'),
      disc('filling ' + id,0.305,0.017,x,0,z+h*0.53,fruit),
      disc('icing ' + id,0.314,0.024,x,0,z+0.018+h,i%2 ? '#f5c2a9' : '#f7e9c2'),
      Array.from({ length: 6 }, (_,j) => {
        const a = j*Math.PI/3
        return part('berry ' + id + '-' + j, { shape: 'sphere', size: [0.055,0.055,0.046],
          at: [x+0.112*Math.cos(a),0.112*Math.sin(a),z+h+0.038], surface: fruit })
      }),
    ]
  }
  return {
    name: 'Cake case',
    parts: [
      box('foot',w-0.08,0.54,0.09,0,0,0,wood),
      box('base',w,0.61,0.5,0,0,0.09,set.accent),
      box('board',w,0.63,0.03,0,0,0.59,'marble',true),
      part('corner', { shape: 'box', size: [0.03,0.03,0.86], at: [w/2-0.017,0.287,0.62], mirror: 'xy', surface: brass }),
      box('pane',w-0.04,0.012,0.86,0,-0.294,0.62,'glass'),
      part('end', { shape: 'box', size: [0.012,0.56,0.86], at: [w/2-0.014,0,0.62], mirror: 'x', surface: 'glass' }),
      [0,1,2].map(row => {
        const z = 0.62+(row+1)*0.285
        return [
          box('shelf ' + row,w,0.6,0.018,0,0,z-0.018,'glass',true),
          box('edging ' + row,w,0.025,0.031,0,-0.301,z-0.031,brass),
          Array.from({ length: n }, (_,i) => cake(row,i)),
        ]
      }),
    ],
  }
}
`

export default text
