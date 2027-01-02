/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  kind: {
    type: 'string',
    enum: ['sedan', 'hatchback', 'taxi', 'family', 'van', 'pickup', 'truck'],
    default: 'sedan',
  },
  paint: {
    type: 'string',
    means: 'color',
    anyOf: [
      {
        enum: ['usual'],
      },
      {
        format: 'color',
      },
    ],
    default: 'usual',
    description: 'Usual: a taxi is yellow, a van mostly white',
  },
  trim: {
    type: 'string',
    format: 'color',
    default: '#26282a',
    description: 'Bumpers and wheel arches',
  },
  lit: {
    type: 'boolean',
    default: false,
    description: 'Its lamps are on',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A car with its nose at the front: a sedan, a hatchback, a taxi, a family car, a van, a pickup or a truck',
  roles: ['car', 'van'],
  tags: ['city', 'suburb', 'contemporary'],
  mass: 1400,
} as const

export const options = {
  kind: { type: 'string', enum: ['sedan', 'hatchback', 'taxi', 'family', 'van', 'pickup', 'truck'], default: 'sedan' },
  paint: { type: 'string', means: 'color', anyOf: [{ enum: ['usual'] }, { format: 'color' }], default: 'usual', description: 'Usual: a taxi is yellow, a van mostly white' },
  trim: { type: 'string', format: 'color', default: '#26282a', description: 'Bumpers and wheel arches' },
  lit: { type: 'boolean', default: false, description: 'Its lamps are on' },
} as const

type P2 = [number, number]
const GLASS = 'lacquer:#2f3f49'
const COLORS = ['#a9adb0', '#e4e4e0', '#2b2e33', '#7d2a2a', '#2f4a6b', '#5d6f63', '#8a8f94', '#b59a6a']

/** Seen from its left side: from the nose (less than 0) to the tail, and up. \`belt\` is where the windows begin. */
const FORMS = {
  sedan: { wide: 1.8, wheels: [-1.4, 1.38], body: [[-2.26, 0.3], [2.24, 0.32], [2.3, 0.58], [2.24, 0.96], [1.5, 0.99], [-0.9, 0.95], [-2.02, 0.8], [-2.28, 0.64]], cabin: [[-0.95, 1.72], [-0.22, 1.02]], belt: 0.95, top: 1.42 },
  hatchback: { wide: 1.66, wheels: [-1.32, 1.29], body: [[-2.04, 0.3], [-1.72, 0.21], [1.73, 0.21], [2.04, 0.31], [2.08, 0.66], [1.96, 0.89], [0.05, 0.92], [-0.88, 0.9], [-1.83, 0.76], [-2.08, 0.62]], cabin: [[-0.92, 1.84], [-0.21, 1.26]], belt: 0.9, top: 1.45 },
  family: { wide: 1.88, wheels: [-1.42, 1.4], body: [[-2.24, 0.36], [2.2, 0.38], [2.28, 0.62], [2.24, 1.08], [-0.95, 1.06], [-2.06, 0.96], [-2.28, 0.74]], cabin: [[-1.02, 2.18], [-0.32, 1.92]], belt: 1.06, top: 1.72 },
  van: { wide: 1.96, wheels: [-1.62, 1.6], body: [[-2.5, 0.34], [2.5, 0.36], [2.54, 0.6], [2.52, 2.3], [2.4, 2.42], [-1.0, 2.42], [-1.24, 2.34], [-1.98, 1.22], [-2.42, 1.02], [-2.56, 0.72]], cabin: undefined, belt: 1.3, top: 2.1 },
  pickup: { wide: 1.96, wheels: [-1.68, 1.62], body: [[-2.6, 0.4], [2.58, 0.42], [2.62, 0.7], [2.6, 1.08], [-1.2, 1.08], [-2.4, 1], [-2.64, 0.78]], cabin: [[-1.2, 0.72], [-0.56, 0.52]], belt: 1.08, top: 1.78 },
  truck: { wide: 2.06, wheels: [-2.1, 1.7], body: [[-3.02, 0.42], [-1.02, 0.42], [-1.02, 2.2], [-1.12, 2.28], [-2.2, 2.28], [-2.38, 2.2], [-2.78, 1.24], [-3.04, 1.08]], cabin: undefined, belt: 1.32, top: 2.08 },
} as const

