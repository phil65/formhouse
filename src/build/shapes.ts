/** The shapes a designed piece is made of, as geometry around the origin of its part. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { partSize } from '../house/catalog.js'
import { curved, distinct } from '../house/curve.js'
import type { P2, Part } from '../house/schema.js'
import { softBox } from './objects/kit.js'

/** Plan axes x, y, z are three's x, -z, y. */
const toThree = ([x, y, z]: number[]) => new THREE.Vector3(x, z, -y!)

/** The last ones made: the panes, posts and pots of a house are mostly the same few. */
const made = new Map<string, THREE.BufferGeometry>()
const MOST_MADE = 200

/** One part, not yet moved or turned. Lettering and catalog pieces are no geometry; see objects.ts. */
export function partGeometry(part: Part): THREE.BufferGeometry {
  const { shape, round = 0, top, profile } = part
  if (shape === 'tube' || shape === 'outline' || shape === 'body') return newGeometry(part)
  const key = JSON.stringify([shape, partSize(part), round, top, profile])
  let known = made.get(key)
  if (!known) {
    if (made.size === MOST_MADE) made.delete(made.keys().next().value!)
    made.set(key, (known = newGeometry(part)))
  }
  return new THREE.BufferGeometry().copy(known)
}

function newGeometry(part: Part): THREE.BufferGeometry {
  const { shape: kind, round = 0, top, profile } = part
  const [w, d, h] = partSize(part)
  const [x, y, z] = [w, h, d]
  let geometry: THREE.BufferGeometry
  switch (kind) {
    case 'tube':
      return tube(part)
    case 'outline':
      return board(part)
    case 'body':
      return body(part)
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.5 * (top ?? 1), 0.5, 1, 28).translate(0, 0.5, 0)
      break
    case 'cone':
      geometry = new THREE.ConeGeometry(0.5, 1, 28).translate(0, 0.5, 0)
      break
    case 'sphere':
      geometry = new THREE.SphereGeometry(0.5, 24, 16).translate(0, 0.5, 0)
      break
    case 'cushion':
      return softBox([x, y, z], 4.5, 5).translate(0, y / 2, 0)
    case 'turned': {
      const points = (profile ?? []).map(([width, height]) => new THREE.Vector2(width / 2, height))
      // Closed at both ends, so nobody looks into it.
      if (points[0]?.x) points.unshift(new THREE.Vector2(0, points[0].y))
      if (points.at(-1)?.x) points.push(new THREE.Vector2(0, points.at(-1)!.y))
      geometry = new THREE.LatheGeometry(points, 24)
      break
    }
    default: {
      const radius = Math.min(round, x * 0.49, y * 0.49, z * 0.49)
      geometry =
        radius > 0.002 ? new RoundedBoxGeometry(x, y, z, radius > 0.03 ? 3 : 1, radius) : new THREE.BoxGeometry(x, y, z)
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

/** Joins rings of points to a skin; `closed`: the last one to the first. */
function skin(rings: THREE.Vector3[][], closed: boolean, caps: boolean, inwards = false): THREE.BufferGeometry {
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
    // Points of their own, so that the edge stays an edge.
    for (const [ring, turn] of [
      [rings[0]!, 1],
      [rings.at(-1)!, inwards ? 1 : 0],
    ] as const) {
      const first = positions.length / 3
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

function tube({ path = [], thick = 0.02, closed = false, sharp = false, top = 1 }: Part): THREE.BufferGeometry {
  const flat = Array.isArray(thick)
  const [wide, high] = flat ? thick : [thick, thick]
  const single = distinct(path)
  const given = single.map(toThree)
  if (given.length < 2) given.push(given[0]!.clone().add(new THREE.Vector3(0, 0.001, 0)))
  const straight = given.length === 2 || sharp
  const points = straight ? bent(given, 1.5 * Math.max(wide, high)) : curved(single, closed, 160).map(toThree)
  const count = points.length
  const tangents = points.map((_, i) => {
    const before = points[i - 1] ?? (closed ? points.at(-1)! : points[i]!)
    const after = points[i + 1] ?? (closed ? points[0]! : points[i]!)
    return after.clone().sub(before).normalize()
  })
  // Carried along the path, so that the skin doesn't twist; a strip stands upright as far as it can.
  const up = new THREE.Vector3(0, 1, 0)
  let side = Math.abs(tangents[0]!.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up.clone()
  const rings = points.map((p, i) => {
    const t = tangents[i]!
    if (flat && Math.abs(t.y) < 0.9) side = up.clone()
    const normal = side.clone().addScaledVector(t, -side.dot(t)).normalize()
    side = normal
    const across = normal.clone().cross(t)
    const by = 1 + (top - 1) * (i / Math.max(1, count - 1))
    const ring = flat
      ? [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => [(a! * wide) / 2, (b! * high) / 2] as const)
      : Array.from({ length: 12 }, (_, k) => {
          const angle = (k / 12) * Math.PI * 2
          return [(Math.cos(angle) * wide) / 2, (Math.sin(angle) * high) / 2] as const
        })
    return ring.map(([a, b]) =>
      p
        .clone()
        .addScaledVector(across, a * by)
        .addScaledVector(normal, b * by),
    )
  })
  if (!flat && !closed) {
    // Rounded ends, that don't reach further than the path.
    for (const end of [0, 1]) {
      const ring = end ? rings.at(-1)! : rings[0]!
      const [p, t] = [points[end ? count - 1 : 0]!, tangents[end ? count - 1 : 0]!]
      const radius = ring[0]!.distanceTo(p)
      const small = ring.map((q) => q.clone().sub(p).multiplyScalar(0.72).add(p))
      for (const q of ring) q.addScaledVector(t, (end ? -1 : 1) * radius * 0.24)
      if (end) rings.push(small)
      else rings.unshift(small)
    }
  }
  const geometry = skin(rings, closed, true)
  if (!flat) return geometry
  // A strip has edges.
  const sharpened = geometry.toNonIndexed()
  geometry.dispose()
  sharpened.computeVertexNormals()
  return sharpened
}

function board({ outline = [], holes = [], thick = 0.02, round, smooth = false, flat = false }: Part) {
  const deep = Array.isArray(thick) ? thick[0] : thick
  const curve = (points: P2[]) => (smooth ? curved(points, true, 240) : points).map(([x, y]) => new THREE.Vector2(x, y))
  const shape = new THREE.Shape(curve(outline))
  shape.holes.push(...holes.map((hole) => new THREE.Path(curve(hole))))
  // A fine edge catches the light even when nobody asked for one.
  const edge = Math.min(round ?? Math.min(0.002, deep * 0.15), deep * 0.45)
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

function body({ sections = [], square = 0, sharp = false, hollow = 0 }: Part): THREE.BufferGeometry {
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
  all.push(rows.at(-1)!)
  if (hollow) {
    // Down again inside, to a floor as thick as the walls.
    const floor = all[0]![0]! + hollow
    const inner = all
      .filter(([z]) => z! >= floor)
      .map(([z, w, d, x, y]) => [z!, Math.max(0.001, w! - 2 * hollow), Math.max(0.001, d! - 2 * hollow), x!, y!])
    if (inner.length) all.push(...inner.toReversed(), [floor, ...inner[0]!.slice(1)])
  }
  const n = 2 + square * 8
  const around = 28
  const rings = all.map(([z, w, d, x, y]) =>
    Array.from({ length: around }, (_, k) => {
      const angle = -(k / around) * Math.PI * 2 + Math.PI / 4
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      const f = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n)
      const [half, deep] = [Math.max(0.0005, w! / 2), Math.max(0.0005, d! / 2)]
      return new THREE.Vector3(x! + c * f * half, z, -y! + s * f * deep)
    }),
  )
  return skin(rings, false, true, hollow > 0)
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
  geometry.computeVertexNormals()
  return geometry
}
