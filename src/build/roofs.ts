/** Roofs: slopes with thickness, edges, ridge tiles, gutters, snow, what lies on them, and lights. */
import * as THREE from 'three'
import { bounds, floorElevation, wallDirection, wallLength } from '../house/plan.js'
import type { RoofPlane } from '../house/roof.js'
import { isKinked, planeHeight, roofFootprint, roofPlanes, roofPolygons } from '../house/roof.js'
import type { House, P2, Rect, Roof, RoofItem } from '../house/schema.js'
import type { Context } from './context.js'
import type { Materials } from './types.js'
import { CEILING, inRect, roofRaise, roofTop } from './context.js'
import type { Frame, Half, V3 } from './geometry.js'
import {
  add,
  addAll,
  box,
  Builder,
  clipAll,
  cross,
  edges,
  inset,
  place,
  plate,
  rect,
  rectOutline,
  ring,
  rod,
  subtractEach,
  toThree,
  unit,
} from './geometry.js'

const SNOW = 0.1
const BULBS = ['#ff4b3a', '#ffc23d', '#4fd36b', '#4aa3ff', '#ff6fd0']

interface Slope {
  plane: RoofPlane
  outline: P2[]
  /** Convex pieces of the upper and the lower surface that no other roof swallows. */
  upper: P2[][]
  lower: P2[][]
}

/** The side of the footprint a plan segment lies on. */
type Edge = { from: P2; to: P2; out: P2; plane: RoofPlane }

export function buildRoof(context: Context, roof: Roof): THREE.Group {
  const { lib, winter, roofs } = context
  const b = new Builder()
  const raise = roofRaise(roof)
  const flat = roof.type === 'flat'
  const tiles = lib.get(roof.surface)
  const boards = lib.get(flat ? '#8d8f91' : 'wood:#94704f')
  const [w, s, e, n] = roofFootprint(roof)
  const items = roof.items.map((item) => ({ item, spot: itemSpot(roof, item) }))
  const skylights = items.filter(({ item }) => item.type === 'skylight')

  const slopes = roofPolygons(roof).map(({ plane, outline }): Slope => {
    let upper = [outline]
    let lower = [outline]
    for (const other of roofs) {
      if (other === roof) continue
      upper = subtractEach(upper, swallowed(roofs, roof, other, plane, true))
      lower = subtractEach(lower, swallowed(roofs, roof, other, plane, false))
    }
    for (const { spot } of skylights) {
      upper = subtractEach(upper, edges(rectOutline(spot.area)))
      lower = subtractEach(lower, edges(rectOutline(spot.area)))
    }
    return { plane, outline, upper, lower }
  })

  for (const { plane, upper, lower } of slopes) {
    const uv = slopeUV(roof, plane)
    const top = (p: P2) => planeHeight(plane, ...p) + raise
    const under = (p: P2) => planeHeight(plane, ...p)
    for (const piece of upper) {
      b.face(
        piece.map((p) => [...p, top(p)]),
        piece.map(uv),
        tiles,
        [0, 0, 1],
      )
    }
    const inside = edges(rectOutline(roof.rect))
    const soffit = (piece: P2[], material: THREE.Material) =>
      b.face(
        piece.map((p) => [...p, under(p)]),
        piece.map((p) => {
          const [u, v] = uv(p)
          return [-u, v]
        }),
        material,
        [0, 0, -1],
      )
    for (const piece of lower) {
      const room = clipAll(piece, inside)
      if (room.length) soffit(room, lib.get(CEILING))
      for (const part of subtractEach([piece], inside)) soffit(part, boards)
    }
  }

  const outer = slopes.flatMap((slope) =>
    joinEdges(slope.upper.flatMap((piece) => rimEdges(piece, [w, s, e, n], slope.plane))),
  )
  for (const { from, to, out, plane } of outer) {
    const under = (p: P2) => planeHeight(plane, ...p)
    const lip = flat ? 0.02 : Math.min(0.07, raise / 2)
    b.strip(from, to, under, (p) => under(p) + raise - lip, boards, out)
    b.strip(
      from,
      to,
      (p) => under(p) + raise - lip,
      (p) => under(p) + raise,
      flat ? boards : tiles,
      out,
    )
  }
  if (flat) for (const edge of outer) rim(b, edge, raise, boards)
  else {
    ridges(b, context, roof, slopes, raise)
    gutters(b, context, roof, outer, raise)
  }

  const group = b.group(roof.id, 'roof')
  if (winter) {
    const snow = snowCover(context, roof, slopes, raise, items)
    if (snow) addAll(group, snow.meshes())
  }
  if (roof.lights) addAll(group, lights(context, roof.lights, outer))
  for (const { item, spot } of items) group.add(buildItem(context, roof, item, spot, raise))
  return group
}

