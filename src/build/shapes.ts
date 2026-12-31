/** The shapes a designed piece is made of, as geometry around the origin of its part. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { partSize } from '../house/catalog.js'
import { curved } from '../house/curve.js'
import { endWays, feetOf, normalAt, sheetOf, slopesOf, standing, tubeOf } from '../house/expand.js'
import { area } from '../house/plan.js'
import type { P2, P3, Part } from '../house/schema.js'
import { boardEdge, bodyRings, contoursOf } from '../house/solids.js'
import { cutGeometry, solidGeometry } from './cuts.js'
import { softBox } from './objects/kit.js'
import { sidesOf, thinned } from './rough.js'

/** Plan axes x, y, z are three's x, -z, y. */
const toThree = ([x, y, z]: number[]) => new THREE.Vector3(x, z, -y!)
const fromThree = ({ x, y, z }: THREE.Vector3): P3 => [x, -z, y]

/** The last ones made: the panes, posts and pots of a house are mostly the same few. */
const made = new Map<string, THREE.BufferGeometry>()
const MOST_MADE = 200

/**
 * One part, not yet moved or turned. Lettering and catalog pieces are no geometry; see objects.ts. `rough`: so many metres
 * it may be from what the part says, with fewer triangles.
 */
export function partGeometry(part: Part, rough = 0): THREE.BufferGeometry {
  const { shape, round = 0, top, profile, bevel } = part
  if (part.cut?.length) return cutGeometry(part)
  if (shape === 'hull' || (bevel && (shape === 'box' || shape === 'outline'))) return solidGeometry(part)
  if (['tube', 'outline', 'body', 'sheet', 'roof'].includes(shape)) return newGeometry(part, rough)
  const key = JSON.stringify([shape, partSize(part), round, top, profile, part.half, part.hollow, rough])
  let known = made.get(key)
  if (!known) {
    if (made.size === MOST_MADE) made.delete(made.keys().next().value!)
    made.set(key, (known = newGeometry(part, rough)))
  }
  return new THREE.BufferGeometry().copy(known)
}

function newGeometry(part: Part, rough: number): THREE.BufferGeometry {
  const { shape: kind, round = 0, top, profile } = part
  const [w, d, h] = partSize(part)
  const [x, y, z] = [w, h, d]
  /** Around the widest of it, which may be at its top. */
  const sides = (most: number) => sidesOf((Math.max(w, d) * Math.max(1, top ?? 1)) / 2, most, rough)
  let geometry: THREE.BufferGeometry
  switch (kind) {
    case 'tube':
      return tube(part, rough)
    case 'outline':
      return board(part, rough)
    case 'body':
      return body(part, rough)
    case 'sheet':
      return sheet(part)
    case 'roof':
      return roof(part)
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.5 * (top ?? 1), 0.5, 1, sides(28)).translate(0, 0.5, 0)
      break
    case 'cone':
      geometry = new THREE.ConeGeometry(0.5, 1, sides(28)).translate(0, 0.5, 0)
      break
    case 'sphere':
      if (part.half) return dome([w, d, h], part.hollow)
      geometry = new THREE.SphereGeometry(
        0.5,
        sidesOf(Math.max(w, d) / 2, 24, rough / 2),
        Math.ceil(sidesOf(Math.max(w, d, h) / 2, 32, rough / 2) / 2),
      )
      geometry.translate(0, 0.5, 0)
      break
    case 'cushion':
      return softBox([x, y, z], 4.5, 5).translate(0, y / 2, 0)
    case 'turned': {
      const points = (profile ?? []).map(([width, height]) => new THREE.Vector2(width / 2, height))
      // Closed at both ends, so nobody looks into it.
      if (points[0]?.x) points.unshift(new THREE.Vector2(0, points[0].y))
      if (points.at(-1)?.x) points.push(new THREE.Vector2(0, points.at(-1)!.y))
      // A profile written from the top down is inside out.
      const volume = points.slice(1).reduce((sum, b, i) => {
        const a = points[i]!
        return sum + (a.x * a.x + a.x * b.x + b.x * b.x) * (b.y - a.y)
      }, 0)
      if (volume < 0) points.reverse()
      geometry = new THREE.LatheGeometry(points, sides(24))
      break
    }
    default: {
      const radius = Math.min(round, x * 0.49, y * 0.49, z * 0.49)
      // A sharp corner is so much further out than a round one. One that gets wider to the top leans, and is odd.
      const least = top === undefined || top === 1 ? Math.max(0.002, rough / (Math.sqrt(3) - 1)) : 0.002
      geometry =
        radius > least ? new RoundedBoxGeometry(x, y, z, radius > 0.03 ? 3 : 1, radius) : new THREE.BoxGeometry(x, y, z)
      geometry.translate(0, y / 2, 0)
      if (top !== undefined && top !== 1) {
        const position = geometry.getAttribute('position')
        for (let i = 0; i < position.count; i++) {
          const by = 1 + (top - 1) * (position.getY(i) / y)
          position.setXYZ(i, position.getX(i) * by, position.getY(i), position.getZ(i) * by)
        }
        if (radius <= 0.002) geometry.computeVertexNormals()
      }
      return geometry
    }
  }
  return geometry.scale(x, y, z)
}

