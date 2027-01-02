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
    enum: ['straight', 'corner', 'island', 'paired'],
    default: 'straight',
    description: 'Corner adds a right return, paired adds a matching island',
  },
  equipment: {
    type: 'string',
    enum: ['full', 'cooking', 'washing', 'storage', 'complete', 'vented'],
    default: 'full',
    description: 'Complete adds oven tower and larder, vented has extraction in the hob',
  },
  upper: {
    type: 'boolean',
    default: true,
    description: 'Wall cupboards and hood against a wall',
  },
  fridge: {
    type: 'boolean',
    default: true,
    description: 'Tall fridge at a free end where it fits',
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
  left: {
    type: 'number',
    minimum: 0,
    maximum: 3.6,
    multipleOf: 0.1,
    default: 0,
    description: 'Left return past the 70 cm corner',
  },
  right: {
    type: 'number',
    minimum: 0,
    maximum: 3.6,
    multipleOf: 0.1,
    default: 0,
    description: 'Right return past the 70 cm corner',
  },
  sink: {
    type: 'string',
    enum: ['auto', 'main', 'left', 'right', 'island'],
    default: 'auto',
    description: 'Preferred leg for washing',
  },
  hob: {
    type: 'string',
    enum: ['auto', 'main', 'left', 'right', 'island'],
    default: 'auto',
    description: 'Preferred leg for cooking',
  },
  tall: {
    type: 'string',
    enum: ['auto', 'main', 'left', 'right'],
    default: 'auto',
    description: 'Preferred leg for tall units',
  },
  window: {
    type: 'number',
    minimum: 0,
    maximum: 5.5,
    multipleOf: 0.01,
    default: 0,
    description: 'Window centre from the left end of the main wall, zero for none',
  },
  windowWidth: {
    type: 'number',
    minimum: 0.3,
    maximum: 5.5,
    multipleOf: 0.01,
    default: 1.2,
    description: 'Window opening above the worktop',
  },
  fronts: {
    type: 'string',
    enum: ['bars', 'plain', 'country'],
    default: 'bars',
    description: 'Pull bars, handleless fronts or framed doors',
  },
  enamel: {
    type: 'string',
    format: 'color',
    default: '#edeae1',
    description: 'Upper and tall fronts',
  },
  worktop: {
    type: 'string',
    enum: ['wood', 'stone', 'steel'],
    default: 'wood',
    description: 'Material of all counters',
  },
}

