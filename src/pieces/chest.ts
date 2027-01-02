/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.65,
    maximum: 1.5,
    multipleOf: 0.05,
    default: 1.1,
  },
  depth: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.7,
    multipleOf: 0.05,
    default: 0.5,
  },
  lid: {
    type: 'string',
    enum: ['flat', 'domed'],
    default: 'domed',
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
    description: 'Bands and handles',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Lining',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A lined storage chest with handles and a hinged flat or domed lid',
  roles: ['storage'],
  tags: ['wood', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.65, maximum: 1.5, multipleOf: 0.05, default: 1.1 },
  depth: { type: 'number', minimum: 0.4, maximum: 0.7, multipleOf: 0.05, default: 0.5 },
  lid: { type: 'string', enum: ['flat','domed'], default: 'domed' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Bands and handles' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Lining' },
} as const

export default function chest(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const wood = 'wood:' + set.wood, metal = 'metal:' + set.metal
  const w = set.width - 0.12, d = set.depth - 0.04, r = d/2
  const domed = set.lid === 'domed'
  const joint: Joint = { name: 'lid', axis: 'x', at: [0,r,0.42], turn: -90 }
  const arch = (by: number): P2[] => domed
    ? arcPoints({ center: [0,0.42], radius: [r+by,r*0.68+by], from: 0, to: 180, steps: 24 })
    : [[r+by,0.42],[r+by,0.46+by],[-r-by,0.46+by],[-r-by,0.42]]
  const cap = (name: string, outline: P2[], x: number, thick: number, surface: string) =>
    part(name, { shape: 'outline', outline, at: [x,0,0], rotate: 90, thick, surface, joint })
  return {
    name: 'Chest',
    parts: [
      part('feet', { shape: 'box', size: [0.09,0.08,0.04], at: [w*0.32,r-0.058,0], mirror: 'xy', bevel: 0.008, surface: wood }),
      part('base', { shape: 'box', size: [w,d,0.025], at: [0,0,0.04], surface: wood }),
      part('lining', { shape: 'box', size: [w-0.05,d-0.05,0.006], at: [0,0,0.065], surface: 'fabric:' + set.soft }),
      part('wall', { shape: 'box', size: [w,0.025,0.355], at: [0,r-0.0125,0.065], mirror: 'y', round: 0.003, surface: wood }),
      part('end', { shape: 'box', size: [0.025,d-0.05,0.355], at: [w/2-0.0125,0,0.065], mirror: 'x', surface: wood }),
      part('handle', { shape: 'tube', path: [[w/2,-0.085,0.3],[w/2+0.05,-0.085,0.27],[w/2+0.05,0.085,0.27],[w/2,0.085,0.3]],
        bend: 0.022, thick: 0.02, mirror: 'x', surface: metal }),
      part('straps', { shape: 'box', size: [0.044,0.008,0.38], at: [w*0.32,r+0.004,0.04], mirror: 'xy', surface: metal }),
      part('studs', { shape: 'sphere', size: [0.017,0.008,0.017], at: [w*0.32,r+0.008,0.06], mirror: 'xy',
        repeat: { count: 4, step: [0,0,0.11] }, surface: 'brass' }),
      cap('lid', [...arch(0),...arch(-0.02).reverse()], 0, w, wood),
      [-1,1].map(s => [
        cap('cheek ' + s, arch(-0.02), s*(w/2-0.012), 0.024, wood),
        cap('band ' + s, [...arch(0.008),...arch(0).reverse()], s*w*0.32, 0.044, metal),
      ]),
      part('plate', { shape: 'box', size: [0.096,0.012,0.104], at: [0,-r-0.006,0.315], bevel: 0.005, surface: 'brass' }),
      part('hasp', { shape: 'box', size: [0.04,0.008,0.097], at: [0,-r-0.016,0.351], round: 0.003, surface: metal, joint }),
      part('catch', { shape: 'box', size: [0.04,0.02,0.022], at: [0,-r-0.003,0.426], surface: 'brass', joint }),
    ],
  }
}
`

export default text
