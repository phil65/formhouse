/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  long: {
    type: 'number',
    minimum: 2.6,
    maximum: 5.4,
    multipleOf: 0.1,
    default: 3.8,
  },
  hull: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#e9e3d3',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Its edge and a stripe',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Inside, the seats and the oars',
  },
  oars: {
    type: 'boolean',
    default: true,
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A rowing boat with its bow at the front, empty but for the oars',
  roles: ['boat'],
  tags: ['coast', 'harbour', 'wood'],
} as const

export const options = {
  long: { type: 'number', minimum: 2.6, maximum: 5.4, multipleOf: 0.1, default: 3.8 },
  hull: { type: 'string', means: 'color', format: 'color', default: '#e9e3d3' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Its edge and a stripe' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Inside, the seats and the oars' },
  oars: { type: 'boolean', default: true },
} as const

type V3 = [number, number, number]

export default function rowboat(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { long } = set
  const [half, beam, high] = [long / 2, 0.62 + (long - 2.6) * 0.09, 0.52]
  const wood = \`wood:\${set.wood}\`
  // Seen from above: a pointed bow at the front, a straight stern. \`out\` is a share of its width, \`up\` one of its height.
  const wideAt = (t: number) => {
    const s = Math.min(1, Math.max(0, t))
    return s < 0.62 ? Math.sin((s / 0.62) * Math.PI * 0.5) : 1 - 0.9 * (s - 0.62) * (s - 0.62)
  }
  const count = 12
  /** A point of its side; the higher, the more it rises to the bow. */
  const at = (t: number, share: number, up: number): V3 => [beam * wideAt(t) * share, -half + long * t, up * high + 0.2 * up * up * Math.pow(1 - t, 3)]
  const along = (from = 0) => Array.from({ length: count + 1 }, (_, i) => from + ((1 - from) * i) / count)
  // Boards one over the other, from the keel to the edge, and the bottom between them.
  const rows = [[0.36, 0.23], [0.7, 0.34], [0.89, 0.52], [0.97, 0.72], [1, 0.92]] as const
  const plank = (k: number) =>
    part(\`plank \${k + 1}\`, {
      shape: 'tube', path: along().map((t) => at(t, rows[k]![0], rows[k]![1])), thick: [0.055, 0.21], surface: k === 3 ? set.accent : set.hull, material: 'pine', mirror: 'x',
    })
  const bottom = (name: string, share: number, z: number, surface: string) => {
    const right = along(0.03).map((t) => at(t, share, 0).slice(0, 2) as [number, number])
    return part(name, { shape: 'outline', flat: true, thick: 0.05, at: [0, 0, z], outline: [...right, ...right.toReversed().map(([x, y]) => [-x, y] as [number, number])], surface, material: 'pine' })
  }
  const seat = (name: string, t: number, deep: number) =>
    part(name, { shape: 'box', size: [2 * beam * wideAt(t) - 0.06, deep, 0.035], at: [0, -half + long * t, 0.33], surface: wood, rest: true })
  const oar = (side: number) => {
    const [y, x] = [-half + long * 0.5, side * dice.between(\`oar \${side}\`, 0.2, 0.32)]
    return [
      part(\`oar \${side}\`, { shape: 'tube', path: [[x, y - long * 0.27, 0.41], [x * 1.1, y + long * 0.33, 0.39]], thick: 0.045, sharp: true, surface: wood }),
      part(\`blade \${side}\`, { shape: 'box', size: [0.13, 0.5, 0.025], at: [x, y - long * 0.27 - 0.2, 0.4], surface: wood }),
    ]
  }
  return {
    name: 'Rowing boat',
    parts: [
      bottom('floor', 0.88, 0.185, wood),
      bottom('bottom', 0.7, 0.075, set.hull),
      bottom('lower bottom', 0.36, 0.02, set.hull),
      part('keel', { shape: 'tube', path: [[0, half - 0.05, 0.065], [0, -half * 0.6, 0.065], [0, -half * 0.9, 0.16], [0, -half - 0.01, high + 0.23]], thick: [0.06, 0.07], surface: wood }),
      rows.map((_, k) => plank(k)),
      part('rim', { shape: 'tube', path: along().map((t) => at(t, 1.02, 1.03)), thick: [0.09, 0.05], surface: set.accent, material: 'pine', mirror: 'x' }),
      part('stern', { shape: 'outline', thick: 0.05, at: [0, half - 0.03, 0], surface: set.hull, material: 'pine',
        outline: [[-beam * wideAt(1) * 0.34, 0.06], [beam * wideAt(1) * 0.34, 0.06], [beam * wideAt(1), high * 0.55], [beam * wideAt(1), high + 0.02], [-beam * wideAt(1), high + 0.02], [-beam * wideAt(1), high * 0.55]] }),
      seat('seat 1', 0.3, 0.24),
      seat('seat 2', 0.58, 0.26),
      seat('seat 3', 0.9, 0.34),
      set.oars && [oar(-1), oar(1)],
    ],
  }
}
`

export default text
