/** The market and the exchange face the oldest cut. The rest grows either in belts or along parallel drainage ditches. */
import type { P2 } from '../../house/schema.js'
import { corners } from '../box.js'
import { chance, mm, pick, point, towards, within } from '../dice.js'
import type { Ask } from '../layout.js'
import { parallel } from '../water/canals.js'
import { SIDES } from '../water/words.js'
import { namesFrom, wayId } from '../ways.js'
import { reserve } from './sites.js'
import type { Canal, Streets } from './types.js'

const NAMES = [
  'Market Quay',
  'Exchange Quay',
  'Silk Street',
  'Church Way',
  'Old Wharf',
  'South Walk',
  'Weavers Quay',
  'Brewers Quay',
  'Copper Row',
  'Linen Quay',
  'The Steps',
  'Mill Walk',
  'Fish Market',
  'Anchor Lane',
  'Merchants Row',
  'Ship Street',
  'Bridge Lane',
  'West Walk',
  'Rose Lane',
  'Rope Walk',
  'Chapel Street',
  'New Street',
  'School Lane',
  'Dyers Quay',
  'North Quay',
  'Dock Lane',
  'Lock Street',
  'Glass Lane',
  'Spice Lane',
  'Oak Walk',
  'Bakers Row',
  'The Crane',
  'Riggers Row',
  'Stone Steps',
  'Sailors Lane',
  'The Landing',
  'Long Row',
  'Bell Lane',
  'Salt Lane',
  'North Gate',
]
export const quayNames = (names: string[]) => namesFrom(names, NAMES)

const WALK = 3.8
const QUAY = 4.2
type Street = (line: P2[], wide?: number, is?: 'street' | 'lane' | 'alley') => void

