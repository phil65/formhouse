/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.5,
    maximum: 2,
    multipleOf: 0.1,
    default: 1,
    description: 'Length of the board',
  },
  use: {
    type: 'string',
    enum: ['books', 'pictures', 'decor'],
    default: 'books',
    description: 'Depth and retaining lip of the bare board',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0,
    description: 'Use 0 for no books, 0.5 for half full or 1 for a full row',
  },
  plant: {
    type: 'boolean',
    default: false,
    description: 'Keep space for a pot on the right, even without books',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Board',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Brackets',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Lip on the picture rail, and books when covers is accent',
  },
  covers: {
    type: 'string',
    enum: ['mixed', 'accent'],
    default: 'mixed',
    description: 'Mixed book colours or shades around accent',
  },
  things: {
    type: 'string',
    enum: ['default', 'vase', 'books', 'jars', 'jug', 'lantern'],
    default: 'default',
    means: 'piece',
    description: 'Piece, list or weights standing where no books are',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A wall shelf on folded steel brackets, with an optional lip for pictures',
  roles: ['shelf'],
  tags: ['wood', 'metal'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.5, maximum: 2, multipleOf: 0.1, default: 1, description: 'Length of the board' },
  use: { type: 'string', enum: ['books', 'pictures', 'decor'], default: 'books', description: 'Depth and retaining lip of the bare board' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0, description: 'Use 0 for no books, 0.5 for half full or 1 for a full row' },
  plant: { type: 'boolean', default: false, description: 'Keep space for a pot on the right, even without books' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Board' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Brackets' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Lip on the picture rail, and books when covers is accent' },
  covers: { type: 'string', enum: ['mixed', 'accent'], default: 'mixed', description: 'Mixed book colours or shades around accent' },
  things: { type: 'string', enum: ['default', 'vase', 'books', 'jars', 'jug', 'lantern'], default: 'default', means: 'piece', description: 'Piece, list or weights standing where no books are' },
} as const

export default function wallshelf(where: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, use, things } = set
  const custom = things !== 'default'
  const bare = { books: 0.26, pictures: 0.12, decor: 0.18 }[use]
  const d = custom ? Math.max(use === 'pictures' ? 0.305 : 0.29, bare) : set.full || set.plant ? Math.max(0.22, bare) : bare
  const books = Math.floor((width - 0.04 - (set.plant ? 0.2 : 0)) * set.full / 0.035)
  const count = 1 + Math.ceil((width - 0.22) / 0.76)
  const metal = \`metal:\${set.metal}\`
  const repeat = { count, step: [(width - 0.22) / (count - 1), 0, 0] as [number, number, number] }
  const x = 0.11 - width / 2
  const start = 0.02 - width / 2 + (books > 0 ? books * 0.035 + 0.03 : 0)
  const right = width / 2 - 0.02 - (set.plant ? 0.22 : 0)
  const room = right - start
  const gap = 0.04
  const slots = custom && room >= 0.25 ? Math.max(1, Math.floor((room + gap) / 0.29)) : 0
  const slot = slots ? (room - (slots - 1) * gap) / slots : 0
  const y = use === 'pictures' ? 0.008 : 0
  const deep = use === 'pictures' ? d - 0.016 : d
  const head = Math.max(0.55, where.high - 1.28 - 0.19)
  return {
    name: 'Wall shelf', lift: 1.28,
    parts: [
      part('bracket', {
        shape: 'tube', path: [[x, d / 2 - 0.005, 0], [x, d / 2 - 0.005, 0.155], [x, 0.025 - d / 2, 0.155]],
        thick: [0.032, 0.009], bend: 0.018, repeat, surface: metal,
      }),
      part('screw', {
        shape: 'cylinder', size: [0.012, 0.012, 0.006], at: [x, d / 2 - 0.008, 0.024],
        rotate: [90, 0, 0], repeat, surface: 'metal:#aaa9a1',
      }),
      part('board', { shape: 'box', size: [width, d, 0.026], at: [0, 0, 0.159], bevel: 0.003, surface: \`wood:\${set.wood}\`, rest: true }),
      Array.from({ length: Math.ceil(books / 6) }, (_, i) => {
        const count = Math.min(6, books - i * 6)
        return put('books ' + (i + 1), {
          from: 'books', options: { count, upright: true, accent: set.accent, ...(set.covers === 'accent' && { covers: 'accent' }) },
          at: [0.02 - width / 2 + (6 * i + count / 2) * 0.035, 0, 0.185],
        })
      }),
      Array.from({ length: slots }, (_, k) =>
        put('thing ' + (k + 1), {
          from: things,
          at: [start + slot / 2 + k * (slot + gap), y, 0.185],
          within: [slot, deep, head],
        }),
      ),
      set.plant && put('plant', { from: 'plant', options: { height: 0.3, upright: true, leaves: 12 }, at: [width / 2 - 0.12, 0, 0.185] }),
      use === 'pictures' && part('lip', { shape: 'box', size: [width, 0.016, 0.034], at: [0, 0.008 - d / 2, 0.185], surface: set.accent }),
    ],
  }
}
`

export default text
