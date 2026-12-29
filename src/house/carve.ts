/**
 * What is left of a block when prisms are taken out of it, all of them along the same axis: exact, however they overlap
 * or reach its edge.
 *
 * Seen along that axis (u to the right, v up, w towards the eye) the block is cut into strips from corner to corner, and
 * in a strip no two edges cross. Between two edges lies a cell, and for each layer of w it is full or empty. The faces
 * are where full meets empty, so there are none inside, and as all cells beside each other share their corners there is no
 * gap between the faces either.
 */
import type { P2, P3 } from './schema.js'

export interface Ring {
  points: P2[]
  /** Outwards at each point, for a wall that is round. */
  normals?: P2[]
}
/** Everything within the first ring and in none of the others. */
export interface Prism {
  rings: Ring[]
  low: number
  high: number
}
/** From where to where along u, v and w. */
export type Block = [P2, P2, P2]

/** Corners of the triangles, three by three, with the normals there. */
export interface Faces {
  positions: P3[]
  normals: P3[]
}

/** Metres: what is as near as this is the same place. */
const SAME = 1e-6
/** No skin is left that is thinner than this: files are rounded to half of it, and a flush cut has to stay flush. */
export const SKIN = 2e-4

interface Edge {
  /** The end further left first. */
  ends: [P2, P2]
  normals?: [P2, P2]
  prism: number
  ring: number
}
/** Where one cell of a strip ends and the next begins. The sides of the block have no edge. */
interface Bound {
  edge?: Edge
  /** Its height at both ends of the strip, later which point of the line there it is. */
  left: number
  right: number
}
interface Strip {
  from: number
  to: number
  bounds: Bound[]
  /** Between two bounds each, with a letter for each layer: `1` full, `0` empty. */
  cells: string[]
}
export interface Carved {
  /** The heights between the layers. */
  levels: number[]
  /** The points on each line between two strips, upwards. */
  lines: { at: number; points: number[] }[]
  strips: Strip[]
}

const snapped = (value: number, [low, high]: P2) =>
  Math.abs(value - low) < SKIN ? low : Math.abs(value - high) < SKIN ? high : Math.round(value * 1e6) / 1e6

const heightOf = ({ ends: [a, b] }: Edge, u: number) =>
  u <= a[0] ? a[1] : u >= b[0] ? b[1] : a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0])

export function carve([us, vs, ws]: Block, prisms: Prism[]): Carved {
  const reach = prisms.map(({ low, high }) => [snapped(low, ws), snapped(high, ws)] as const)
  const levels = [...new Set([...ws, ...reach.flat().filter((w) => w > ws[0] && w < ws[1])])].sort((a, b) => a - b)
  const edges = prisms.flatMap(({ rings }, prism) => rings.flatMap((ring, n) => edgesOf(ring, us, vs, prism, n)))
  const uses = levels.slice(1).map((top, i) => reach.map(([low, high]) => low <= levels[i]! && high >= top))

  const cuts = linesOf(edges, us, vs)
  const strips: Strip[] = []
  for (const [i, to] of cuts.slice(1).entries()) {
    const from = cuts[i]!
    const strip = stripOf(from, to, edges, vs, prisms, uses)
    const last = strips.at(-1)
    // Nothing happens at the line between them.
    if (
      last &&
      last.cells.join() === strip.cells.join() &&
      strip.bounds.every((b, n) => b.edge === last.bounds[n]!.edge)
    ) {
      last.to = to
      for (const [n, { right }] of strip.bounds.entries()) last.bounds[n]!.right = right
    } else strips.push(strip)
  }
  return { levels, ...joined(strips) }
}

function edgesOf({ points, normals }: Ring, us: P2, vs: P2, prism: number, ring: number): Edge[] {
  const at = points.map(([u, v]): P2 => [snapped(u, us), snapped(v, vs)])
  return at.flatMap((a, i) => {
    const j = (i + 1) % at.length
    const b = at[j]!
    // Upright ones are the line between two strips.
    if (a[0] === b[0]) return []
    const [first, second] = a[0] < b[0] ? [i, j] : [j, i]
    return [
      {
        ends: [at[first]!, at[second]!] as [P2, P2],
        ...(normals && { normals: [normals[first]!, normals[second]!] as [P2, P2] }),
        prism,
        ring,
      },
    ]
  })
}

/** Every u where an edge begins or ends or two of them cross. */
function linesOf(edges: Edge[], us: P2, vs: P2): number[] {
  const corners = new Set([...us, ...edges.flatMap(({ ends }) => ends.map(([u]) => u))])
  const sides = vs.map((v): Edge => ({
    ends: [
      [us[0], v],
      [us[1], v],
    ],
    prism: -1,
    ring: 0,
  }))
  const crossings: number[] = []
  for (const [i, one] of edges.entries()) {
    for (const other of [...sides, ...edges.slice(i + 1)]) {
      const from = Math.max(one.ends[0][0], other.ends[0][0])
      const to = Math.min(one.ends[1][0], other.ends[1][0])
      if (from >= to) continue
      const before = heightOf(one, from) - heightOf(other, from)
      const after = heightOf(one, to) - heightOf(other, to)
      if (before * after < 0) crossings.push(from + ((to - from) * before) / (before - after))
    }
  }
  const isWithin = (u: number) => u >= us[0] && u <= us[1]
  const out = [...corners].filter(isWithin)
  const isNew = apartFrom(out.toSorted((a, b) => a - b))
  for (const u of crossings.filter(isWithin).sort((a, b) => a - b)) if (isNew(u)) out.push(u)
  return out.sort((a, b) => a - b)
}

