/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  canvasWidth: {
    type: 'number',
    minimum: 0.6,
    maximum: 1.2,
    multipleOf: 0.05,
    default: 0.95,
  },
  ledgeHeight: {
    type: 'number',
    minimum: 0.52,
    maximum: 0.92,
    multipleOf: 0.02,
    default: 0.76,
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  subject: {
    type: 'string',
    enum: ['auto', 'hills', 'fields', 'portrait', 'still', 'city', 'sea'],
    default: 'hills',
  },
  night: {
    type: 'boolean',
    default: false,
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A studio easel with a picture between an adjustable shelf and a sliding clamp',
  roles: ['picture'],
  tags: ['wood', 'paper'],
} as const

export const options = {
  canvasWidth: { type: 'number', minimum: 0.6, maximum: 1.2, multipleOf: 0.05, default: 0.95 },
  ledgeHeight: { type: 'number', minimum: 0.52, maximum: 0.92, multipleOf: 0.02, default: 0.76 },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  subject: { type: 'string', enum: ['auto','hills','fields','portrait','still','city','sea'], default: 'hills' },
  night: { type: 'boolean', default: false },
} as const

export default function easel(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { canvasWidth, ledgeHeight: z, subject, night } = set
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const head = z + 0.72*canvasWidth
  const screw = (name: string, high: number) => part(name, {
    shape: 'cylinder', size: [0.034,0.034,0.022], at: [0,-0.36,high], rotate: [90,0,0], surface: metal,
  })
  return {
    name: 'Easel',
    parts: [
      part('front legs', { shape: 'tube', path: [[0.38,-0.22,0],[0.06,-0.22,1.8]], thick: [0.05,0.044], foot: true, mirror: 'x', surface: wood }),
      part('lower brace', { shape: 'box', size: [0.68,0.024,0.07], at: [0,-0.186,0.34], surface: wood }),
      part('hinge block', { shape: 'box', size: [0.22,0.058,0.12], at: [0,-0.169,1.65], round: 0.006, surface: wood }),
      part('prop', { shape: 'tube', path: [[0,0.34,0],[0,-0.14,1.71]], thick: [0.055,0.04], foot: true, surface: wood }),
      part('hinge', { shape: 'tube', path: [[-0.06,-0.13,1.71],[0.06,-0.13,1.71]], thick: 0.034, surface: metal }),
      part('mast', { shape: 'box', size: [0.065,0.044,1.62], at: [0,-0.22,0.34], round: 0.004, surface: wood }),
      part('shelf', { shape: 'box', size: [0.74,0.118,0.045], at: [0,-0.301,z-0.045], round: 0.005, surface: wood }),
      screw('shelf screw',z-0.023),
      put('canvas', { from: 'picture', options: { width: canvasWidth, wood: set.wood, motif: subject, night }, at: [0,-0.27,z] }),
      part('clamp', { shape: 'box', size: [0.145,0.118,0.05], at: [0,-0.301,head], round: 0.006, surface: wood }),
      screw('clamp screw',head+0.025),
    ],
  }
}
`

export default text
