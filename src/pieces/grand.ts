/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  depth: {
    type: 'number',
    minimum: 1.65,
    maximum: 2.8,
    multipleOf: 0.05,
    default: 2.1,
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#19181b',
    description: 'Case lacquer',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pedals, hinges and ferrules',
  },
  score: {
    type: 'boolean',
    default: true,
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A grand piano with a hinged lid and key cover, three pedals and an open score',
  roles: ['piano'],
  tags: ['wood', 'elegant'],
} as const

export const options = {
  depth: { type: 'number', minimum: 1.65, maximum: 2.8, multipleOf: 0.05, default: 2.1 },
  paint: { type: 'string', means: 'color', format: 'color', default: '#19181b', description: 'Case lacquer' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pedals, hinges and ferrules' },
  score: { type: 'boolean', default: true },
} as const

export default function grand(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const paint = 'lacquer:' + set.paint, metal = 'metal:' + set.metal
  const back = set.depth/2, front = -back, a = front+0.46, span = back-a
  const rim: P2[] = [
    [-0.75,a],[0.75,a],[0.75,a+0.17*span],[0.738,a+0.24*span],[0.69,a+0.31*span],
    [0.59,a+0.37*span],[0.43,a+0.42*span],[0.27,a+0.48*span],[0.17,a+0.55*span],
    [0.111,a+0.65*span],[0.075,back-0.31],
    ...arcPoints({center:[-0.3375,back-0.29],radius:[0.4125,0.29],from:0,to:180,steps:24}),
  ]
  const lid: Joint = { name: 'lid', axis: 'y', at: [-0.75,0,0.965], turn: -38 }
  const cover: Joint = { name: 'key cover', axis: 'x', at: [0,front+0.22,0.778], turn: -90 }
  const pitch = 0.0235
  const leg = (name: string, x: number, y: number) => group(name, { at: [x,y,0], parts: [
    part('caster', { shape: 'wheel', size: [0.056,0.026,0.056], spokes: 0, surface: '#292423', accent: 'brass' }),
    part('ferrule', { shape: 'box', size: [0.054,0.054,0.054], at: [0,0,0.05], bevel: 0.004, surface: metal }),
    part('leg', { shape: 'box', size: [0.052,0.052,0.532], at: [0,0,0.104], top: 1.96, surface: paint }),
  ] })
  return {
    name: 'Grand piano',
    parts: [
      leg('bass',-0.657,front+0.29),leg('treble',0.657,front+0.29),leg('tail',-0.38,back-0.17),
      part('soundboard', { shape: 'outline', flat: true, outline: rim, thick: 0.072, at: [0,0,0.636], surface: 'wood:#cf9956' }),
      part('case', { shape: 'outline', flat: true, outline: rim, holes: [offset(rim,-0.05)], thick: 0.257, at: [0,0,0.708], surface: paint }),
      part('plate', { shape: 'outline', flat: true, outline: offset(rim,-0.05), thick: 0.07, at: [0,0,0.708], surface: 'brass' }),
      Array.from({ length: 32 }, (_,i) => {
        const x = -0.6+i*0.038
        const end = a+span*(i<15 ? 0.75-i*0.012 : 0.4-(i-15)*0.012)
        return part('string '+i, { shape: 'tube', path: [[x,a+0.09,0.78],[x,end,0.78]], thick: 0.004, surface: i<10 ? 'copper' : metal })
      }),
      part('lid', { shape: 'outline', flat: true, outline: rim, thick: 0.027, at: [0,0,0.965], bevel: 0.004, surface: paint, joint: lid }),
      part('hinge', { shape: 'tube', path: [[-0.75,a+0.12,0.965],[-0.75,back-0.39,0.965]], thick: 0.018, surface: metal }),
      part('bed', { shape: 'box', size: [1.5,0.46,0.074], at: [0,front+0.23,0.636], round: 0.006, surface: paint }),
      part('cheeks', { shape: 'box', size: [0.12,0.46,0.09], at: [0.69,front+0.23,0.71], mirror: 'x', round: 0.007, surface: paint }),
      part('white', { shape: 'box', size: [pitch-0.001,0.18,0.027], at: [-25.5*pitch,front+0.118,0.71],
        repeat: { count: 52, step: [pitch,0,0] }, round: 0.001, surface: '#fffaf0' }),
      // Start on A below the first C. There is no sharp after B or E.
      Array.from({ length: 51 }, (_,i) => i%7!==1 && i%7!==4 && part('black '+i, {
        shape: 'box', size: [0.013,0.105,0.014], at: [(i-25)*pitch,front+0.155,0.737], round: 0.002, surface: '#131315',
      })),
      part('cover', { shape: 'box', size: [1.254,0.22,0.018], at: [0,front+0.11,0.76], round: 0.004, surface: paint, joint: cover }),
      part('lip', { shape: 'box', size: [1.254,0.021,0.05], at: [0,front+0.0105,0.71], surface: paint, joint: cover }),
      part('rail', { shape: 'box', size: [1.26,0.24,0.068], at: [0,front+0.34,0.71], surface: paint }),
      part('hinge rail', { shape: 'box', size: [1.26,0.028,0.035], at: [0,front+0.236,0.778], bevel: 0.005, surface: paint }),
      part('desk', { shape: 'box', size: [0.62,0.026,0.39], at: [0,a-0.039,0.778], round: 0.006, surface: paint }),
      part('ledge', { shape: 'box', size: [0.62,0.056,0.02], at: [0,a-0.08,0.91], surface: paint }),
      set.score && [
        part('page', { shape: 'box', size: [0.172,0.009,0.219], at: [0.088,a-0.0565,0.93], mirror: 'x', surface: '#fff7de' }),
        [0,2,1,3,4,2].map((n,i) => part('note '+i, { shape: 'sphere', size: [0.009,0.004,0.007],
          at: [0.028+i*0.023,-0.063+a,0.947+n*0.006], mirror: 'x', repeat: { count: 4, step: [0,0,0.049] }, surface: '#27201c' })),
        part('music', { shape: 'box', size: [0.145,0.002,0.003], at: [0.088,a-0.062,0.95], mirror: 'x',
          repeat: [{count:5,step:[0,0,0.006]},{count:4,step:[0,0,0.049]}], surface: '#50473d' }),
      ],
      part('lyre', { shape: 'box', size: [0.036,0.057,0.49], at: [0.079,a,0.146], mirror: 'x', surface: paint }),
      part('pedal box', { shape: 'box', size: [0.214,0.086,0.07], at: [0,a,0.076], round: 0.008, surface: paint }),
      part('pedals', { shape: 'box', size: [0.04,0.135,0.017], at: [-0.064,a-0.11,0.084], round: 0.007,
        repeat: { count: 3, step: [0.064,0,0] }, surface: metal }),
    ],
  }
}
`

export default text
