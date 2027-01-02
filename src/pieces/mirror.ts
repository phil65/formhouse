/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.94,
    multipleOf: 0.02,
    default: 0.64,
    description: 'Including the ledge',
  },
  length: {
    type: 'string',
    enum: ['short', 'full'],
    default: 'short',
    description: 'Height of 85 or 160 cm',
  },
  arch: {
    type: 'boolean',
    default: true,
    description: 'Round head',
  },
  oval: {
    type: 'boolean',
    default: false,
    description: 'Round both ends of the frame regardless of the arch setting',
  },
  ledge: {
    type: 'boolean',
    default: true,
    description: 'Key ledge at the bottom',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and ledge',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Inlay next to the glass',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wall mirror with a timber frame, an optional arched head and a ledge for keys',
  roles: ['mirror'],
  tags: ['wood', 'glass'],
  mass: 8,
} as const

export const options = {
  width: { type: 'number', minimum: 0.4, maximum: 0.94, multipleOf: 0.02, default: 0.64, description: 'Including the ledge' },
  length: { type: 'string', enum: ['short', 'full'], default: 'short', description: 'Height of 85 or 160 cm' },
  arch: { type: 'boolean', default: true, description: 'Round head' },
  oval: { type: 'boolean', default: false, description: 'Round both ends of the frame regardless of the arch setting' },
  ledge: { type: 'boolean', default: true, description: 'Key ledge at the bottom' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and ledge' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Inlay next to the glass' },
} as const

export default function mirror(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { arch, ledge } = set
  const width = set.width - (ledge ? 0.04 : 0)
  const full = set.length === 'full'
  const h = full ? 1.6 : 0.85
  const y = ledge ? 0.046 : 0
  const r = width / 2
  const wood = \`wood:\${set.wood}\`
  const outer: P2[] = set.oval ? arcPoints({ center: [0, h / 2], radius: [r, h / 2], steps: 48 }) : [
    [-r, 0],
    [r, 0],
    ...(arch ? arcPoints({ center: [0, h - r], radius: r, from: 0, to: 180 }) : ([[r, h], [-r, h]] as P2[])),
  ]
  const pane = (name: string, inset: number, front: number, thick: number, surface: string) =>
    part(name, {
      shape: 'outline',
      thick,
      outline: inset ? offset(outer, -inset) : outer,
      at: [0, y - front, ledge ? 0.023 : 0],
      surface,
    })
  return {
    name: 'Mirror', lift: full ? 0.32 : 1,
    parts: [
      pane('frame', 0, 0, 0.03, wood),
      pane('inlay', 0.028, 0.016, 0.005, \`metal:\${set.metal}\`),
      pane('glass', 0.034, 0.021, 0.006, 'mirror'),
      ledge && part('ledge', { shape: 'box', size: [set.width, 0.14, 0.023], at: [0, -0.009, 0], bevel: 0.004, surface: wood, rest: true }),
    ],
  }
}
`

export default text