const text: string = `import type { Dice, Joint, OptionsOf, Where, P2, PieceParts, Part } from 'formhouse/piece'

export const meta = {
  about: 'A fitted kitchen with a continuous worktop, appliances, wall cupboards and returns on either side',
  roles: ['counter', 'kitchenrun'],
  tags: ['contemporary', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 1.8, maximum: 5.5, multipleOf: 0.1, default: 3.3, description: 'Overall width including the corner' },
  shape: { type: 'string', enum: ['straight', 'corner', 'island', 'paired'], default: 'straight', description: 'Corner adds a right return, paired adds a matching island' },
  equipment: { type: 'string', enum: ['full', 'cooking', 'washing', 'storage', 'complete', 'vented'], default: 'full', description: 'Complete adds oven tower and larder, vented has extraction in the hob' },
  upper: { type: 'boolean', default: true, description: 'Wall cupboards and hood against a wall' },
  fridge: { type: 'boolean', default: true, description: 'Tall fridge at a free end where it fits' },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Worktop and shelves' },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Lower fronts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Pulls and plinth' },
  left: { type: 'number', minimum: 0, maximum: 3.6, multipleOf: 0.1, default: 0, description: 'Left return past the 70 cm corner' },
  right: { type: 'number', minimum: 0, maximum: 3.6, multipleOf: 0.1, default: 0, description: 'Right return past the 70 cm corner' },
  sink: { type: 'string', enum: ['auto', 'main', 'left', 'right', 'island'], default: 'auto', description: 'Preferred leg for washing' },
  hob: { type: 'string', enum: ['auto', 'main', 'left', 'right', 'island'], default: 'auto', description: 'Preferred leg for cooking' },
  tall: { type: 'string', enum: ['auto', 'main', 'left', 'right'], default: 'auto', description: 'Preferred leg for tall units' },
  window: { type: 'number', minimum: 0, maximum: 5.5, multipleOf: 0.01, default: 0, description: 'Window centre from the left end of the main wall, zero for none' },
  windowWidth: { type: 'number', minimum: 0.3, maximum: 5.5, multipleOf: 0.01, default: 1.2, description: 'Window opening above the worktop' },
  fronts: { type: 'string', enum: ['bars', 'plain', 'country'], default: 'bars', description: 'Pull bars, handleless fronts or framed doors' },
  enamel: { type: 'string', format: 'color', default: '#edeae1', description: 'Upper and tall fronts' },
  worktop: { type: 'string', enum: ['wood', 'stone', 'steel'], default: 'wood', description: 'Material of all counters' },
} as const

type P3 = [number, number, number]
type Unit = { cm: number; kind: string }

// Reserve the appliances in whole centimetres. Never leave less than a pull-out.
function row(set: OptionsOf<typeof options>, width: number): Unit[] {
  const sink = set.equipment === 'full' || set.equipment === 'washing'
  const stove = set.equipment === 'full' || set.equipment === 'cooking'
  let free = Math.round(width * 100) - (sink ? 60 : 0) - (stove ? 60 : 0)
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

type Settings = OptionsOf<typeof options>
type Leg = {
  name: string
  cm: number
  start: number
  reverse: boolean
  towers: boolean
  tight: boolean
  island: boolean
  pocket: number
}
type Plan = { score: number; units: Unit[] }

function storage(cm: number): Unit[] {
  const units: Unit[] = []
  while (cm) {
    const w = [90, 80, 60, 50, 40, 30].find((w) => cm === w || cm >= w + 30)!
    units.push({ cm: w, kind: units.length ? 'cupboard' : 'drawers' })
    cm -= w
  }
  return units
}

const tower = (kind: string) => kind === 'fridge' || kind === 'larder' || kind === 'high oven'

// Work outwards from a corner. A bank of tall units can only finish a free end.
function layout(set: Settings, leg: Leg, wet: boolean, hot: boolean, high: boolean): Plan | undefined {
  const { cm, tight, island, name } = leg
  if (high && (!leg.towers || tight)) return
  const wanted = (choice: string) => choice === 'auto' ? 0 : choice === name ? 500 : -500
  const bank = [...(set.equipment === 'complete' ? ['larder', 'high oven'] : []), ...(set.fridge ? ['fridge'] : [])]
  let best: Plan | undefined
  for (let count = high ? bank.length : 0; count >= (high ? 1 : 0); count--) {
    const tall = bank.slice(bank.length - count)
    const end = cm - count * 60
    if (end < 30 && (!leg.pocket || end !== 0 || count > 0)) continue
    const margin = high && (wet || hot) ? 30 : 0
    const gap = wet && hot ? 30 : 0
    const spare = end - (wet ? 60 : 0) - (hot ? 60 : 0)
    if (spare < gap + margin) continue
    // A wide bowl or a wider hob base absorbs ten or twenty centimetres.
    const extra = spare < 30 ? spare : 0
    const wash = wet && !tight && (spare === 60 && !hot && (leg.towers || name !== 'main') ||
      spare >= 90 + (hot ? margin : 0)) ? 60 : 0
    const sink = wet ? 60 + extra : 0
    const oven = hot ? 60 + (wet ? 0 : extra) : 0
    const free = end - sink - oven - wash
    if (free < 0 || (free > 0 && free < 30)) continue
    const window = name === 'main' && set.window > 0
    const point = (at: number) => leg.start + (leg.reverse ? cm - at : at)
    const covered = (a: number, b: number) => window &&
      Math.abs(point((a + b) / 2) - set.window * 100) < (set.windowWidth * 100 + b - a) / 2
    if (high && covered(end, cm)) continue
    const base = (wet ? 5000 + wanted(set.sink) : 0) + (hot ? 4500 + wanted(set.hob) : 0) +
      (high ? 350 + count * 90 + wanted(set.tall) : 0) + (wash ? 180 : 0)
    // Try both sides of the sink for the dishwasher. Move the wet pair along the worktop in stock increments.
    for (const before of wash ? [true, false] : [false]) {
      for (let lead = 0; lead <= free; lead += 10) {
        if (lead > 0 && lead < 30) continue
        if (!wet && !hot && lead) break
        const trailing = free - lead
        if (trailing && trailing < 30) continue
        const tail = hot && (trailing >= 60 || (trailing === 30 && (!wet || (wash && !before)))) ? 30 : 0
        const between = trailing - tail
        if (wet && hot && between < gap && !(wash && !before)) continue
        if (high && (hot ? !tail : wet && !trailing && (!wash || before))) continue
        const basin = lead + (before ? wash : 0)
        const stove = end - tail - oven
        if (wash && name === 'main' && !leg.towers && (before ? !lead : !trailing && !hot)) continue
        const score = base + (hot && tail ? 18 : 0) + (hot && !covered(stove, stove + oven) ? 45 : 0) +
          (wet && window ? 440 - 2 * Math.abs(point(basin + sink / 2) - set.window * 100) : 0) +
          (wet && name === 'main' ? 40 : 0) + (hot && !island ? 5 : 0) +
          (hot && wet ? Math.min(60, between) / 5 : 15) + (before ? 2 : 0) - lead / 100
        if (best && best.score >= score) continue
        const units: Unit[] = [
          ...storage(lead),
          ...(before ? [{ kind: 'dishwasher', cm: wash }] : []),
          ...(wet ? [{ kind: 'sink', cm: sink }] : []),
          ...(wash && !before ? [{ kind: 'dishwasher', cm: wash }] : []),
          ...storage(between),
          ...(hot ? [{ kind: 'oven', cm: oven }] : []),
          ...storage(tail),
          ...tall.map((kind) => ({ kind, cm: 60 })),
        ]
        best = { units: leg.reverse ? units.toReversed() : units, score }
      }
    }
  }
  return best
}

// Each leg has only eight possible jobs. Fit each once before comparing whole kitchens.
function plan(set: Settings, legs: Leg[]) {
  const full = ['full', 'complete', 'vented'].includes(set.equipment)
  const choices = legs.map((leg) => Array.from({ length: 8 }, (_, job) =>
    layout(set, leg, !!(job & 1), !!(job & 2), !!(job & 4))))
  const any = [-1, ...legs.map((_, i) => i)]
  let score = -Infinity
  let result: Unit[][] = []
  for (const wet of full || set.equipment === 'washing' ? any : [-1])
    for (const hot of full || set.equipment === 'cooking' ? any : [-1])
      for (const high of set.fridge || set.equipment === 'complete' ? any : [-1]) {
        const rows = choices.map((options, i) => options[(wet === i ? 1 : 0) + (hot === i ? 2 : 0) + (high === i ? 4 : 0)])
        if (rows.some((row) => !row)) continue
        const value = rows.reduce((sum, row) => sum + row!.score, 0)
        if (value <= score) continue
        score = value
        result = rows.map((row) => row!.units)
      }
  return result
}

export default function kitchenrun(_: Where, _dice: Dice, set: Settings) {
  const { shape, accent } = set
  const island = shape === 'island'
  const paired = shape === 'paired'
  const l = island ? 0 : Math.round(set.left * 100)
  const r = island ? 0 : Math.round((set.right || (shape === 'corner' ? 1.8 : 0)) * 100)
  const classic = !l && !r && !paired && !set.window && set.enamel === '#edeae1' &&
    set.fronts === 'bars' && set.worktop === 'wood' && set.sink === 'auto' && set.hob === 'auto' &&
    set.tall === 'auto' && !['complete', 'vented'].includes(set.equipment)
  const upper = set.upper && !island
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`
  const steel = 'metal:#b6bab9'
  const enamel = '#edeae1'
  const dark = '#22272e'
  const right = set.width / 2
  const back = island ? 0.18 : ((l || r ? (70 + Math.max(l, r)) / 100 : 0.63) + (paired ? 2.05 : 0)) / 2
  const country = set.fronts === 'country'
  const bare = set.fronts === 'plain'
  const topSurface = set.worktop === 'wood' ? wood : set.worktop === 'stone' ? 'stone:#d6d2c8' : steel
  const tight = !!l && !!r && set.width < 2.55
  const width = Math.round(set.width * 100)
  const legs: Leg[] = [{
    name: 'main', cm: width - (l ? 70 : 0) - (r ? 70 : 0), start: l ? 70 : 0,
    reverse: !l, towers: !island && !(l && r), tight: false, island, pocket: 0,
  }]
  for (const [side, cm] of [l, r].entries()) {
    if (!cm) continue
    const pocket = cm === 70 || cm === 80 ? cm - 30 : Math.min(cm, 60)
    legs.push({ name: side ? 'right' : 'left', cm: cm - pocket, start: 70 + pocket,
      reverse: !side, towers: true, tight, island: false, pocket })
  }
  if (paired) legs.push({ name: 'island', cm: Math.min(240, Math.max(120, width - 180)), start: 0,
    reverse: false, towers: false, tight: false, island: true, pocket: 0 })
  const rows = classic ? [row(set, set.width)] : plan(set, legs)
  const raised = rows.some((units) => units.some(({ kind }) => kind === 'high oven'))

  // The machines.
  const isSteel = (surface: string) => surface === enamel || surface === dark
  // Each cabinet is measured from the wall, even round the corner.
  const cabinet = (id: string, centre: number, w: number, kind: string, wallAt = back, narrow = false, hinge = -1) => {
    const wall = kind === 'wall'
    const cold = kind === 'fridge'
    const bottom = wall ? 1.48 : 0.1
    const tall = tower(kind)
    const top = wall || tall ? 2.16 : 0.864
    const d = wall ? 0.31 : 0.58
    const at = (u: number, v: number, z: number): P3 =>
      [centre + u, wallAt + v, z]
    const rotate = 0
    const box = (name: string, size: P3, pos: P3, surface: string, joint?: Joint, rest = false) =>
      part(id + ' ' + name, { shape: 'box', size, at: at(...pos), rotate, surface, joint, rest, material: isSteel(surface) ? 'steel' : undefined })
    const board = (name: string, z: number, surface = wood) =>
      box(name, [w - 0.036, d - 0.022, 0.018], [0, -d / 2, z], surface, undefined, true)
    const panel = (joint: Joint, x: number, span: number, z: number, h: number, grip: number, level: number, color: string) => [
      part(joint.name, {
        shape: 'box', size: [span - 0.003, 0.018, h - 0.003], at: at(x, -d - 0.01, z + 0.0015),
        bevel: 0.002, rotate, surface: color, joint, material: isSteel(color) ? (wall ? 'wood' : 'steel') : undefined,
      }),
      country && color !== dark && [
        [-1, 1].map((s) => box(joint.name + ' stile ' + s, [0.048, 0.009, h - 0.005],
          [x + s * (span / 2 - 0.027), -d - 0.023, z + 0.0025], color, joint)),
        [0.003, h - 0.045].map((dz, i) => box(joint.name + ' rail ' + i, [span - 0.102, 0.009, 0.042],
          [x, -d - 0.023, z + dz], color, joint)),
      ],
      !bare && (country && color !== dark ? box('knob ' + joint.name, [0.031, 0.03, 0.031],
        [grip, -d - 0.034, level], metal, joint) : part('pull ' + joint.name, {
        shape: 'box', size: [0.124, 0.028, 0.014], at: at(grip, -d - 0.032, level), rotate, surface: metal, joint,
      })),
    ]
    const door = (s: number, span: number, z: number, h: number, name: string) => {
      const x = s * (w - span) / 2
      const joint: Joint = { name: id + ' ' + name, at: at(s * (w / 2 - 0.003), -d - (country ? 0.03 : 0.02), z), turn: s * 80 }
      return panel(joint, x, span, z, h, x - s * (span / 2 - 0.1), wall || z > 0.7 ? z + 0.08 : z + h - 0.08, wall || tall ? set.enamel : accent)
    }
    const drawer = (j: number, z: number, h: number) => {
      const joint: Joint = { name: id + ' drawer ' + j, by: [0, narrow ? -Math.min(0.43, (set.width - 1.32) / 2) : -0.43, 0] }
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
      if (kind === 'larder') return [
        door(hinge, w, 0.1, 2.06, 'door'),
        [0.43, 0.76, 1.09, 1.42, 1.75].map((z, i) => board('shelf ' + i, z)),
      ]
      if (kind === 'oven' || kind === 'high oven' || kind === 'dishwasher') {
        const oven = kind !== 'dishwasher'
        const lift = tall ? 0.67 : 0
        const z = oven ? 0.28 + lift : 0.1
        const joint: Joint = { name: id + ' flap', at: at(0, -0.6, z), axis: 'x', turn: 90 }
        return [
          tall && [door(hinge, w, 0.1, 0.81, 'lower'), board('lower shelf', 0.51),
            box('trim', [w - 0.003, 0.018, 0.04], [0, -0.59, 0.91], steel),
            door(hinge, w, 1.534, 0.626, 'upper'), board('upper shelf', 1.534)],
          oven && [!tall && drawer(1, 0.1, classic ? 0.18 : 0.14), board('oven floor', z, dark),
            !tall && !classic && box('trim', [w - 0.003, 0.018, 0.04], [0, -0.59, 0.24], steel)],
          panel(joint, 0, w, z, 0.78 + lift - z, 0, 0.725 + lift, oven ? dark : accent),
          oven && box('window', [0.48, 0.006, 0.31], [0, -0.601, 0.34 + lift], '#38434c', joint),
          box('controls', [w - 0.003, 0.018, 0.081], [0, -0.59, 0.7815 + lift], steel),
          box('display', [0.132, 0.005, 0.047], [0, -0.601, 0.8 + lift], dark),
          [-1, 1].map((s) => part(id + ' dial ' + s, {
            shape: 'cylinder', size: [0.044, 0.044, 0.022], at: at(s * (w / 2 - 0.08), -0.598, 0.82 + lift), rotate: [90, 0, 0], surface: metal,
          })),
          [0.39, 0.59].map((level, i) => part(id + ' rack ' + i, {
            shape: 'box', size: [w - 0.036, 0.014, 0.012], at: at(0, -0.52, level + lift),
            repeat: { count: 10, step: [0, 0.05, 0] }, surface: steel,
          })),
        ]
      }
      return [
        kind !== 'sink' && board('middle', (bottom + top) / 2),
        (w > (classic ? 0.6 : 0.45)
          ? [door(-1, w / 2, bottom, top - bottom, 'left'), door(1, w / 2, bottom, top - bottom, 'right')]
          : door(hinge, w, bottom, top - bottom, 'door')),
      ]
    }
    const lining = cold || kind === 'dishwasher' ? enamel : kind === 'oven' ? dark : wood
    return [
      [-1, 1].map((s) => box('side ' + s, [0.018, d, top - bottom], [s * (w / 2 - 0.009), -d / 2, bottom], lining)),
      box('back', [w - 0.036, 0.011, top - bottom], [0, -0.0055, bottom], lining),
      board('bottom', bottom, lining), (tall || wall) && board('top', top - 0.018, lining),
      !wall && box('plinth', [w, 0.52, 0.1], [0, -0.27, 0], metal),
      fittings(),
    ]
  }

  const windowAt = set.window - right
  const clear = (x: number, w: number) => !set.window || Math.abs(x - windowAt) >= (w + set.windowWidth) / 2 - 0.0001

  // The door slides behind a fixed cheek into the blind part. The shelf runs the whole way through.
  const blind = (side: number, length: number, wall: boolean) => {
    const id = wall ? 'wall corner' : 'corner'
    const d = wall ? 0.31 : 0.58
    const start = wall ? 0.4 : 0.7
    const z = wall ? 1.48 : 0.1
    const h = wall ? 0.68 : 0.764
    const w = start + length
    const color = wall ? set.enamel : accent
    const board = (name: string, a: number, b: number, c: number, size: P3, surface: string, joint?: Joint) =>
      part(id + ' ' + name, { shape: 'box', size, at: [side * a, -b, c], surface, joint })
    const slide: Joint = { name: id + ' door', by: [-side * (length - 0.025), 0, 0] }
    return [
      board('back', w / 2, 0.008, z, [w, 0.016, h], wood),
      board('end', 0.009, d / 2, z, [0.018, d, h], wood),
      board('side', w - 0.009, d / 2, z, [0.018, d, h], wood),
      board('blind', start / 2, d + 0.009, z, [start, 0.018, h], color),
      board('filler', d + 0.009, (d + start + 0.018) / 2, z, [0.018, start - d - 0.018, h], color),
      board('packing', d / 2, (d + start) / 2, z, [d, start - d, h], wood),
      [0, h / 2, h - 0.018].map((level, i) =>
        board('shelf ' + i, w / 2, (d - 0.024) / 2, z + level, [w - 0.036, d - 0.056, 0.018], wood)),
      // Reaches behind the cheek, or one could look past its edge into the cupboard.
      board('door', start + length / 2 - 0.015, d - 0.026, z + 0.002, [length + 0.026, 0.016, h - 0.004], color, slide),
      board('finger pull', start + length - 0.022, d - 0.012, z + (wall ? 0.07 : h - 0.19), [0.014, 0.012, 0.12], metal, slide),
      !wall && [
        board('plinth', (w + 0.01) / 2, 0.27, 0, [w - 0.01, 0.52, 0.1], metal),
        board('foot', 0.27, 0.615, 0, [0.52, 0.17, 0.1], metal),
      ],
    ]
  }

  const tops: Part[] = []
  const draw = (leg: Leg, units: Unit[]): PieceParts => {
    const main = leg.name === 'main'
    const side = leg.name === 'left' ? -1 : leg.name === 'right' ? 1 : 0
    const wall = main ? back : side ? 0 : -back + 0.63
    const along = leg.cm / 100
    const pocket = leg.pocket / 100
    const length = leg.start / 100 + along
    const start = main ? leg.start / 100 - right : side ? (side > 0 ? 0.7 + pocket : -length) : -along / 2
    const high = units.filter(({ kind }) => tower(kind)).length * 0.6
    const left = (main ? -right : side === 1 ? 0 : start) + (leg.reverse ? high : 0)
    const end = (main ? right : side === -1 ? 0 : start + along) - (leg.reverse ? 0 : high)
    const span = end - left
    const above = upper && !leg.island
    let tap: number | undefined
    let edge = start
    let drawers = 0
    // Keep the names sink and hob wherever they move.
    const inset = (name: string, a: number, b: number, size: P3, surface: string, z: number, bowl = false): Part | false => {
      const x = side ? side * (right - b) : a
      const y = side ? back - side * a : wall - b
      const shape = part(name, {
        shape: 'box', size: side ? [size[1], size[0], size[2]] : size, at: [x, y, z], surface,
        cut: bowl ? [{ shape: 'box', size: side ? [0.368, 0.448, 0.22] : [0.448, 0.368, 0.22], at: [x, y, 0.735], round: 0.02 }] : undefined,
      })
      if (main) return shape
      tops.push(shape)
      return false
    }
    const run = units.map(({ cm, kind }, i) => {
      const w = cm / 100
      const x = edge + w / 2
      edge += w
      if (kind === 'sink') tap = x
      const oven = kind === 'oven'
      const overhead = above && (!main || clear(x, w))
      const hood = overhead && set.equipment !== 'vented'
      const drawer = kind === 'drawers' || (oven && (raised || leg.tight)) || (leg.tight && kind === 'cupboard')
      const id = drawer && side && !drawers++ ? 'drawers' : kind + ' ' + (i + 1)
      const hinge = leg.reverse || classic ? -1 : 1
      return [
        cabinet(id, x, w, drawer ? 'drawers' : kind, wall, leg.tight, hinge),
        overhead && !tower(kind) && !oven && cabinet('wall ' + (i + 1), x, w, 'wall', wall, false, hinge),
        oven && [
          inset('hob', x, 0.32, [0.57, 0.51, 0.008], dark, 0.9),
          [-1, 1].map((s) => part('zones ' + s, {
            shape: 'ring', size: [0.19, 0.19, 0.004], thick: 0.005, at: [x + 0.134 * s, wall - 0.435, 0.908],
            repeat: { count: 2, step: [0, 0.23, 0] }, surface: steel,
          })),
          !classic && !hood && part('extractor', {
            shape: 'box', size: [0.004, 0.27, 0.002], at: [x - 0.016, wall - 0.32, 0.908],
            repeat: { count: 5, step: [0.008, 0, 0] }, surface: metal,
          }),
          hood && [
            part('hood', { shape: 'box', size: [0.596, 0.47, 0.067], at: [x, wall - 0.235, 1.59], surface: country ? set.enamel : steel }),
            part('filter', { shape: 'box', size: [0.53, 0.37, 0.015], at: [x, wall - 0.23, 1.58], surface: metal }),
            part('duct', { shape: 'box', size: [0.26, 0.24, 0.503], at: [x, wall - 0.12, 1.657], surface: country ? set.enamel : steel }),
            country && part('cornice', { shape: 'box', size: [0.6, 0.48, 0.03], at: [x, wall - 0.24, 1.63], surface: wood }),
            !classic && part('behind hood', { shape: 'box', size: [0.6, 0.014, 0.11], at: [x, wall - 0.007, 1.48], surface: steel }),
          ],
        ],
      ]
    })
    const splash = (name: string, a: number, b: number) => b - a > 0.001 && part(name, {
      shape: 'box', size: [b - a, 0.014, 0.58], at: [(a + b) / 2, wall - 0.007, 0.9],
      surface: 'tiles:#d6dcd7',
    })
    const depth = leg.island ? 0.9 : 0.63
    const hole: P3 = [tap ?? 0, wall - 0.35, 0.84]
    if (side || (main && (l || r))) {
      // Draw the two halves of each mitre in the frame of the whole kitchen.
      const front = back - 0.63
      const x = side * right
      const y = back - length + high
      const inner = x - side * 0.63
      const outline: P2[] = side ? [[x, back], [inner, front], [inner, y], [x, y]] :
        [[left, back], [left + (l ? 0.63 : 0), front], [end - (r ? 0.63 : 0), front], [end, back]]
      const a = side ? x - side * 0.35 : tap ?? 0
      const b = side ? back - side * (tap ?? 0) : back - 0.35
      const dx = side ? 0.2 : 0.24
      const dy = side ? 0.24 : 0.2
      tops.push(part(side === 1 ? 'return' : side ? 'left return' : 'worktop', {
        shape: 'outline', flat: true, thick: 0.036, at: [0, 0, 0.864], surface: topSurface, rest: true,
        outline: side < 0 ? outline.toReversed() : outline,
        holes: tap === undefined ? undefined : [[[a - dx, b - dy], [a + dx, b - dy], [a + dx, b + dy], [a - dx, b + dy]]],
      }))
    }
    const openCorner = side && clear(side * (right - 0.2), 0.4)
    return [
      run,
      side !== 0 && [
        blind(side, pocket, false),
        above && !!openCorner && blind(side, 0.3, true),
        above && pocket >= 0.3 && cabinet('wall bridge', side * (0.7 + pocket / 2), pocket, 'wall', wall, false, side),
      ],
      main && above && [-1, 1].map((s) =>
        !!(s < 0 ? l : r) && clear(s * (right - 0.55), 0.3) &&
        cabinet('wall end ' + s, s * (right - 0.55), 0.3, 'wall', wall, false, -s)),
      above && (main && set.window ? [
        splash('splashback left', left, Math.min(end, windowAt - set.windowWidth / 2)),
        splash('splashback right', Math.max(left, windowAt + set.windowWidth / 2), end),
      ] : splash('splashback', left, end)),
      classic && upper && units.at(-1)!.kind === 'oven' && part('behind hood', {
        shape: 'box', size: [0.6, 0.014, 0.11], at: [set.width - right - 0.3, back - 0.007, 1.48], surface: steel,
      }),
      !side && (!main || !(l || r)) && part(main ? 'worktop' : 'top', {
        shape: 'box', size: [span, depth, 0.036], at: [(left + end) / 2, wall + depth / 2 - 0.63, 0.864],
        surface: topSurface, rest: true, cut: tap === undefined ? [] : [{ shape: 'box', size: [0.48, 0.4, 0.09], at: hole }],
      }),
      tap !== undefined && [
        inset('sink', tap, 0.35, [0.48, 0.4, 0.184], steel, 0.72, true),
        part('drain', { shape: 'cylinder', size: [0.075, 0.075, 0.004], at: [tap, wall - 0.35, 0.735], surface: metal }),
        part('tap', {
          shape: 'tube', thick: 0.026, bend: 0.083, surface: steel,
          path: [[tap, wall - 0.09, 0.9], [tap, wall - 0.09, 1.22], [tap, wall - 0.3, 1.22], [tap, wall - 0.3, 1.11]],
        }),
        part('lever', { shape: 'box', size: [0.088, 0.016, 0.022], at: [tap + 0.041, wall - 0.09, 0.97], surface: steel }),
      ],
    ]
  }

  const other = legs.slice(1).map((leg, i) => {
    const s = leg.name === 'left' ? -1 : leg.name === 'right' ? 1 : 0
    return group(s > 0 ? 'return' : leg.name, {
      parts: draw(leg, rows[i + 1]!), rotate: -90 * s, at: [right * s, s ? back : 0, 0],
    })
  })
  return { name: 'Fitted kitchen', parts: [draw(legs[0]!, rows[0]!), other, tops] }
}
`

export default text
