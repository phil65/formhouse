/** A high road serving estates on either hand. A walk can go on where the cars must turn round. */
import type { P2 } from '../../house/schema.js'
import { mm, pick, point, smooth, towards, within } from '../dice.js'
import type { Ask } from '../layout.js'
import { SIDES } from '../water/words.js'
import { wayId } from '../ways.js'
import { reserve } from './sites.js'
import type { Streets } from './types.js'

const TREES = [
  'Linden',
  'Oak',
  'Willow',
  'Hazel',
  'Ash',
  'Elm',
  'Cedar',
  'Beech',
  'Birch',
  'Rowan',
  'Chestnut',
  'Maple',
  'Laurel',
  'Poplar',
  'Pine',
  'Alder',
  'Pear',
  'Cherry',
  'Apple',
  'Holly',
  // One more than there can be roads: behind these come the names of the file, for the checks.
  'Elder',
  'Walnut',
]

export function gardenNames(names: string[]) {
  const ids = new Set(names.map(wayId))
  return TREES.flatMap((tree, i) => [tree + (i ? ' Grove' : ' Avenue'), tree + ' Walk'])
    .map((usual, i) => {
      let name = usual
      for (let k = 1; ids.has(wayId(name)); k++) name = `Gardens ${i + 1} West ${k}`
      ids.add(wayId(name))
      return name
    })
    .concat(names)
}

const sample = (n: number, at: (t: number) => P2) => Array.from({ length: n + 1 }, (_, i) => at(i / n))

