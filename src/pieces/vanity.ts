/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.1,
    maximum: 1.6,
    multipleOf: 0.05,
    default: 1.3,
  },
  drawers: {
    type: 'integer',
    minimum: 0,
    maximum: 2,
    default: 1,
    description: 'On each side',
  },
  lights: {
    type: 'boolean',
    default: true,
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
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Perfume bottle',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A dressing table with an oval mirror, perfume bottles and optional globe lights',
  roles: ['desk', 'mirror'],
  tags: ['wood', 'glass', 'elegant'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.1, maximum: 1.6, multipleOf: 0.05, default: 1.3 },
  drawers: { type: 'integer', minimum: 0, maximum: 2, default: 1, description: 'On each side' },
  lights: { type: 'boolean', default: true },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Perfume bottle' },
} as const

export default function vanity(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, drawers, lights } = set
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const w = (width-0.64)/2, low = 0.73-0.11*drawers
  const x = width/2-0.09, post = 0.335
  const drawer = (side: number, i: number) => {
    const name = (side < 0 ? 'left ' : 'right ') + (i+1)
    const joint: Joint = { name, by: [0,-0.295,0] }
    return group(name, { at: [side*(0.29+w/2),0,low+i*0.11], parts: [
      part('front', { shape: 'box', size: [w-0.006,0.02,0.103], at: [0,-0.21,0.004], round: 0.005, surface: wood, joint }),
      part('tray', { shape: 'box', size: [w-0.048,0.38,0.088], at: [0,-0.01,0.01], surface: wood, joint,
        cut: [{ shape: 'box', size: [w-0.072,0.356,0.1], at: [0,-0.01,0.022] }] }),
      part('pull', { shape: 'sphere', size: [0.029,0.035,0.029], at: [0,-0.235,0.041], surface: metal, joint }),
    ] })
  }
  return {
    name: 'Dressing table',
    parts: [
      part('top', { shape: 'box', size: [width,0.5,0.035], at: [0,0,0.73], bevel: 0.007, rest: true, surface: wood }),
      part('leg', { shape: 'cylinder', size: [0.033,0.033,low-0.02], top: 1.65, at: [x,0.15,0], mirror: 'xy', surface: wood }),
      part('rail', { shape: 'box', size: [w,0.42,0.02], at: [0.29+w/2,0,low-0.02], mirror: 'x', surface: wood }),
      drawers > 0 && [
        part('back', { shape: 'box', size: [w,0.02,0.73-low], at: [0.29+w/2,0.2,low], mirror: 'x', surface: wood }),
        [0.3,0.28+w].map((at,i) => part('side ' + i, { shape: 'box', size: [0.02,0.39,0.73-low],
          at: [at,-0.005,low], mirror: 'x', surface: wood })),
        [-1,1].map(side => Array.from({ length: drawers }, (_,i) => drawer(side,i))),
      ],
      put('mirror', { from: 'mirror', options: { width: 0.6, oval: true, ledge: false, wood: set.wood, metal: set.metal },
        at: [0,0.17,0.805] }),
      part('post', { shape: 'cylinder', size: [0.035,0.035,0.53], at: [post,0.17,0.765], mirror: 'x', surface: wood }),
      part('pin', { shape: 'tube', path: [[0.297,0.17,1.23],[0.365,0.17,1.23]], thick: 0.021, mirror: 'x', surface: metal }),
      lights && [
        part('stem', { shape: 'cylinder', size: [0.018,0.018,0.422], at: [x,0.12,0.765], mirror: 'x', surface: metal }),
        part('socket', { shape: 'cylinder', size: [0.047,0.047,0.035], at: [x,0.12,1.187], mirror: 'x', surface: metal }),
        part('light', { shape: 'sphere', size: [0.12,0.12,0.12], at: [x,0.12,1.216], mirror: 'x', glow: true, surface: '#fff0bd' }),
      ],
      [set.accent,'#749e98'].map((color,i) => group('perfume ' + i, { at: [x-i*0.085,-0.075+i*0.04,0.765], parts: [
        part('bottle', { shape: 'box', size: [0.069,0.046,0.07+i*0.036], round: 0.012, surface: color }),
        part('cap', { shape: 'cylinder', size: [0.03,0.03,0.024], at: [0,0,0.07+i*0.036], surface: metal }),
      ] })),
    ],
  }
}
`

export default text
