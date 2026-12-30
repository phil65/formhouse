/** The cart road keeps to the contours. People on foot take the much shorter way between its turns. */
import type { P2 } from '../../house/schema.js'
import { mm, pick, towards, within } from '../dice.js'
import { flight } from '../grades.js'
import type { Ask } from '../layout.js'
import { SIDES } from '../water/words.js'
import { crossOf, lengthOf, lengthsOf, wayId } from '../ways.js'
import { reserve } from './sites.js'
import type { Streets } from './types.js'

const ROADS = [
  'Gate Road',
  'Bell Street',
  'Bakers Row',
  'Vine Street',
  'The Ramparts',
  'Lower Town',
  'Orchard Lane',
  'Quarry Road',
  'Mill Street',
  'The Quarry',
  'High Walk',
  'Chapel End',
]
const STEPS = [
  'Pilgrim',
  'Well',
  'Chapel',
  'Watch',
  'Olive',
  'Granary',
  'Fountain',
  'Lime',
  'Vineyard',
  'Garden',
  'Market',
  'Abbey',
  'Friars',
  'Tower',
  'Arch',
  'Rose',
  'Cistern',
  'Shepherds',
  'Ferry',
  'Gate',
  'Dyers',
  'South',
  'West',
  'East',
  'North',
  'School',
  'Honey',
  'Belfry',
  'Forge',
  'Cliff',
]

export function hillNames(names: string[], count = ROADS.length) {
  const ids = new Set(names.map(wayId))
  return [...ROADS.slice(0, count), ...STEPS.map((word) => word + ' Steps')].map((usual, i) => {
    if (names[i]) return names[i]
    let name = usual
    for (let n = 2; ids.has(wayId(name)); n++) name = usual + ' ' + n
    ids.add(wayId(name))
    return name
  })
}

type Row = { line: P2[]; levels: number[] }

