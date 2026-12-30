/** The shapes of parts as closed skins, for what is cut and what cuts: where one of them is drawn, too, both have the same corners. */
import { areaOf, cellsOf, type Corner, cross, dot, type Face, minus, turnedRound, unit, volumeOf } from './carve.js'
import { partSize } from './catalog.js'
import { curved } from './curve.js'
import { hullOf } from './hull.js'
import { area } from './plan.js'
import type { Cut, P2, P3, Part } from './schema.js'

/** Shapes that have an inside, so that something can be taken out of them, or they out of something. */
export const SOLID = ['box', 'cylinder', 'cone', 'sphere', 'turned', 'outline', 'body', 'hull'] as const
type Solid = (typeof SOLID)[number]
export const isSolid = (shape: string): shape is Solid => (SOLID as readonly string[]).includes(shape)

/** An edge that is rounded or cut off by less is drawn sharp. */
export const SHARP = 0.002
/** Sides of a cylinder and a cone, and of the smooth skin of a body. */
const ROUND = 28

/** The skin of a part around its own origin, neither turned nor moved. */
export function skinOf(part: Part | Cut): Face[] {
  const faces = shapeOf(part)
  // A profile written from the top down is inside out.
  return volumeOf(faces) < 0 ? faces.map(turnedRound) : faces
}
function shapeOf(part: Part | Cut): Face[] {
  const size = partSize(part as Part)
  switch (part.shape) {
    case 'box':
      return block(size, part)
    case 'cylinder':
      return lathe(size, [[1, 0], [part.top ?? 1, 1]], ROUND) // prettier-ignore
    case 'cone':
      return lathe(size, [[1, 0], [0, 1]], ROUND) // prettier-ignore
    case 'turned':
      return lathe(size, part.profile ?? [], 24)
    case 'sphere':
      return ball(size, part.half ? { hollow: part.hollow ?? 0 } : undefined)
    case 'outline':
      return board(part)
    case 'body':
      return stacked(bodyRings(part))
    case 'hull':
      return hullOf(part.points ?? []).map(flat)
    default:
      return []
  }
}

/** A face that looks the same all over. */
function flat(corners: P3[]): Face {
  if (!corners.length) return []
  const normal = unit(areaOf(corners.map((at) => ({ at, normal: at }))))
  return corners.map((at) => ({ at, normal }))
}

const isSame = (a: P3, b: P3) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-7
/** Without corners that fall together, and in two where it is not flat; nothing is left of what has no area. */
function pieces(face: Face): Face[] {
  const own = face.filter(({ at }, i) => !isSame(at, face.at(i - 1)!.at))
  if (own.length < 3) return []
  if (own.length === 3) return [own]
  const [a, b, c, d] = own as [Corner, Corner, Corner, Corner]
  const higher = dot(unit(cross(minus(c.at, a.at), minus(d.at, b.at))), minus(b.at, a.at))
  if (own.length > 4 || Math.abs(higher) < 1e-7) return [own]
  // Bulging out, not in.
  return higher < 0 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]] // prettier-ignore
}

/** Rings upwards, each against the clock as seen from above, joined to a skin. */
function joined(rings: Corner[][]): Face[] {
  return rings.slice(1).flatMap((above, r) =>
    above.flatMap((_, i) => {
      const j = (i + 1) % above.length
      const below = rings[r]!
      return pieces([below[i]!, below[j]!, above[j]!, above[i]!])
    }),
  )
}
/** The lids of rings that have no dents. */
const lids = (first: P3[], last: P3[]): Face[] =>
  [first.toReversed(), last].flatMap((ring) => pieces(flat(ring))).filter((face) => Math.abs(face[0]!.normal[2]) > 0.5)

/** Rings upwards with a smooth skin and a lid at both ends; the last one of a bowl is the floor within. */
function stacked(rings: P3[][]): Face[] {
  const around = rings[0]?.length ?? 0
  const ways = rings.map((ring): P3[] => ring.map(() => [0, 0, 0]))
  for (let r = 1; r < rings.length; r++)
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around
      const [a, b, c, d] = [rings[r - 1]![i]!, rings[r - 1]![j]!, rings[r]![j]!, rings[r]![i]!]
      const way = cross(minus(c, a), minus(d, b))
      for (const [ring, k] of [
        [r - 1, i],
        [r - 1, j],
        [r, j],
        [r, i],
      ] as const)
        // prettier-ignore
        for (const axis of [0, 1, 2] as const) ways[ring]![k]![axis] += way[axis]
    }
  const corners = rings.map((ring, r) => ring.map((at, i): Corner => ({ at, normal: unit(ways[r]![i]!) })))
  const [first, last] = [rings[0], rings.at(-1)]
  if (!first || !last) return []
  return [...joined(corners), ...lids(first, last)]
}

