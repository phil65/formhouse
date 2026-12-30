import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A four-leaf folding screen with a rising moon and two ranges of hills washed across gold paper',
  roles: ['screen'],
  tags: ['japanese', 'paper', 'elegant'],
} as const

export const options = {
  height: { type: 'number', minimum: 1.1, maximum: 1.9, multipleOf: 0.1, default: 1.5 },
  angle: {
    type: 'integer',
    minimum: 10,
    maximum: 50,
    default: 22,
    description: 'Degrees each leaf turns from straight',
  },
  wood: { type: 'string', format: 'color', default: '#422819' },
  paper: { type: 'string', format: 'color', default: '#d3a75e' },
  fabric: { type: 'string', format: 'color', default: '#344968' },
} as const

export default function byobu(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { angle, height } = set
  const w = 0.52
  const span = w * Math.cos((angle * Math.PI) / 180)
  const ridge = [0.31, 0.54, 0.36, 0.42, 0.29]
  const foot = [0.14, 0.18, 0.26, 0.19, 0.37]
  return {
    name: 'Byobu',
    parts: Array.from({ length: 4 }, (_, i) => {
      const turn = i % 2 ? -1 : 1
      const hills = (name: string, line: number[], out: number, surface: string) => {
        const a = line[i]!
        const b = line[i + 1]!
        return part(name, {
          shape: 'outline',
          thick: 0.006,
          at: [0, -out, 0.035],
          surface,
          outline: [
            [-0.23, 0],
            [0.23, 0],
            [0.23, b * height],
            [0.06, ((a + b) / 2 + dice.between(name + i, -0.05, 0.08)) * height],
            [-0.23, a * height],
          ],
        })
      }
      return group('leaf ' + i, {
        rotate: turn * angle,
        at: [(i - 1.5) * span, 0, 0],
        parts: [
          part('frame', {
            shape: 'box',
            size: [w, 0.034, height],
            at: [0, 0, 0],
            surface: 'wood:' + set.wood,
          }),
          part('paper', {
            shape: 'box',
            size: [0.46, 0.01, height - 0.07],
            at: [0, -0.019, 0.035],
            surface: 'fabric:' + set.paper,
          }),
          hills('far', ridge, 0.026, '#8e7754'),
          hills('near', foot, 0.033, set.fabric),
          i === 2 &&
            part('moon', {
              shape: 'cylinder',
              size: [0.29, 0.29, 0.009],
              at: [0, -0.024, height * 0.73],
              rotate: [90, 0, 0],
              surface: '#fff3ce',
            }),
        ],
      })
    }),
  }
}
