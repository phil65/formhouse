/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  length: {
    type: 'number',
    minimum: 0.8,
    maximum: 7.4,
    multipleOf: 0.1,
    default: 1.2,
    description: 'From eyepiece to dew shield',
  },
  angle: {
    type: 'integer',
    minimum: 5,
    maximum: 58,
    default: 28,
    description: 'Degrees above the horizon',
  },
  mount: {
    type: 'string',
    enum: ['tripod', 'pedestal'],
    default: 'tripod',
  },
  finder: {
    type: 'boolean',
    default: true,
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#eee8d8',
    description: 'Barrel and fork',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Fittings',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A refracting telescope in a fork on a tripod or a pedestal, with a drawtube and an optional finder',
  roles: ['tools'],
  tags: ['metal', 'glass'],
} as const

export const options = {
  length: { type: 'number', minimum: 0.8, maximum: 7.4, multipleOf: 0.1, default: 1.2, description: 'From eyepiece to dew shield' },
  angle: { type: 'integer', minimum: 5, maximum: 58, default: 28, description: 'Degrees above the horizon' },
  mount: { type: 'string', enum: ['tripod','pedestal'], default: 'tripod' },
  finder: { type: 'boolean', default: true },
  paint: { type: 'string', means: 'color', format: 'color', default: '#eee8d8', description: 'Barrel and fork' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Fittings' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
} as const

export default function telescope(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { length: l, angle, finder } = set
  const paint = 'lacquer:' + set.paint, metal = 'metal:' + set.metal, wood = 'wood:' + set.wood
  const pivot = Math.max(1.24,l*0.52), base = pivot-l*0.29
  const repeat = { count: 3, around: 'z' } as const
  const spread = 0.29*pivot
  const barrel = (name: string, a: number, b: number, diameter: number, surface: string, y = 0) =>
    part(name, { shape: 'cylinder', size: [diameter*l,diameter*l,(b-a)*l], at: [0,y*l,a*l], surface })
  return {
    name: 'Telescope',
    parts: [
      set.mount === 'tripod' ? [
        part('leg', { shape: 'tube', path: [[0,spread,0],[0,l*0.07,base]], foot: true, repeat,
          thick: [l*0.026,l*0.03], top: 1.55, surface: wood }),
        part('brace', { shape: 'tube', path: [[0,0,base*0.33],[0,spread*0.67+l*0.0231,base*0.33]],
          thick: l*0.012, repeat, surface: metal }),
        part('tray', { shape: 'cylinder', size: [spread,spread,l*0.01], at: [0,0,base*0.33+l*0.006], surface: metal }),
      ] : [
        part('foot', { shape: 'cylinder', size: [0.52*l,0.52*l,0.04*l], top: 0.89, surface: wood }),
        part('pillar', { shape: 'turned', size: [0.36*l,0.36*l,base-l*0.04], at: [0,0,l*0.04], surface: metal,
          profile: [[1,0],[0.92,0.1],[0.53,0.21],[0.35,0.86],[0.44,0.93],[0.44,1]] }),
      ],
      part('head', { shape: 'cylinder', size: [l*0.25,l*0.25,l*0.032], at: [0,0,base], surface: metal }),
      part('fork', { shape: 'box', size: [l*0.028,l*0.081,l*0.29], at: [l*0.102,0,base+l*0.032],
        mirror: 'x', round: l*0.009, surface: paint }),
      part('pivot', { shape: 'tube', path: [[l*0.06,0,pivot],[l*0.129,0,pivot]], thick: l*0.046, mirror: 'x', surface: metal }),
      part('dial', { shape: 'tube', path: [[l*0.116,0,pivot],[l*0.125,0,pivot]], thick: l*0.08, mirror: 'x', surface: 'brass' }),
      group('optics', { at: [0,0,pivot], rotate: [90-angle,0,0], parts: [
        barrel('eyecup',-0.4,-0.36,0.048,'#28252a'),
        barrel('drawtube',-0.36,-0.25,0.034,metal),
        barrel('focuser',-0.25,-0.202,0.117,metal),
        barrel('tube',-0.202,-0.035,0.11,paint),
        barrel('collar',-0.035,0.035,0.132,metal),
        barrel('barrel',0.035,0.454,0.11,paint),
        barrel('band',0.454,0.481,0.148,metal),
        barrel('shield',0.481,0.576,0.14,paint),
        barrel('lens',0.576,0.584,0.136,'#385879'),
        part('rim', { shape: 'ring', size: [0.15*l,0.15*l,0.018*l], thick: 0.012*l, at: [0,0,0.582*l], surface: metal }),
        finder && [
          part('brackets', { shape: 'box', size: [l*0.014,l*0.036,l*0.012], at: [0,l*0.071,-l*0.179],
            repeat: { count: 2, step: [0,0,l*0.108] }, surface: metal }),
          barrel('finder',-0.24,-0.038,0.026,metal,0.1),
          barrel('finder lens',-0.038,-0.023,0.033,'#385879',0.1),
        ],
      ] }),
    ],
  }
}
`

export default text
