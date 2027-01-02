/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.74,
    maximum: 1.02,
    multipleOf: 0.02,
    default: 0.88,
  },
  cords: {
    type: 'integer',
    minimum: 24,
    maximum: 48,
    default: 36,
  },
  accent: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the cords',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
  pad: {
    type: 'boolean',
    default: true,
  },
  fabric: {
    type: 'string',
    format: 'color',
    default: '#6f8a80',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'A garden chair strung with a fan of cords between two steel hoops',
  roles: ['armchair'],
  tags: ['garden', 'midcentury', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.74, maximum: 1.02, multipleOf: 0.02, default: 0.88 },
  cords: { type: 'integer', minimum: 24, maximum: 48, default: 36 },
  accent: { type: 'string', means: 'color', format: 'color', default: '#cf8a3c', description: 'Of the cords' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
  pad: { type: 'boolean', default: true },
  fabric: { type: 'string', format: 'color', default: '#6f8a80' },
} as const

export default function cordchair(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const x = set.width / 2 - 0.013
  const steel = { shape: 'tube', surface: 'metal:' + set.metal } as const
  const rim: P3[] = []
  const hub: P3[] = []
  const cords = []
  for (let i = 0; i < set.cords; i++) {
    const angle = 2 * Math.PI * i / set.cords
    const a = Math.cos(angle)
    const b = Math.sin(angle)
    const outer: P3 = [x * a, 0.44 * b, 0.68 + 0.315 * b]
    const inner: P3 = [0.105 * a, 0.055 + 0.1 * b, 0.31 + 0.014 * b]
    rim.push(outer)
    hub.push(inner)
    cords.push(part('cord ' + (i + 1), {
      shape: 'tube', path: [inner, [0.21 * a, 0.045 + 0.205 * b, 0.36 + 0.04 * b], outer],
      thick: 0.011, surface: set.accent,
    }))
  }
  return {
    name: 'Cord chair',
    parts: [
      part('rim', { ...steel, path: rim, closed: true, thick: 0.026 }),
      part('hub', { ...steel, path: hub, closed: true, thick: 0.02 }),
      cords,
      part('runner', { ...steel, thick: 0.023, mirror: 'x', bend: 0.045,
        path: [[x, 0, 0.68], [0.29, -0.3, 0.0115], [0.29, 0.33, 0.0115], [x, 0, 0.68]] }),
      part('brace', { ...steel, thick: 0.018, mirror: 'x',
        path: [[0.29, -0.25, 0.012], [0.105, 0.055, 0.31], [0.29, 0.28, 0.012]], bend: 0.012 }),
      set.pad && part('pad', { shape: 'body', surface: 'fabric:' + set.fabric, rest: true, at: [0, 0.035, 0.317],
        sections: [[0, 0.23, 0.22], [0.035, 0.39, 0.38], [0.075, 0.41, 0.39], [0.105, 0.34, 0.33], [0.112, 0.22, 0.21]] }),
    ],
  }
}
`

export default text