/**
 * The region of a slope that lies under another roof. A roof's overhang only counts where the two
 * are built into each other, not where it hangs high above a lower part.
 */
function swallowed(roofs: Roof[], roof: Roof, other: Roof, plane: RoofPlane, upper: boolean): Half[] {
  const overlap = (axis: 0 | 1) =>
    Math.min(roof.rect[axis + 2]!, other.rect[axis + 2]!) - Math.max(roof.rect[axis]!, other.rect[axis]!)
  const joined = overlap(0) > 0.5 && overlap(1) > 0.5 && Math.abs(roof.eaves - other.eaves) < 1.5
  // Of two equal surfaces the first one stays.
  const tie = roofs.indexOf(other) < roofs.indexOf(roof) ? 1e-4 : -1e-4
  const lift = upper ? roofRaise(other) - roofRaise(roof) : 0
  return [
    ...edges(rectOutline(joined ? roofFootprint(other) : other.rect)),
    ...roofPlanes(other).map(
      (q): Half =>
        (p) =>
          planeHeight(q, ...p) + lift + tie - planeHeight(plane, ...p),
    ),
  ]
}

/** Texture coordinates on a slope: along the eaves, up the slope from its lower edge. */
function slopeUV(roof: Roof, { gx, gy, below = 0 }: RoofPlane): (p: P2) => P2 {
  const steep = Math.hypot(gx, gy)
  if (steep < 1e-9) return (p) => [p[0], p[1]]
  const [ux, uy] = [gx / steep, gy / steep]
  const stretch = Math.hypot(1, steep)
  const [w, s, e, n] = roofFootprint(roof)
  const low = Math.min(...rect(w, s, e, n).map((p) => p[0] * ux + p[1] * uy))
  return (p) => [p[0] * uy - p[1] * ux, (p[0] * ux + p[1] * uy - low) * stretch + below]
}

/** The edges of a piece that lie on the outline of the roof. */
function rimEdges(piece: P2[], [w, s, e, n]: Rect, plane: RoofPlane): Edge[] {
  return piece.flatMap((from, i) => {
    const to = piece[(i + 1) % piece.length]!
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-4) return []
    const on = (axis: 0 | 1, v: number) => Math.abs(from[axis] - v) < 1e-4 && Math.abs(to[axis] - v) < 1e-4
    const out: P2 | undefined = on(0, w)
      ? [-1, 0]
      : on(0, e)
        ? [1, 0]
        : on(1, s)
          ? [0, -1]
          : on(1, n)
            ? [0, 1]
            : undefined
    return out ? [{ from, to, out, plane }] : []
  })
}

/** Edges in one line that touch, as one. */
function joinEdges(list: Edge[]): Edge[] {
  const joined: Edge[] = []
  for (const edge of list) {
    let { from, to } = edge
    for (;;) {
      const i = joined.findIndex((e) => e.out.join() === edge.out.join() && (touch(e.to, from) || touch(to, e.from)))
      if (i < 0) break
      const [other] = joined.splice(i, 1)
      if (touch(other!.to, from)) from = other!.from
      else to = other!.to
    }
    joined.push({ ...edge, from, to })
  }
  return joined
}

const touch = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3

/** The raised edge of a flat roof. */
function rim(b: Builder, { from, to, out, plane }: Edge, raise: number, material: THREE.Material): void {
  const z = planeHeight(plane, ...from) + raise
  const [x0, x1] = [
    Math.min(from[0], to[0], from[0] - out[0] * 0.09),
    Math.max(from[0], to[0], from[0] - out[0] * 0.09),
  ]
  const [y0, y1] = [
    Math.min(from[1], to[1], from[1] - out[1] * 0.09),
    Math.max(from[1], to[1], from[1] - out[1] * 0.09),
  ]
  const ex = out[0] * 0.015
  const ey = out[1] * 0.015
  box(
    b,
    [x0 + Math.min(ex, 0), y0 + Math.min(ey, 0), x1 + Math.max(ex, 0), y1 + Math.max(ey, 0)],
    z - 0.03,
    z + 0.07,
    material,
  )
}