export function hillTown({ seed, size, wished, room }: Ask, names: string[]): Streets {
  const roll = (key: string, a = 0, b = 1) => within([a, b], seed, 'hill', key)
  const form = roll('form')
  const slope = form > 0.6 && size >= 210
  const side = typeof wished?.sea === 'string' ? wished.sea : pick(SIDES, seed, 'flow')
  const turn = -90 * SIDES.indexOf(side)
  const [c, s] = towards(turn)
  const place = ([x, y]: P2): P2 => [mm(c * x - s * y), mm(s * x + c * y)]
  const half = size / 2
  const east = Math.max(34, half - (wished?.river ? 57 : 28))
  const north = Math.max(37, half - (wished?.sea ? 52 : 23))
  const pitch = Math.max(20, Math.min(26, room.deep + roll('pitch', 6, 9)))
  const w = roll('square', 10, 14)
  const facing = slope ? -1 : 1
  const square: P2[] = [
    [-w, -9],
    [w, -9],
    [w, 9],
    [-w, 9],
  ]
  const sites: Streets['sites'] = [
    { id: 'church', is: 'church', at: place([0, 19.5 * facing]), rotation: turn + (slope ? 180 : 0), half: [6.5, 10] },
  ]
  let marketEnd = 1
  const rows: P2[][] = []
  const branches: P2[][] = []
  const cuts: [P2, P2, ...P2[]][] = []
  if (size < 170) small()
  else if (slope) bends()
  else coils()

  const { roads, levels, foot } = downhill(rows, branches, marketEnd, roll('height', 28, 36))
  const chosen = hillNames(names, roads.length + 1)
  const ways: Streets['ways'] = []
  function add(row: Row, is: Streets['ways'][number]['is'], wide: number) {
    const i = ways.length
    const name = chosen[i] ?? 'Upper Steps ' + i
    ways.push({ name, id: wayId(name), is, wide, line: row.line.map(place), levels: row.levels })
  }
  add({ line: [foot, [half + 2, foot[1]]], levels: [0, 0] }, 'street', 5)
  for (const [i, row] of roads.entries()) add(row, 'lane', roll('wide' + i, 3.3, 4.2))
  // A diagonal can give a flight enough run where the contours come too close for a straight climb.
  for (const [a, b, ...others] of cuts) {
    const low = levels.get(b)
    if (low === undefined) continue
    for (const to of [a, ...others]) {
      const high = levels.get(to)
      if (high === undefined || high - low < 0.6) continue
      const length = lengthOf([b, to])
      if (high - low > flight(length, high - low).run * 0.65 || (to !== a && length > 46)) continue
      if (crosses(ways, place(b), place(to))) continue
      add({ line: [b, to], levels: [low, high] }, 'stairs', roll('stairs' + ways.length, 2, 2.9))
      break
    }
  }
  if (foot[0] + 14 < half && Math.abs(foot[1]) + 10 < half) {
    for (const hand of [-1, 1]) {
      const is = hand < 0 ? 'gate' : 'tower'
      sites.push({ id: is, is, at: place([foot[0] + 10, foot[1] + hand * 5.5]), rotation: turn + 90, half: [2.6, 2.7] })
    }
  }
  return reserve(
    { open: [{ id: 'square', is: 'square', outline: square.map(place) }], ways, sites },
    size,
    'hilltop',
    [0, 0],
  )

  // A single circuit just clears the church on the smallest grounds.
  function small() {
    const a: P2 = [-w, -9],
      b: P2 = [w, -9],
      d: P2 = [-31, -21],
      e: P2 = [13, -34]
    rows.push([a, b, [23, 1], [25, 24], [12, 37], [-14, 37], [-31, 18], d, [-12, -33], e, [35, -23], [39, 7]])
    cuts.push([a, d], [b, e])
  }

  // One continuous road. Successive turns meet the same spurs and hollows a little further out.
  function coils() {
    const ridge = form > 0.33 && form < 0.5 && east > 94 ? roll('ridge', 22, 43) : 0
    const spur = form >= 0.5 && size >= 230
    const west = half - 23
    const n = Math.max(
      1,
      Math.min(Math.floor((Math.min(east, north) - 12) / pitch), Math.round((half - 35) / roll('fold', 28, 40))),
    )
    const end = Math.min(east, 28 + ridge * 0.65 + n * (pitch + 3))
    const back = Math.min(west, end + (spur ? 52 : roll('back', 0, 24)))
    const across = Math.max(40, Math.min(north, 27 + n * (pitch + 2)))
    const drift = roll('drift', -1, 1) * Math.min(1, n / 3)
    const waist = roll('waist', -0.17, 0.17) * Math.min(1, n / 3)
    const spoke = Array.from({ length: 16 }, (_, i) => roll('rib' + i, -0.055, 0.055))
    const at = (u: number): P2 => {
      const k = u % 16
      const t = u / (16 * n)
      const [x, y] = towards(k * 22.5 + roll('twist', -15, 15) * t * Math.min(1, k / 3, (16 - k) / 3))
      const r = 1 + (spoke[k]! + roll('rock' + u, -0.017, 0.017)) * Math.min(1, n / 3)
      const length = x > 0 ? end : back
      // Keep enough run for the flights above the gate, even on an elongated ridge.
      const arm = Math.max(0, Math.min(length - 24 - (x > 0 ? 21 * n : 0), ridge)) * (1 - t)
      if (!k) return [24 + (length - 24) * t + arm, 8 * (1 - t)]
      const depth = y < 0 ? Math.min(west, across * (spur ? 0.88 : 1.15)) : across
      const along = x * r * (24 + (length - 24) * t + arm * (1 + y * waist)) + drift * 16 * t * y * y
      const high = 8 * (1 - t) + y * r * (26 + (depth - 26) * t) * (1 + waist * x)
      return [Math.max(-west, Math.min(east, along)), Math.max(-west, Math.min(north, high))]
    }
    const spiral = Array.from({ length: n * 16 + 1 }, (_, i) => at(i))
    const crown: P2[] = [
      [w, -9],
      [Math.max(18, spiral[0]![0] * 0.78), -6],
    ]
    // From the gate the flights line up so nobody has to walk around the hill to find the next one.
    for (let k = 16; k < spiral.length; k += 16) cuts.push([spiral[k - 16]!, spiral[k]!])
    for (let i = 0; i < n; i++) {
      const row = spiral.slice(i * 16, i * 16 + 17)
      rows.push(i ? row : [...crown, ...row])
      if (i)
        for (let j = 0; j < 5; j++) {
          const k = i * 16 + 1 + j * 3 + Math.floor(roll('cut' + i + j, 0, 2.99))
          if (j > 1 && roll('miss' + i + j) < 0.35) continue
          cuts.push([spiral[k - 16]!, spiral[k]!, spiral[k - 15]!, spiral[k - 17]!])
        }
    }
    const corner: P2 = [-w, -9]
    cuts.push([crown[0]!, spiral[13]!], [corner, spiral[10]!])
    rows[0]!.unshift(corner)
    if (ridge) {
      const start: P2 = [-w, 9]
      const yard: P2 = [-ridge, roll('lane', 5, 12)]
      branches.push([start, yard])
      cuts.push([yard, spiral[7]!])
      rows[0]!.unshift(start)
      marketEnd = 2
    }
  }

  // On one flank of a ridge each shelf leads back past the previous one.
  function bends() {
    const n = Math.max(3, Math.floor((north - 9) / Math.max(pitch, room.deep + 8)) + 1)
    const left = half - 30
    const curve = roll('curve', -62, 5)
    const spread = roll('spread', 0.65, 0.95)
    const gap = (north - 9) / (n - 1)
    const bend = roll('fold', -23, 24)
    let last: P2[] | undefined
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1)
      const dir = (n - i) % 2 ? 1 : -1
      const extent = spread + (1 - spread) * t
      const x0 = -Math.max(28, left * extent * roll('left' + i, 0.87, 1))
      const x1 = Math.max(28, (east - 10) * extent * roll('right' + i, 0.87, 1))
      const line = Array.from({ length: 11 }, (_, j): P2 => {
        const x = j < 5 ? (x0 * (5 - j)) / 5 : (x1 * (j - 5)) / 5
        const u = x / half
        return [x, 9 + t * (north - 9) + curve * u * u + bend * u * (1 - t) + roll('rock' + i + j, -1.6, 1.6)]
      })
      if (!i) {
        line[5] = [-w * dir, 9]
        line[5 + dir] = [w * dir, 9]
        const armX = -dir * Math.max(33, Math.abs(dir === 1 ? x0 : x1))
        const west: P2 = [armX, Math.min(6, curve * (armX / half) ** 2 + (bend * armX) / half)]
        branches.push([line[5]!, west, [west[0] * 0.93, -39], [west[0] * 0.55, -56], [0, -60], [dir * 43, -48]])
      }
      if (last) {
        for (const j of [2, 5, 8]) {
          if (j !== 5 && roll('link' + i + j) < 0.21) continue
          const a = i === 1 && (j - 5) * dir > 0 ? branches[0]![1]! : last[j]!
          const b = line[j === 5 ? j : j + Math.round(roll('by' + i + j, -0.98, 0.98))]!
          cuts.push([a, b])
        }
      }
      last = line
      const run = dir > 0 ? line.slice() : line.toReversed()
      if (!i) {
        run.splice(0, 5)
        while (run.length > 2 && Math.abs(run[2]![0]) < w + 4) run.splice(2, 1)
      } else {
        const from = rows.at(-1)!.at(-1)!
        const to = run[0]!
        run.unshift(from, [(from[0] + to[0]) / 2 - dir * gap * 0.44, (from[1] + to[1]) / 2])
      }
      rows.push(run)
    }
  }
}

