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
    description: 'Spot colour',
  },
  night: {
    type: 'boolean',
    default: false,
    description: 'Dark ground and moonlight',
  },
  motif: {
    type: 'string',
    enum: ['auto', 'hills', 'fields', 'portrait', 'still', 'city', 'sea'],
    default: 'auto',
    description: 'Subject of the print, chosen by seed if auto',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A framed print in a deep paper mount, from a portrait to a city skyline',
  roles: ['picture'],
  tags: ['paper', 'midcentury'],
  mass: 5,
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 2, default: 1.2, description: 'Including the frame and mount' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Spot colour' },
  night: { type: 'boolean', default: false, description: 'Dark ground and moonlight' },
  motif: { type: 'string', enum: ['auto','hills','fields','portrait','still','city','sea'], default: 'auto', description: 'Subject of the print, chosen by seed if auto' },
} as const

export default function picture(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const w = set.width, h = w * 0.72
  const subject = set.motif === 'auto' ? dice.pick('subject', options.motif.enum.slice(1)) : set.motif
  const sky = set.night ? '#233447' : dice.pick('sky', ['#f5d399','#a6cacc','#f6bc9e'])
  const [light,mid,dark] = dice.pick('ink', [
    ['#979489','#506278','#283344'], ['#cb8053','#953d2b','#552b35'], ['#83998a','#316663','#18363d'],
  ] as const)
  const white = '#fff1cc', gold = set.night ? white : set.accent
  // Draw on a unit rectangle. Each coat of ink reaches a fraction further out from the paper.
  const x = (u: number) => w * 0.81 * (u-0.5)
  const z = (v: number) => h * (0.12 + v*0.76)
  let layer = 0
  const cut = (name: string, surface: string, points: [number,number][]) => {
    const thick = 0.002 + 0.0006 * layer++
    return part(name, {
      shape: 'outline', thick, at: [0,-0.026-thick/2,0], surface,
      outline: points.map(([u,v]) => [x(u),z(v)]),
    })
  }
  const field = (name: string, ink: string, a: number, b: number, c: number, d: number) =>
    cut(name, ink, [[a,b],[c,b],[c,d],[a,d]])
  const disc = (name: string, surface: string, u: number, v: number, diameter: number) => {
    const size = diameter*h*0.76
    return part(name, {
      shape: 'cylinder', size: [size,size,0.002+0.0006*layer++], rotate: [90,0,0], at: [x(u),-0.026,z(v)], surface,
    })
  }
  const offset = dice.between('offset',0.32,0.65)
  const print = () => {
    if (subject === 'fields') return [
      field('left', mid, 0,0,offset,1),
      field('right', dark, offset,0,1,0.42),
      disc('circle', gold, offset,0.52,0.65),
      field('line', white, 0.15,0.26,0.93,0.29),
    ]
    if (subject === 'portrait') return [
      field('shadow', light, 0.7,0,1,1),
      disc('hair', dark, 0.45,0.63,0.66),
      cut('profile', dice.pick('face',['#e99467','#b96845','#edb78a']), [[0.38,0.23],[0.54,0.23],[0.54,0.42],[0.61,0.42],[0.61,0.54],[0.67,0.54],[0.6,0.77],[0.45,0.71]]),
      disc('eye', dark, 0.56,0.65,0.04),
      disc('earring', gold, 0.43,0.5,offset*0.2),
      cut('coat', mid, [[0.1,0],[0.86,0],[0.77,0.21],[0.55,0.34],[0.36,0.34],[0.19,0.23]]),
    ]
    if (subject === 'still') return [
      field('table', mid, 0,0,1,0.35),
      cut('bottle', dark, [[0.23,0.24],[0.42,0.24],[0.42,0.65],[0.36,0.73],[0.36,0.69+offset*0.43],[0.29,0.69+offset*0.43],[0.29,0.73],[0.23,0.65]]),
      field('label', white, 0.23,0.35,0.42,0.55),
      disc('orange', set.accent, 0.58,0.42,0.31),
      disc('apple', '#bb4133', 0.74,0.4,0.25),
      cut('bowl', white, [[0.52,0.15],[0.77,0.15],[0.9,0.4],[0.39,0.4]]),
    ]
    if (subject === 'city') return [
      disc('sun', gold, offset,0.74,0.4),
      Array.from({ length: 7 }, (_,i) => {
        const top = dice.between('roof ' + i,0.24,0.89)
        return [
          field('tower ' + i, i%2 ? mid : dark, i/7,0,(i+1)/7,top),
          field('window ' + i, i%3 ? white : set.accent, (i+0.23)/7,top-0.15,(i+0.56)/7,top-0.07),
        ]
      }),
    ]
    if (subject === 'sea') return [
      field('water', '#326878', 0,0,1,0.48),
      cut('wake', '#75b6b1', [[0,0.06],[1,0.21],[1,0.29]]),
      cut('hull', dark, [[0.33,0.28],[0.64,0.28],[0.75,0.39],[0.26,0.39]]),
      cut('sail', white, [[0.29,0.42],[0.52,0.42],[0.52,0.68+0.44*offset]]),
      cut('jib', set.accent, [[0.55,0.42],[0.73,0.42],[0.55,0.6+0.44*offset]]),
    ]
    return [
      disc('sun', gold, offset,0.7,0.36),
      [light,mid,dark].map((ink,i) => {
        const base = 0.38 - i*0.14
        return cut('ridge ' + i, ink, [[0,0],[1,0],[1,base],[dice.between('peak ' + i,0.1,0.9),base+0.27],[0,base]])
      }),
    ]
  }
  return {
    name: 'Print',
    lift: 1.52 - h/2,
    parts: [
      part('frame', { shape: 'box', size: [w,0.04,h], surface: 'wood:' + set.wood }),
      part('mount', { shape: 'box', size: [w-0.045,0.006,h-0.045], at: [0,-0.021,0.0225], surface: '#fff9ee' }),
      part('paper', { shape: 'box', size: [w*0.81,0.004,h*0.76], at: [0,-0.025,h*0.12], surface: sky }),
      print(),
    ],
  }
}
`

export default text