/** Half-round tiles where two slopes meet. */
function ridges(b: Builder, { roofs, lib }: Context, roof: Roof, slopes: Slope[], raise: number): void {
  // A round one has none.
  if (roof.type === 'barrel') return
  // Between two steep slopes one also sees them from below.
  const around = isKinked(roof) ? 2 * Math.PI : Math.PI
  const material = lib.get(roof.surface)
  const footprint = roofFootprint(roof)
  const done = new Set<string>()
  for (const { plane, outline } of slopes) {
    outline.forEach((from, i) => {
      const to = outline[(i + 1) % outline.length]!
      if (rimEdges([from, to], footprint, plane).length) return
      const key = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2].map((v) => v.toFixed(3)).join()
      if (done.has(key) || Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.05) return
      done.add(key)
      let spans: P2[] = [[0, 1]]
      const at = (t: number): P2 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      for (const other of roofs) {
        if (other !== roof)
          spans = spans.flatMap((span) => outside(span, swallowed(roofs, roof, other, plane, true), at))
      }
      for (const [t0, t1] of spans) {
        const point = (t: number): V3 => [...at(t), planeHeight(plane, ...at(t)) + raise - 0.035]
        rod(b, point(t0), point(t1), 0.11, material, { arc: [0, around], sides: 6 })
      }
    })
  }
}

/** The parts of a line (as parameters) outside a convex region. */
function outside([t0, t1]: P2, region: Half[], at: (t: number) => P2): P2[] {
  let [lo, hi] = [t0, t1]
  for (const half of region) {
    const [d0, d1] = [half(at(0)), half(at(1))]
    if (Math.abs(d1 - d0) < 1e-9) {
      if (d0 < 0) return [[t0, t1]]
      continue
    }
    const zero = d0 / (d0 - d1)
    if (d1 > d0) lo = Math.max(lo, zero)
    else hi = Math.min(hi, zero)
  }
  if (hi <= lo) return [[t0, t1]]
  return (
    [
      [t0, lo],
      [hi, t1],
    ] as P2[]
  ).filter(([a, z]) => z - a > 1e-3)
}

const isEaves = ({ out, plane }: Edge) => out[0] * plane.gx + out[1] * plane.gy < -1e-6

/** Gutters along the eaves, with a pipe down the wall at one end. */
function gutters(b: Builder, { house, lib }: Context, roof: Roof, outer: Edge[], raise: number): void {
  const metal = lib.get('metal:#8f7a68')
  const [w, s, e, n] = roof.rect
  const radius = 0.065
  for (const edge of outer.filter(isEaves)) {
    const { from, to, out, plane } = edge
    const lip = (p: P2): V3 => [
      p[0] + out[0] * radius,
      p[1] + out[1] * radius,
      planeHeight(plane, ...from) + raise - 0.075,
    ]
    rod(b, lip(from), lip(to), radius, metal, { arc: [Math.PI, 2 * Math.PI], sides: 6 })
    // The inside of the gutter.
    const [p, q] = [lip(from), lip(to)]
    const across: V3 = [out[0] * radius, out[1] * radius, 0]
    const length = Math.hypot(q[0] - p[0], q[1] - p[1])
    b.face(
      [add(p, across, -1), add(q, across, -1), add(q, across), add(p, across)].map((v) => add(v, [0, 0, -0.012])),
      [
        [0, 0],
        [length, 0],
        [length, 0.13],
        [0, 0.13],
      ],
      lib.get('#5d5148'),
      [0, 0, 1],
    )
    if (length < 1.5) continue

    // The corner of the house nearest to one end.
    const right: P2 = [-out[1], out[0]]
    const end = (to[0] - from[0]) * right[0] + (to[1] - from[1]) * right[1] > 0 ? to : from
    const back = 0.14
    const corner: P2 = [Math.min(Math.max(end[0], w + back), e - back), Math.min(Math.max(end[1], s + back), n - back)]
    const wall: P2 = [
      out[0] === 0 ? corner[0] : (out[0] > 0 ? e : w) + out[0] * 0.06,
      out[1] === 0 ? corner[1] : (out[1] > 0 ? n : s) + out[1] * 0.06,
    ]
    if (Math.hypot(wall[0] - end[0], wall[1] - end[1]) > 2 || !leansOnWalls(house, wall)) continue
    const start: P2 = out[0] === 0 ? [wall[0], end[1]] : [end[0], wall[1]]
    const mouth = add(lip(start), [0, 0, -radius])
    // Past the lower edge of the roof, then back to the wall.
    const bend: V3 = [mouth[0], mouth[1], planeHeight(plane, ...start) - 0.05]
    const elbow: V3 = [...wall, bend[2] - Math.hypot(wall[0] - mouth[0], wall[1] - mouth[1]) * 0.6]
    const low = Math.max(
      0,
      ...house.roofs
        .filter((other) => other.id !== roof.id && inRect(wall, roofFootprint(other)))
        .map((other) => Math.min(...roofPlanes(other).map((q) => planeHeight(q, ...wall))) + roofRaise(other))
        .filter((z) => z < elbow[2]),
    )
    rod(b, mouth, bend, 0.038, metal, { ends: false })
    rod(b, bend, elbow, 0.038, metal)
    rod(b, elbow, [...wall, low], 0.038, metal)
  }
}

