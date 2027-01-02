/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.8,
    maximum: 3.76,
    multipleOf: 0.02,
    default: 2.76,
  },
  depth: {
    type: 'number',
    minimum: 1.71,
    maximum: 2.61,
    multipleOf: 0.01,
    default: 2.01,
  },
  open: {
    type: 'boolean',
    default: true,
    description: 'Else its shutter is down',
  },
  paint: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#35564a',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'The stripes of the awning',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A newsstand: a kiosk with papers and magazines, one buys from its front under an awning',
  roles: ['kiosk'],
  tags: ['city'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.8, maximum: 3.76, multipleOf: 0.02, default: 2.76 },
  depth: { type: 'number', minimum: 1.71, maximum: 2.61, multipleOf: 0.01, default: 2.01 },
  open: { type: 'boolean', default: true, description: 'Else its shutter is down' },
  paint: { type: 'string', means: 'color', format: 'color', default: '#35564a' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'The stripes of the awning' },
  metal: { type: 'string', format: 'color', default: '#3b3d40' },
} as const

const HIGH = 2.4
const COVERS = ['#c8402f', '#e2b53a', '#3f6fa0', '#efe8d8', '#5d8a5f', '#d98a9c', '#2f3437', '#8f5f9a']

export default function newsstand(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { metal } = set
  const width = set.width - 0.16
  // The open awning reaches 30.5 cm past the front, the closed roof 8 cm past the back.
  const depth = set.depth - (set.open ? 0.61 : 0.16)
  const paint = \`lacquer:\${set.paint}\`
  const [x, front] = [width / 2, -depth / 2 + 0.25]
  const inner = width - 0.3
  const count = Math.floor(inner / 0.27)
  const wide = inner / count
  /** So that all of it, with its awning, has its middle in the middle. */
  const off = set.open ? 0.18 : 0
  const put = (name: string, { at, ...rest }: Parameters<typeof part>[1] & { at: [number, number, number] }) => part(name, { ...rest, at: [at[0], at[1] + off, at[2]] })
  return {
    name: 'Newsstand',
    parts: [
      put('back', { shape: 'box', size: [width, 0.06, HIGH], at: [0, depth / 2 - 0.03, 0], surface: paint }),
      put('side', { shape: 'box', size: [0.06, depth - 0.3, HIGH], at: [x - 0.03, 0.12, 0], surface: paint, mirror: 'x' }),
      put('roof', { shape: 'box', size: [set.width, depth - 0.04, 0.12], at: [0, 0.1, HIGH], surface: metal }),
      put('counter', { shape: 'box', size: [width - 0.12, 0.42, 0.85], at: [0, front + 0.19, 0], surface: paint }),
      put('board', { shape: 'box', size: [width + 0.04, 0.06, 0.42], at: [0, front - 0.05, HIGH - 0.3], surface: paint }),
      put('word', { shape: 'text', text: 'NEWS', size: [width * 0.5, 0, 0.27], at: [0, front - 0.09, HIGH - 0.225], surface: '#f3ead2' }),
      set.open
        ? [
            put('dark', { shape: 'box', size: [width - 0.12, 0.02, 1.3], at: [0, front + 0.5, 0.85], surface: '#2a2723' }),
            Array.from({ length: count }, (_, i) => {
              const at = -inner / 2 + (i + 0.5) * wide
              return [
                // Papers in piles, and magazines in rows behind and below them.
                put(\`pile \${i + 1}\`, { shape: 'box', size: [wide - 0.04, 0.32, dice.between(\`pile \${i}\`, 0.03, 0.12)], at: [at, front + 0.17, 0.85], surface: dice.pick(\`paper \${i}\`, ['#efe9da', '#e6e0d0', ...COVERS.slice(0, 3)]) }),
                [0, 1].map((row) =>
                  put(\`cover \${row + 1} \${i + 1}\`, { shape: 'box', size: [wide - 0.05, 0.02, 0.3], at: [at, front + 0.482, 1.25 + row * 0.36], surface: dice.pick(\`cover \${row} \${i}\`, COVERS) })),
                put(\`low cover \${i + 1}\`, { shape: 'box', size: [wide - 0.05, 0.02, 0.28], at: [at, front - 0.03, 0.46], surface: dice.pick(\`low \${i}\`, COVERS) }),
              ]
            }),
            put('awning', { shape: 'box', size: [width + 0.1, 0.72, 0.03], at: [0, front - 0.38, HIGH - 0.42], rotate: [16, 0, 0], surface: \`stripes:\${set.accent}\` }),
            put('arm', { shape: 'box', size: [0.03, 0.66, 0.03], at: [x - 0.02, front - 0.34, HIGH - 0.5], rotate: [16, 0, 0], surface: metal, mirror: 'x' }),
          ]
        : Array.from({ length: 7 }, (_, i) => put(\`slat \${i + 1}\`, { shape: 'box', size: [width - 0.12, 0.03 + (i % 2) * 0.02, 0.18], at: [0, front + 0.03, 0.85 + i * 0.18], surface: metal })),
    ],
  }
}
`

export default text