/** Joins rings of points to a skin; `closed`: the last one to the first; `section`: their shape, if it has niches. */
function skin(rings: THREE.Vector3[][], closed: boolean, caps: boolean, section?: P2[]): THREE.BufferGeometry {
  const around = rings[0]!.length
  const positions = rings.flatMap((ring) => ring.flatMap((p) => [p.x, p.y, p.z]))
  const index: number[] = []
  const gaps = closed ? rings.length : rings.length - 1
  for (let r = 0; r < gaps; r++) {
    const [a, b] = [r * around, ((r + 1) % rings.length) * around]
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around
      index.push(a + i, a + j, b + j, a + i, b + j, b + i)
    }
  }
  if (caps && !closed) {
    // Points of their own, so that the edge stays an edge. The last one looks up, also as the floor inside a hollow body.
    for (const [ring, turn] of [
      [rings[0]!, 1],
      [rings.at(-1)!, 0],
    ] as const) {
      const first = positions.length / 3
      if (section) {
        for (const p of ring) positions.push(p.x, p.y, p.z)
        const faces = THREE.ShapeUtils.triangulateShape(
          section.map(([a, b]) => new THREE.Vector2(a, b)),
          [],
        )
        for (const [a, b, c] of faces) index.push(first + a!, first + (turn ? c! : b!), first + (turn ? b! : c!))
        continue
      }
      const middle = ring.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(around)
      for (const p of [...ring, middle]) positions.push(p.x, p.y, p.z)
      for (let i = 0; i < around; i++) {
        const pair = [first + i, first + ((i + 1) % around)]
        index.push(first + around, pair[turn]!, pair[1 - turn]!)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** The points of a path with its corners bent a little, as a steel tube is. */
function bent(points: THREE.Vector3[], reach: number): THREE.Vector3[] {
  return points.flatMap((p, i) => {
    const [before, after] = [points[i - 1], points[i + 1]]
    if (!before || !after) return [p]
    const [a, b] = [before.clone().sub(p), after.clone().sub(p)]
    const far = Math.min(reach, a.length() * 0.45, b.length() * 0.45)
    const [from, to] = [p.clone().add(a.setLength(far)), p.clone().add(b.setLength(far))]
    return new THREE.QuadraticBezierCurve3(from, p, to).getPoints(5)
  })
}

/** The cross-section of a strip, against the clock as the way comes towards one. */
function sectionOf(profile: P2[] | undefined): P2[] {
  if (!profile) return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] // prettier-ignore
  const corners = profile.map(([a, b]): P2 => [a - 0.5, b - 0.5])
  return area(corners) < 0 ? corners.toReversed() : corners
}

const TURN = new THREE.Quaternion()

function tube(part: Part, rough: number): THREE.BufferGeometry {
  const { closed = false, sharp = false, top = 1, bend, widths, profile } = part
  const flat = Array.isArray(part.thick) || profile !== undefined
  const { line, size, shares } = tubeOf(part)
  const [wide, high] = size
  const given = line.map(toThree)
  if (given.length < 2) given.push(given[0]!.clone().add(new THREE.Vector3(0, 0.001, 0)))
  const straight = given.length === 2 || sharp
  const points = straight && bend === undefined && !widths ? bent(given, 1.5 * Math.max(wide, high)) : given
  const count = points.length
  const tangents = points.map((_, i) => {
    const before = points[i - 1] ?? (closed ? points.at(-1)! : points[i]!)
    const after = points[i + 1] ?? (closed ? points[0]! : points[i]!)
    return after.clone().sub(before).normalize()
  })
  // Which side is up is told by the first piece as it is drawn: the next ones go on from that.
  const isSteep = Math.abs(tangents[0]!.y) > 0.95
  if (bend !== undefined && !closed && line.length > 1) {
    const [first, last] = endWays(part, line)
    tangents[0] = toThree(first)
    tangents[count - 1] = toThree(last)
  }
  /** Around a corner it is as wide as before and after: on the slant that is more. */
  const cornerAt = (i: number) => {
    const p = points[i]!
    const before = points[i - 1] ?? (closed ? points.at(-1)! : undefined)
    const after = points[i + 1] ?? (closed ? points[0]! : undefined)
    if (!before || !after) return undefined
    const [on, off] = [p.clone().sub(before).normalize(), after.clone().sub(p).normalize()]
    const way = off.clone().sub(on)
    const half = way.length() / 2
    if (half < 1e-3) return undefined
    return { way: way.normalize(), more: Math.min(2, 1 / Math.sqrt(Math.max(1e-6, 1 - half * half)) - 1) }
  }
  const section = sectionOf(profile)
  // Carried along the path, so that the skin doesn't twist; a strip stands upright as far as it can.
  const up = new THREE.Vector3(0, 1, 0)
  let side = isSteep ? new THREE.Vector3(1, 0, 0) : up.clone()
  let rings = points.map((p, i) => {
    const t = tangents[i]!
    if (flat && Math.abs(t.y) < 0.9) side = up.clone()
    const normal = side.clone().addScaledVector(t, -side.dot(t))
    // It points where the path goes now: it turns around the corner with that.
    if (normal.lengthSq() < 1e-8) normal.copy(side).applyQuaternion(TURN.setFromUnitVectors(tangents[i - 1] ?? up, t))
    normal.normalize()
    side = normal
    const across = normal.clone().cross(t)
    const by = widths ? (shares[i] ?? 1) : 1 + (top - 1) * (i / Math.max(1, count - 1))
    const ring = flat
      ? section.map(([a, b]) => [a * wide, b * high] as const)
      : Array.from({ length: 12 }, (_, k) => {
          const angle = (k / 12) * Math.PI * 2
          return [(Math.cos(angle) * wide) / 2, (Math.sin(angle) * high) / 2] as const
        })
    const corner = straight || bend !== undefined ? cornerAt(i) : undefined
    return ring.map(([a, b]) => {
      const off = across
        .clone()
        .multiplyScalar(a * by)
        .addScaledVector(normal, b * by)
      if (corner) off.addScaledVector(corner.way, off.dot(corner.way) * corner.more)
      return off.add(p)
    })
  })
  const drawn = points.map(fromThree)
  const feet = feetOf(part, drawn)
  if (feet.length) {
    const cut = standing(
      rings.map((ring) => ring.map(fromThree)),
      drawn,
      feet,
    )
    rings = cut.map((ring) => ring.map(toThree))
  }
  if (!flat && !closed) {
    // Rounded ends, that don't reach further than the path.
    for (const end of [0, 1]) {
      if (feet.some(({ isFirst }) => isFirst === !end)) continue
      const ring = end ? rings.at(-1)! : rings[0]!
      const [p, t] = [points[end ? count - 1 : 0]!, tangents[end ? count - 1 : 0]!]
      const radius = ring[0]!.distanceTo(p)
      if (radius * 0.28 < rough) continue
      const small = ring.map((q) => q.clone().sub(p).multiplyScalar(0.72).add(p))
      for (const q of ring) q.addScaledVector(t, (end ? -1 : 1) * radius * 0.24)
      if (end) rings.push(small)
      else rings.unshift(small)
    }
  }
  const geometry = skin(thinned(rings, rough, { isRound: !flat, closed }), closed, true, profile && section)
  if (!flat) return geometry
  // A strip has edges.
  const sharpened = geometry.toNonIndexed()
  geometry.dispose()
  sharpened.computeVertexNormals()
  return sharpened
}

/** Cloth: a front, a back and the edge between them. */
function sheet(part: Part): THREE.BufferGeometry {
  const { rows, thick } = sheetOf(part)
  const [lines, across] = [rows.length, rows[0]!.length]
  const sides = [0.5, -0.5].map((side) =>
    rows.map((row, n) =>
      row.map((p, i) => {
        const out = normalAt(rows, n, i)
        return toThree(p.map((v, k) => v + out[k]! * side * thick))
      }),
    ),
  )
  const corners: THREE.Vector3[] = []
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) =>
    corners.push(a, b, c, a, c, d)
  const smooth: THREE.BufferGeometry[] = sides.map((grid, back) => {
    const index: number[] = []
    for (let n = 0; n < lines - 1; n++)
      for (let i = 0; i < across - 1; i++) {
        const [a, b, c, d] = [n * across + i, (n + 1) * across + i, (n + 1) * across + i + 1, n * across + i + 1]
        index.push(...(back ? [a, b, c, a, c, d] : [a, c, b, a, d, c]))
      }
    const geometry = new THREE.BufferGeometry().setFromPoints(grid.flat())
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    const loose = geometry.toNonIndexed()
    geometry.dispose()
    return loose
  })
  const [front, back] = sides as [THREE.Vector3[][], THREE.Vector3[][]]
  const [last, end] = [lines - 1, across - 1]
  for (let i = 0; i < end; i++) {
    face(front[0]![i]!, back[0]![i]!, back[0]![i + 1]!, front[0]![i + 1]!)
    face(front[last]![i + 1]!, back[last]![i + 1]!, back[last]![i]!, front[last]![i]!)
  }
  for (let n = 0; n < last; n++) {
    face(front[n + 1]![0]!, back[n + 1]![0]!, back[n]![0]!, front[n]![0]!)
    face(front[n]![end]!, back[n]![end]!, back[n + 1]![end]!, front[n + 1]![end]!)
  }
  return joined([...smooth, facets(corners)])
}

/** Triangles with an edge between all of them. */
function facets(corners: THREE.Vector3[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setFromPoints(corners)
  geometry.computeVertexNormals()
  return geometry
}
/** As one, with nothing but places and directions. */
function joined(all: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal']) {
    const values = all.flatMap((one) => [...one.getAttribute(name).array])
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3))
  }
  for (const one of all) one.dispose()
  return geometry
}

