/** All the wood and foliage in two indexed meshes, even where every tree has a different shape. */
import * as THREE from 'three'
import { towards } from '../../scenery/dice.js'
import { SPRAYS } from '../leaves.js'

export const up = (y: number) => new THREE.Vector3(0, y, 0)
export type Point = THREE.Vector3
export function out(p: Point, angle: number, radius: number, rise = 0) {
  const [c, s] = towards(angle)
  return new THREE.Vector3(p.x + c * radius, p.y + rise, p.z + s * radius)
}

/** One shoot per height band and per sector, in unrelated orders. */
export function slots(count: number, roll: (i: number) => number) {
  const sectors = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(roll(i) * (i + 1))
    ;[sectors[i], sectors[j]] = [sectors[j]!, sectors[i]!]
  }
  return sectors.map((sector, i) => ({
    t: (i + roll(count + i)) / count,
    angle: ((sector + 0.25 + 0.5 * roll(2 * count + i)) * 360) / count,
  }))
}

export class Branches {
  readonly positions: number[] = []
  readonly colors: number[] = []
  readonly faces: number[] = []
  readonly normals: number[] = []
  readonly blades: [number, Point][] = []
  readonly corners: number[] = []
  readonly uv: number[] = []

  point(p: Point, color: THREE.Color, light = 1) {
    this.positions.push(p.x, p.y, p.z)
    this.colors.push(color.r * light, color.g * light, color.b * light)
    return this.positions.length / 3 - 1
  }

  strip(a: number, b: number, c: number, d: number) {
    this.faces.push(a, b, c, a, c, d)
  }

  /** Connect two successive rings, the last point back to the first. */
  join(start: number, sides: number) {
    for (let i = 0; i < sides; i++) {
      const a = start + i
      const b = start + ((i + 1) % sides)
      this.strip(a, b, b + sides, a + sides)
    }
  }

  /** A continuous skin across the bends, with a little fluting at the foot. */
  stem(rings: [Point, number][], color: THREE.Color, sides: number) {
    for (const [k, [p, r]] of rings.entries()) {
      const first = this.positions.length / 3
      for (let i = 0; i < sides; i++) {
        const flute = i % 2 ? 1 : k === 0 ? 0.81 : 0.95
        this.point(out(p, (-360 * i) / sides, r * flute), color, i % 2 ? 1 : 0.82)
      }
      if (k) this.join(first - sides, sides)
    }
  }

  limb(a: Point, b: Point, r: number, end: number, color: THREE.Color, sides = 4, vertical = false) {
    const axis = vertical ? up(1) : b.clone().sub(a).normalize()
    const across = (Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up(1)).cross(axis).normalize()
    const other = axis.clone().cross(across)
    const start = this.positions.length / 3
    for (const [p, size] of [
      [a, r],
      [b, end],
    ] as const) {
      for (let i = 0; i < sides; i++) {
        const [c, s] = towards((360 * i) / sides)
        this.point(
          p
            .clone()
            .addScaledVector(across, c * size)
            .addScaledVector(other, s * size),
          color,
          i % 2 ? 0.83 : 1,
        )
      }
    }
    this.join(start, sides)
  }

  /** A spray of the same leaves the leafy trees use, with the color and normal of its branch. */
  spray(p: Point, normal: Point, r: number, angle: number, color: THREE.Color, tone: number) {
    const first = this.positions.length / 3
    const [c, s] = towards(angle)
    const tile = (first / 4) % (SPRAYS * SPRAYS)
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      this.point(p, color, tone)
      this.normals.push(normal.x, normal.y, normal.z)
      this.corners.push((x * c - y * s) * r, (x * s + y * c) * r)
      this.uv.push(((tile % SPRAYS) + (x + 1) / 2) / SPRAYS, (Math.floor(tile / SPRAYS) + (y + 1) / 2) / SPRAYS)
    }
    this.strip(first, first + 1, first + 2, first + 3)
  }

  mesh(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    const add = (name: string, list: number[], size = 3) =>
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
    add('position', this.positions)
    add('color', this.colors)
    geometry.setIndex(this.faces)
    if (this.corners.length) {
      add('normal', this.normals)
      add('corner', this.corners, 2)
      add('uv', this.uv, 2)
      geometry.computeBoundingSphere()
      geometry.boundingSphere!.radius += 2
    } else {
      geometry.computeVertexNormals()
      if (this.blades.length) {
        const foliage = new Uint8Array(this.positions.length / 3)
        for (const [first, n] of this.blades) {
          foliage.fill(1, first, first + 5)
          for (let i = first; i < first + 5; i++) geometry.attributes.normal!.setXYZ(i, n.x, n.y, n.z)
        }
        geometry.setAttribute('foliage', new THREE.BufferAttribute(foliage, 1))
      }
    }
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
