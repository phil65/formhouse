/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 1.8,
    maximum: 5.5,
    multipleOf: 0.1,
    default: 3.3,
    description: 'Overall width including the corner',
  },
  shape: {
    type: 'string',
    enum: ['straight', 'corner', 'island'],
    default: 'straight',
    description: 'Add a 1.8 m return or a breakfast overhang',
  },
  equipment: {
    type: 'string',
    enum: ['full', 'cooking', 'washing', 'storage'],
    default: 'full',
    description: 'Full fits sink, oven and hob, then dishwasher when space permits',
  },
  upper: {
    type: 'boolean',
    default: true,
    description: 'Wall cupboards and hood against a wall',
  },
  fridge: {
    type: 'boolean',
    default: true,
    description: 'Tall fridge on the left if room for a prep unit, except on islands',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Worktop and shelves',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Lower fronts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Pulls and plinth',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A fitted kitchen with a continuous worktop, appliances, wall cupboards and an optional right return',
  roles: ['counter', 'kitchenrun'],
  tags: ['contemporary', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.8, maximum: 5.5, multipleOf: 0.1, default: 3.3, description: 'Overall width including the corner' },
  shape: { type: 'string', enum: ['straight', 'corner', 'island'], default: 'straight', description: 'Add a 1.8 m return or a breakfast overhang' },
  equipment: { type: 'string', enum: ['full', 'cooking', 'washing', 'storage'], default: 'full', description: 'Full fits sink, oven and hob, then dishwasher when space permits' },
  upper: { type: 'boolean', default: true, description: 'Wall cupboards and hood against a wall' },
  fridge: { type: 'boolean', default: true, description: 'Tall fridge on the left if room for a prep unit, except on islands' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Worktop and shelves' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Lower fronts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls and plinth' },
} as const

type P3 = [number, number, number]
type Unit = { cm: number; kind: string }

// Reserve the appliances in whole centimetres. Never leave less than a pull-out.
function row(set: OptionsOf<typeof options>, width: number): Unit[] {
  const sink = set.equipment === 'full' || set.equipment === 'washing'
  const stove = set.equipment === 'full' || set.equipment === 'cooking'
  let free = Math.round(width * 100) - (sink ? 60 : 0) - (stove ? 60 : 0)
  // In the shortest corners the basin and oven fill the entire straight run.
  if (sink && stove && free < 30) return [{ cm: 60 + free, kind: 'sink' }, { cm: 60, kind: 'oven' }]
  const units: Unit[] = []
  if (set.fridge && set.shape !== 'island' && free >= 90) {
    units.push({ cm: 60, kind: 'fridge' })
    free -= 60
  }
  // A wider sink takes up the 20 cm that would otherwise leave a 50 cm gap.
  const basin = free === 110 || free === 50 ? 80 : 60
  if (sink) free -= basin - 60
  if (sink && free >= 90) {
    const cm = free === 90 ? 45 : 60
    units.push({ cm, kind: 'dishwasher' })
    free -= cm
  }
  if (sink) units.push({ cm: basin, kind: 'sink' })
  // Leave a pair of 30 and 40 for 70. Only use a 50 cm unit if nothing else fits.
  let first = true
  while (free > 0) {
    const cm = [90, 80, 60, 45, 40, 30, 50].find((w) => {
      const left = free - w
      return left === 0 || (left >= 30 && left !== 50 && (left % 10 === 0 || left === 45))
    })!
    units.push({ cm, kind: first ? 'drawers' : 'cupboard' })
    first = false
    free -= cm
  }
  if (stove) units.push({ cm: 60, kind: 'oven' })
  return units
}

