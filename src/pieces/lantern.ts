/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 0.34,
    maximum: 0.86,
    default: 0.55,
  },
  candle: {
    type: 'number',
    minimum: 0.16,
    maximum: 0.39,
    default: 0.31,
    description: 'Wax as a share of the lantern height',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    means: 'color',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Wax',
  },
  light: {
    type: 'string',
    format: 'color',
    default: '#ffc46a',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A candle lantern with a glazed door, a vented cap and a carrying ring',
  roles: ['tablelamp'],
  tags: ['rustic', 'camp', 'garden', 'metal', 'glass'],
} as const

export const options = {
  height: { type: 'number', minimum: 0.34, maximum: 0.86, default: 0.55 },
  candle: { type: 'number', minimum: 0.16, maximum: 0.39, default: 0.31, description: 'Wax as a share of the lantern height' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', means: 'color' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Wax' },
  light: { type: 'string', format: 'color', default: '#ffc46a' },
} as const

export default function lantern(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const h = set.height
  const metal = 'metal:' + set.metal
  const w = h * 0.4
  const r = w * 0.41
  const post = h * 0.025
  const low = h * 0.08
  const pane = h * 0.53
  const y = -r - post
  const door: Joint = { name: 'door', at: [-r, y - post / 2, low], turn: -106 }
  const wax = set.candle * h
  const wick = low + 0.02 * h + wax
  return {
    name: 'Candle lantern',
    parts: [
      part('foot', { shape: 'sphere', size: [post * 2, post * 2, post * 2], at: [r, r, 0], mirror: 'xy', surface: metal }),
      part('tray', { shape: 'box', size: [w, w, h * 0.05], at: [0, 0, h * 0.03], round: 0.004, surface: metal }),
      part('post', { shape: 'box', size: [post, post, pane], at: [r, r, low], mirror: 'xy', round: 0.002, surface: metal }),
      part('side', { shape: 'box', size: [0.003, 2 * r - post, pane], at: [r, 0, low], mirror: 'x', surface: 'glass' }),
      part('back', { shape: 'box', size: [2 * r - post, 0.003, pane], at: [0, r, low], surface: 'glass' }),
      part('stile', {
        shape: 'box', size: [post, post, pane - 0.004], at: [-r, y, low + 0.002], joint: door,
        repeat: { count: 2, step: [2 * r, 0, 0] }, surface: metal,
      }),
      part('rail', {
        shape: 'box', size: [2 * r - post, post, post], at: [0, y, low + 0.002], joint: door,
        repeat: { count: 2, step: [0, 0, pane - post - 0.004] }, surface: metal,
      }),
      part('window', {
        shape: 'box', size: [2 * r - post, 0.003, pane - 2 * post - 0.004],
        at: [0, y, low + post + 0.002], joint: door, surface: 'glass',
      }),
      part('catch', { shape: 'sphere', size: [0.018, 0.026, 0.018], at: [r, y - post, h * 0.34], joint: door, surface: metal }),
      part('eaves', { shape: 'box', size: [w * 1.08, w * 1.08, h * 0.032], round: 0.003, at: [0, 0, h * 0.61], surface: metal }),
      part('cap', { shape: 'box', size: [w, w, h * 0.128], top: 0.28, at: [0, 0, h * 0.642], surface: metal }),
      part('vent', { shape: 'cylinder', size: [w * 0.22, w * 0.22, h * 0.044], at: [0, 0, h * 0.77], surface: '#302c29' }),
      part('rib', {
        shape: 'cylinder', size: [post / 2, post / 2, h * 0.044], at: [w * 0.11, 0, h * 0.77],
        repeat: { count: 8, around: 'z' }, surface: metal,
      }),
      part('lid', { shape: 'cylinder', size: [w * 0.31, w * 0.31, h * 0.016], at: [0, 0, h * 0.814], surface: metal }),
      part('handle', { shape: 'ring', size: [h * 0.18, h * 0.017, h * 0.18], at: [0, 0, h * 0.82], surface: metal }),
      part('dish', { shape: 'cylinder', size: [w * 0.53, w * 0.53, h * 0.02], at: [0, 0, low], surface: metal }),
      part('wax', {
        shape: 'turned', size: [w * 0.39, w * 0.39, wax], at: [0, 0, h * 0.1], surface: set.soft,
        profile: [[1, 0], [1, 0.96], [0.94, 1], [0.7, 0.99]],
      }),
      part('wick', { shape: 'cylinder', size: [0.004, 0.004, 0.022 * h], at: [0, 0, wick - 0.006 * h], surface: '#35291c' }),
      part('flame', {
        shape: 'turned', size: [0.051 * h, 0.051 * h, 0.09 * h], at: [0, 0, wick + 0.009 * h],
        profile: [[0.35, 0], [0.91, 0.16], [1, 0.33], [0.83, 0.52], [0, 1]], glow: true, surface: set.light,
      }),
    ],
  }
}
`

export default text