/** Turned around its axis: [width, height] as shares of the size. */
function lathe([w, d, h]: P3, profile: P2[], sides: number): Face[] {
  return stacked(
    profile.map(([wide, up]) =>
      Array.from({ length: sides }, (_, i): P3 => {
        const angle = (i / sides) * 2 * Math.PI
        return [(Math.sin(angle) * wide * w) / -2, (Math.cos(angle) * wide * d) / 2, up * h]
      }),
    ),
  )
}

function ball([w, d, h]: P3, half: { hollow: number } | undefined): Face[] {
  const [sides, steps] = half ? [28, 10] : [24, 16]
  const shell = (wide: number, deep: number, high: number) =>
    joined(
      Array.from({ length: steps + 1 }, (_, r) => {
        const up = half ? ((r / steps) * Math.PI) / 2 : (r / steps - 0.5) * Math.PI
        const [flatwards, z] = [r === steps || (!half && !r) ? 0 : Math.cos(up), Math.sin(up)]
        return Array.from({ length: sides }, (__, i): Corner => {
          const angle = (i / sides) * 2 * Math.PI
          const [x, y] = [Math.cos(angle) * flatwards, Math.sin(angle) * flatwards]
          const at: P3 = [(x * wide) / 2, (y * deep) / 2, half ? z * high : ((z + 1) * high) / 2]
          return { at, normal: unit([x / wide, y / deep, z / (half ? 2 * high : high)]) }
        })
      }),
    )
  if (!half) return shell(w, d, h)
  const rim = (wide: number, deep: number) =>
    Array.from({ length: sides }, (_, i): P3 => {
      const angle = (i / sides) * 2 * Math.PI
      return [(Math.cos(angle) * wide) / 2, (Math.sin(angle) * deep) / 2, 0]
    })
  const thick = Math.min(half.hollow, w * 0.45, d * 0.45, h * 0.9)
  const outer = rim(w, d)
  if (!thick) return [...shell(w, d, h), flat(outer.toReversed())]
  const inner = rim(w - 2 * thick, d - 2 * thick)
  return [
    ...shell(w, d, h),
    ...shell(w - 2 * thick, d - 2 * thick, h - thick).map(turnedRound),
    ...outer.map((p, i) => flat([p, inner[i]!, inner[(i + 1) % sides]!, outer[(i + 1) % sides]!])),
  ]
}

/** How far in and how far down an edge goes, from the side to the face, with the way the light falls: round or a flat one. */
function edgeOf({ round = 0, bevel }: Part | Cut, most: number): { in: number; down: number; angle: number }[] {
  const wide = Math.min(bevel ?? round, most)
  if (wide <= SHARP) return [{ in: 0, down: 0, angle: 0 }]
  const steps = bevel === undefined ? (wide > 0.03 ? 3 : wide > 0.01 ? 2 : 1) : 1
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((i / steps) * Math.PI) / 2
    return { in: wide * (1 - Math.cos(angle)), down: wide * (1 - Math.sin(angle)), angle }
  })
}

function block([w, d, h]: P3, part: Part | Cut): Face[] {
  const { top = 1, bevel } = part
  const edge = edgeOf(part, Math.min(w, d, h) * 0.49)
  const wide = edge.at(-1)!.in
  const spread = (z: number) => 1 + (top - 1) * (z / h)
  const ring = (inwards: number, z: number, light: number): Corner[] => {
    const r = wide - inwards
    const by = spread(z)
    return [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].flatMap(([sx, sy], quarter) =>
      // prettier-ignore
      edge.map(({ angle }): Corner => {
        const turn = angle + (quarter * Math.PI) / 2
        const [c, s] = [Math.cos(turn), Math.sin(turn)]
        const [x, y] = [sx! * (w / 2 - wide) + c * r, sy! * (d / 2 - wide) + s * r]
        return { at: [x * by, y * by, z], normal: [c * Math.cos(light), s * Math.cos(light), Math.sin(light)] }
      }),
    )
  }
  const rings = [
    ...edge.toReversed().map((one) => ring(one.in, one.down, -one.angle)),
    ...edge.map((one) => ring(one.in, h - one.down, one.angle)),
  ]
  const skin = joined(wide ? rings : [rings[0]!, rings.at(-1)!])
  const isFlat = bevel !== undefined || !wide
  const [first, last] = [rings[0]!, rings.at(-1)!].map((one) => one.map(({ at }) => at)) as [P3[], P3[]]
  // Narrower above, a side leans back and is lit that way.
  const lean = ((top - 1) * Math.min(w, d)) / 2 / h
  const lit = isFlat
    ? skin.map((face) => flat(face.map(({ at }) => at)))
    : skin.map((face) =>
        face.map(({ at, normal: [x, y, z] }) => ({ at, normal: unit([x, y, z - lean * Math.hypot(x, y)]) })),
      )
  return [...lit, ...lids(...([first, last].map(distinct) as [P3[], P3[]]))]
}
const distinct = (ring: P3[]) => ring.filter((p, i) => !isSame(p, ring.at(i - 1)!))

