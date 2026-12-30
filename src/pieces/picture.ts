/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 2,
    default: 1.2,
    description: 'Including the frame and mount',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Setting sun',
  },
  night: {
    type: 'boolean',
    default: false,
    description: 'Moonlight over the hills',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A framed print of the sun over layered hills, in a deep paper mount',
  roles: ['picture'],
  tags: ['paper', 'midcentury'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 2, default: 1.2, description: 'Including the frame and mount' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Setting sun' },
  night: { type: 'boolean', default: false, description: 'Moonlight over the hills' },
} as const

export default function picture(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width, h = w * 0.72
  const sky = set.night ? '#233447' : dice.pick('sky', ['#f5d399','#a6cacc','#f6bc9e'])
  const colors = dice.pick('hills', [
    ['#979489','#506278','#283344'], ['#cb8053','#953d2b','#552b35'], ['#83998a','#316663','#18363d'],
  ])
  return {
    name: 'Landscape',
    lift: 1.52 - h / 2,
    parts: [
      part('frame', { shape: 'box', size: [w,0.04,h], surface: 'wood:' + set.wood }),
      part('mount', { shape: 'box', size: [w-0.045,0.006,h-0.045], at: [0,-0.021,0.0225], surface: '#fff9ee' }),
      part('sky', { shape: 'box', size: [w*0.81,0.004,h*0.76], at: [0,-0.025,h*0.12], surface: sky }),
      part('sun', {
        shape: 'cylinder', size: [w*0.19,w*0.19,0.004], rotate: [90,0,0],
        at: [dice.between('sun', -0.25, 0.25)*w,-0.027,h*0.65], surface: set.night ? '#fff1be' : set.accent,
      }),
      colors.map((surface,i) => {
        const peak = dice.between('peak ' + i,-0.31,0.31)*w
        const base = h * (0.41 - i * 0.105)
        const top = base + dice.between('rise ' + i,0.12,0.24)*h
        const x = w*0.405
        return part('ridge ' + i, {
          shape: 'outline', thick: 0.004, at: [0,-0.033-i*0.004,0], surface,
          outline: [[-x,h*0.12],[x,h*0.12],[x,base],[peak,top],[-x,base]],
        })
      }),
    ],
  }
}
`

export default text
