/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.7,
    maximum: 1.8,
    multipleOf: 0.05,
    default: 1.2,
  },
  depth: {
    type: 'number',
    minimum: 0.32,
    maximum: 0.5,
    multipleOf: 0.02,
    default: 0.36,
  },
  era: {
    type: 'string',
    enum: ['modern', 'classic', 'rustic'],
    default: 'modern',
    description: 'Tapered, curved or square legs',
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
    description: 'Beading and feet',
  },
  top: {
    type: 'string',
    means: 'material',
    enum: ['wood', 'marble', 'glass'],
    default: 'wood',
  },
  laid: {
    type: 'boolean',
    default: true,
    description: 'Flowers and books',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A shallow console table with a beaded apron and a vase of flowers',
  roles: ['display'],
  tags: ['wood', 'elegant'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.7, maximum: 1.8, multipleOf: 0.05, default: 1.2 },
  depth: { type: 'number', minimum: 0.32, maximum: 0.5, multipleOf: 0.02, default: 0.36 },
  era: { type: 'string', enum: ['modern', 'classic', 'rustic'], default: 'modern', description: 'Tapered, curved or square legs' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Beading and feet' },
  top: { type: 'string', means: 'material', enum: ['wood', 'marble', 'glass'], default: 'wood' },
  laid: { type: 'boolean', default: true, description: 'Flowers and books' },
} as const

export default function consoleTable(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, era, laid } = set
  const wood = 'wood:' + set.wood
  const metal = 'metal:' + set.metal
  const x = width / 2 - 0.09, y = depth / 2 - 0.065
  const leg = era === 'rustic' ? 0.065 : 0.034
  return {
    name: 'Console table',
    parts: [
      part('top', { shape: 'box', size: [width,depth,0.03], at: [0,0,0.78], bevel: 0.006, rest: true,
        surface: set.top === 'wood' ? wood : set.top }),
      part('apron', { shape: 'box', size: [2*x+0.07,2*y+0.07,0.085], at: [0,0,0.695], round: 0.006, surface: wood }),
      part('bead', { shape: 'box', size: [2*x+0.078,2*y+0.078,0.009], at: [0,0,0.686], round: 0.003, surface: metal }),
      era === 'classic'
        ? part('leg', { shape: 'tube', mirror: 'xy', surface: wood,
            path: [[x,y,0.03],[x-0.045,y,0.16],[x-0.065,y,0.32],[x+0.035,y,0.57],[x,y,0.686]],
            widths: [0.034,0.027,0.036,0.063,0.055], thick: 0.04, foot: true })
        : part('leg', { shape: 'box', size: [leg,leg,0.656], top: era === 'modern' ? 1.65 : 1,
            at: [x,y,0.03], mirror: 'xy', surface: wood }),
      part('foot', { shape: 'box', size: [leg+0.006,leg+0.006,0.03], at: [x,y,0], round: 0.004, mirror: 'xy', surface: metal }),
      laid && [
        put('flowers', { from: 'vase', options: { twigs: 5, bodyHeight: 0.23 }, at: [-width*0.28,0,0.81] }),
        put('books', { from: 'books', at: [width*0.25,0,0.81] }),
      ],
    ],
  }
}
`

export default text
