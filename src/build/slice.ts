/** Takes away what of something built is above a height, and closes what was cut through. */
import * as THREE from 'three'
import { pointInPolygon } from '../house/plan.js'

/** Ends of cuts nearer than this are the same point, in metres. */
const SAME = 1e-4
/** Round numbers, of which furniture is made, should not lie where two of them begin. */
const ASIDE = 0.137 * SAME

/**
 * What of a shape is below a height; itself when all of it is. `matrix`: from the shape to where `height` counts. A cut
 * through something solid gets a face, a cut through a sheet has none.
 */
export function sliced(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, height: number): THREE.BufferGeometry {
  const position = geometry.getAttribute('position')
  const m = matrix.elements
  const up = new THREE.Vector3(m[1], m[5], m[9])
  const above = new Float32Array(position.count)
  let most = -Infinity
  for (let i = 0; i < above.length; i++) {
    above[i] = position.getX(i) * up.x + position.getY(i) * up.y + position.getZ(i) * up.z + m[13]! - height
    if (above[i]! > most) most = above[i]!
  }
  if (most <= SAME) return geometry

  const names = Object.keys(geometry.attributes)
  const out = new Map(names.map((name) => [name, [] as number[]]))
  const sizes = new Map(names.map((name) => [name, geometry.getAttribute(name).itemSize]))
  let count = 0
  /** A point between two corners of the old shape, `t` of the way; its number in the new one. */
  const add = (a: number, b = a, t = 0): number => {
    for (const [name, values] of out) {
      const from = geometry.getAttribute(name)
      for (let k = 0; k < sizes.get(name)!; k++) {
        const value = from.getComponent(a, k)
        values.push(t ? value + (from.getComponent(b, k) - value) * t : value)
      }
    }
    return count++
  }

  const { index, groups } = geometry
  const total = index?.count ?? position.count
  const result = new THREE.BufferGeometry()
  const ranges = groups.length ? groups : [{ start: 0, count: total, materialIndex: undefined }]
  const faces: number[] = []
  // The sides of a box may have materials of their own: its face on top takes the first.
  const cuts: [number, number][] = []
  let lid: number | undefined
  for (const { start, count: length, materialIndex } of ranges) {
    const first = faces.length
    for (let i = start; i < Math.min(total, start + length); i += 3) {
      const corners = [0, 1, 2].map((k) => index?.getX(i + k) ?? i + k)
      const low = corners.map((corner) => above[corner]! <= 0)
      const kept = low.filter(Boolean).length
      if (!kept) continue
      if (kept === 3) {
        faces.push(...corners.map((corner) => add(corner)))
        continue
      }
      // Turned so that the corner that is alone on its side comes first.
      const alone = low.indexOf(kept === 1)
      const [a, b, c] = [0, 1, 2].map((k) => corners[(alone + k) % 3]!) as [number, number, number]
      // Always from below: so both faces along an edge get the very same point.
      const between = (to: number) => {
        const [from, up] = kept === 1 ? [a, to] : [to, a]
        return add(from, up, above[from]! / (above[from]! - above[up]!))
      }
      const [ab, ac] = [between(b), between(c)]
      if (kept === 1) {
        faces.push(add(a), ab, ac)
        cuts.push([ab, ac])
      } else {
        const [second, third] = [add(b), add(c)]
        faces.push(ab, second, third, ab, third, ac)
        cuts.push([ac, ab])
      }
    }
    if (cuts.length) lid ??= materialIndex
    if (groups.length) result.addGroup(first, faces.length - first, materialIndex)
  }
  const first = faces.length
  faces.push(...lids(cuts, up.clone().normalize()))
  if (groups.length) result.addGroup(first, faces.length - first, lid)
  for (const [name, values] of out)
    result.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(values), sizes.get(name)!))
  result.setIndex(faces)
  return result

  /** The faces that close the cuts: each closed line of cuts gets one, with holes where another one is in it. */
  function lids(cuts: [number, number][], normal: THREE.Vector3): number[] {
    const at = out.get('position')!
    const point = (i: number) => new THREE.Vector3(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    const key = (i: number) => [0, 1, 2].map((k) => Math.round((at[i * 3 + k]! + ASIDE) / SAME)).join()
    // Two directions along the cut.
    const right = new THREE.Vector3(Math.abs(normal.x) > 0.9 ? 0 : 1, 0, Math.abs(normal.x) > 0.9 ? 1 : 0)
    right.addScaledVector(normal, -right.dot(normal)).normalize()
    const ahead = normal.clone().cross(right)
    const lines = closedLines(cuts, key).map((line) => {
      const flat = line.map((i) => new THREE.Vector2(point(i).dot(right), point(i).dot(ahead)))
      return { line, flat, area: THREE.ShapeUtils.area(flat) }
    })
    // Large ones first: a hole goes the other way round than what it is in.
    lines.sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
    const solid: { outer: (typeof lines)[number]; holes: typeof lines }[] = []
    for (const one of lines) {
      const around = solid.findLast(
        ({ outer }) =>
          outer.area * one.area < 0 &&
          pointInPolygon(
            one.flat[0]!.toArray(),
            outer.flat.map((p) => p.toArray()),
          ),
      )
      if (around) around.holes.push(one)
      else solid.push({ outer: one, holes: [] })
    }
    return solid.flatMap(({ outer, holes }) => {
      // Counterclockwise around, clockwise in the holes: turned here, or the numbers of the corners would not fit.
      const turned = ({ line, flat, area }: typeof outer, sign: number) =>
        area * sign < 0 ? { line: line.toReversed(), flat: flat.toReversed() } : { line, flat }
      const rings = [turned(outer, 1), ...holes.map((hole) => turned(hole, -1))]
      const lid = rings.flatMap(({ line, flat }) => line.map((i, k) => copied(i, normal, flat[k]!)))
      const [first, ...others] = rings.map(({ flat }) => flat)
      return THREE.ShapeUtils.triangulateShape(first!, others).flatMap((face) => {
        const [a, b, c] = face.map((k) => lid[k]!) as [number, number, number]
        const [p, q, r] = [point(a), point(b), point(c)]
        return q.sub(p).cross(r.sub(p)).dot(normal) < 0 ? [a, c, b] : [a, b, c]
      })
    })
  }

  /** A corner once more, for the face on top. */
  function copied(i: number, normal: THREE.Vector3, { x, y }: THREE.Vector2): number {
    for (const [name, values] of out) {
      const size = sizes.get(name)!
      if (name === 'normal') values.push(normal.x, normal.y, normal.z)
      else if (name === 'uv') values.push(x, y)
      else for (let k = 0; k < size; k++) values.push(values[i * size + k]!)
    }
    return count++
  }
}