/** Asked with growing numbers: whether one is none of the known ones, but for its last digits, and none asked for before. */
function apartFrom(known: number[]): (u: number) => boolean {
  let [next, last] = [0, -Infinity]
  return (u) => {
    while (next < known.length && known[next]! < u) last = Math.max(last, known[next++]!)
    if (u - last < SAME / 10 || (known[next] ?? Infinity) - u < SAME / 10) return false
    last = u
    return true
  }
}

function stripOf(
  from: number,
  to: number,
  edges: Edge[],
  vs: P2,
  prisms: Prism[],
  /** For each layer which prisms are in it. */
  uses: boolean[][],
): Strip {
  const within = prisms.map(({ rings }) => rings.map(() => false))
  const state = () => {
    const gone = within.map(([first, ...holes]) => first && !holes.some(Boolean))
    return uses.map((used) => (used.some((is, prism) => is && gone[prism]) ? '0' : '1')).join('')
  }
  const clamped = (v: number) => Math.min(vs[1], Math.max(vs[0], v))
  const bounds: Bound[] = [{ left: vs[0], right: vs[0] }]
  const cells: string[] = []
  const across = edges
    .filter(({ ends: [a, b] }) => a[0] <= from && b[0] >= to)
    .map((edge) => ({ edge, left: heightOf(edge, from), right: heightOf(edge, to) }))
    .sort((a, b) => a.left + a.right - b.left - b.right)
  for (const { edge, left, right } of across) {
    cells.push(state())
    bounds.push({ edge, left: clamped(left), right: clamped(right) })
    within[edge.prism]![edge.ring] = !within[edge.prism]![edge.ring]
  }
  cells.push(state())
  bounds.push({ left: vs[1], right: vs[1] })
  return { from, to, ...tidy(bounds, cells, (a, b) => Math.abs(a - b) < SAME) }
}

/** Without cells that have no room, and without bounds between two cells that are the same. */
function tidy(
  bounds: Bound[],
  cells: string[],
  same: (a: number, b: number) => boolean,
): Pick<Strip, 'bounds' | 'cells'> {
  const out = { bounds: [bounds[0]!], cells: [] as string[] }
  for (const [i, cell] of cells.entries()) {
    const next = bounds[i + 1]!
    const last = out.bounds.at(-1)!
    const isTop = i === cells.length - 1
    if (same(last.left, next.left) && same(last.right, next.right)) {
      // The side of the block stays its side.
      if (isTop && out.cells.length) out.bounds[out.bounds.length - 1] = next
    } else if (out.cells.at(-1) === cell) out.bounds[out.bounds.length - 1] = next
    else {
      out.bounds.push(next)
      out.cells.push(cell)
    }
  }
  return out
}

/** The strips with the points they share: from here on `left` and `right` count these. */
function joined(strips: Strip[]): Pick<Carved, 'lines' | 'strips'> {
  const lines = [...strips.map(({ from }) => from), strips.at(-1)!.to].map((at, i) => {
    const all = [
      ...(strips[i - 1]?.bounds.map(({ right }) => right) ?? []),
      ...(strips[i]?.bounds.map(({ left }) => left) ?? []),
    ].sort((a, b) => a - b)
    const points: number[] = []
    for (const v of all) if (!points.length || v - points.at(-1)! >= SAME) points.push(v)
    return { at, points }
  })
  const indexIn = ({ points }: (typeof lines)[number], v: number) => points.findLastIndex((point) => point <= v)
  return {
    lines,
    strips: strips.map((strip, i) => {
      let [left, right] = [0, 0]
      const bounds = strip.bounds.map((bound) => {
        left = Math.max(left, indexIn(lines[i]!, bound.left))
        right = Math.max(right, indexIn(lines[i + 1]!, bound.right))
        return { ...bound, left, right }
      })
      return { ...strip, ...tidy(bounds, strip.cells, (a, b) => a === b) }
    }),
  }
}

/** Cubic metres that are left. */
export function volumeOf({ levels, lines, strips }: Carved): number {
  let sum = 0
  for (const [i, { from, to, bounds, cells }] of strips.entries()) {
    const wide = (n: number) =>
      lines[i]!.points[bounds[n + 1]!.left]! -
      lines[i]!.points[bounds[n]!.left]! +
      lines[i + 1]!.points[bounds[n + 1]!.right]! -
      lines[i + 1]!.points[bounds[n]!.right]!
    for (const [n, cell] of cells.entries()) {
      const high = [...cell].reduce((all, full, l) => all + (full === '1' ? levels[l + 1]! - levels[l]! : 0), 0)
      sum += ((to - from) * wide(n) * high) / 2
    }
  }
  return sum
}