export function canalCity({ seed, size, wished }: Ask, names: string[]): Streets {
  const turn = -90 * SIDES.indexOf(typeof wished?.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow'))
  const [c, s] = towards(turn)
  const rotate = ([x, y]: P2): P2 => [mm(c * x - s * y), mm(s * x + c * y)]
  const roll = (who: string, low: number, high: number) => within([low, high], seed, 'canals', who)
  const half = size / 2
  const edge = half + 2
  const west = -half + 12
  const east = half - (wished?.river && half > 94 ? 52 : 12)
  const sea = !!wished?.sea
  const namesOf = quayNames(names)
  const ways: Streets['ways'] = []
  const canals: Canal[] = []
  const street: Street = (line, wide = 3.2, is = 'lane') => {
    const name = namesOf[ways.length] ?? 'Lane ' + (ways.length + 1)
    ways.push({ name, id: wayId(name), is, line: line.map(rotate), wide })
  }
  const cut = (id: string, line: P2[], wide: number) => canals.push({ id, line: line.map(rotate), wide })
  const width = roll('port', 11, 17)
  const dock = roll('market', 10, 14)
  const port = mm(dock + width / 2 + WALK)
  const north = mm(port + width / 2 + WALK)
  const space = Math.min(east, -west)
  const radial = space > 95 && chance(seed, 'town') < 0.44
  const westSlope = radial || space < 90 ? 0 : roll('upstream', -0.18, 0.19)
  const eastSlope = radial || space < 90 ? 0 : roll('downstream', -0.17, 0.19)
  const bank = (x: number, y: number): P2 => [
    mm(x),
    mm(y + Math.max(0, Math.abs(x) - 45) * (x < 0 ? westSlope : eastSlope)),
  ]
  const course = (a: number, b: number, y: number): P2[] => [
    bank(a, y),
    ...(westSlope || eastSlope ? [bank(-45, y), bank(45, y)] : []),
    bank(b, y),
  ]
  cut('grand-canal', course(west, east, port), width)
  if (wished?.river) canals[0]!.until = 'river'
  street(course(-edge, edge, dock), QUAY, 'street')
  street(course(-edge, east + 6, north), QUAY, 'street')
  const hand = chance(seed, 'steeple') < 0.5 ? 1 : -1
  const square: P2[] = [
    [-16, -12],
    [16, -12],
    [16, dock],
    [-16, dock],
  ]
  const open: Streets['open'] = [
    { id: 'square', is: 'square', outline: square.map(rotate) },
    { id: 'churchyard', is: 'yard', outline: corners({ at: [hand * 20, 0], rotation: 0, half: [4, 8] }).map(rotate) },
  ]
  const sites = [
    { id: 'church', is: 'church', at: rotate([hand * 34.5, 0]), rotation: turn - hand * 90, half: [6.5, 10] as P2 },
  ]
  street([
    [-16, -12],
    [16, -12],
    [16, dock],
  ])
  street(
    [
      [-16, dock],
      [-16, -12],
    ],
    2.6,
    'alley',
  )

  const interval = roll('interval', 62, 73)
  const belt = radial ? Math.min(space - 16, roll('belt', 77, 89)) : interval
  const outer = radial && space > belt + 61 && chance(seed, 'outer') < 0.82 ? space - 11 : belt
  const offset = (wide: number) => mm(wide / 2 + WALK)
  const pier = (line: P2[]) => street([[-edge, line[0]![1]], ...line, [east + 5, line.at(-1)![1]]], QUAY, 'street')
  const gate = -hand * 16
  const crossings = [gate]
  for (const sign of [-1, 1]) {
    const end = sign < 0 ? -west : east
    if (end > 57) crossings.push(sign * (radial ? belt - 30 : Math.min(end - 8, roll('first' + sign, 48, 62))))
    // Land between two ring mouths or beyond the last, clear of the bridges along the quay.
    if (outer > belt) crossings.push((sign * (outer + belt)) / 2)
    else if (end > (radial ? belt + 42 : 135)) crossings.push(sign * (end - 26))
  }
  if (radial) rings()
  else islands()
  const back = !sea && half > 126 && chance(seed, 'basin') < 0.72
  const basin = port + interval
  if (back) {
    const wide = roll('basin', 8, 14)
    cut(
      'timber-dock',
      [
        [west, basin],
        [east, basin],
      ],
      wide,
    )
    for (const side of [-1, 1])
      pier([
        [west, basin + side * offset(wide)],
        [east, basin + side * offset(wide)],
      ])
    if (space > 95) {
      cut(
        'fish-dock',
        [
          [0, port],
          [0, basin],
        ],
        7,
      )
      for (const x of [-7.3, 7.3])
        street([
          [x, north],
          [x, basin - offset(wide)],
        ])
    }
  }
  // Leave the beach and open water beyond the last junction.
  const high = Math.min(half - (sea && half > 90 ? 30 : 8), back ? basin + 49 : north + roll('island', 39, 57))
  if (sea && half > 124) {
    const x = hand * roll('mouth', 17, 24)
    const wide = roll('sea gate', 8, 12)
    cut(
      'sea-gate',
      [
        [x, port],
        [x, high],
      ],
      wide,
    )
    canals.at(-1)!.until = 'sea'
    for (const side of [-1, 1]) {
      const u = x + side * offset(wide)
      street(
        [
          [u, north],
          [u, high],
        ],
        3.5,
        'street',
      )
    }
  }
  if (half > 90)
    street(
      [
        [-edge, high],
        [east, high],
      ],
      3.2,
    )
  for (const [i, x] of crossings.entries()) {
    const top = i === 0 || (!sea && chance(seed, 'gate', i) < 0.4) ? edge : high
    street([bank(x, dock), [x, top]], i === 0 ? 4.6 : roll('landing' + i, 2.7, 4.2))
  }
  // A small paved fish market just across the water, sometimes at one end of the quay.
  if (half > 105) {
    const x = hand * (sea ? -33 : 32)
    open.push({
      id: 'fish-market-yard',
      is: 'yard',
      outline: corners({ at: [x, north + 6], half: [7, 7], rotation: 0 }).map(rotate),
    })
  }
  return reserve({ open, sites, ways, canals }, size, 'quay', rotate([west, port]))

  function rings() {
    const count = pick([5, 6, 7, 8], seed, 'facets')
    const step = 180 / count
    const pole: P2 = [0, port]
    const spoke = (angle: number, r: number) => point(angle, r, pole)
    // The last expansion can turn back into the older belt before reaching the other end of the harbour.
    const stop = chance(seed, 'sweep') < 0.32 ? Math.floor(count * 0.68) : count
    const ring = (r: number, id: string, finish = count, inner = 0) => {
      const wide = roll(id, 9, 13)
      const reach = mm(r / towards(step / 2)[0])
      const line: P2[] = [[r, port]]
      for (let j = 0; j < finish; j++) line.push(spoke(-(j + 0.5) * step, reach))
      const angle = -finish * step
      if (finish === count) line.push([-r, port])
      else line.push(spoke(angle, r), spoke(angle, belt))
      cut(id, line, wide)
      const off = offset(wide)
      for (const side of [-1, 1]) {
        const quay = parallel(line, side * off)
        quay[0]![1] = dock
        if (finish === count) quay.at(-1)![1] = dock
        else quay[quay.length - 1] = point(angle, inner, quay.at(-1)!)
        street(quay, QUAY, 'street')
      }
      return off
    }
    const inner = ring(belt, 'princes-canal')
    const last = outer > belt ? ring(outer, 'outer-canal', stop, inner) : inner
    for (let i = 1; i < count; i++) {
      const angle = -i * step
      const ray = (r: number) => spoke(angle, r)
      const join = outer > belt && i < stop
      const cross = join && i !== 2 && i !== Math.floor(count / 2) && chance(seed, 'waterway', i) < 0.42
      if (cross) {
        const wide = roll('branch' + i, 6, 9)
        cut('cross-cut-' + i, [ray(belt), ray(outer)], wide)
        for (const side of [-1, 1])
          street(parallel([ray(belt + inner), ray(outer - last)], side * offset(wide)), 3.2, 'street')
      }
      const a = ray(belt - inner)
      const origin: P2 = Math.abs(a[0]) > 49 ? [a[0], dock] : [mm(a[0] * 0.31), -12]
      const path: P2[] = [origin, a]
      if (!cross && (outer === belt || i !== stop)) path.push(ray(belt + inner))
      if (!cross && join) {
        path.push(ray(outer - last))
        if (chance(seed, 'across', i) < 0.72 || i === 2) path.push(ray(outer + last))
      }
      if ((outer === belt || i > stop) && i % 2 === 0) path.push(ray(Math.min(space - 2, belt + 49)))
      street(path, roll('ray' + i, 2.5, 4.6))
    }
  }

  function islands() {
    let lastQuay: P2[] | undefined
    let y = port
    let lastCanal: P2[] | undefined
    const rows = Math.max(0, Math.min(2, Math.floor((half + port - 19) / interval)))
    const columns = [-16, 16]
    for (const side of [-1, 1]) {
      const last = side === 1 ? east : -west
      for (let x = roll('column' + side, 55, 72); x < last - 8; x += roll('step' + side, 48, 68)) columns.push(x * side)
    }
    for (let i = 1; i <= rows; i++) {
      const next = y - interval + (i > 1 ? roll('split', -6, 9) : 0)
      const wide = roll('width' + i, 7, 14)
      const off = offset(wide)
      // Leave space for both quays even where successive canals lean towards one another.
      const room = Math.max(0, Math.min(0.13, (half + next - 12) / -west))
      const previous = lastCanal ?? [bank(west, port), bank(east, port)]
      const tilt = Math.max(
        roll('lean' + i, -room, room),
        (next + 34 - previous[0]![1]) / -west,
        (next + 34 - previous.at(-1)![1]) / east,
      )
      const line: P2[] = [
        [west, next + tilt * west],
        [0, next],
        [east, next - tilt * east],
      ]
      cut('gracht-' + i, line, wide)
      const top = parallel(line, off)
      const base = parallel(line, -off)
      pier(top)
      const paired = i < rows || chance(seed, 'one bank') < 0.55
      if (paired) pier(base)
      const at = (path: P2[], x: number): P2 => {
        const a = path[1]!,
          b = x > 0 ? path[2]! : path[0]!
        return [mm(x), mm(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0]))]
      }
      // Link successive canals through a wide block. Keep each mouth away from bridge landings.
      const slips: number[] = []
      for (const side of [-1, 1]) {
        const edge = side === 1 ? east : -west
        const options: number[] = []
        for (let x = i === 1 ? 76 : 38; x < edge - 12; x += 4) {
          const u = x * side
          if (columns.every((v) => Math.abs(u - v) > 18) && (i > 1 || crossings.every((v) => Math.abs(u - v) > 17)))
            options.push(u)
        }
        if (options.length) slips.push(pick(options, seed, 'slip', i, side))
      }
      if (slips.length === 2 && chance(seed, 'pair', i) < 0.73) slips.splice(pick([0, 1], seed, 'end', i), 1)
      for (const x of slips) {
        const width = roll('slip width' + i + x, 6, 9)
        cut('cross-cut-' + canals.length, [lastCanal ? at(lastCanal, x) : bank(x, port), at(line, x)], width)
        for (const side of [-1, 1]) {
          const u = mm(x + side * offset(width))
          street([lastQuay ? at(lastQuay, u) : bank(u, dock), at(top, u)], 3.3, 'street')
        }
      }
      for (const [j, x] of columns.entries()) {
        const a: P2 = lastQuay ? at(lastQuay, x) : j < 2 ? [x, -12] : bank(x, dock)
        const b = at(top, x)
        const path = [a]
        if (i > 1 || j > 1) path.push([mm(x + roll('bend' + i + j, -6, 6)), mm((a[1] + b[1]) / 2)])
        path.push(b)
        if (j === 0 || (paired && (j === columns.length - 1 || chance(seed, 'span', j, i) < 0.57)))
          path.push(at(base, x))
        if (i === rows && path.length > 2 && j === 0) path.push([x, -edge])
        street(path, roll('street' + i + j, 2.3, 4.2), j === 0 ? 'lane' : 'alley')
      }
      if (!paired && half + next > 36) {
        const lane = parallel(line, -26)
        pier(lane)
        for (const x of columns.slice(1))
          if (chance(seed, 'footbridge', x) < 0.37) street([at(top, x), at(lane, x)], 2.3, 'alley')
      }
      y = next
      lastCanal = line
      lastQuay = base
    }
  }
}
