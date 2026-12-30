/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  stacked: {
    type: 'boolean',
    default: false,
    description: 'Dryer on top',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Steel trim',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Control stripe',
  },
  loaded: {
    type: 'boolean',
    default: true,
    description: 'Laundry in the drum',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A front loading washer with a coin slot, programme dial and optional dryer above',
  roles: ['laundry'],
  tags: ['metal', 'industrial'],
} as const

export const options = {
  stacked: { type: 'boolean', default: false, description: 'Dryer on top' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Steel trim' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Control stripe' },
  loaded: { type: 'boolean', default: true, description: 'Laundry in the drum' },
} as const

export default function coinwasher(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const box = (name: string, w: number, d: number, h: number, x: number, y: number, z: number, surface: string, rest = false) =>
    part(name, { shape: 'box', size: [w,d,h], at: [x,y,z], surface, rest })
  const face = (name: string, diameter: number, d: number, x: number, y: number, z: number, surface: string) =>
    part(name, { shape: 'cylinder', size: [diameter,diameter,d], at: [x,y,z], rotate: [90,0,0], surface })
  const steel = 'metal:' + set.metal
  const chrome = 'metal:#b3bfc5'
  const machine = (z: number) => [
    box('enamel ' + z,0.76,0.72,0.97,0,0,z,'metal:#f4f3ea',true),
    box('fascia ' + z,0.75,0.025,0.17,0,-0.37,z+0.74,set.accent),
    box('slot plate ' + z,0.16,0.035,0.11,-0.25,-0.39,z+0.77,chrome),
    box('slot ' + z,0.08,0.01,0.012,-0.25,-0.41,z+0.83,'#27242a'),
    box('timer ' + z,0.14,0.012,0.07,0,-0.384,z+0.79,'#193435'),
    part('time ' + z, { shape: 'text', text: String(dice.whole('time ' + z,12,56)), size: [0.08,0.01,0.045],
      at: [0,-0.392,z+0.805], surface: '#baf7cc' }),
    face('dial ' + z,0.1,0.045,0.245,-0.38,z+0.825,chrome),
    face('rim ' + z,0.59,0.038,0,-0.356,z+0.4,steel),
    face('trim ' + z,0.53,0.03,0,-0.39,z+0.4,chrome),
    face('drum ' + z,0.46,0.018,0,-0.418,z+0.4,'#203644'),
    set.loaded && [-1,1].map(side => part('wash ' + z + side, {
      shape: 'sphere', size: [0.23,0.047,0.13], at: [side*0.066,-0.433,z+0.265+side*0.018],
      surface: side < 0 ? '#7298a8' : '#c1d9d4',
    })),
    box('latch ' + z,0.052,0.068,0.145,0.25,-0.42,z+0.33,steel),
    box('kick ' + z,0.7,0.012,0.045,0,-0.36,z+0.028,steel),
  ]
  return { name: 'Coin laundry machine', parts: [machine(0), set.stacked && machine(0.97)] }
}
`

export default text
