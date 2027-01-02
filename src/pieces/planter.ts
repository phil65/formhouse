/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.6,
    maximum: 4,
    multipleOf: 0.05,
    default: 1.6,
  },
  depth: {
    type: 'number',
    minimum: 0.3,
    maximum: 2.6,
    multipleOf: 0.05,
    default: 0.5,
  },
  rimHeight: {
    type: 'number',
    minimum: 0.2,
    maximum: 0.75,
    multipleOf: 0.01,
    default: 0.4,
  },
  shell: {
    type: 'string',
    means: 'material',
    enum: ['wood', 'metal', 'concrete'],
    default: 'wood',
  },
  finish: {
    type: 'string',
    format: 'color',
    look: 'wood',
    means: 'color',
    default: '#b38a5e',
  },
  planting: {
    type: 'string',
    enum: ['grass', 'flowers', 'lavender', 'herbs', 'stars', 'empty'],
    default: 'grass',
  },
  growth: {
    type: 'number',
    minimum: 0.3,
    maximum: 1.5,
    multipleOf: 0.05,
    default: 0.9,
    description: 'Height of stems above the soil',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A concrete, timber or metal planter with grasses, flowers, herbs or bare earth',
  roles: ['plant'],
  tags: ['garden'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 4, multipleOf: 0.05, default: 1.6 },
  depth: { type: 'number', minimum: 0.3, maximum: 2.6, multipleOf: 0.05, default: 0.5 },
  rimHeight: { type: 'number', minimum: 0.2, maximum: 0.75, multipleOf: 0.01, default: 0.4 },
  shell: { type: 'string', means: 'material', enum: ['wood', 'metal', 'concrete'], default: 'wood' },
  finish: { type: 'string', format: 'color', look: 'wood', means: 'color', default: '#b38a5e' },
  planting: { type: 'string', enum: ['grass', 'flowers', 'lavender', 'herbs', 'stars', 'empty'], default: 'grass' },
  growth: { type: 'number', minimum: 0.3, maximum: 1.5, multipleOf: 0.05, default: 0.9, description: 'Height of stems above the soil' },
} as const

export default function planter(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, depth, rimHeight: h, shell, finish, planting, growth } = set
  const surface = (shell === 'wood' ? 'planks' : shell) + ':' + finish
  const lip = shell === 'metal' ? 0.018 : 0.044
  const base = shell === 'concrete' ? 0.032 : 0.016
  const gap = Math.min(0.35, Math.floor(Math.min(width, depth) * 6.6) * 0.05)
  const at: [number, number, number] = [0, 0, h - 0.032]
  const plants = planting === 'grass'
    ? put('grass', { from: 'grass', at, options: { width: width - 0.1, depth: Math.min(2, depth - 0.1), height: growth } })
    : planting !== 'empty' && put('flowers', { from: 'flowers', at, options: {
        flowers: planting === 'flowers' ? 'wild' : planting, glowing: planting === 'stars',
        patchWidth: Math.max(0.1, width - Math.max(0.4, gap * 2 + 0.1)), patchDepth: Math.max(0.1, gap, Math.floor((depth - 0.65) * 20) / 20),
        stemHeight: growth, count: Math.min(19, Math.round(width * 9)),
      } })
  return { name: 'Planter', parts: [
    part('foot', { shape: 'box', size: [width - 0.06, depth - 0.06, base], surface }),
    part('box', { shape: 'box', size: [width, depth, h - base - 0.046], at: [0, 0, base], round: 0.009, surface }),
    part('rim', { shape: 'outline', flat: true, thick: 0.046, at: [0, 0, h - 0.046], surface, round: 0.004,
      outline: [[-width/2, -depth/2], [width/2, -depth/2], [width/2, depth/2], [-width/2, depth/2]],
      holes: [[[-width/2+lip, -depth/2+lip], [width/2-lip, -depth/2+lip], [width/2-lip, depth/2-lip], [-width/2+lip, depth/2-lip]]] }),
    part('earth', { shape: 'box', size: [width - lip * 2, depth - lip * 2, 0.016],
      at: [0, 0, h - 0.046], surface: 'sand:#503627', rest: true }),
    plants,
  ] }
}
`

export default text
