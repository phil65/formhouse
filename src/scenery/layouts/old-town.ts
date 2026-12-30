/** Two trade routes, the market in their elbow, and a succession of lanes joining them further out. */
import type { P2 } from '../../house/schema.js'
import { corners } from '../box.js'
import { angleOf, chance, mm, pick, point, reach, towards, within } from '../dice.js'
import type { Ask } from '../layout.js'
import { along, lengthOf, wayId } from '../ways.js'
import { SIDES } from '../water/words.js'
import { clearOf } from './plots.js'
import type { Streets } from './types.js'

const NAMES = [
  'High Street',
  'Church Way',
  'Corn Market',
  'Cloth Hall',
  'Mill Street',
  'Potters Lane',
  'Salt Lane',
  'Tanners Row',
  'New Lane',
  'The Shambles',
  'Abbey Walk',
  'Lime Walk',
  'Castle Hill',
  'Weavers Lane',
  'Long Acre',
  'Well Lane',
  'Arch Street',
  'Dyers Row',
  'Bakehouse Lane',
  'School Lane',
  'Rose Alley',
  'Sheep Street',
  'Ferry Lane',
  'Orchard Close',
  'Hops Lane',
  'Bell Yard',
  'East Street',
  'Goose Green',
  'Friars Lane',
  'Barley Row',
]

const between = (a: P2, b: P2, t: number): P2 => [mm(a[0] + t * (b[0] - a[0])), mm(a[1] + t * (b[1] - a[1]))]

export function streetNames(names: string[]) {
  const ids = new Set(names.map(wayId))
  return Array.from({ length: Math.max(NAMES.length, names.length) }, (_, n) => {
    if (names[n]) return names[n]
    let name = NAMES[n]!
    for (let i = 1; ids.has(wayId(name)); i++) name = `Lane ${n + 1} West ${i}`
    ids.add(wayId(name))
    return name
  })
}

/** Only one of the older roads gets the church. */
function churchAt(streets: Streets, paths: P2[][], turn: number, size: number, wet: boolean) {
  const clear = clearOf(streets)
  const [c, s] = towards(turn)
  for (const path of paths) {
    for (const m of [18, 13, 24, 32, 41, 52, 65])
      for (const side of [1, -1]) {
        const a = along(path, m - 5),
          b = along(path, m + 5)
        if (!a || !b) continue
        const angle = angleOf([b[0] - a[0], b[1] - a[1]])
        const rotation = mm((angle + turn + (side === 1 ? 0 : 180)) % 360)
        const spot = (off: number): P2 => {
          const [x, y] = point(angle + 90 * side, off, between(a, b, 0.5))
          return [mm(c * x - s * y), mm(s * x + c * y)]
        }
        const back = spot(31)
        if (Math.max(...back.map(Math.abs)) > size / 2 - 7 || (wet && back[0] * c + back[1] * s > 36)) continue
        if (!clear({ at: spot(17.2), rotation, half: [6.5, 13.5] })) continue
        streets.sites = [{ id: 'church', is: 'church', at: spot(20.5), half: [6.5, 10], rotation }]
        const yard = { at: spot(6.2), rotation, half: [7, 4] as P2 }
        streets.open.push({ id: 'churchyard', is: 'yard', outline: corners(yard).map((p) => p.map(mm) as P2) })
        return
      }
  }
}

