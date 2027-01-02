/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Veneer',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pickup and platter',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Record label',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'Speaker grille',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A turntable with a pickup arm between two cloth fronted loudspeakers on a record cabinet',
  roles: ['display'],
  tags: ['midcentury', 'wood'],
} as const

export const options = {
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Veneer' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pickup and platter' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Record label' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Speaker grille' },
} as const

export default function recordplayer(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const wood = 'wood:' + set.wood, steel = 'metal:' + set.metal
  return {
    name: 'Listening station',
    parts: [
      part('legs', { shape: 'cylinder', size: [0.048,0.048,0.18], top: 1.4, at: [0.46,0.168,0], mirror: 'xy', surface: wood }),
      box('cabinet',1.14,0.49,0.59,0,0,0.18,wood),
      box('top',1.18,0.52,0.032,0,0,0.77,wood,true),
      box('doors',1.1,0.024,0.53,0,-0.244,0.208,'#49362e'),
      [-1,1].map(s => [
        box('pull ' + s,0.028,0.044,0.14,0.052*s,-0.265,0.4,'metal:#bd884e'),
        box('speaker ' + s,0.267,0.33,0.49,0.427*s,0,0.802,wood,true),
        box('cloth ' + s,0.243,0.025,0.46,0.427*s,-0.166,0.817,'fabric:' + set.fabric),
        face('woofer ' + s,0.185,0.01,0.427*s,-0.177,0.958,'#252629'),
        face('cone ' + s,0.078,0.018,0.427*s,-0.186,0.958,'#47484a'),
        face('tweeter ' + s,0.077,0.01,0.427*s,-0.177,1.175,'#252629'),
      ]),
      box('deck',0.525,0.403,0.091,0,0,0.802,steel),
      disc('platter',0.32,0.025,-0.045,0,0.893,'metal:#ccc7c1'),
      disc('record',0.31,0.008,-0.045,0,0.918,'#191821'),
      disc('label',0.096,0.004,-0.045,0,0.926,set.accent),
      disc('pivot',0.035,0.09,0.193,0.13,0.893,'metal:#e4ddd0'),
      part('arm', { shape: 'tube', thick: 0.012, path: [[0.193,0.13,0.976],[0.147,-0.054,0.976],[0.06,-0.076,0.953]], surface: 'metal:#dedad3' }),
      box('pickup',0.036,0.026,0.035,0.061,-0.075,0.925,set.accent),
    ],
  }
}
`

export default text
