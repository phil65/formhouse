/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.1,
    maximum: 6,
    default: 2,
    description: 'Length of the serving top',
  },
  service: {
    type: 'string',
    enum: ['shop', 'cafe', 'bar', 'none'],
    default: 'cafe',
    description: 'Equipment on the counter',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Panelling',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Base and equipment',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Case and coffee machine',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A panelled counter with a till, an espresso machine and cakes, or beer taps and bottles',
  roles: ['counter'],
  tags: ['wood', 'metal', 'cosy'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.1, maximum: 6, default: 2, description: 'Length of the serving top' },
  service: { type: 'string', enum: ['shop', 'cafe', 'bar', 'none'], default: 'cafe', description: 'Equipment on the counter' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Panelling' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Base and equipment' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Case and coffee machine' },
} as const

export default function counter(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const { width, service, accent } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const brass = 'metal:#c59a53'
  const cream = '#fff4da'
  const box = (name: string, x: number, y: number, z: number, w: number, d: number, h: number, surface: string) =>
    part(name, { shape: 'box', at: [x, y, z], size: [w, d, h], surface, round: Math.min(0.012, h / 3, d / 3, w / 3) })
  const disc = (name: string, x: number, y: number, z: number, d: number, h: number, surface: string) =>
    part(name, { shape: 'cylinder', at: [x, y, z], size: [d, d, h], surface })
  const flutes = Math.floor((width - 0.1) / 0.065)
  const left = -width / 2 + 0.32
  const stand = (i: number) => {
    const x = width / 2 - 0.24 - i * 0.42
    const z = i % 2 ? 1.01 : 1.08
    const icing = dice.pick('icing ' + i, ['#f6bec0', cream, '#74412d'])
    return [
      disc('foot ' + i, x, 0, 0.96, 0.16, 0.02, brass),
      disc('stem ' + i, x, 0, 0.98, 0.045, z - 0.98, brass),
      disc('plate ' + i, x, 0, z, 0.35, 0.016, cream),
      disc('sponge ' + i, x, 0, z + 0.016, 0.29, 0.12, '#b67740'),
      disc('filling ' + i, x, 0, z + 0.07, 0.293, 0.02, icing),
      disc('icing ' + i, x, 0, z + 0.136, 0.3, 0.023, icing),
      Array.from({ length: 8 }, (_, j) =>
        part(\`berry \${i} \${j}\`, {
          shape: 'sphere',
          size: [0.034, 0.034, 0.038],
          at: [x + 0.11 * Math.cos((j * Math.PI) / 4), 0.11 * Math.sin((j * Math.PI) / 4), z + 0.155],
          surface: '#ad2539',
        }),
      ),
    ]
  }
  return {
    name: service === 'bar' ? 'Bar' : 'Counter',
    parts: [
      box('plinth', 0, 0, 0, width - 0.16, 0.46, 0.1, metal),
      box('case', 0, 0, 0.09, width - 0.1, 0.5, 0.8, service === 'bar' ? wood : accent),
      Array.from({ length: flutes }, (_, i) =>
        box('reed ' + i, ((i + 0.5) / flutes - 0.5) * (width - 0.1), -0.255, 0.1, 0.044, 0.025, 0.78, wood),
      ),
      box('edging', 0, 0, 0.87, width - 0.03, 0.56, 0.03, brass),
      { ...box('top', 0, 0, 0.9, width, 0.6, 0.06, service === 'cafe' ? 'marble' : wood), rest: true },
      service === 'shop' && [
        box('drawer', left, 0, 0.96, 0.42, 0.36, 0.1, wood),
        box('till', left, 0, 1.06, 0.36, 0.3, 0.18, metal),
        box('display', left, -0.08, 1.24, 0.29, 0.09, 0.1, brass),
        part('price', {
          shape: 'text',
          text: '3.50',
          size: [0.21, 0, 0.07],
          at: [left, -0.13, 1.255],
          surface: metal,
        }),
        box('wrapping paper', -left, 0, 0.96, 0.39, 0.34, 0.025, '#d7b187'),
        disc('twine', -left, 0, 0.985, 0.095, 0.12, cream),
      ],
      service === 'cafe' && [
        box('tray', left, 0, 0.96, 0.53, 0.42, 0.05, metal),
        box('boiler', left, -0.09, 1, 0.51, 0.22, 0.34, accent),
        box('hood', left, 0, 1.23, 0.54, 0.4, 0.14, accent),
        part('badge', {
          shape: 'text',
          text: 'CAFE',
          size: [0.29, 0, 0.085],
          at: [left, -0.205, 1.12],
          surface: cream,
        }),
        box('band', left, 0, 1.34, 0.55, 0.41, 0.025, brass),
        [-1, 1].map((side) => {
          const x = left + side * 0.115
          return [
            disc('head ' + side, x, 0.125, 1.17, 0.1, 0.06, metal),
            box('handle ' + side, x, 0.21, 1.178, 0.027, 0.17, 0.026, metal),
            disc('cup ' + side, x, 0.125, 1.01, 0.083, 0.08, cream),
            disc('coffee ' + side, x, 0.125, 1.09, 0.072, 0.003, '#503022'),
            disc('stack ' + side, x, 0, 1.37, 0.09, 0.11, cream),
          ]
        }),
        Array.from({ length: Math.min(7, Math.floor((width - 0.65) / 0.42)) }, (_, i) => stand(i)),
      ],
      service === 'bar' && [
        disc('tower', left, 0, 0.96, 0.1, 0.38, brass),
        box('taps', left, 0, 1.25, 0.44, 0.09, 0.07, brass),
        [-1, 0, 1].map((i) => [
          disc('pull ' + i, left + i * 0.17, 0, 1.32, 0.035, 0.12, wood),
          disc('tap ' + i, left + i * 0.17, 0.06, 1.2, 0.035, 0.11, brass),
        ]),
        Array.from({ length: Math.min(7, Math.floor((width - 0.7) / 0.12)) }, (_, i) => {
          const x = width / 2 - 0.15 - i * 0.115
          const y = dice.between('row ' + i, -0.11, 0.11)
          return [
            part('bottle ' + i, {
              shape: 'turned',
              profile: [
                [0.94, 0],
                [1, 0.04],
                [1, 0.63],
                [0.42, 0.75],
                [0.4, 0.94],
                [0.48, 0.95],
                [0.48, 1],
              ],
              size: [0.09, 0.09, dice.between('high ' + i, 0.25, 0.34)],
              at: [x, y, 0.96],
              surface: dice.pick('glass ' + i, ['#24483c', '#71452c', '#354433']),
            }),
            disc('label ' + i, x, y, 1, 0.091, 0.09, i % 2 ? accent : cream),
          ]
        }),
      ],
    ],
  }
}
`

export default text