/** The corners of an outline or a hole, moved inwards by this much, and which way each looks. */
function inset(points: P2[], by: number): P2[] {
  if (!by) return points
  return points.map((p, i) => {
    const [a, b] = [points.at(i - 1)!, points[(i + 1) % points.length]!]
    const [m, n] = [outOf(a, p), outOf(p, b)]
    // Around a sharp corner it is further than this.
    const share = by / Math.max(0.1, 1 + m[0] * n[0] + m[1] * n[1])
    return [p[0] - (m[0] + n[0]) * share, p[1] - (m[1] + n[1]) * share]
  })
}
/** To the right of the way from one to the other: outwards, against the clock. */
const outOf = (a: P2, b: P2): P2 => {
  const [x, y] = [b[0] - a[0], b[1] - a[1]]
  const length = Math.hypot(x, y) || 1
  return [y / length, -x / length]
}

/** The corners of an outline and its holes as they are drawn: the outer one against the clock, holes with it. */
export function contoursOf({ outline = [], holes = [], smooth }: Part | Cut): P2[][] {
  return [outline, ...holes].map((given, i) => {
    const points = (smooth ? curved(given, true, 240) : given) as P2[]
    const own = points.filter((p, n) => Math.hypot(p[0] - points.at(n - 1)![0], p[1] - points.at(n - 1)![1]) > 1e-6)
    return area(own) > 0 === (i === 0) ? own : own.toReversed()
  })
}

/**
 * How far the edge of a board goes in: what is asked for, but at most to where two sides of it would meet, or both faces.
 * `contours` as of `contoursOf`.
 */
export function boardEdge(contours: P2[][], wanted: number, deep: number): number {
  const most = Math.min(wanted, deep * 0.45)
  if (most <= SHARP || !isFolded(contours, most)) return most
  let [fits, folds] = [0, most]
  while (folds - fits > most / 200) {
    const by = (fits + folds) / 2
    if (isFolded(contours, by)) folds = by
    else fits = by
  }
  return fits
}
/** Whether an outline or one of its holes, moved inwards by this much, turns inside out or runs into itself or another. */
function isFolded(contours: P2[][], by: number): boolean {
  const all = contours.flatMap((ring, r) => {
    const own = inset(ring, by)
    return ring.map((from, i) => {
      const j = (i + 1) % ring.length
      return { was: [from, ring[j]!], is: [own[i]!, own[j]!], r, i, last: ring.length - 1 } as const
    })
  })
  const turned = ([[a, b], [c, d]]: readonly [P2, P2], [[e, f], [g, h]]: readonly [P2, P2]) =>
    (c - a) * (g - e) + (d - b) * (h - f) <= 0
  if (all.some(({ was, is }) => turned(was, is))) return true
  const side = ([a, b]: P2, [c, d]: P2, [e, f]: P2) => (c - a) * (f - b) - (d - b) * (e - a) > 0
  return all.some(({ is: [p, q], r, i, last }, n) =>
    all.slice(n + 1).some(({ is: [s, t], r: other, i: j }) => {
      if (r === other && (j - i === 1 || (i === 0 && j === last))) return false
      if (Math.min(p[0], q[0]) > Math.max(s[0], t[0]) || Math.max(p[0], q[0]) < Math.min(s[0], t[0])) return false
      if (Math.min(p[1], q[1]) > Math.max(s[1], t[1]) || Math.max(p[1], q[1]) < Math.min(s[1], t[1])) return false
      return side(p, q, s) !== side(p, q, t) && side(s, t, p) !== side(s, t, q)
    }),
  )
}

