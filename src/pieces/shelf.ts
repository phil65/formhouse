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
    description: 'With things on them',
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
    description: 'How much is in it',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of a few books',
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
  boards: { type: 'integer', minimum: 2, maximum: 7, default: 5, description: 'With things on them' },
  back: { type: 'boolean', default: true, description: 'Closed behind' },
  full: { type: 'number', minimum: 0, maximum: 1, multipleOf: 0.1, default: 0.7, description: 'How much is in it' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of a few books' },
} as const

const DEEP = 0.3
const BOARD = 0.024
const SPINES = ['#33424f', '#8c4a3c', '#7f8c77', '#ddd2ba', '#5b4a57', '#b08d57', '#3f5d54', '#a9b0ae']

export default function shelf(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, height, boards, full, accent } = set
  const wood = \`wood:\${set.wood}\`
  const foot = 0.06
  const step = (height - foot - BOARD) / boards
  const inside = width - 2 * BOARD

  const row = (i: number) => {
    const [id, z, right] = [\`\${i + 1}\`, foot + i * step + BOARD, inside / 2 - 0.01]
    const books = []
    // Every board is a little emptier or fuller than the others.
    const until = -right + 2 * right * Math.min(1, full * dice.between(\`share \${id}\`, 0.7, 1.35))
    let at = -right
    for (let n = 1; n <= 60 && full > 0; n++) {
      const name = \`book \${id}.\${n}\`
      const thick = dice.between(\`\${name} thick\`, 0.02, 0.045)
      if (at + thick > until) break
      // Some of one set stand side by side.
      const own = dice.chance(\`\${name} set\`, 0.4) ? name : \`set \${id}.\${Math.ceil(n / 5)}\`
      const tall = (step - BOARD) * dice.between(\`\${own} tall\`, 0.62, 0.9)
      books.push(
        part(name, {
          shape: 'box', size: [thick, dice.between(\`\${name} deep\`, 0.16, 0.21), tall], at: [at + thick / 2, -0.01, z], round: 0.002,
          surface: dice.chance(\`\${own} accent\`, 0.12) ? accent : dice.pick(\`\${own} color\`, SPINES),
        }))
      at += thick + 0.001
    }
    const free = right - at
    const isLying = free > 0.3 && dice.chance(\`lying \${id}\`, 0.5)
    const thing = full > 0 && free > 0.18 && step > 0.24 && dice.chance(\`thing \${id}\`, 0.65)
    return [
      books,
      thing &&
        put(\`thing \${id}\`, {
          from: isLying ? 'books' : 'vase',
          options: isLying ? {} : { height: Math.min(0.2, Math.floor((step - 0.1) * 100) / 100) },
          at: [at + free * 0.55, -0.01, z],
        }),
    ]
  }
  return {
    name: 'Bookshelf',
    parts: [
      part('side', { shape: 'box', size: [BOARD, DEEP, height], at: [width / 2 - BOARD / 2, 0, 0], round: 0.003, mirror: 'x', surface: wood }),
      Array.from({ length: boards + 1 }, (_, i) =>
        part(\`board \${i + 1}\`, { shape: 'box', size: [inside + 0.002, DEEP - 0.01, BOARD], at: [0, 0, foot + i * step], round: 0.003, surface: wood, rest: i === boards || full === 0 })),
      set.back && part('back', { shape: 'box', size: [inside, 0.008, height - foot], at: [0, DEEP / 2 - 0.01, foot], surface: wood }),
      Array.from({ length: boards }, (_, i) => row(i)),
    ],
  }
}
`

export default text
