/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Rear frame',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Bands on the posts',
  },
  clearWidth: {
    type: 'number',
    minimum: 2,
    maximum: 3.6,
    default: 3,
    description: 'Clear width between the posts',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A small football goal with a sloping net and striped posts',
  roles: ['play'],
  tags: ['city', 'suburb', 'metal'],
} as const

export const options = {
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Rear frame' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Bands on the posts' },
  clearWidth: { type: 'number', minimum: 2, maximum: 3.6, default: 3, description: 'Clear width between the posts' },
} as const

export default function goal(_: Where, _dice: Dice, { clearWidth: width, metal, accent }: OptionsOf<typeof options>) {
  const x = width / 2 + 0.04
  const h = width < 2.6 ? 1.5 : 2
  const net = '#eeeadd'
  const steel = 'metal:' + metal
  const mesh = Math.round(width / 0.18)
  const rows = Math.round(h / 0.18)
  return {
    name: 'Goal',
    parts: [
      part('post', { shape: 'box', at: [x, -0.5, 0], size: [0.08, 0.08, h], mirror: 'x', surface: '#ffffff', material: 'steel' }),
      part('band', { shape: 'box', at: [x, -0.5, h * 0.125], size: [0.084, 0.084, h * 0.125],
        repeat: { count: 4, step: [0, 0, h * 0.25] }, mirror: 'x', surface: accent, material: 'steel' }),
      part('bar', { shape: 'box', at: [0, -0.5, h], size: [width + 0.16, 0.08, 0.08], surface: '#ffffff', material: 'steel', rest: true }),
      part('base', { shape: 'tube', path: [[-x, -0.5, 0.026], [-x, 0.5, 0.026], [x, 0.5, 0.026],
        [x, -0.5, 0.026]], thick: [0.052, 0.052], bend: 0.04, surface: steel }),
      part('stay', { shape: 'tube', path: [[x, -0.5, h], [x, -0.12, h], [x, 0.5, 0.026]],
        bend: 0.04, thick: [0.046, 0.046], surface: steel, mirror: 'x' }),
      part('net', { shape: 'tube', path: [[-x, -0.5, h], [-x, -0.12, h], [-x, 0.5, 0.026]],
        repeat: { count: mesh + 1, step: [2 * x / mesh, 0, 0] }, sharp: true, thick: [0.012, 0.012], surface: net }),
      part('top net', { shape: 'tube', path: [[-x, -0.3, h], [x, -0.3, h]], thick: [0.012, 0.012], surface: net }),
      part('weft', { shape: 'tube', path: [[-x, -0.5, h], [-x, -0.12, h], [x, -0.12, h], [x, -0.5, h]],
        sharp: true, thick: [0.012, 0.012], surface: net }),
      Array.from({ length: rows - 1 }, (_, i) => {
        const f = (i + 1) / rows
        const y = -0.12 + f * 0.62
        const z = h - f * (h - 0.026)
        return part('course ' + i, { shape: 'tube', path: [[-x, -0.5, z], [-x, y, z], [x, y, z], [x, -0.5, z]],
          sharp: true, thick: [0.012, 0.012], surface: net })
      }),
      [0.2, 0.4, 0.6, 0.8].map((d, i) => part('side ' + i, { shape: 'tube', mirror: 'x',
        path: [[x, d - 0.5, 0.026], [x, d - 0.5, h - Math.max(0, d - 0.38) / 0.62 * (h - 0.026)]],
        thick: [0.012, 0.012], surface: net })),
    ],
  }
}
`

export default text