function board(part: Part | Cut): Face[] {
  const { smooth, bevel } = part
  const deep = Array.isArray(part.thick) ? part.thick[0] : (part.thick ?? 0.02)
  const contours = contoursOf(part)
  if (contours.some((ring) => ring.length < 3)) return []
  const edge = edgeOf(part, boardEdge(contours, bevel ?? part.round ?? 0, deep))
  // a and b in the plane of the board, c towards the one who looks at it.
  const there = ([a, b]: P2, c: number): P3 => (part.flat ? [a, b, c] : [a, deep / 2 - c, b])
  const way = ([a, b]: P2, c: number): P3 => (part.flat ? [a, b, c] : [a, -c, b])
  const levels = [
    ...edge.toReversed().map((one) => ({ ...one, c: one.down, angle: -one.angle })),
    ...edge.map((one) => ({ ...one, c: deep - one.down })),
  ].filter((level, i, all) => !i || level.c - all[i - 1]!.c > 1e-9)
  const walls = contours.flatMap((ring) => {
    const [from, to]: [P2[], P2[]] = [[], []]
    for (const [i, p] of ring.entries()) {
      const [before, after] = [outOf(ring.at(i - 1)!, p), outOf(p, ring[(i + 1) % ring.length]!)]
      const isRound = smooth && before[0] * after[0] + before[1] * after[1] > 0.7
      const [x, y] = [before[0] + after[0], before[1] + after[1]]
      const both: P2 = [x / (Math.hypot(x, y) || 1), y / (Math.hypot(x, y) || 1)]
      from.push(isRound ? both : after)
      to.push(isRound ? both : before)
    }
    const rows = levels.map((level) => inset(ring, level.in))
    return ring.flatMap((_, i) => {
      const j = (i + 1) % ring.length
      return levels.slice(1).flatMap((above, l) => {
        const below = levels[l]!
        const lit = (n: P2, angle: number) => way([n[0] * Math.cos(angle), n[1] * Math.cos(angle)], Math.sin(angle))
        const face: Face = [
          { at: there(rows[l]![i]!, below.c), normal: lit(from[i]!, below.angle) },
          { at: there(rows[l]![j]!, below.c), normal: lit(to[j]!, below.angle) },
          { at: there(rows[l + 1]![j]!, above.c), normal: lit(to[j]!, above.angle) },
          { at: there(rows[l + 1]![i]!, above.c), normal: lit(from[i]!, above.angle) },
        ]
        return pieces(bevel === undefined ? face : flat(face.map(({ at }) => at)))
      })
    })
  })
  const last = edge.at(-1)!.in
  const cells = cellsOf(contours.map((ring) => inset(ring, last)))
  return [
    ...walls,
    ...cells.map((cell) => flat(cell.map((p) => there(p, deep)))),
    ...cells.map((cell) => flat(cell.toReversed().map((p) => there(p, 0)))),
  ]
}

/** The rings of a body: from the bottom up, and of a hollow one down again inside. */
export function bodyRings({ sections = [], square = 0, sharp = false, hollow = 0 }: Part | Cut): P3[][] {
  const rows = sections.map(([z = 0, w = 0, d = 0, x = 0, y = 0]) => [z, w, d, x, y])
  const steps = sharp ? 1 : Math.max(2, Math.min(8, Math.round(48 / rows.length)))
  const at = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))]!
  const between = (i: number, t: number) =>
    at(i).map((p1, k) => {
      if (sharp || k === 0) return p1 + (at(i + 1)[k]! - p1) * t
      const [p0, p2, p3] = [at(i - 1)[k]!, at(i + 1)[k]!, at(i + 2)[k]!]
      // Slopes by the real distances, or uneven sections would bulge.
      const [z0, z1, z2, z3] = [i - 1, i, i + 1, i + 2].map((n) => at(n)[0]!) as [number, number, number, number]
      const span = z2 - z1
      const m1 = i > 0 ? ((p2 - p0) / (z2 - z0)) * span : p2 - p1
      const m2 = i + 2 < rows.length ? ((p3 - p1) / (z3 - z1)) * span : p2 - p1
      const [t2, t3] = [t * t, t * t * t]
      return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2
    })
  const all: number[][] = []
  for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < steps; s++) all.push(between(i, s / steps))
  if (rows.length) all.push(rows.at(-1)!)
  if (hollow && all.length) {
    // Down again inside, to a floor as thick as the walls.
    const floor = all[0]![0]! + hollow
    const inner = all
      .filter(([z]) => z! >= floor)
      .map(([z, w, d, x, y]) => [z!, Math.max(0.001, w! - 2 * hollow), Math.max(0.001, d! - 2 * hollow), x!, y!])
    if (inner.length) all.push(...inner.toReversed(), [floor, ...inner[0]!.slice(1)])
  }
  const n = 2 + square * 8
  return all.map(([z, w, d, x, y]) =>
    Array.from({ length: ROUND }, (_, k): P3 => {
      const angle = (k / ROUND) * Math.PI * 2 - Math.PI / 4
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      const f = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n)
      const [half, deep] = [Math.max(0.0005, w! / 2), Math.max(0.0005, d! / 2)]
      return [x! + c * f * half, y! + s * f * deep, z!]
    }),
  )
}