function roof(part: Part): THREE.BufferGeometry {
  const [, , high] = partSize(part)
  const { thick } = part
  const { slopes, edge } = slopesOf(part)
  const deep = thick === undefined ? undefined : Math.min(high * 0.9, Array.isArray(thick) ? thick[0] : thick)
  const rise = high - (deep ?? 0)
  const top = ([x, y, h]: P3) => toThree([x, y, h * rise + (deep ?? 0)])
  const under = ([x, y, h]: P3) => toThree([x, y, deep === undefined ? 0 : h * rise])
  const corners: THREE.Vector3[] = []
  const face = (points: THREE.Vector3[]) => {
    for (let i = 2; i < points.length; i++) corners.push(points[0]!, points[i - 1]!, points[i]!)
  }
  for (const slope of slopes) face(slope.map(top))
  if (deep === undefined) face(edge.map(under).toReversed())
  else for (const slope of slopes) face(slope.map(under).toReversed())
  for (const [i, from] of edge.entries()) {
    const to = edge[(i + 1) % edge.length]!
    // At the eaves a solid one has no height.
    if (deep === undefined && !from[2] && !to[2]) continue
    face([under(from), under(to), top(to), top(from)])
  }
  return facets(corners)
}

/** The upper half of a ball; `hollow`: only a shell, open below. */
function dome([w, d, h]: P3, hollow = 0): THREE.BufferGeometry {
  const half = (wide: number, deep: number, up: number) =>
    new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(wide / 2, up, deep / 2)
  const flat = (geometry: THREE.BufferGeometry) => {
    const loose = geometry.toNonIndexed()
    geometry.dispose()
    return loose
  }
  const thick = Math.min(hollow, w * 0.45, d * 0.45, h * 0.9)
  const inner = thick ? ([w - 2 * thick, d - 2 * thick, h - thick] as const) : undefined
  const ring = (share: number, wide: number, deep: number) =>
    new THREE.Vector3((Math.cos(share) * wide) / 2, 0, (Math.sin(share) * deep) / 2)
  const corners: THREE.Vector3[] = []
  for (let i = 0; i < 28; i++) {
    const [a, b] = [i, i + 1].map((n) => (n / 28) * Math.PI * 2) as P2
    const [p, q] = [ring(a, w, d), ring(b, w, d)]
    if (inner) {
      const [r, s] = [ring(a, inner[0], inner[1]), ring(b, inner[0], inner[1])]
      corners.push(p, q, s, p, s, r)
    } else corners.push(p, q, new THREE.Vector3())
  }
  const shells = [flat(half(w, d, h))]
  if (inner) {
    // Seen from inside: the other way round.
    const back = flat(half(...inner))
    const normal = back.getAttribute('normal')
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
    const place = back.getAttribute('position')
    for (let i = 0; i < place.count; i += 3) {
      const [x, y, z] = [place.getX(i), place.getY(i), place.getZ(i)]
      place.setXYZ(i, place.getX(i + 1), place.getY(i + 1), place.getZ(i + 1))
      place.setXYZ(i + 1, x, y, z)
      const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)]
      normal.setXYZ(i, normal.getX(i + 1), normal.getY(i + 1), normal.getZ(i + 1))
      normal.setXYZ(i + 1, nx, ny, nz)
    }
    shells.push(back)
  }
  return joined([...shells, facets(corners)])
}

