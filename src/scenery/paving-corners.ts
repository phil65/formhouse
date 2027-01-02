/** The strip between the intersection of two kerbs and their common tangent arc. */
import { clipAll, counterClockwise } from '../house/clipping.js'
import { cross2 } from '../house/convex.js'
import { bounds } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { angleOf, reach, towards } from './dice.js'
import { nearestOn } from './ground.js'
import { nearby, type Paved, type Paving } from './paved.js'
import type { Cuts } from './paving-cuts.js'
import type { Grown, Way } from './schema.js'
import { overBridge } from './stand.js'
import { walkOn } from './ways.js'

interface Arm {
  way: Way
  rank: number
  direction: P2
  angle: number
  length: number
  sign: number
}

function armsAt(grown: Grown, roads: Way[]) {
  const nodes = new Map<string, { at: P2; arms: Arm[] }>()
  for (const [rank, way] of roads.entries()) {
    const over = overBridge(grown, way)
    for (const [i, at] of way.line.entries()) {
      const key = at.join()
      let node = nodes.get(key)
      if (!node) nodes.set(key, (node = { at, arms: [] }))
      for (const sign of [-1, 1]) {
        const end = way.line[i + sign]
        if (!end || over(at, end)) continue
        const x = end[0] - at[0],
          y = end[1] - at[1],
          length = reach(x, y)
        if (!length) continue
        const direction: P2 = [x / length, y / length]
        const angle = (angleOf(direction) + 360) % 360
        const same = node.arms.findIndex((arm) => arm.angle === angle)
        const arm = { way, rank, direction, angle, length, sign }
        if (same < 0) node.arms.push(arm)
        else if (node.arms[same]!.way.wide < way.wide) node.arms[same] = arm
      }
    }
  }
  return nodes.values()
}

const move = ([x, y]: P2, [u, v]: P2, d: number): P2 => [x + u * d, y + v * d]

function corner(p: P2, a: Arm, b: Arm, cuts: Cuts) {
  if (!walkOn(a.way, a.sign) && !walkOn(b.way, -b.sign)) return
  const angle = (b.angle - a.angle + 360) % 360
  if (!angle || angle >= 160) return
  const [x, y] = a.direction,
    [u, v] = b.direction
  const sine = x * v - y * u,
    cosine = x * u + y * v
  if (sine < 1e-6) return
  const left = a.way.wide / 2,
    right = b.way.wide / 2
  const da = (right + left * cosine) / sine,
    db = (left + right * cosine) / sine
  const from = move(move(p, [-y, x], left), a.direction, da)
  const scale = (1 + cosine) / sine
  const radius = a.way.is === 'street' && b.way.is === 'street' ? 4 : 1.5
  let length = Math.min(radius * scale, 6, a.length - da, b.length - db)
  const count = Math.ceil((180 - angle) / 18)
  while (length > 0.08) {
    const r = length / scale
    const start = move(from, a.direction, length)
    const centre = move(start, [-y, x], r)
    const fan: P2[][] = []
    let previous = start
    for (let i = 1; i <= count; i++) {
      const next =
        i === count
          ? move(from, b.direction, length)
          : move(centre, towards(a.angle - 90 - ((180 - angle) * i) / count), r)
      fan.push(counterClockwise([from, previous, next]))
      previous = next
    }
    const box = bounds(fan.flat())
    if (!Array.from(cuts.near(box)).some((c) => c.kind === 'house' && fan.some((t) => clipAll(t, c.planes).length)))
      return { fan, from }
    length *= 0.75
  }
}

export function roundCorners(grown: Grown, roads: Way[], paving: Paving, cuts: Cuts, lay: (piece: Paved) => void) {
  for (const { at, arms } of armsAt(grown, roads)) {
    if (arms.length < 2 || (arms.length === 2 && arms[0]!.way === arms[1]!.way)) continue
    arms.sort((a, b) => a.angle - b.angle)
    for (const [i, a] of arms.entries()) {
      const b = arms[(i + 1) % arms.length]!
      const arc = corner(at, a, b, cuts)
      if (!arc) continue
      const {
        fan,
        from: [x, y],
      } = arc
      const first = a.rank <= b.rank ? a : b
      let owner: Paved | undefined,
        least = Infinity
      for (const piece of nearby(paving, [x - 0.01, y - 0.01, x + 0.01, y + 0.01])) {
        if (piece.way !== first.way.id) continue
        const ring = piece.outline
        if (ring.every((p, i) => cross2(p, ring[(i + 1) % ring.length]!, arc.from) >= -1e-8)) {
          owner = piece
          break
        }
        // A mitre can pull the end of the strip away from the intersection.
        const distance = nearestOn([...ring, ring[0]!], arc.from).far
        if (distance < least) {
          least = distance
          owner = piece
        }
      }
      if (owner) for (const outline of fan) lay({ ...owner, outline })
    }
  }
}