/** Whether every storey has an outer wall right behind a point, so that a pipe can run down there. */
function leansOnWalls(house: House, p: P2): boolean {
  return house.floors
    .filter((floor) => floorElevation(house, floor.id) > 0)
    .every((floor) =>
      floor.walls.some((wall) => {
        const [dx, dy] = wallDirection(wall)
        const [x, y] = [p[0] - wall.from[0], p[1] - wall.from[1]]
        const along = x * dx + y * dy
        const off = Math.abs(x * dy - y * dx) - wall.thickness / 2
        return wall.exterior && along > -0.2 && along < wallLength(wall) + 0.2 && off < 0.12
      }),
    )
}

interface Spot {
  plane: RoofPlane
  /** What it covers on the plan. */
  area: Rect
  /** On the underside of the roof: a = along the eaves, b = up the slope, c = out. */
  frame: Frame
}

function itemSpot(roof: Roof, item: RoofItem): Spot {
  const planes = roofPlanes(roof)
  const [x, y] = item.position
  const plane = planes.reduce((a, b) => (planeHeight(b, x, y) < planeHeight(a, x, y) ? b : a))
  const steep = Math.hypot(plane.gx, plane.gy)
  const up: P2 = steep < 1e-9 ? [0, 1] : [plane.gx / steep, plane.gy / steep]
  const side: P2 = [up[1], -up[0]]
  const a: V3 = [...side, 0]
  const b = unit([...up, steep])
  const c = cross(a, b)
  const [half, rise] = [item.size[0] / 2, item.size[1] / 2 / Math.hypot(1, steep)]
  const reach: P2 = [
    Math.abs(side[0]) * half + Math.abs(up[0]) * rise,
    Math.abs(side[1]) * half + Math.abs(up[1]) * rise,
  ]
  return {
    plane,
    area: [x - reach[0], y - reach[1], x + reach[0], y + reach[1]],
    frame: { origin: [x, y, planeHeight(plane, x, y)], a, b, c },
  }
}

/** The plan of a skylight, for the shaft through a ceiling. */
export function skylightArea(roof: Roof, item: RoofItem): Rect {
  return itemSpot(roof, item).area
}

