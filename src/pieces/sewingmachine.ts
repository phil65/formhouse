/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  metal: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#3b3d40',
    description: 'Enamel casting',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Spool and ornament',
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
    description: 'Work in hand',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A cast sewing machine with a hand wheel, thread, needle and cloth under the foot',
  roles: ['sewing'],
  tags: ['metal', 'victorian'],
} as const

export const options = {
  metal: { type: 'string', means: 'color', format: 'color', default: '#3b3d40', description: 'Enamel casting' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Spool and ornament' },
  fabric: { type: 'string', format: 'color', default: '#6f8a80', description: 'Work in hand' },
} as const

export default function sewingmachine(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const disc = (name: string, diameter: number, h: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,h], at: [x,y,z], surface })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const enamel = 'metal:' + set.metal, brass = 'metal:#bf8842'
  return {
    name: 'Sewing machine',
    parts: [
      box('bed',0.61,0.27,0.04,0,0,0,enamel,true),
      box('plate',0.13,0.18,0.006,-0.165,0,0.04,brass,true),
      part('work', { shape: 'box', size: [0.24,0.26,0.005], at: [-0.168,0,0.046], rotate: -9, surface: 'checked:' + set.fabric }),
      part('arm', {
        shape: 'outline', thick: 0.116, round: 0.015, surface: enamel,
        outline: [[0.08,0.04],[0.23,0.04],[0.23,0.32],[-0.22,0.32],[-0.22,0.16],[-0.12,0.16],
          [-0.12,0.23],[0.05,0.23],[0.08,0.19]],
      }),
      box('inlay',0.37,0.006,0.012,0,-0.059,0.282,set.accent),
      face('dial',0.073,0.018,0.153,-0.058,0.15,brass),
      part('wheel', { shape: 'ring', size: [0.038,0.21,0.21], thick: 0.02, at: [0.265,0,0.17], surface: enamel }),
      part('spokes', { shape: 'box', size: [0.02,0.19,0.018], at: [0.265,0,0.266], surface: brass }),
      box('axle',0.09,0.035,0.035,0.25,0,0.258,brass),
      disc('needle',0.008,0.12,-0.17,0,0.05,brass),
      box('foot',0.032,0.047,0.009,-0.17,0,0.051,brass),
      disc('bobbin',0.05,0.078,0.14,0,0.32,set.accent),
      disc('cap',0.062,0.009,0.14,0,0.398,brass),
      part('thread', { shape: 'tube', thick: 0.003, path: [[0.14,-0.02,0.38],[-0.17,-0.059,0.32],[-0.17,-0.059,0.18],[-0.17,0,0.06]], surface: set.accent }),
    ],
  }
}
`

export default text