export function oldTown({ seed, size, wished, room }: Ask, names: string[]): Streets {
  const roll = (who: string, low: number, high: number) => within([low, high], seed, 'town', who)
  const wet = !!wished?.river && size >= 190
  const side = typeof wished?.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow')
  const turn = wet || wished?.sea ? -90 * SIDES.indexOf(side) : roll('turn', 0, 360)
  const [c, s] = towards(turn)
  const rotate = ([x, y]: P2): P2 => [mm(c * x - s * y), mm(s * x + c * y)]
  const ways: Streets['ways'] = []
  const chosen = streetNames(names)
  function street(line: P2[], is: 'street' | 'lane' | 'alley' = 'lane') {
    const n = ways.length
    const name = chosen[n] ?? `Lane ${n + 1}`
    const id = wayId(name)
    const key = 'wide ' + n
    const wide = is === 'street' ? roll(key, 4.8, 6) : is === 'lane' ? roll(key, 3.1, 4.2) : roll(key, 2.1, 2.9)
    ways.push({ id, name, line: line.map(rotate), wide, is })
  }

  const w = roll('length', 12, Math.min(24, size / 8)),
    h = roll('depth', 8, 14)
  const sw: P2 = [-w, -h],
    se: P2 = [w, roll('end', -12, -7)]
  const nw: P2 = [-w + roll('lean', -7, 7), h],
    ne: P2 = [w + roll('taper', -10, 7), roll('head', 7, 16)]
  const square = [sw, se, ne, nw].map(rotate)
  const open: Streets['open'] = [{ id: 'square', is: 'square', outline: square }]
  const scale = Math.min(1.1, size / 310, 0.77 + room.deep / 66)
  // The gates lie in different directions. Beyond each one the road goes straight on out of the picture.
  const road = (start: P2, heading: number, key: string) => {
    const line = [start]
    for (const r of [45, 82, 125, 175, 250, 330, 460]) {
      const angle = heading + roll(key + r, -8, 8)
      const p = point(angle, r * scale, start)
      if (wet) p[0] = Math.min(p[0], 15)
      const a = line.at(-1)!
      const end = rotate(p)
      if (Math.max(...end.map(Math.abs)) > size / 2 + 2) {
        const prev = rotate(a)
        const t = Math.min(
          ...end.map((v, k) => (Math.sign(v) * (size / 2 + 2) - prev[k]!) / (v - prev[k]!)).filter((x) => x > 0),
        )
        const gate = between(a, p, t)
        if (line.length > 1 && reach(gate[0] - a[0], gate[1] - a[1]) < 2) line.pop()
        line.push(gate)
        break
      }
      line.push(p)
    }
    return line
  }
  const west = road(sw, roll('west', 150, 201), 'west')
  // Some roads predate the market. Others join the old road a little way out.
  const split = size >= 220 && chance(seed, 'forked') < 0.55
  const foot = split ? between(west[0]!, west[1]!, roll('junction', 0.32, 0.65)) : sw
  const north = road(nw, roll('north', 70, 118), 'north')
  const south = road(foot, roll('south', 245, 292), 'south')
  const crossing: P2 = [85, se[1] + roll('ford', -13, 13)]
  const east = wet
    ? [se, crossing, [size / 2 + 2, crossing[1] + roll('east', -33, 33)] as P2]
    : road(se, roll('east', -23, 14), 'east')
  street([...west.toReversed(), ...east], 'street')
  if (split) {
    street([...north.toReversed(), sw], 'street')
    street([nw, ne, se])
    street(south, 'street')
  } else {
    street([...south.toReversed(), ...north], 'street')
    street([nw, ne, se])
  }
  // Two lanes that would meet the same road only a few steps apart share a junction.
  const stops = new Map<P2[], P2[]>()
  function join(path: P2[], metres: number) {
    const p = along(path, metres)!.map(mm) as P2
    const others = stops.get(path) ?? path.slice(1, -1)
    const close = others.find((q) => reach(q[0] - p[0], q[1] - p[1]) < 4)
    if (close) return close
    stops.set(path, [...others, p])
    return p
  }
  // Each pair of roads acquires its own connecting lanes. The older shortcuts cut the corner.
  function ward(a: P2[], b: P2[], key: string) {
    const limit = Math.min(lengthOf(a), lengthOf(b))
    const rand = (name: string, low: number, high: number) => roll(key + name, low, high)
    const first = rand('first', 34, 60) * scale
    const second = first + rand('then', 38, 55) * scale
    let last: P2[] | undefined
    const rounds = rand('more', 0, 1) < (wet ? 0.03 : 0.18) ? [first] : [first, second]
    for (const [i, r] of rounds.entries()) {
      if (r + 12 > limit) break
      const start = join(a, r + rand('a' + i, -8, 8) * scale)
      const end = join(b, r + rand('b' + i, -8, 8) * scale)
      const chord = reach(end[0] - start[0], end[1] - start[1])
      const out = angleOf([end[0] - start[0], end[1] - start[1]]) - 90
      const arc = Math.min(0.35 * chord, rand('arc' + i, 0.13, i ? 0.32 : 0.39) * chord)
      const bend = (t: number, k: string) => point(out, arc * rand(k + i, 0.78, 1.08), between(start, end, t))
      const lane = [start, bend(rand('early' + i, 0.18, 0.36), 'one'), bend(rand('late' + i, 0.61, 0.83), 'two'), end]
      if (
        lane.some(
          (p) =>
            Math.max(...rotate(p).map(Math.abs)) > size / 2 - 5 ||
            (wet && p[0] > 37) ||
            (wished?.sea && p[1] > size / 2 - 29),
        )
      )
        break
      street(lane)
      if (!last && ((key === 'gate' && chord > 80) || key === 'river')) {
        const foot = join(lane, lengthOf(lane) * rand('foot', 0.37, 0.64))
        const from = key === 'gate' ? se : ne
        street([from, point(out + 90, rand('kink', -4, 4), between(from, foot, 0.4)), foot], 'alley')
      }
      if (last) {
        const count = chord < 105 || rand('cuts', 0, 1) < 0.35 ? 1 : 2
        for (let j = 1; j <= count; j++) {
          const t = j / (count + 1)
          const on = (line: P2[], name: string) => join(line, lengthOf(line) * (t + rand(name + j, -0.09, 0.09)))
          const one = on(last, 'inner'),
            two = on(lane, 'outer')
          const link = [one, point(out + 90, rand('bend' + j, -5, 5), between(one, two, 0.47)), two]
          if (
            !wished?.sea &&
            (key === 'fields' || key === 'hill' || key === 'gate') &&
            rand('gate' + j, 0, 1) < (wet ? 0.85 : 0.55)
          ) {
            const end = road(two, out + rand('turn' + j, -17, 17), key + 'gate' + j)
            if (!wet || end.every((p) => p[0] < 38)) link.push(...end.slice(1))
          }
          street(link, link.length > 3 ? 'lane' : 'alley')
        }
      }
      last = lane
    }
  }
  ward(north, west, 'hill')
  ward([foot, ...west.slice(1)], south, 'fields')
  if (!wet) {
    if (chance(seed, 'fifth gate') < 0.6) {
      const fork = road(ne, roll('fork', 27, 58), 'fork')
      street(fork)
      ward(east, fork, 'mill')
      ward(fork, north, 'orchard')
    } else {
      ward(east, north, 'river')
    }
    ward(south, east, 'gate')
  } else riverside()
  const streets = { open, ways }
  churchAt(streets, chance(seed, 'church') < 0.5 ? [north, west, south] : [west, north, south], turn, size, wet)
  return streets

  function riverside() {
    // A landing on each bank. Behind the quay, alleys lead back towards the church.
    for (const sign of [-1, 1]) {
      const quay = join(east, roll('start' + sign, 28, 37) - w)
      const far = roll('quay' + sign, 91, 137) * scale
      const tip: P2 = [roll('bank' + sign, 21, 36), sign * far]
      const middle: P2 = [roll('bend' + sign, 28, 38), sign * far * roll('middle' + sign, 0.37, 0.62)]
      const path = sign > 0 ? north : south
      const back = join(path, Math.min(far - 8, lengthOf(path) - 6))
      const elbow = point(90, sign * roll('cape' + sign, -9, 12), between(tip, back, 0.46))
      street([quay, middle, tip, elbow, back])
      const to = join(path, Math.min(far * roll('cross' + sign, 0.28, 0.59), lengthOf(path) - 6))
      const mid = point(90, roll('kink' + sign, -6, 6), between(middle, to, 0.4))
      street([middle, mid, to], 'alley')
      if (sign > 0 || chance(seed, 'slip') < 0.6) street([sign > 0 ? ne : se, mid], 'alley')
      if (!wished?.sea && chance(seed, 'dock', sign) < 0.6) street([elbow, [mm(elbow[0] - 7), sign * (size / 2 + 2)]])
    }
    if (size >= 285)
      for (const sign of [-1, 1]) {
        const a = join(east, roll('landing' + sign, 96, 110) - w)
        // Sometimes the road divides at the bridgehead and the mill stands on a fork out into the fields.
        if (chance(seed, 'fork at mill', sign) < 0.46) {
          const mill: P2 = [roll('mill' + sign, 94, 116), sign * roll('mill end' + sign, 54, 80)]
          const fork: P2 = [roll('fork' + sign, 123, 135), sign * roll('fork end' + sign, 28, 49)]
          street([a, fork, [size / 2 + 2, sign * roll('out' + sign, 52, 94)]])
          street([a, mill, fork], 'alley')
          if (sign < 0 || !wished?.sea)
            street([mill, [mm(mill[0] + roll('fields' + sign, -3, 32)), sign * (size / 2 + 2)]])
          continue
        }
        const b = join(east, Math.min(149 - w, lengthOf(east) - 5))
        const quay: P2 = [roll('quay end' + sign, 90, 103), sign * roll('wall' + sign, 39, 68)]
        const bend: P2 = [Math.min(size / 2 - 6, roll('end' + sign, 126, 150)), sign * roll('gate' + sign, 38, 64)]
        street([a, quay, bend, b])
        if (sign === -1 || (!wished?.sea && chance(seed, 'workshops') < 0.48)) {
          const tip: P2 = [roll('mill' + sign, 93, 119), sign * roll('mill end' + sign, 92, 126)]
          const row: P2 = [Math.min(152, size / 2 - 5), mm(tip[1] + sign * roll('turn' + sign, -23, 14))]
          if (chance(seed, 'wharf', sign) < 0.45) street([quay, tip, row, [size / 2 + 2, mm(row[1] - sign * 12)]])
          else street([quay, tip, row, bend])
          if (chance(seed, 'mill gate', sign) < 0.6) street([tip, [mm(tip[0] + 12), sign * (size / 2 + 2)]])
        }
      }
  }
}