function buildItem(context: Context, roof: Roof, item: RoofItem, spot: Spot, raise: number): THREE.Group {
  const { lib, lit, winter } = context
  const b = new Builder()
  const [half, rise] = [item.size[0] / 2, item.size[1] / 2]
  const outline = rect(-half, -rise, half, rise)
  const up: Frame = { ...spot.frame, origin: add(spot.frame.origin, [0, 0, raise]) }

  if (item.type === 'chimney') {
    const [x, y] = item.position
    const [w, s, e, n] = [x - half, y - rise, x + half, y + rise]
    const here = planeHeight(spot.plane, x, y)
    const highest = roofTop(roof)
    const top = Math.max(here + raise + 1, highest - here < 2.2 ? highest + raise + 0.45 : 0)
    box(
      b,
      [w, s, e, n],
      here - Math.hypot(spot.plane.gx, spot.plane.gy) * Math.max(half, rise) - 0.02,
      top,
      lib.get(item.surface ?? 'brick'),
    )
    box(b, [w - 0.06, s - 0.06, e + 0.06, n + 0.06], top, top + 0.07, lib.get('concrete'))
    const flues = item.size[0] > 0.75 ? [-half / 2, half / 2] : [0]
    for (const dx of flues) {
      const foot: V3 = [x + dx, y, top + 0.06]
      rod(b, foot, add(foot, [0, 0, 0.24]), 0.1, lib.get('#9c5a3f'), { sides: 10 })
      rod(b, add(foot, [0, 0, 0.235]), add(foot, [0, 0, 0.245]), 0.075, lib.get('#1f1c1b'), { sides: 10 })
    }
    if (winter) box(b, [w - 0.04, s - 0.04, e + 0.04, n + 0.04], top + 0.07, top + 0.12, lib.get('snow'))
    // Lead around its foot, on the slope.
    const lead = lib.get('#77797c')
    ring(b, up, inset(outline, -0.09), inset(outline, 0.02), 0, 0.02, lead)
  } else if (item.type === 'skylight') {
    const sash = lib.get(item.surface ?? '#55585c')
    const white = lib.get(CEILING)
    const pane = inset(outline, 0.07)
    ring(b, up, inset(outline, -0.03), pane, -0.03, 0.07, sash)
    const glass = b.noShadow(lib.glass(lit))
    b.face(
      pane.map((p) => place(up, p[0], p[1], 0.045)),
      pane,
      glass,
      up.c,
    )
    const [w, s, e, n] = spot.area
    const under = (p: P2) => planeHeight(spot.plane, ...p)
    for (const [p, q, toward] of [
      [
        [w, s],
        [e, s],
        [0, 1],
      ],
      [
        [e, s],
        [e, n],
        [-1, 0],
      ],
      [
        [e, n],
        [w, n],
        [0, -1],
      ],
      [
        [w, n],
        [w, s],
        [1, 0],
      ],
    ] as [P2, P2, P2][]) {
      b.strip(p, q, under, (r) => under(r) + raise, white, toward)
    }
  } else {
    const metal = lib.get('metal:#c9ccd0')
    plate(b, up, outline, 0.06, 0.1, lib.get('#23262b'))
    const cell = lib.get(item.surface ?? '#1c2c4d')
    const columns = Math.max(1, Math.round(item.size[0] / 1.05))
    const rows = Math.max(1, Math.round(item.size[1] / 1.7))
    const [cw, ch] = [item.size[0] / columns, item.size[1] / rows]
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const module = rect(
          -half + i * cw + 0.01,
          -rise + j * ch + 0.01,
          -half + (i + 1) * cw - 0.01,
          -rise + (j + 1) * ch - 0.01,
        )
        ring(b, up, module, inset(module, 0.025), 0.08, 0.115, metal)
        const [split, field] = [ch / 2, inset(module, 0.025)]
        const centre = -rise + j * ch + split
        for (const part of [
          clipAll(field, [(p) => centre - 0.008 - p[1]]),
          clipAll(field, [(p) => p[1] - centre - 0.008]),
        ]) {
          if (part.length) plate(b, up, part, 0.09, 0.108, cell)
        }
      }
    }
    // Rails it stands on.
    for (const y of [-rise * 0.6, rise * 0.6])
      plate(b, up, rect(-half + 0.05, y - 0.02, half - 0.05, y + 0.02), -0.01, 0.06, metal)
  }
  return b.group(item.id, 'roofItem')
}

/** Snow on the slopes of a roof by itself, whose tiles are `raise` above its planes. */
export const snowOn = (roof: Roof, raise: number, lib: Materials): THREE.Mesh[] =>
  snowCover(
    { lib, roofs: [roof] },
    roof,
    roofPolygons(roof).map(({ plane, outline }) => ({ plane, outline, upper: [outline], lower: [outline] })),
    raise,
    [],
  )?.meshes() ?? []

/** Steeper than this no snow stays. */
export const STEEPEST_SNOW = 58