/** The closed lines among cuts that go from one point to another; a loose end, the cut of a sheet, belongs to none. */
function closedLines(cuts: [number, number][], key: (point: number) => string): number[][] {
  const from = new Map<string, [number, number][]>()
  for (const cut of cuts) {
    const begin = key(cut[0])
    if (begin !== key(cut[1])) from.set(begin, [...(from.get(begin) ?? []), cut])
  }
  const found: number[][] = []
  for (const begin of from.keys()) {
    const way: { at: string; point: number }[] = [{ at: begin, point: -1 }]
    while (way.length) {
      const { at } = way.at(-1)!
      const next = from.get(at)?.pop()
      if (!next) {
        way.pop()
        continue
      }
      const end = key(next[1])
      way.at(-1)!.point = next[0]
      const met = way.findIndex((one) => one.at === end)
      if (met < 0) {
        way.push({ at: end, point: -1 })
        continue
      }
      // Been there: what came since then is closed. The way goes on from that point.
      const line = way.splice(met + 1).map(({ point }) => point)
      if (line.length > 1) found.push([way[met]!.point, ...line])
    }
  }
  return found
}

interface Cut {
  whole: THREE.BufferGeometry
  sliced: THREE.BufferGeometry
  key: string
  /** Of many copies of one shape, how many there are and how many of them are below the cut. */
  copies?: { all: number; low: number }
}

