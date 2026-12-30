/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1,
    maximum: 3.6,
    default: 2,
    description: 'Including the frame',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Frame and tray',
  },
  lesson: {
    type: 'boolean',
    default: true,
    description: 'A right triangle and the lengths of its sides',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A whiteboard with a marker tray and a geometry lesson',
  roles: ['board'],
  tags: ['contemporary', 'metal'],
  mass: 25,
} as const

export const options = {
  width: { type: 'number', minimum: 1, maximum: 3.6, default: 2, description: 'Including the frame' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Frame and tray' },
  lesson: { type: 'boolean', default: true, description: 'A right triangle and the lengths of its sides' },
} as const

export default function whiteboard(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width } = set
  const frame = 'metal:' + set.metal
  const ink = '#244569'
  const a = dice.pick('leg', [3, 6, 9])
  const x = -width * 0.21
  return {
    name: 'Whiteboard',
    lift: 1,
    parts: [
      part('frame', { shape: 'box', size: [width, 0.04, 1.12], surface: frame }),
      part('enamel', { shape: 'box', size: [width - 0.05, 0.008, 1.07], at: [0, -0.022, 0.025], surface: '#f5f8ee' }),
      part('tray', { shape: 'box', size: [width - 0.08, 0.08, 0.014], at: [0, -0.05, 0], surface: frame, rest: true }),
      [ink, '#ba3e2e'].map((surface, i) => part('pen ' + i, {
        shape: 'box', size: [0.14, 0.02, 0.02], at: [i * 0.17, -0.055, 0.014], surface,
      })),
      set.lesson && [
        part('triangle', { shape: 'tube', path: [[x,-0.03,0.34],[x,-0.03,0.64],[x+0.4,-0.03,0.34]], closed: true, sharp: true, thick: 0.012, surface: ink }),
        [a, a * 4 / 3, '?'].map((value, i) => part('side ' + i, {
          shape: 'text', text: String(value), size: [0.06, 0.01, 0.08],
          at: [x + (i ? 0.2 : -0.08), -0.03, i === 0 ? 0.45 : i === 1 ? 0.21 : 0.55], surface: i === 2 ? '#ba3e2e' : ink,
        })),
        width > 1.55 && part('rule', { shape: 'text', text: 'a² + b² = c²', size: [width * 0.34, 0.01, 0.12], at: [width * 0.23,-0.03,0.72], surface: ink }),
      ],
    ],
  }
}
`

export default text
