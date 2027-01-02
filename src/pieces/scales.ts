/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'Enamel',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Dial surround',
  },
  fruit: {
    type: 'boolean',
    default: false,
    description: 'Apples in the pan',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'Counter scales with a graduated dial and a metal pan',
  roles: ['scales'],
  tags: ['metal', 'midcentury'],
} as const

export const options = {
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'Enamel' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Dial surround' },
  fruit: { type: 'boolean', default: false, description: 'Apples in the pan' },
} as const

export default function scales(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const enamel = 'metal:' + set.accent
  const steel = 'metal:#b4bdbe'
  return {
    name: 'Shop scales',
    parts: [
      box('foot',0.33,0.28,0.05,0,0,0,enamel),
      box('pillar',0.17,0.19,0.32,0,0,0.05,enamel),
      face('case',0.29,0.17,0,0.042,0.2,'metal:' + set.metal),
      face('dial',0.25,0.012,0,-0.127,0.2,'#fff6df'),
      Array.from({ length: 11 }, (_,i) => {
        const angle = (i-5)*0.4
        return face('mark ' + i,0.012,0.005,0.102*Math.sin(angle),-0.138,0.2+0.102*Math.cos(angle),'#282529')
      }),
      part('needle', { shape: 'tube', thick: 0.009, path: [[0,-0.143,0.2],[set.fruit ? 0.046 : -0.083,-0.143,0.254]], surface: '#c33921' }),
      disc('pin',0.043,0.04,0,0,0.37,steel),
      part('pan', { shape: 'cylinder', size: [0.25,0.25,0.06], top: 1.55, at: [0,0,0.41], surface: steel, rest: true }),
      set.fruit && [-1,0,1].map(i => part('apple ' + i, {
        shape: 'sphere', size: [0.115,0.11,0.12], at: [i*0.09,i ? 0.038 : -0.06,0.47], surface: i ? '#b53027' : '#9aaf43',
      })),
    ],
  }
}
`

export default text