function board(part: Part, rough: number) {
  const { outline = [], holes = [], thick = 0.02, round, smooth = false, flat = false } = part
  const deep = Array.isArray(thick) ? thick[0] : thick
  const curve = (points: P2[]) => (smooth ? curved(points, true, 240) : points).map(([x, y]) => new THREE.Vector2(x, y))
  const shape = new THREE.Shape(curve(outline))
  shape.holes.push(...holes.map((hole) => new THREE.Path(curve(hole))))
  // A fine edge catches the light even when nobody asked for one.
  const wanted = round ?? Math.min(0.002, deep * 0.15)
  const edge = wanted <= rough ? 0 : boardEdge(contoursOf(part), wanted, deep)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: deep - 2 * edge,
    bevelEnabled: edge > 0,
    bevelThickness: edge,
    bevelSize: edge,
    bevelOffset: -edge,
    bevelSegments: edge > 0.004 ? 3 : 1,
    steps: 1,
  })
  return flat ? geometry.translate(0, 0, edge).rotateX(-Math.PI / 2) : geometry.translate(0, 0, edge - deep / 2)
}

function body(part: Part, rough: number): THREE.BufferGeometry {
  // Seen from above, plan and three.js go around the other way.
  const rings = bodyRings(part).map((ring) => ring.map(toThree))
  const { hollow = 0 } = part
  // Inside it begins with the last ring that is as high as the rim.
  const high = Math.max(...rings.map(([p]) => p!.y))
  const rim = hollow ? rings.findLastIndex(([p]) => p!.y > high - 1e-9) : rings.length
  // Walls thinner than that would go through each other.
  const few = hollow && hollow < rough ? rings : thinned(rings, rough, { isRound: true, rim })
  return skin(few, false, true)
}

/** The other way round: what was in front of the mirror is behind it. */
export function mirrored(geometry: THREE.BufferGeometry, mx: number, my: number): THREE.BufferGeometry {
  if (mx > 0 && my > 0) return geometry
  geometry.scale(mx, 1, my)
  if (mx * my > 0) return geometry
  const { index } = geometry
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, b)
    }
  } else {
    for (const attribute of Object.values(geometry.attributes) as THREE.BufferAttribute[]) {
      const { array, itemSize } = attribute
      for (let i = 0; i < attribute.count; i += 3) {
        for (let k = 0; k < itemSize; k++) {
          const [b, c] = [(i + 1) * itemSize + k, (i + 2) * itemSize + k]
          ;[array[b], array[c]] = [array[c]!, array[b]!]
        }
      }
    }
  }
  // A skin has its own already.
  if (index) geometry.computeVertexNormals()
  return geometry
}