/** Snow on the slopes, a little back from the edges so that the tiles show. */
function snowCover(
  { lib, roofs }: Pick<Context, 'lib' | 'roofs'>,
  roof: Roof,
  slopes: Slope[],
  raise: number,
  items: { item: RoofItem; spot: Spot }[],
): Builder | undefined {
  const b = new Builder()
  const snow = lib.get('snow')
  slopes = slopes.filter(({ plane }) => Math.hypot(plane.gx, plane.gy) < Math.tan((STEEPEST_SNOW * Math.PI) / 180))
  if (!slopes.length) return undefined
  // Above the steep part, if it has one.
  const footprint = bounds(slopes.flatMap(({ outline }) => outline))
  const flat = roof.type === 'flat'
  const depth = flat ? 0.05 : SNOW
  const eaves = new Set(
    slopes.flatMap(({ outline, plane }) =>
      rimEdges(outline, footprint, plane)
        .filter(isEaves)
        .map((edge) => edge.out.join()),
    ),
  )
  const back = (out: P2) => (eaves.has(out.join()) ? 0.28 : 0.11)
  const [w, s, e, n] = footprint
  const top: Rect = [w + back([-1, 0]), s + back([0, -1]), e - back([1, 0]), n - back([0, 1])]
  if (top[2] - top[0] < 0.3 || top[3] - top[1] < 0.3) return undefined
  const spread = 0.07
  const holes = items.map(({ item, spot }): { hole: Rect; plane: RoofPlane } => {
    const margin = item.type === 'chimney' ? 0.12 : 0.06
    const [x0, y0, x1, y1] = spot.area
    return { hole: [x0 - margin, y0 - margin, x1 + margin, y1 + margin], plane: spot.plane }
  })

  for (const { plane, outline } of slopes) {
    const height = (p: P2) => planeHeight(plane, ...p) + raise
    let pieces = [clipAll(outline, edges(rectOutline(top)))].filter((p) => p.length)
    for (const other of roofs) {
      if (other !== roof) pieces = subtractEach(pieces, swallowed(roofs, roof, other, plane, true))
    }
    const bare = pieces
    for (const { hole } of holes) pieces = subtractEach(pieces, edges(rectOutline(hole)))
    for (const piece of pieces) {
      b.face(
        piece.map((p) => [...p, height(p) + depth]),
        piece,
        snow,
        [0, 0, 1],
      )
    }
    // It slopes down to the tiles at the edges.
    for (const piece of bare) {
      for (const { from, to, out } of rimEdges(piece, top, plane)) {
        const foot = (p: P2): V3 => {
          const x =
            Math.abs(p[0] - top[0]) < 1e-4 ? p[0] - spread : Math.abs(p[0] - top[2]) < 1e-4 ? p[0] + spread : p[0]
          const y =
            Math.abs(p[1] - top[1]) < 1e-4 ? p[1] - spread : Math.abs(p[1] - top[3]) < 1e-4 ? p[1] + spread : p[1]
          return [x, y, height([x, y])]
        }
        const points: V3[] = [foot(from), foot(to), [...to, height(to) + depth], [...from, height(from) + depth]]
        const l = Math.hypot(to[0] - from[0], to[1] - from[1])
        b.face(
          points,
          [
            [0, 0],
            [l, 0],
            [l, depth],
            [0, depth],
          ],
          snow,
          [out[0], out[1], 0.5],
        )
      }
    }
    for (const { hole, plane: own } of holes) {
      if (own.gx !== plane.gx || own.gy !== plane.gy) continue
      const [x0, y0, x1, y1] = hole
      const inside = rect(x0, y0, x1, y1)
      inside.forEach((p, i) => {
        const q = inside[(i + 1) % 4]!
        const l = Math.hypot(q[0] - p[0], q[1] - p[1])
        b.strip(p, q, height, (r) => height(r) + depth, snow, [(p[1] - q[1]) / l, (q[0] - p[0]) / l])
      })
    }
  }
  return b
}

/** Bulbs along the edges of the roof: one instanced mesh per color. */
function lights({ lib }: Context, color: string, outer: Edge[]): THREE.InstancedMesh[] {
  const spots: V3[] = []
  for (const { from, to, out, plane } of outer) {
    const rise = planeHeight(plane, ...to) - planeHeight(plane, ...from)
    const flat = Math.hypot(to[0] - from[0], to[1] - from[1])
    const count = Math.max(1, Math.round(Math.hypot(flat, rise) / 0.2))
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const p: P2 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      const hang = 0.035 + (i % 2) * 0.03
      spots.push([p[0] + out[0] * 0.03, p[1] + out[1] * 0.03, planeHeight(plane, ...p) - hang])
    }
  }
  const colors = color === 'multi' ? BULBS : [color]
  const matrix = new THREE.Matrix4()
  return colors.map((c, k) => {
    const own = spots.filter((_, i) => i % colors.length === k)
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.032, 1), lib.glow(c), own.length)
    own.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(...toThree(p))))
    mesh.computeBoundingSphere()
    mesh.name = 'lights'
    return mesh
  })
}
