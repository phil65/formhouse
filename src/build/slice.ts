/** Takes away what of something built is above a height, and closes what was cut through. */
import * as THREE from 'three'

/** Ends of cuts nearer than this are the same point, in metres. */
const SAME = 1e-4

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
      const between = (to: number) => add(a, to, above[a]! / (above[a]! - above[to]!))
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

  /** The faces that close the cuts of one material: each closed line of cuts gets one. */
  function lids(cuts: [number, number][], normal: THREE.Vector3): number[] {
    const at = out.get('position')!
    const point = (i: number) => new THREE.Vector3(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    const key = (i: number) => [0, 1, 2].map((k) => Math.round(at[i * 3 + k]! / SAME)).join()
    const from = new Map<string, [number, number][]>()
    for (const cut of cuts) {
      const begin = key(cut[0])
      if (begin === key(cut[1])) continue
      from.set(begin, [...(from.get(begin) ?? []), cut])
    }
    // Two directions along the cut.
    const right = new THREE.Vector3(Math.abs(normal.x) > 0.9 ? 0 : 1, 0, Math.abs(normal.x) > 0.9 ? 1 : 0)
    right.addScaledVector(normal, -right.dot(normal)).normalize()
    const ahead = normal.clone().cross(right)
    const made: number[] = []
    for (const cut of cuts) {
      const begin = key(cut[0])
      const line: number[] = []
      let next = from.get(begin)?.includes(cut) ? cut : undefined
      while (next) {
        const here: [number, number][] = from.get(key(next[0]))!
        here.splice(here.indexOf(next), 1)
        line.push(next[0])
        const end = key(next[1])
        if (end === begin) break
        next = from.get(end)?.[0]
      }
      if (!next || line.length < 3) continue
      const flat = line.map((i) => new THREE.Vector2(point(i).dot(right), point(i).dot(ahead)))
      const lid = line.map((i, k) => copied(i, normal, flat[k]!))
      const isTurned = THREE.ShapeUtils.area(flat) < 0
      for (const face of THREE.ShapeUtils.triangulateShape(isTurned ? flat.toReversed() : flat, [])) {
        const [a, b, c] = face.map((k) => lid[isTurned ? lid.length - 1 - k : k]!) as [number, number, number]
        const [p, q, r] = [point(a), point(b), point(c)]
        const faced = q.sub(p).cross(r.sub(p)).dot(normal)
        made.push(...(faced < 0 ? [a, c, b] : [a, b, c]))
      }
    }
    return made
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

interface Cut {
  whole: THREE.BufferGeometry
  sliced: THREE.BufferGeometry
  key: string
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
      return
    }
    const matrix = back.clone().multiply(node.matrixWorld)
    // A door in it may have been opened since.
    const key = [height, ...matrix.elements].map((v) => v!.toFixed(4)).join()
    if (known?.key === key) {
      node.geometry = known.sliced
      return
    }
    const whole = wholeOf(node)
    forget(node)
    const own = sliced(whole, matrix, height!)
    node.userData.cut = { whole, sliced: own, key } satisfies Cut
    node.geometry = own
  })
}

/** The shape of a mesh without a cut. */
export const wholeOf = (mesh: THREE.Mesh): THREE.BufferGeometry =>
  (mesh.userData.cut as Cut | undefined)?.whole ?? mesh.geometry

/** Gives back the memory of a cut; the shape itself is whole again. */
export function forget(mesh: THREE.Mesh): void {
  const known = mesh.userData.cut as Cut | undefined
  if (!known) return
  if (known.sliced !== known.whole) known.sliced.dispose()
  mesh.geometry = known.whole
  delete mesh.userData.cut
}

/** All of it again for a moment: what is given back cuts it as before. */
export function madeWhole(group: THREE.Object3D): (() => void)[] {
  const back: (() => void)[] = []
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.geometry === wholeOf(node)) return
    const { geometry } = node
    node.geometry = wholeOf(node)
    back.push(() => (node.geometry = geometry))
  })
  return back
}