/** The faces of what is left, in u, v and w. */
export function facesOf({ levels, lines, strips }: Carved): Faces {
  const positions: P3[] = []
  const normals: P3[] = []
  const add = (corners: P3[], ...turned: P3[]) => {
    for (const i of corners.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      positions.push(corners[i]!)
      normals.push(turned[i] ?? turned[0]!)
    }
  }
  /** The walls over a stretch from `a` to `b`: in front of them, to the right of that way, is `right`. */
  const walls = (a: P2, b: P2, left: string, right: string, leftwards: [P2, P2]) => {
    for (const [l, full] of [...left].entries()) {
      if (full === right[l]) continue
      const [low, high] = [levels[l]!, levels[l + 1]!]
      const by = full === '1' ? -1 : 1
      const [from, to, m, n] = by < 0 ? [a, b, ...leftwards] : [b, a, leftwards[1], leftwards[0]]
      const [one, other]: [P3, P3] = [
        [m[0] * by, m[1] * by, 0],
        [n[0] * by, n[1] * by, 0],
      ]
      add(
        [
          [...from, low],
          [...to, low],
          [...to, high],
          [...from, high],
        ],
        one,
        other,
        other,
        one,
      )
    }
  }
  const empty = '0'.repeat(levels.length - 1)

  for (const [i, { bounds, cells }] of strips.entries()) {
    const [start, end] = [lines[i]!, lines[i + 1]!]
    for (const [n, { edge, left, right }] of bounds.entries()) {
      const [a, b]: [P2, P2] = [
        [start.at, start.points[left]!],
        [end.at, end.points[right]!],
      ]
      walls(a, b, cells[n] ?? empty, cells[n - 1] ?? empty, upwards(a, b, edge))
    }
    for (const [n, cell] of cells.entries()) {
      const triangles = between(start, end, bounds[n]!, bounds[n + 1]!)
      for (const [l, w] of levels.entries()) {
        const [below, above] = [cell[l - 1] ?? '0', cell[l] ?? '0']
        if (below === above) continue
        const up = below === '1'
        for (const [p, q, r] of triangles) {
          add(
            up
              ? [
                  [...p, w],
                  [...q, w],
                  [...r, w],
                ]
              : [
                  [...p, w],
                  [...r, w],
                  [...q, w],
                ],
            [0, 0, up ? 1 : -1],
          )
        }
      }
    }
  }
  for (const [i, { at, points }] of lines.entries()) {
    for (const [n, v] of points.slice(1).entries()) {
      const cellAt = (strip: Strip | undefined, side: 'left' | 'right') => {
        const k =
          strip?.bounds.findIndex((bound, j) => bound[side] <= n && (strip.bounds[j + 1]?.[side] ?? 0) > n) ?? -1
        return strip?.cells[k] ?? empty
      }
      const leftwards: [P2, P2] = [
        [-1, 0],
        [-1, 0],
      ]
      walls([at, points[n]!], [at, v], cellAt(strips[i - 1], 'right'), cellAt(strips[i], 'left'), leftwards)
    }
  }
  return { positions, normals }
}

/** The triangles of a cell, with every point of the lines on both of its sides. */
function between(
  start: Carved['lines'][number],
  end: Carved['lines'][number],
  low: Bound,
  high: Bound,
): [P2, P2, P2][] {
  const out: [P2, P2, P2][] = []
  let [i, j] = [low.left, low.right]
  while (i < high.left || j < high.right) {
    const [p, q]: [P2, P2] = [
      [start.at, start.points[i]!],
      [end.at, end.points[j]!],
    ]
    if (j === high.right || (i < high.left && start.points[i + 1]! <= end.points[j + 1]!)) {
      out.push([p, q, [start.at, start.points[++i]!]])
    } else out.push([p, q, [end.at, end.points[++j]!]])
  }
  return out
}

const unit = ([u, v]: P2): P2 => {
  const length = Math.sqrt(u * u + v * v) || 1
  return [u / length, v / length]
}

/** The normals at both ends of a stretch that goes to the right, on its upper side; of a round wall its own. */
function upwards(a: P2, b: P2, edge: Edge | undefined): [P2, P2] {
  const flat = unit([a[1] - b[1], b[0] - a[0]])
  if (!edge?.normals) return [flat, flat]
  const [from, to] = edge.ends
  const [m, n] = edge.normals
  return [a, b].map(([u]) => {
    const share = Math.min(1, Math.max(0, (u - from[0]) / (to[0] - from[0])))
    const own = unit([m[0] + (n[0] - m[0]) * share, m[1] + (n[1] - m[1]) * share])
    return own[0] * flat[0] + own[1] * flat[1] < 0 ? [-own[0], -own[1]] : own
  }) as [P2, P2]
}
