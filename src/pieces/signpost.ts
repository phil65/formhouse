/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  height: {
    type: 'number',
    minimum: 1.8,
    maximum: 3.29,
    multipleOf: 0.01,
    default: 2.59,
  },
  arms: {
    type: 'integer',
    minimum: 1,
    maximum: 4,
    default: 1,
    description: 'Every second one points to the left',
  },
  long: {
    type: 'number',
    minimum: 0.8,
    maximum: 1.8,
    multipleOf: 0.1,
    default: 1.3,
    description: 'An arm',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
  },
  board: {
    type: 'string',
    format: 'color',
    default: '#f4efe2',
    description: 'The arms',
  },
  letters: {
    type: 'string',
    format: 'color',
    default: '#3a342c',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A signpost with a name on its arms, which point to the right',
  roles: ['signpost'],
  tags: ['village', 'countryside', 'wood'],
} as const
// \`changes\` write another name on it: the part is called name 1.

export const options = {
  height: { type: 'number', minimum: 1.8, maximum: 3.29, multipleOf: 0.01, default: 2.59 },
  arms: { type: 'integer', minimum: 1, maximum: 4, default: 1, description: 'Every second one points to the left' },
  long: { type: 'number', minimum: 0.8, maximum: 1.8, multipleOf: 0.1, default: 1.3, description: 'An arm' },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  board: { type: 'string', format: 'color', default: '#f4efe2', description: 'The arms' },
  letters: { type: 'string', format: 'color', default: '#3a342c' },
} as const

export default function signpost(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { long, arms } = set
  const height = set.height - 0.09
  // A single arm would leave the post at one end of the piece.
  const x = arms === 1 ? -(long - 0.16) / 2 : 0
  const arm = (i: number) => {
    const side = i % 2 ? -1 : 1
    const z = height - 0.42 - i * 0.3
    const tip = 0.13
    const [from, to] = [-0.16, long]
    const corners = [[from, 0], [to - tip, 0], [to, tip], [to - tip, 2 * tip], [from, 2 * tip]].map(([x, up]) => [side * x!, up!] as [number, number])
    const middle = side * (from + to - tip) * 0.5
    const lean = dice.between(\`arm \${i}\`, -1.2, 1.2)
    const name = (behind: string, y: number, turn: number) =>
      part(\`name \${i + 1}\${behind}\`, {
        shape: 'text', text: 'Village', font: 'serif', size: [long - 0.1, 0.004, 0.19], at: [x + middle, y, z + 0.035],
        rotate: [0, turn ? -lean : lean, turn], surface: set.letters,
      })
    return [
      part(\`arm \${i + 1}\`, { shape: 'outline', outline: side < 0 ? corners.toReversed() : corners, thick: 0.035, at: [x, -0.075, z], rotate: [0, lean, 0], surface: set.board, material: 'wood' }),
      name('', -0.095, 0),
      name(' behind', -0.055, 180),
    ]
  }
  return {
    name: 'Signpost',
    parts: [
      part('post', { shape: 'box', size: [0.12, 0.11, height], at: [x, 0, 0], round: 0.012, surface: \`wood:\${set.wood}\` }),
      part('cap', { shape: 'box', size: [0.17, 0.16, 0.09], at: [x, 0, height], top: 0.2, surface: \`wood:\${set.wood}\` }),
      Array.from({ length: arms }, (_, i) => arm(i)),
    ],
  }
}
`

export default text