/**
 * Copies of a small shape (bulbs, baubles) are not cut through: each is there when its middle is below the height, or not at all.
 * Puts those that are before the others, and says how many they are.
 */
function lowFirst(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4, height: number): number {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  const middle = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3())
  const [own, at] = [new THREE.Matrix4(), new THREE.Vector3()]
  const lists = [mesh.instanceMatrix, mesh.instanceColor].flatMap((list) => list ?? [])
  let low = 0
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, own)
    if (at.copy(middle).applyMatrix4(own).applyMatrix4(matrix).y > height) continue
    if (i !== low)
      for (const list of lists)
        for (let k = 0; k < list.itemSize; k++) {
          const other = list.getComponent(low, k)
          list.setComponent(low, k, list.getComponent(i, k))
          list.setComponent(i, k, other)
        }
    low++
  }
  for (const list of lists) list.needsUpdate = true
  return low
}

function showCopies(mesh: THREE.Mesh, count: number | undefined): void {
  if (!(mesh instanceof THREE.InstancedMesh) || count === undefined || mesh.count === count) return
  mesh.count = count
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
}

/** Shows what of something built is below a height above its own foot, or, without one, all of it again. */
export function cutOpen(group: THREE.Object3D, height?: number): void {
  if (height !== undefined) group.updateWorldMatrix(false, true)
  const back = height === undefined ? undefined : group.matrixWorld.clone().invert()
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const known = node.userData.cut as Cut | undefined
    if (!back) {
      if (known) node.geometry = known.whole
      showCopies(node, known?.copies?.all)
      return
    }
    const matrix = back.clone().multiply(node.matrixWorld)
    // A door in it may have been opened since.
    const key = [height, ...matrix.elements].map((v) => v!.toFixed(4)).join()
    if (known?.key === key) {
      node.geometry = known.sliced
      showCopies(node, known.copies?.low)
      return
    }
    const whole = wholeOf(node)
    forget(node)
    if (node instanceof THREE.InstancedMesh) {
      const copies = { all: node.count, low: lowFirst(node, matrix, height!) }
      node.userData.cut = { whole, sliced: whole, key, copies } satisfies Cut
      showCopies(node, copies.low)
      return
    }
    const own = sliced(whole, matrix, height!)
    node.userData.cut = { whole, sliced: own, key } satisfies Cut
    node.geometry = own
  })
}

/** The shape of a mesh without a cut. */
export const wholeOf = (mesh: THREE.Mesh): THREE.BufferGeometry =>
  (mesh.userData.cut as Cut | undefined)?.whole ?? mesh.geometry

/** How many copies of its shape a mesh has without a cut. */
export const copiesOf = (mesh: THREE.InstancedMesh): number =>
  (mesh.userData.cut as Cut | undefined)?.copies?.all ?? mesh.count

/** Gives back the memory of a cut; the shape itself is whole again. */
export function forget(mesh: THREE.Mesh): void {
  const known = mesh.userData.cut as Cut | undefined
  if (!known) return
  if (known.sliced !== known.whole) known.sliced.dispose()
  mesh.geometry = known.whole
  showCopies(mesh, known.copies?.all)
  delete mesh.userData.cut
}

/** All of it again for a moment: what is given back cuts it as before. */
export function madeWhole(group: THREE.Object3D): (() => void)[] {
  const back: (() => void)[] = []
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    if (node instanceof THREE.InstancedMesh) {
      const { count } = node
      showCopies(node, copiesOf(node))
      back.push(() => showCopies(node, count))
      return
    }
    if (node.geometry === wholeOf(node)) return
    const { geometry } = node
    node.geometry = wholeOf(node)
    back.push(() => (node.geometry = geometry))
  })
  return back
}
