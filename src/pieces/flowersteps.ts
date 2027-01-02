/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.9,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.3,
    description: 'Length of steps',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Treads',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Tin buckets',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'One colour of blooms',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A stepped stand of deep buckets of long stemmed cut flowers',
  roles: ['display'],
  tags: ['metal', 'village'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 1.8, multipleOf: 0.1, default: 1.3, description: 'Length of steps' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Treads' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Tin buckets' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'One colour of blooms' },
} as const

export default function flowersteps(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const w = set.width, n = Math.floor(w/0.32)
  const bucket = (j: number, i: number) => {
    const id = j + '-' + i
    const x = (i-(n-1)/2)*w/n, y = (j-1)*0.324, z = 0.18+0.28*j
    const hue = dice.pick('bunch ' + id,[set.accent,'#db4974','#fcbf34','#c53223','#ad82d5','#ffefcc'])
    return [
      part('pail ' + id, { shape: 'cylinder', size: [0.17,0.17,0.31], top: 1.36, at: [x,y,z], surface: 'metal:' + set.metal }),
      disc('lip ' + id,0.24,0.018,x,y,z+0.3,'metal:#abbbb3'),
      Array.from({ length: 7 }, (_,k) => {
        const a = k*Math.PI/3
        const dx = k === 6 ? 0 : 0.104*Math.cos(a), dy = k === 6 ? 0 : 0.104*Math.sin(a)
        const top = z+dice.between('stem ' + id + k,0.57,0.7)
        const key = id + '-' + k
        return [
          part('stem ' + key, { shape: 'tube', thick: 0.012, path: [[x+dx/2,y+dy/2,z+0.29],[x+dx,y+dy,top]], surface: '#447039' }),
          part('leaf ' + key, { shape: 'sphere', size: [0.064,0.05,0.23], at: [x+dx*0.72,y+dy*0.72,z+0.31], surface: '#528248' }),
          part('flower ' + key, { shape: 'sphere', size: [0.103,0.103,0.099], at: [x+dx,y+dy,top-0.038], surface: k === 6 ? '#fff7de' : hue }),
        ]
      }),
    ]
  }
  return {
    name: 'Flower steps',
    parts: [0,1,2].map(j => [
      box('step ' + j,w,0.324,0.18+0.28*j,0,(j-1)*0.324,0,'wood:' + set.wood,true),
      Array.from({ length: n }, (_,i) => bucket(j,i)),
    ]),
  }
}
`

export default text
