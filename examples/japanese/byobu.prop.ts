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
  const rad = (angle * Math.PI) / 180
  const c = Math.round(Math.cos(rad) * 10000) / 10000
  const s = Math.round(Math.sin(rad) * 10000) / 10000
  const w = 0.52
  const ridge = [0.31, 0.54, 0.36, 0.42, 0.29]
  const foot = [0.14, 0.18, 0.26, 0.19, 0.37]
  return {
    name: 'Byobu',
    parts: Array.from({ length: 4 }, (_, i) => {
      const turn = i % 2 ? -1 : 1
      const x = (i - 1.5) * w * c
      const rotate = turn * angle
      const at = (out: number, z: number): [number, number, number] => [x + turn * s * out, -c * out, z]
      const hills = (name: string, line: number[], out: number, surface: string) => {
        const a = line[i]!
        const b = line[i + 1]!
        return part(name + i, {
          shape: 'outline',
          thick: 0.006,
          at: at(out, 0.035),
          rotate,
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
      return [
        part('frame ' + i, {
          shape: 'box',
          size: [w, 0.034, height],
          at: at(0, 0),
          rotate,
          surface: 'wood:' + set.wood,
        }),
        part('paper ' + i, {
          shape: 'box',
          size: [0.46, 0.01, height - 0.07],
          at: at(0.019, 0.035),
          rotate,
          surface: 'fabric:' + set.paper,
        }),
        hills('far', ridge, 0.026, '#8e7754'),
        hills('near', foot, 0.033, set.fabric),
        i === 2 &&
          part('moon', {
            shape: 'cylinder',
            size: [0.29, 0.29, 0.009],
            at: at(0.024, height * 0.73),
            rotate: [90, 0, rotate],
            surface: '#fff3ce',
          }),
      ]
    }),
  }
}