/** Divide the descent among the turns. Leave the market level and limit the fall on short turns. */
function downhill(rows: P2[][], branches: P2[][], marketEnd: number, summit: number) {
  const distances = rows.map(lengthsOf)
  const fall = Math.min(9, summit / rows.length)
  const market = distances[0]![marketEnd]!
  const drops = distances.map((ds, i) => Math.min((ds.at(-1)! - (i ? 0 : market)) * 0.085, fall))
  let level = mm(drops.reduce((sum, z) => sum + z, 0))
  const levels = new Map<P2, number>()
  const roads = rows.map((line, i): Row => {
    const ds = distances[i]!
    const start = i ? 0 : market
    const next = i === rows.length - 1 ? 0 : mm(level - drops[i]!)
    const heights = ds.map((d, k) => {
      const h = mm(level + ((next - level) * Math.max(0, d - start)) / (ds.at(-1)! - start))
      levels.set(line[k]!, h)
      return h
    })
    level = next
    return { line, levels: heights }
  })
  const foot = roads.at(-1)!.line.at(-1)!
  for (const line of branches) {
    const start = levels.get(line[0]!)!
    const ds = lengthsOf(line)
    const heights = ds.map((d, i) => {
      const h = mm(Math.max(0, start - 0.046 * d))
      levels.set(line[i]!, h)
      return h
    })
    roads.push({ line, levels: heights })
  }
  return { roads, levels, foot }
}

function crosses(ways: Streets['ways'], from: P2, to: P2) {
  return ways.some(({ line }) =>
    line.slice(1).some((q, i) => {
      const hit = crossOf(from, to, line[i]!, q)
      return hit && hit[0] > 0.001 && hit[0] < 0.999
    }),
  )
}
