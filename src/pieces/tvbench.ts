/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  bays: {
    type: 'integer',
    minimum: 3,
    maximum: 5,
    default: 3,
    description: 'Number of 48 cm units',
  },
  screen: {
    type: 'string',
    enum: ['medium', 'small', 'large', 'none'],
    default: 'medium',
    description: 'Television width of 112, 90 or 132 cm, or a bare top',
  },
  doors: {
    type: 'boolean',
    default: true,
    description: 'Drop fronts on the two outer bays',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Cabinet and feet',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Painted fronts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Television and back panels',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A low cabinet with a television on twin feet, drop fronts and an open cable bay',
  roles: ['shelf', 'television'],
  tags: ['wood', 'contemporary'],
} as const

export const options = {
  bays: { type: 'integer', minimum: 3, maximum: 5, default: 3, description: 'Number of 48 cm units' },
  screen: { type: 'string', enum: ['medium', 'small', 'large', 'none'], default: 'medium', description: 'Television width of 112, 90 or 132 cm, or a bare top' },
  doors: { type: 'boolean', default: true, description: 'Drop fronts on the two outer bays' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Cabinet and feet' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Painted fronts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Television and back panels' },
} as const

export default function tvbench(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { bays, screen } = set
  const w = bays * 0.48
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const tv = { small: 0.9, medium: 1.12, large: 1.32, none: 0 }[screen]
  const h = tv * 9 / 16
  const foot = (name: string, x: number) => part(name, {
    shape: 'cylinder', size: [0.042, 0.042, 0.13], top: 1.4, at: [x, 0.155, 0], mirror: 'y', surface: wood,
  })
  return {
    name: 'Television bench',
    parts: [
      foot('left', 0.06 - w / 2), foot('middle', 0), foot('right', w / 2 - 0.06),
      [0.13, 0.43].map((z, i) => part(i ? 'top' : 'bottom', {
        shape: 'box', size: [w + 0.02, 0.43, 0.025], at: [0, 0, z], bevel: 0.003, surface: wood, rest: true,
      })),
      part('partition', {
        shape: 'box', size: [0.02, 0.4, 0.275], at: [-w / 2, 0.01, 0.155], repeat: { count: bays + 1, step: [0.48, 0, 0] }, surface: wood,
      }),
      Array.from({ length: bays }, (_, i) => {
        const x = (i - (bays - 1) / 2) * 0.48
        const joint: Joint = { name: \`flap \${i + 1}\`, at: [x, -0.21, 0.158], axis: 'x', turn: 90 }
        return [
          part(\`back \${i + 1}\`, { shape: 'box', size: [0.46, 0.009, 0.208], at: [x, 0.2, 0.155], surface: metal }),
          set.doors && (i === 0 || i === bays - 1)
            ? part(joint.name, { shape: 'box', size: [0.477, 0.018, 0.272], at: [x, -0.2, 0.1565], surface: set.soft, joint })
            : part(\`shelf \${i + 1}\`, { shape: 'box', size: [0.46, 0.35, 0.018], at: [x, 0, 0.282], surface: wood, rest: true }),
        ]
      }),
      tv > 0 && [
        part('stand', {
          shape: 'tube', path: [[tv * 0.34, 0.167, 0.462], [tv * 0.32, 0.05, 0.544], [tv * 0.36, -0.087, 0.462]],
          bend: 0.012, thick: [0.025, 0.018], mirror: 'x', surface: metal,
        }),
        part('frame', { shape: 'box', size: [tv, 0.044, h], at: [0, 0.05, 0.523], bevel: 0.007, surface: metal }),
        part('screen', { shape: 'box', size: [tv - 0.026, 0.006, h - 0.031], at: [0, 0.026, 0.541], surface: '#17202c' }),
        part('standby', { shape: 'box', size: [0.014, 0.004, 0.005], at: [tv / 2 - 0.043, 0.027, 0.531], surface: '#ce5544' }),
      ],
    ],
  }
}
`

export default text
