/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.4,
    maximum: 0.9,
    multipleOf: 0.1,
    default: 0.6,
    description: 'Outside width of the frame',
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
  ledge: {
    type: 'boolean',
    default: true,
    description: 'Key ledge at the bottom',
  },
  wood: {
    type: 'string',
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

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wall mirror with a timber frame, an optional arched head and a ledge for keys',
  roles: ['mirror'],
  tags: ['wood', 'glass'],
  mass: 8,
} as const

export const options = {
  width: { type: 'number', minimum: 0.4, maximum: 0.9, multipleOf: 0.1, default: 0.6, description: 'Outside width of the frame' },
  length: { type: 'string', enum: ['short', 'full'], default: 'short', description: 'Height of 85 or 160 cm' },
  arch: { type: 'boolean', default: true, description: 'Round head' },
  ledge: { type: 'boolean', default: true, description: 'Key ledge at the bottom' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Frame and ledge' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Inlay next to the glass' },
} as const

export default function mirror(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, arch, ledge } = set
  const full = set.length === 'full'
  const h = full ? 1.6 : 0.85
  const y = ledge ? 0.046 : 0
  const wood = \`wood:\${set.wood}\`
  const pane = (name: string, inset: number, front: number, thick: number, surface: string) => {
    const r = width / 2 - inset
    const edge = arch ? Array.from({ length: 19 }, (_, i): [number, number] => {
      const angle = Math.PI * i / 18
      return [r * Math.cos(angle), h - width / 2 + r * Math.sin(angle)]
    }) : [[r, h - inset], [-r, h - inset]] as [number, number][]
    return part(name, {
      shape: 'outline', thick, outline: [[-r, inset], [r, inset], ...edge],
      at: [0, y - front, ledge ? 0.023 : 0], surface,
    })
  }
  return {
    name: 'Mirror', lift: full ? 0.32 : 1,
    parts: [
      pane('frame', 0, 0, 0.03, wood),
      pane('inlay', 0.028, 0.016, 0.005, \`metal:\${set.metal}\`),
      pane('glass', 0.034, 0.021, 0.006, 'mirror'),
      ledge && part('ledge', { shape: 'box', size: [width + 0.04, 0.14, 0.023], at: [0, -0.009, 0], bevel: 0.004, surface: wood, rest: true }),
    ],
  }
}
`

export default text