export function gardenSuburb({ seed, size, wished }: Ask, names: string[]): Streets {
  const roll = (key: string, a: number, b: number) => within([a, b], seed, 'garden', key)
  const plan = pick(['axis', 'park', 'closes', 'winding'], seed, 'estate')
  const wet = wished?.river && size >= 220
  const side = typeof wished?.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow')
  const turn = -90 * SIDES.indexOf(side)
  const [c, s] = towards(turn)
  const scale = size / 340
  const rotate = ([x, y]: P2): P2 => [mm(scale * (x * c - y * s)), mm(scale * (x * s + y * c))]
  const open: Streets['open'] = []
  const ways: Streets['ways'] = []
  const sites: NonNullable<Streets['sites']> = []
  const chosen = gardenNames(names)
  const ids = new Set(names.map(wayId))
  const place = (id: string) => {
    let own = id
    for (let n = 1; ids.has(own); n++) own = id + '-' + n
    return own
  }
  let roads = 0,
    paths = 0
  function way(line: P2[], is: 'lane' | 'street' | 'footpath' = 'lane', blind = false) {
    const index = is === 'footpath' ? 2 * paths++ + 1 : 2 * roads++
    const name = names[ways.length] ?? chosen[index]!
    const id = wayId(name)
    const wide = is === 'street' ? 6.4 : is === 'footpath' ? 1.9 : 5.2
    ways.push({ name, id, line: line.map(rotate), wide, is, ...(blind && { until: id }) })
  }
  const foot = (line: P2[]) => way(line, 'footpath')
  const rectangle = (id: string, is: Streets['open'][number]['is'], w: number, from: number, to: number) => {
    const outline: P2[] = [
      [-w, from],
      [w, from],
      [w, to],
      [-w, to],
    ]
    open.push({ id: place(id), is, outline: outline.map(rotate) })
  }
  rectangle('square', 'square', 16, -7, 5)
  rectangle('common', 'green', 17, 5, plan === 'park' ? 93 : 36)
  if (size >= 260) {
    const front = -7 - 8 / scale
    rectangle('forecourt', 'yard', 10 / scale, front, -7 - 3 / scale)
    sites.push({
      id: place('parade'),
      is: 'shops',
      at: rotate([0, front - 4.9 / scale]),
      half: [10, 4.5],
      rotation: 180 + turn,
    })
  }

  const swing = plan === 'axis' ? 0 : roll('swing', 12, plan === 'winding' ? 27 : 23)
  const winding = plan === 'winding'
  const west = winding ? pick([-1, 1], seed, 'bank') * 1.35 : roll('west', -1, 1)
  const east = wet ? 0 : winding ? -west : roll('east', -1, 1)
  const high = (x: number) => -7 + swing * (x < 0 ? west : east) * smooth((Math.abs(x) - 20) / 134)
  // Include each entrance in the curve itself. Joining it to a chord would leave two nearly identical points.
  const main = new Set([-172, -150, -88, -16, 16, 88, 150, 172])
  function entrance(x: number) {
    const same = [...main].find((one) => Math.abs(x - one) < 8)
    if (same !== undefined) return same
    main.add(x)
    return x
  }
  way([], 'street')
  estate(1)
  estate(-1)
  ways[0]!.line = [...main].sort((a, b) => a - b).map((x) => rotate([x, high(x)]))
  return reserve(
    { open, ways, sites, frontage: 'garden' },
    size,
    'green',
    rotate([0, plan === 'park' ? 93 : 36]),
    ([x, y]) => (!wet || x * c + y * s <= 39) && (!wished?.sea || y * c - x * s <= size / 2 - 30),
  )

  function estate(sign: number) {
    const edge = wished?.sea && sign > 0 ? 111 : 132
    const park = plan === 'park' && sign > 0
    const axis = plan === 'axis'
    const across =
      !wet && (winding ? sign < 0 : (axis && sign > 0) || (plan !== 'closes' && roll('across' + sign, 0, 1) < 0.42))
    const lean = axis ? 0 : roll('lean' + sign, -14, 14)
    const sway = roll('hand' + sign, 0, 1) < 0.5 ? -1 : 1
    const bend = sway * (axis || park ? 0 : winding ? 29 : roll('bend' + sign, 9, 18))
    const at = (x: number, y: number): P2 => {
      const t = y / edge
      if (y === 0) x = entrance(x)
      const drift = lean * smooth(t) + bend * t * (1 - t) * 4
      return [
        x + drift * (wet ? (x < -40 ? 0.48 : x > 90 ? 0.27 : 0) : 1 - Math.abs(x) / 220),
        high(x) * (1 - t) + sign * y,
      ]
    }
    const span = roll('span' + sign, 119, 135)
    const inner = park ? 52 : roll('inner' + sign, 34, 46)
    if (across) crescents()
    else arms()

    function crescents() {
      // The outer drive rounds both corners. A second crescent faces it across the back gardens.
      const rise = roll('rise' + sign, 8, 19)
      const y = edge - rise * 0.68
      const outer = (x: number) => at(x, y + rise * (1 - (x / (span - 32)) ** 2))
      const half = (hand: number) => {
        const stem = sample(6, (t) => at(hand * span, t * (y - 32)))
        const corner = sample(6, (t) => {
          const [dx, dy] = towards(90 * t)
          return at(hand * (span - 32 + 32 * dx), y - 32 + 32 * dy)
        })
        return [...stem, ...corner.slice(1)]
      }
      const left = half(-1),
        right = half(1)
      const crown = sample(16, (t) => outer((span - 32) * (2 * t - 1)))
      way([...left, ...crown.slice(1, -1), ...right.toReversed()])
      const a = left[4]!,
        b = right[4]!
      const bow = sample(24, (t) => {
        const arc = 4 * t * (1 - t)
        const x = (t * 2 - 1) * span
        const base = at(x, ((y - 32) * 2) / 3)
        return [base[0], base[1] + sign * arc * (park ? Math.max(0, 98 - ((y - 32) * 2) / 3) : rise)]
      })
      bow[0] = a
      bow[24] = b
      way(bow)
      // A formal approach can carry the axis from the common through the two crescents.
      const avenue = axis && sign > 0 && roll('centre', 0, 1) < 0.4
      if (avenue) way([bow[12]!, crown[8]!, [0, 172]], 'street')
      for (const hand of [-1, 1]) {
        const mid = bow[12 + hand * 4]!
        const end = crown[8 + hand * 4]!
        way([at(hand * inner, 0), mid], !axis && roll('drive' + hand + sign, 0, 1) < 0.48 ? 'footpath' : 'lane')
        if (!avenue) way([mid, end], !axis && roll('outer' + hand + sign, 0, 1) < 0.24 ? 'lane' : 'footpath')
      }
      if (sign > 0) foot([[0, 5], bow[12]!])
    }

    function arms() {
      // One arm can be a close, or come back by its neighbour. Keep junctions off the river banks.
      const columns = wet
        ? [-130, -54, Math.min(31, 29 / scale), Math.max(112, 98 / scale)]
        : [-span, -inner, inner, span]
      const stops: P2[] = []
      for (let i = 0; i < columns.length; i++) {
        const x = columns[i]!
        const key = sign + ' ' + i
        const pair = i % 2 === 0 && !(wet && i === 2) && roll('pair' + key, 0, 1) < (plan === 'closes' ? 0.18 : 0.76)
        const ring = !pair && (!wet || i < 2) && roll('close' + key, 0, 1) < 0.68
        const height = edge - roll('short' + key, 0, pair ? 12 : 14) - (ring ? 17 : 0)
        const arm = (x: number) => {
          const line = sample(9, (t) => at(x, t * (pair ? height - 33 : height)))
          const far = !wet && roll('shortcut' + x + sign, 0, 1) < 0.48
          stops.push(line[pair ? 6 : far ? 9 : 5]!)
          return line
        }
        const start = arm(x)
        if (pair) {
          const end = columns[++i]!
          const other = arm(end)
          const arch = sample(14, (t) => {
            const [dx, dy] = towards(180 - 180 * t)
            return at((x + end) / 2 + (dx * (end - x)) / 2, height - 33 + dy * 33)
          })
          way([...start, ...arch.slice(1, -1), ...other.toReversed()])
        } else {
          way(start, 'lane', true)
          if (ring) roundGreen(start.at(-1)!, sign)
        }
      }
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1]!,
          b = stops[i]!
        if (sign > 0 && i === 2) {
          const end: P2 = [0, park ? 93 : 60]
          foot([a, end, b])
          foot([[0, 5], end])
        } else
          way(
            [a, b],
            i !== 2 && !wet && plan !== 'closes' && roll('join' + i + sign, 0, 1) < 0.34 ? 'lane' : 'footpath',
          )
      }
    }
  }

  function roundGreen(tip: P2, sign: number) {
    const middle: P2 = [tip[0], tip[1] + sign * 10]
    const circle = sample(16, (t) => point(360 * t - sign * 90, 10, middle))
    circle[0] = circle[16] = tip
    way(circle)
    open.push({
      id: place('green-' + ways.length),
      is: 'green',
      outline: sample(12, (t) => point(t * 360, 7, middle))
        .slice(1)
        .map(rotate),
    })
  }
}
