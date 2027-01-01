import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low table with a top like a boomerang, or a round one: three slanting legs go through a smaller top below',
  roles: ['coffeetable'],
  tags: ['midcentury', 'elegant', 'wood'],
} as const

export const options = {
  shape: { type: 'string', enum: ['oblong', 'round'], default: 'oblong' },
  width: { type: 'number', minimum: 0.4, maximum: 1.4, multipleOf: 0.05, default: 1.1 },
  topHeight: { type: 'number', minimum: 0.3, maximum: 0.65, multipleOf: 0.01, default: 0.4 },
  wood: { type: 'string', format: 'color', default: '#b38a5e' },
  tier: { type: 'boolean', default: true, description: 'The smaller top below' },
  laid: { type: 'boolean', default: true, description: 'Books and a vase on it' },
} as const

const THICK = 0.024
type P2 = [number, number]

export default function wingtable(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, topHeight: height } = set
  const isRound = set.shape === 'round'
  const depth = isRound ? width : Math.min(0.68, width * 0.62)
  const wood = `wood:${set.wood}`
  const under = height - THICK
  // The right half as shares, from the front to the back: a bow in front, a tip, and a hollow towards the sofa.
  const half: P2[] = isRound
    ? [-90, -60, -30, 0, 30, 60, 90].map((a): P2 => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)])
    : [[0, -1], [0.42, -0.86], [0.78, -0.42], [0.99, 0.3], [0.97, 0.8], [0.8, 0.98], [0.62, 0.86], [0.36, 0.58], [0, 0.46]]
  const whole = [...half, ...half.slice(1, -1).toReversed().map(([x, y]): P2 => [-x, y])]
  const outline = (share: number) => whole.map(([x, y]): P2 => [(x * share * width) / 2, (y * share * depth) / 2])
  // Each leg goes outwards on its line from the middle to the edge.
  const ways: P2[] = isRound ? [[0, -1], [0.866, 0.5], [-0.866, 0.5]] : [[0, -1], [0.9, 0.7], [-0.9, 0.7]]
  const out = (z: number) => 0.92 - 0.36 * (z / under)
  const low = height * 0.36
  const isLarge = width >= 0.7
  return {
    name: 'Wing table',
    parts: [
      part('top', { shape: 'outline', flat: true, smooth: true, outline: outline(1), thick: THICK, round: 0.008, at: [0, 0, under], surface: wood }),
      ways.map(([x, y], i) => {
        const at = (z: number): [number, number, number] => [(x * out(z) * width) / 2, (y * out(z) * depth) / 2, z]
        return part(`leg ${i + 1}`, { shape: 'tube', path: [at(under + 0.004), at(0)], thick: 0.042, top: 0.5, foot: true, surface: wood })
      }),
      set.tier &&
        part('tier', {
          shape: 'outline', flat: true, smooth: true, outline: outline(out(low) + 0.05), thick: 0.016, round: 0.006, at: [0, 0, low], surface: wood,
        }),
      set.laid && isLarge &&
        put('books', { from: 'books', at: [-width * 0.18, -depth * 0.08, height], turn: dice.between('books', -25, 25) }),
      set.laid &&
        put('vase', { from: 'vase', options: { bodyHeight: 0.18 }, at: [isLarge ? width * 0.2 : 0, dice.between('vase', -0.04, 0.02), height] }),
    ],
  }
}
