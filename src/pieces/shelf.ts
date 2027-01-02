/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.4,
    maximum: 1.6,
    multipleOf: 0.1,
    default: 0.9,
  },
  height: {
    type: 'number',
    minimum: 0.7,
    maximum: 2.4,
    multipleOf: 0.1,
    default: 1.9,
  },
  boards: {
    type: 'integer',
    minimum: 2,
    maximum: 7,
    default: 5,
    description: 'Desired rows, adjusted to fit books at this height',
  },
  back: {
    type: 'boolean',
    default: true,
    description: 'Closed behind',
  },
  full: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    multipleOf: 0.1,
    default: 0.7,
    description: 'Use 0 for no books, 0.5 for half full or 1 for full rows',
  },
  plant: {
    type: 'boolean',
    default: false,
    description: 'Keep space for a pot on the bottom shelf, even without books',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of a few books, or all when covers is accent',
  },
  covers: {
    type: 'string',
    enum: ['mixed', 'accent'],
    default: 'mixed',
    description: 'Mixed book colours or shades around accent',
  },
  things: {
    type: 'string',
    enum: ['default', 'vase', 'books', 'jars', 'jug', 'globe'],
    default: 'default',
    means: 'piece',
    description: 'Piece, list or weights standing where no books are',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A bookshelf, filled by chance: each seed has other books in it',
  roles: ['shelf'],
  tags: ['wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.4, maximum: 1.6, multipleOf: 0.1, default: 0.9 },
  height: { type: 'number', minimum: 0.7, maximum: 2.4, multipleOf: 0.1, default: 1.9 },
  boards: { type: 'integer', minimum: 2, maximum: 7, default: 5, description: 'Desired rows, adjusted to fit books at this height' },
  back: { type: 'boolean', default: true, description: 'Closed behind' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'Use 0 for no books, 0.5 for half full or 1 for full rows' },
  plant: { type: 'boolean', default: false, description: 'Keep space for a pot on the bottom shelf, even without books' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of a few books, or all when covers is accent' },
  covers: { type: 'string', enum: ['mixed', 'accent'], default: 'mixed', description: 'Mixed book colours or shades around accent' },
  things: { type: 'string', enum: ['default', 'vase', 'books', 'jars', 'jug', 'globe'], default: 'default', means: 'piece', description: 'Piece, list or weights standing where no books are' },
} as const

const DEEP = 0.3
const BOARD = 0.024
const SPINES = ['#33424f', '#8c4a3c', '#7f8c77', '#ddd2ba', '#5b4a57', '#b08d57', '#3f5d54', '#a9b0ae']

function shadesOf(hex: string): string[] {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const h = !d ? 0 : max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60
  const hsl = (dh: number, ds: number, dl: number) => {
    const H = (((h + dh) % 360) + 360) % 360
    const S = Math.max(0, Math.min(1, s < 0.08 ? s + ds * 0.08 : s * ds))
    const L = Math.max(0.16, Math.min(0.84, l + dl))
    const c = (1 - Math.abs(2 * L - 1)) * S
    const x = c * (1 - Math.abs(((H / 60) % 2) - 1))
    const m = L - c / 2
    const [R, G, B] =
      H < 60 ? [c, x, 0] : H < 120 ? [x, c, 0] : H < 180 ? [0, c, x] : H < 240 ? [0, x, c] : H < 300 ? [x, 0, c] : [c, 0, x]
    return '#' + [R, G, B].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')
  }
  return [
    hsl(-12, 0.9, -0.2), hsl(-6, 1.05, -0.1), hsl(0, 1, 0), hsl(8, 0.85, -0.06),
    hsl(-8, 0.72, 0.1), hsl(5, 1.08, 0.12), hsl(-4, 0.92, 0.2), hsl(12, 0.78, -0.15),
  ]
}

export default function shelf(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, full, accent, covers, things } = set
  const custom = things !== 'default'
  const palette = covers === 'accent' ? shadesOf(baseColor(accent, '#cf8a3c')) : SPINES
  const wood = \`wood:\${set.wood}\`
  const foot = 0.06
  // A pot needs more headroom than a paperback.
  const extra = set.plant ? 0.065 : 0
  const space = height - foot - BOARD - extra
  const boards = Math.max(Math.ceil(space / 0.43), Math.min(set.boards, Math.floor(space / 0.265)))
  const step = space / boards
  const level = (i: number) => foot + i * step + (i ? extra : 0)
  const inside = width - 2 * BOARD
  const bays = width > 1.05 ? 2 : 1
  const span = (inside + BOARD) / bays
  const row = (i: number, bay: number) => {
    const id = \`\${i + 1}\${bay ? ' right' : ''}\`
    const z = level(i) + BOARD
    const plant = set.plant && i === 0 && bay === bays - 1
    const left = -inside / 2 + bay * span + 0.01
    const right = left + span - BOARD - 0.02 - (plant ? 0.2 : 0)
    const books = []
    // Every board is a little emptier or fuller than the others.
    const until = left + (right - left) * (full + full * (1 - full) * dice.between(\`share \${id}\`, -1, 1))
    let at = left
    for (let n = 1; n <= 60 && full > 0; n++) {
      const name = \`book \${id}.\${n}\`
      const thick = dice.between(\`\${name} thick\`, 0.023, 0.047)
      if (at + thick > until) break
      // Some of one set stand side by side.
      const own = dice.chance(\`\${name} set\`, 0.4) ? name : \`set \${id}.\${Math.ceil(n / 5)}\`
      const tall = Math.min(0.34, step - BOARD) * dice.between(\`\${own} tall\`, 0.62, 0.9)
      books.push(
        part(name, {
          shape: 'box', size: [thick, dice.between(\`\${name} deep\`, 0.16, 0.21), tall], at: [at + thick / 2, -0.01, z],
          surface: dice.chance(\`\${own} accent\`, 0.12) ? accent : dice.pick(\`\${own} color\`, palette),
          material: 'paper',
        }))
      at += thick + 0.001
    }
    const free = right - at
    if (custom) {
      const start = at > left ? at + 0.03 : left
      const room = right - start
      const gap = 0.04
      const head = level(i + 1) - z - 0.005
      const y = set.back ? -0.007 : 0
      const deep = set.back ? 0.286 : 0.29
      const most = room >= 0.25 ? Math.max(1, Math.floor((room + gap) / 0.29)) : 0
      // A spot less here and there has room for something wider.
      const slots = most > 1 && dice.chance(\`wide \${id}\`, 0.5) ? most - 1 : most
      const slot = slots ? (room - (slots - 1) * gap) / slots : 0
      return [
        books,
        plant && put('plant', { from: 'plant', options: { height: 0.3, upright: true, leaves: 12 }, at: [right + 0.1, 0, z] }),
        Array.from({ length: slots }, (_, k) =>
          put(\`thing \${id}.\${k + 1}\`, {
            from: things,
            at: [start + slot / 2 + k * (slot + gap), y, z],
            within: [slot, deep, head],
          }),
        ),
      ]
    }
    const isLying = free > 0.3 && dice.chance(\`lying \${id}\`, 0.5)
    const vase = i === Math.floor(boards / 2) && free > 0.18
    const thing = full > 0 && (vase || isLying) && dice.chance(\`thing \${id}\`, 0.65)
    return [
      books,
      plant && put('plant', { from: 'plant', options: { height: 0.3, upright: true, leaves: 12 }, at: [right + 0.1, 0, z] }),
      thing &&
        put(\`thing \${id}\`, {
          from: isLying ? 'books' : 'vase',
          options: isLying
            ? (covers === 'accent' ? { accent, covers: 'accent' } : {})
            : { bodyHeight: Math.min(0.2, Math.floor((step - 0.1) * 100) / 100), ...(covers === 'accent' && { accent }) },
          at: [at + free / 2, 0, z],
        }),
    ]
  }
  return {
    name: 'Bookshelf',
    parts: [
      part('side', { shape: 'box', size: [BOARD, DEEP, height], at: [width / 2 - BOARD / 2, 0, 0], mirror: 'x', surface: wood }),
      Array.from({ length: boards + 1 }, (_, i) =>
        part(\`board \${i + 1}\`, { shape: 'box', size: [inside + 0.002, DEEP - 0.01, BOARD], at: [0, 0, level(i)], surface: wood, rest: i === boards || (full === 0 && !custom) })),
      set.back && part('back', { shape: 'box', size: [inside, 0.008, height - foot], at: [0, DEEP / 2 - 0.01, foot], surface: wood }),
      bays > 1 && part('divider', {
        shape: 'box', size: [BOARD, DEEP - 0.02, space + extra], at: [0, -0.004, foot + BOARD], surface: wood,
      }),
      Array.from({ length: boards }, (_, i) => Array.from({ length: bays }, (_, bay) => row(i, bay))),
    ],
  }
}
`

export default text
