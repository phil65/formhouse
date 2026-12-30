import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A table from half a log on crooked branches',
  roles: ['table'],
  tags: ['fairy-tale', 'forest', 'wood', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.9, maximum: 2.8, multipleOf: 0.1, default: 1.6 },
  depth: { type: 'number', minimum: 0.6, maximum: 1.1, multipleOf: 0.05, default: 0.8 },
} as const

const HIGH = 0.72

export default function logtable(_: Where, dice: Dice, { width, depth }: OptionsOf<typeof options>) {
  // From above: the two long sides go in and out.
  const side = (which: string, y: number) =>
    [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((share, i): [number, number] => {
      const ends = i === 0 || i === 5 ? 0.8 : 1
      return [share * width, y * (depth / 2) * ends * dice.between(`${which} ${i}`, 0.88, 1)]
    })
  const outline = [...side('front', -1), ...side('back', 1).toReversed()]
  return {
    name: 'Log table',
    parts: [
      part('bark', { shape: 'outline', flat: true, smooth: true, outline, thick: 0.07, at: [0, 0, HIGH - 0.075], surface: 'bark' }),
      part('top', {
        shape: 'outline', flat: true, smooth: true, outline: outline.map(([x, y]): [number, number] => [x * 0.975, y * 0.95]), thick: 0.02, at: [0, 0, HIGH - 0.02],
        surface: 'wood:#c79a66',
      }),
      [-1, 1].flatMap((a) =>
        [-1, 1].map((b) => {
          const id = `leg ${a < 0 ? 'left' : 'right'} ${b < 0 ? 'front' : 'back'}`
          const [x, y] = [a * (width / 2 - 0.22), b * (depth / 2 - 0.2)]
          const bend = dice.between(id, -0.03, 0.03)
          return [
            part(id, { shape: 'tube', path: [[x + a * 0.08, y + b * 0.05, 0.015], [x + bend, y - bend, 0.36], [x, y, HIGH - 0.05]], thick: 0.075, surface: 'bark' }),
            part(`${id} twig`, {
              shape: 'tube', path: [[x + bend, y - bend, 0.4], [x - a * 0.08, y - b * 0.03, 0.55], [x - a * 0.18, y - b * 0.05, HIGH - 0.06]], thick: 0.035,
              surface: 'bark',
            }),
          ]
        })),
    ],
  }
}