export default function kitchenrun(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { shape, accent } = set
  const corner = shape === 'corner'
  const island = shape === 'island'
  const upper = set.upper && !island
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const steel = 'metal:#b6bab9'
  const enamel = '#edeae1'
  const dark = '#22272e'
  const right = set.width / 2
  const width = set.width - (corner ? 0.7 : 0)
  const back = corner ? 1.25 : island ? 0.18 : 0.315
  const units = row(set, width)
  const tall = units[0]!.kind === 'fridge'
  const left = -right + (tall ? 0.6 : 0)
  const span = width - (tall ? 0.6 : 0)

  // The machines.
  const isSteel = (surface: string) => surface === enamel || surface === dark
  // Each cabinet is measured from the wall, even round the corner.
  const cabinet = (id: string, centre: number, w: number, kind: string, side = false) => {
    const wall = kind === 'wall'
    const cold = kind === 'fridge'
    const bottom = wall ? 1.48 : 0.1
    const top = wall || cold ? 2.16 : 0.864
    const d = wall ? 0.31 : 0.58
    const at = (u: number, v: number, z: number): P3 =>
      side ? [right + v, centre - u, z] : [centre + u, back + v, z]
    const rotate = side ? -90 : 0
    const box = (name: string, size: P3, pos: P3, surface: string, joint?: Joint, rest = false) =>
      part(id + ' ' + name, { shape: 'box', size, at: at(...pos), rotate, surface, joint, rest, material: isSteel(surface) ? 'steel' : undefined })
    const board = (name: string, z: number, surface = wood) =>
      box(name, [w - 0.036, d - 0.022, 0.018], [0, -d / 2, z], surface, undefined, true)
    const panel = (joint: Joint, x: number, span: number, z: number, h: number, grip: number, level: number, color: string) => [
      part(joint.name, {
        shape: 'box', size: [span - 0.003, 0.018, h - 0.003], at: at(x, -d - 0.01, z + 0.0015),
        bevel: 0.002, rotate, surface: color, joint, material: isSteel(color) ? (wall ? 'wood' : 'steel') : undefined,
      }),
      part('pull ' + joint.name, {
        shape: 'box', size: [0.124, 0.028, 0.014], at: at(grip, -d - 0.032, level), rotate, surface: metal, joint,
      }),
    ]
    const door = (s: number, span: number, z: number, h: number, name: string) => {
      const x = s * (w - span) / 2
      const joint: Joint = { name: id + ' ' + name, at: at(s * (w / 2 - 0.003), -d - 0.02, z), turn: s * 80 }
      return panel(joint, x, span, z, h, x - s * (span / 2 - 0.1), wall || z > 0.7 ? z + 0.08 : z + h - 0.08, wall || cold ? enamel : accent)
    }
    const drawer = (j: number, z: number, h: number) => {
      const joint: Joint = { name: id + ' drawer ' + j, by: side ? [-0.43, 0, 0] : [0, -0.43, 0] }
      return [
        panel(joint, 0, w, z, h, 0, z + h - 0.056, accent),
        box('base ' + j, [w - 0.05, 0.51, 0.016], [0, -0.326, z + 0.026], wood, joint, true),
        box('rear ' + j, [w - 0.082, 0.016, h - 0.07], [0, -0.079, z + 0.042], wood, joint),
        [-1, 1].map((s) => box(\`runner \${j} \${s}\`, [0.016, 0.51, h - 0.07], [s * (w / 2 - 0.033), -0.326, z + 0.042], wood, joint)),
      ]
    }
    const fittings = () => {
      if (kind === 'drawers') return [drawer(1, 0.1, 0.31), drawer(2, 0.41, 0.28), drawer(3, 0.69, 0.174)]
      if (cold) return [
        door(-1, w, 0.1, 0.68, 'freezer'), door(-1, w, 0.78, 1.38, 'fridge'),
        [0.32, 0.54, 0.77, 1.02, 1.28, 1.54, 1.8].map((z, i) => board('shelf ' + i, z, enamel)),
      ]
      if (kind === 'oven' || kind === 'dishwasher') {
        const oven = kind === 'oven'
        const z = oven ? 0.28 : 0.1
        const joint: Joint = { name: id + ' flap', at: at(0, -0.6, z), axis: 'x', turn: 90 }
        return [
          oven && [drawer(1, 0.1, 0.18), board('oven floor', 0.28, dark)],
          panel(joint, 0, w, z, 0.78 - z, 0, 0.725, oven ? dark : accent),
          oven && box('window', [0.48, 0.006, 0.31], [0, -0.601, 0.34], '#38434c', joint),
          box('controls', [w - 0.003, 0.018, 0.081], [0, -0.59, 0.7815], steel),
          box('display', [0.132, 0.005, 0.047], [0, -0.601, 0.8], dark),
          [-1, 1].map((s) => part(id + ' dial ' + s, {
            shape: 'cylinder', size: [0.044, 0.044, 0.022], at: at(s * (w / 2 - 0.08), -0.598, 0.82), rotate: [90, 0, 0], surface: metal,
          })),
          [0.39, 0.59].map((level, i) => part(id + ' rack ' + i, {
            shape: 'box', size: [w - 0.036, 0.014, 0.012], at: at(0, -0.52, level),
            repeat: { count: 10, step: [0, 0.05, 0] }, surface: steel,
          })),
        ]
      }
      return [
        kind !== 'sink' && board('middle', (bottom + top) / 2),
        kind !== 'open' && (w > 0.6
          ? [door(-1, w / 2, bottom, top - bottom, 'left'), door(1, w / 2, bottom, top - bottom, 'right')]
          : door(-1, w, bottom, top - bottom, 'door')),
      ]
    }
    const lining = cold || kind === 'dishwasher' ? enamel : kind === 'oven' ? dark : wood
    return [
      (kind === 'open' ? [1] : [-1, 1]).map((s) => box('side ' + s, [0.018, d, top - bottom], [s * (w / 2 - 0.009), -d / 2, bottom], lining)),
      box('back', [w - 0.036, 0.011, top - bottom], [0, -0.0055, bottom], lining),
      board('bottom', bottom, lining), (cold || wall) && board('top', top - 0.018, lining),
      !wall && box('plinth', [w, 0.52, 0.1], [0, -0.27, 0], metal),
      fittings(),
    ]
  }

  let tap: number | undefined
  let start = -right
  const run = units.map(({ cm, kind }, i) => {
    const w = cm / 100
    const x = start + w / 2
    if (kind === 'sink') tap = x
    start += w
    const oven = kind === 'oven'
    return [
      cabinet(kind + ' ' + (i + 1), x, w, kind),
      upper && kind !== 'fridge' && !oven && cabinet('wall ' + (i + 1), x, w, 'wall'),
      oven && [
        part('hob', { shape: 'box', size: [0.57, 0.51, 0.008], at: [x, back - 0.32, 0.9], surface: dark }),
        [-1, 1].map((s) => part('zones ' + s, {
          shape: 'ring', size: [0.19, 0.19, 0.004], thick: 0.005, at: [x + 0.134 * s, back - 0.435, 0.908],
          repeat: { count: 2, step: [0, 0.23, 0] }, surface: steel,
        })),
        upper && [
          part('hood', { shape: 'box', size: [0.596, 0.47, 0.067], at: [x, back - 0.235, 1.59], surface: steel }),
          part('filter', { shape: 'box', size: [0.53, 0.37, 0.015], at: [x, back - 0.23, 1.58], surface: metal }),
          part('duct', { shape: 'box', size: [0.26, 0.24, 0.503], at: [x, back - 0.12, 1.657], surface: steel }),
        ],
      ],
    ]
  })
  const depth = island ? 0.9 : 0.63
  const hole: P3 = [tap ?? 0, back - 0.35, 0.84]
  return {
    name: 'Fitted kitchen',
    parts: [
      run,
      upper && part('splashback', {
        shape: 'box', size: [span, 0.014, 0.58], at: [left + span / 2, back - 0.007, 0.9],
        surface: 'tiles:#d6dcd7',
      }),
      upper && units.at(-1)!.kind === 'oven' && part('behind hood', {
        shape: 'box', size: [0.6, 0.014, 0.11], at: [width - right - 0.3, back - 0.007, 1.48], surface: steel,
      }),
      part('worktop', {
        shape: 'box', size: [right - left, depth, 0.036], at: [(left + right) / 2, back + depth / 2 - 0.63, 0.864],
        surface: wood, rest: true, cut: tap === undefined ? [] : [{ shape: 'box', size: [0.48, 0.4, 0.09], at: hole }],
      }),
      tap !== undefined && [
        part('sink', {
          shape: 'box', size: [0.48, 0.4, 0.184], at: [tap, back - 0.35, 0.72], surface: steel,
          cut: [{ shape: 'box', size: [0.448, 0.368, 0.22], at: [tap, back - 0.35, 0.735], round: 0.02 }],
        }),
        part('drain', { shape: 'cylinder', size: [0.075, 0.075, 0.004], at: [tap, back - 0.35, 0.735], surface: metal }),
        part('tap', {
          shape: 'tube', thick: 0.026, bend: 0.083, surface: steel,
          path: [[tap, back - 0.09, 0.9], [tap, back - 0.09, 1.22], [tap, back - 0.3, 1.22], [tap, back - 0.3, 1.11]],
        }),
        part('lever', { shape: 'box', size: [0.088, 0.016, 0.022], at: [tap + 0.041, back - 0.09, 0.97], surface: steel }),
      ],
      // The first return bay is open to keep the two sets of fronts out of each other's way.
      corner && [
        part('corner back', { shape: 'box', size: [0.018, 0.7, 0.764], at: [right - 0.009, back - 0.35, 0.1], surface: wood }),
        part('corner end', { shape: 'box', size: [0.562, 0.018, 0.764], at: [right - 0.299, back - 0.009, 0.1], surface: wood }),
        part('corner post', { shape: 'box', size: [0.12, 0.7, 0.764], at: [right - 0.64, back - 0.35, 0.1], surface: wood }),
        [0.1, 0.482].map((z, i) => part('corner shelf ' + (i + 1), {
          shape: 'box', size: [0.562, 0.7, 0.018], at: [right - 0.299, back - 0.368, z], surface: wood, rest: true,
        })),
        part('corner foot', { shape: 'box', size: [0.52, 0.52, 0.1], at: [right - 0.27, back - 0.27, 0], surface: metal }),
        part('return', { shape: 'box', size: [0.63, 1.87, 0.036], at: [right - 0.315, back - 1.565, 0.864], surface: wood, rest: true }),
        cabinet('return shelves', back - 1.1, 0.8, 'open', true),
        cabinet('return drawers', back - 1.8, 0.6, 'drawers', true),
        cabinet('return cupboard', back - 2.3, 0.4, 'cupboard', true),
      ],
    ],
  }
}
`

export default text