export default function car(_: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const hatch = set.kind === 'hatchback'
  const isTaxi = set.kind === 'taxi'
  const { wide, wheels, body, cabin, belt, top } = FORMS[isTaxi ? 'sedan' : (set.kind as keyof typeof FORMS)]
  const usual = isTaxi ? '#e9b01f' : set.kind === 'van' || set.kind === 'truck' ? dice.pick('paint', ['#e8e8e3', '#e8e8e3', '#6f8794', '#8a5a3a']) : dice.pick('paint', COLORS)
  const paint = \`lacquer:\${set.paint === 'usual' ? usual : set.paint}\`
  const { trim } = set
  const half = wide / 2
  const isLarge = set.kind === 'truck'
  const [radius, axle] = isLarge ? [0.42, 0.42] : [0.33, 0.33]
  const nose = Math.min(...body.map(([y]) => y))
  const tail = isLarge ? 3.05 : Math.max(...body.map(([y]) => y))
  /** Something flat seen from the side, through its whole width. */
  const side = (name: string, outline: readonly (readonly [number, number])[], thick: number, surface: string, round = 0) =>
    part(name, { shape: 'outline', outline: outline.map(([y, z]): P2 => [y, z]), thick, ...(round && { round }), rotate: [0, 0, 90], surface })
  // Only the arches go all the way through. Leave daylight between the tyres under the car.
  const disc = (name: string, y: number, r: number, corners: number, x: number, thick: number, surface: string) => {
    const outline = Array.from({ length: corners }, (_, i): P2 => {
      const angle = (i * 2 * Math.PI) / corners
      return [y + r * Math.sin(angle), axle - r * Math.cos(angle)]
    })
    return part(name, { shape: 'outline', outline, thick, at: [x, 0, 0], rotate: 90, mirror: 'x', surface })
  }
  const post = (name: string, low: number, high: number, broad: number) =>
    part(name, { shape: 'outline', outline: [[low, belt - 0.03], [low + broad, belt - 0.03], [high + broad * 0.8, top], [high, top]], thick: 0.06, at: [half - 0.17, 0, 0], rotate: [0, 0, 90], mirror: 'x', surface: paint })
  /** A window of a van, in the skin of its side. */
  const pane = (name: string, outline: P2[]) => side(name, outline, wide + 0.02, GLASS)
  const lamp = { glow: set.lit || undefined }

  return {
    name: { sedan: 'Car', hatchback: 'Hatchback', taxi: 'Taxi', family: 'Family car', van: 'Van', pickup: 'Pickup', truck: 'Truck' }[set.kind],
    parts: [
      side('body', body, wide, paint, hatch ? 0.1 : 0.05),
      hatch && [
        part('handles', { shape: 'box', size: [0.026, 0.14, 0.028], at: [half, 0.18, 0.76], round: 0.009, mirror: 'x',
          repeat: { count: 2, step: [0, 0.76, 0] }, surface: 'chrome' }),
        part('door seam', { shape: 'box', size: [0.008, 0.011, 0.5], at: [half, 0.46, 0.29], mirror: 'x', surface: trim }),
        part('sill', { shape: 'box', size: [0.024, 1.8, 0.042], at: [half - 0.008, 0, 0.26], mirror: 'x', surface: trim }),
        part('front plate', { shape: 'box', size: [0.43, 0.018, 0.11], at: [0, nose - 0.026, 0.332], surface: '#eee9d9' }),
      ],
      wheels.map((y, i) => {
        const name = i ? 'rear' : 'front'
        return [
          side(\`\${name} arch\`, hatch ? arcPoints({ center: [y, axle], radius: radius + 0.06, from: 0, to: 180 }) : Array.from({ length: 6 }, (_, j): P2 => {
            const angle = (j * Math.PI) / 5
            return [y + (radius + 0.06) * Math.cos(angle), axle + (radius + 0.06) * Math.sin(angle)]
          }), wide + 0.012, trim),
          disc(\`\${name} wheels\`, y, radius, hatch ? 24 : 10, half - 0.09, 0.23, '#1b1c1e'),
          disc(\`\${name} rims\`, y, radius * 0.55, hatch ? 20 : 8, half + 0.023, 0.024, isLarge ? '#c9c9c4' : '#b4b8bb'),
        ]
      }),
      cabin && [
        side('windows', [[cabin[0][0], belt - 0.03], [cabin[0][1], belt - 0.03], [cabin[1][1], top], [cabin[1][0], top]], wide - 0.3, GLASS),
        side('roof', [[cabin[1][0] - 0.05, top - 0.02], [cabin[1][1] + 0.05, top - 0.02], [cabin[1][1] - 0.02, top + 0.05], [cabin[1][0] + 0.04, top + 0.05]], wide - 0.27, paint),
        // What holds the roof, at both ends and between the doors.
        post('front post', cabin[0][0], cabin[1][0], 0.1),
        post('rear post', cabin[0][1] - 0.2, cabin[1][1] - 0.12, 0.2),
        post('middle post', (cabin[1][0] + cabin[1][1]) / 2 - 0.1, (cabin[1][0] + cabin[1][1]) / 2 - 0.08, 0.09),
      ],
      set.kind === 'van' && [
        pane('door window', [[-1.72, belt], [-0.72, belt], [-0.72, 1.98], [-1.24, 1.98]]),
        part('windscreen', { shape: 'box', size: [wide - 0.24, 0.02, 1.12], at: [0, -1.962, 1.255], rotate: [-33.5, 0, 0], surface: GLASS }),
        part('rear windows', { shape: 'box', size: [0.66, 0.02, 0.6], at: [0.42, tail + 0.002, 1.4], surface: GLASS, mirror: 'x' }),
        part('joint', { shape: 'box', size: [0.012, 0.02, 1.6], at: [half, -0.5, 0.6], surface: trim, mirror: 'x' }),
      ],
      set.kind === 'pickup' && [
        part('bed', { shape: 'box', size: [wide - 0.24, 1.7, 0.03], at: [0, 1.68, 1.06], surface: '#1f2123' }),
        part('rail', { shape: 'box', size: [0.1, 1.74, 0.07], at: [half - 0.06, 1.69, 1.07], surface: trim, mirror: 'x' }),
      ],
      isLarge && [
        pane('door window', [[-2.44, belt], [-1.3, belt], [-1.3, 2], [-2.1, 2]]),
        part('windscreen', { shape: 'box', size: [wide - 0.24, 0.02, 0.88], at: [0, -2.76, 1.31], rotate: [-22.6, 0, 0], surface: GLASS }),
        part('frame', { shape: 'box', size: [1.1, 4.4, 0.22], at: [0, 0.8, 0.5], surface: trim }),
        part('box', { shape: 'box', size: [2.2, 3.95, 2.15], at: [0, 1.06, 0.76], surface: '#e6e4dc' }),
        part('edge', { shape: 'box', size: [2.24, 3.99, 0.08], at: [0, 1.06, 0.72], surface: trim }),
        part('stripe', { shape: 'box', size: [2.23, 3.9, 0.34], at: [0, 1.06, 1.5], surface: paint }),
        part('rear door', { shape: 'box', size: [1.96, 0.03, 1.9], at: [0, 3.035, 0.86], surface: '#c9c8c0' }),
      ],
      isTaxi && [
        part('sign', { shape: 'box', size: [0.6, 0.2, 0.17], at: [0, 0.36, top + 0.03], surface: '#f4efe0', ...lamp }),
        part('word', { shape: 'text', text: 'TAXI', size: [0.42, 0, 0.11], at: [0, 0.255, top + 0.06], surface: '#26282a' }),
        side('band', [[-0.85, 0.66], [1.95, 0.68], [1.95, 0.74], [-0.85, 0.72]], wide + 0.008, trim),
      ],
      part('front bumper', { shape: 'box', size: [wide - 0.04, 0.21, 0.145], at: [0, nose + 0.08, isLarge ? 0.42 : 0.32], surface: trim }),
      part('rear bumper', { shape: 'box', size: [wide - 0.04, 0.19, 0.14], at: [0, tail - 0.075, isLarge ? 0.46 : 0.34], surface: trim }),
      part('grille', { shape: 'box', size: [wide * 0.44, 0.085, 0.18], at: [0, nose + 0.029, isLarge ? 0.74 : 0.535], surface: '#1b1c1e' }),
      part('headlamp', { shape: 'box', size: [wide * 0.205, 0.095, 0.135], at: [half - wide * 0.143, nose + 0.035, isLarge ? 0.785 : 0.58], surface: '#fff6dc', mirror: 'x', ...lamp }),
      part('rear lamp', { shape: 'box', size: [0.26, 0.08, 0.14], at: [half - 0.2, tail - 0.025, isLarge ? 0.55 : 0.72], surface: '#b3261e', mirror: 'x', ...lamp }),
      part('plate', { shape: 'box', size: [0.34, 0.065, 0.13], at: [0, tail - 0.009, isLarge ? 0.5 : 0.6], surface: '#e8e4d6' }),
      part('mirror', { shape: 'box', size: hatch ? [0.13, 0.09, 0.1] : [0.2, 0.09, 0.13], at: [hatch ? half - 0.01 : half + 0.03, isLarge ? -2.42 : cabin ? cabin[0]![0] + 0.42 : -1.62, belt - 0.05], surface: trim, mirror: 'x' }),
    ],
  }
}
`

export default text
