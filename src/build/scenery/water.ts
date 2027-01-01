/** The surfaces of the sea, a river and a lake: one mesh each, level, seen through at the shore. */
import * as THREE from 'three'
import { pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { landAt, nearestOn, waterCutsOf } from '../../scenery/ground.js'
import type { Grown, Water } from '../../scenery/schema.js'
import type { Steps } from '../../steps.js'
import type { Materials } from '../types.js'

/** Beyond this depth whole blocks of the bed can share a color. */
const DEEP = 3.2

/** Schlick reflectance for air over water. Use the sky already sampled by the material, or the fill light without one. */
export const waterLight = `
  float grazing = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  float fresnel = mix(0.02037, 1.0, pow(grazing, 5.0));
  #ifdef USE_ENVMAP
    vec3 sky = radiance;
  #else
    vec3 sky = irradiance * RECIPROCAL_PI;
  #endif
  outgoingLight = reflectedLight.directSpecular + mix(totalDiffuse, 0.7 * sky, fresnel);
  diffuseColor.a = mix(diffuseColor.a, 1.0, fresnel);
  #include <opaque_fragment>`

/** So many cells of the ground a side are one where the water is deep all over. */
const BLOCK = 4
/** Before panes and after the ground with all that lies on it. */
const ORDER = -0.5

/** Which water a point is in, or -1. */
const waterAt = (waters: readonly Water[], p: P2): number =>
  waters.findIndex(({ outline }) => pointInPolygon(p, outline))

/**
 * Cut as the ground below, so that both meet where they do in the data. A surface goes on below the land to the next point of
 * the ground; what is between the sea and the river that flows into it belongs to one of them.
 */
export function* waterOf(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const waters = (grown.water?.waters ?? []).filter((w) => w.kind !== 'canal')
  const [first] = waters
  if (!first) return []
  const { level } = first
  const cuts = waterCutsOf(grown.ground)
  const row = cuts.length
  const deep: Float64Array = new Float64Array(row * row)
  for (const [j, y] of cuts.entries()) {
    for (const [i, x] of cuts.entries()) deep[j * row + i] = level - landAt(grown, [x, y])
    yield
  }
  const meshes = waters.map(() => ({ points: [] as number[], uvs: [] as number[], colors: [] as number[], index: [] as number[], known: new Map<number, number>() })) // prettier-ignore
  /** Further out than the ground goes there is only the sea. */
  const isOut = (at: number) => [at % row, Math.floor(at / row)].some((n) => n === 0 || n === row - 1)
  const add = (k: number, corners: readonly number[]) => {
    if (waters[k]!.kind !== 'sea' && corners.some(isOut)) return
    const { points, uvs, colors, index, known } = meshes[k]!
    for (const at of corners) {
      let n = known.get(at)
      if (n === undefined) {
        known.set(at, (n = known.size))
        const [x, y] = [cuts[at % row]!, cuts[Math.floor(at / row)]!]
        const depth = Math.min(DEEP, Math.max(0, deep[at]!))
        if (waters[k]!.frozen) {
          const bright = 1.15 - (0.55 * depth) / DEEP
          colors.push(bright, bright, bright, 1)
        } else {
          // Beer–Lambert attenuation per metre. Red is absorbed first, and the bed fades faster than the water tint.
          const light = (rate: number) => 1.15 * Math.exp(-rate * depth)
          colors.push(light(0.5), light(0.26), light(0.18), 1 - 0.78 * Math.exp(-1.65 * depth))
        }
        points.push(x, level, -y)
        uvs.push(x, y)
      }
      index.push(n)
    }
  }
  /** Of a piece between these cuts: the water in it, or nothing on land. */
  const whose = (corners: readonly number[]) => {
    const own = corners.reduce((sum, at) => [sum[0]! + cuts[at % row]! / corners.length, sum[1]! + cuts[Math.floor(at / row)]! / corners.length], [0, 0]) as P2 // prettier-ignore
    const inside = waterAt(waters, own)
    if (inside >= 0) return inside
    // At a shore: the water of its deepest corner, or the one that is near.
    const wet = corners.reduce((a, b) => (deep[b]! > deep[a]! ? b : a))
    const near = waterAt(waters, [cuts[wet % row]!, cuts[Math.floor(wet / row)]!])
    if (near >= 0) return near
    const far = waters.map(({ outline }) => nearestOn([...outline, outline[0]!], own).far)
    return far.indexOf(Math.min(...far))
  }
  for (let j = 0; j + 1 < row; j += BLOCK) {
    for (let i = 0; i + 1 < row; i += BLOCK) {
      const [right, top] = [Math.min(row - 1, i + BLOCK), Math.min(row - 1, j + BLOCK)]
      let least = Infinity
      let most = -Infinity
      for (let b = j; b <= top; b++)
        for (let a = i; a <= right; a++) {
          least = Math.min(least, deep[b * row + a]!)
          most = Math.max(most, deep[b * row + a]!)
        }
      if (most <= 0) continue
      const at = (a: number, b: number) => b * row + a
      if (least >= DEEP) {
        const corners = [at(i, j), at(right, j), at(right, top), at(i, top)]
        const [sw, se, ne, nw] = corners as [number, number, number, number]
        add(whose(corners), [sw, se, nw, se, ne, nw])
        continue
      }
      for (let b = j; b < top; b++)
        for (let a = i; a < right; a++)
          // Cut from the north-west to the south-east, as the ground is.
          for (const three of [
            [at(a, b), at(a + 1, b), at(a, b + 1)],
            [at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)],
          ])
            if (three.some((one) => deep[one]! > 0)) add(whose(three), three)
    }
    yield
  }
  return waters.map(({ id, surface, frozen }, k) => {
    const { points, uvs, colors, index } = meshes[k]!
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        points.map((_, n) => (n % 3 === 1 ? 1 : 0)),
        3,
      ),
    )
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
    geometry.setIndex(index)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, lib.fading?.(surface) ?? lib.get(surface))
    mesh.name = id
    mesh.userData = { id, kind: 'water' }
    // A shadow falls through clear water onto the bed, and would lie there twice.
    mesh.receiveShadow = frozen === true
    mesh.renderOrder = ORDER
    return mesh
  })
}
