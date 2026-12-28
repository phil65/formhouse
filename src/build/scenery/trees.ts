/** Plain trees for looking at from some way off: one shape of a kind, set up many times. */
import * as THREE from 'three'
import { blankHouse } from '../../house/blank.js'
import type { HouseObject } from '../../house/schema.js'
import { heightAt } from '../../scenery/ground.js'
import type { Grown, Tree } from '../../scenery/schema.js'
import { PAINT } from '../materials.js'
import { buildObject } from '../objects.js'
import type { Materials } from '../types.js'

type Piece = [geometry: THREE.BufferGeometry, color: string]
const BARK = '#6b5641'

/** Balls of leaves with a rough skin. */
function crown(): Piece[] {
  const balls = [
    [0, 4.1, 0, 1.75],
    [1, 3.5, 0.5, 1.25],
    [-0.95, 3.4, -0.45, 1.25],
    [0.1, 5.1, -0.3, 1.15],
    [-0.2, 3.3, 1, 1.1],
  ] as const
  return balls.map(([x, y, z, r], i) => {
    const ball = new THREE.IcosahedronGeometry(r, 1)
    const p = ball.attributes.position!
    for (let k = 0; k < p.count; k++) {
      const by = 1 + 0.1 * Math.sin(p.getX(k) * 9 + p.getY(k) * 7 + p.getZ(k) * 8)
      p.setXYZ(k, p.getX(k) * by, p.getY(k) * by, p.getZ(k) * by)
    }
    return [ball.translate(x, y, z), i % 2 ? '#668f48' : '#5c8642']
  })
}

function tiers(): Piece[] {
  return [
    [1.75, 2.9, 2.3],
    [1.4, 2.6, 3.8],
    [0.95, 2.4, 5.4],
  ].map(([r, high, middle]) => [new THREE.ConeGeometry(r, high, 9, 1).translate(0, middle!, 0), '#40633f'])
}

const trunk = (high: number): Piece => [
  new THREE.CylinderGeometry(0.12, 0.22, high + 0.5, 6, 1, true).translate(0, high / 2 - 0.25, 0),
  BARK,
]

/** Those people stand under are the catalog's, with leaves: what makes one, and where it stands. Two with the same key are alike. */
export function lindensOf(
  grown: Grown,
  lib: Materials,
): { key: string; build: () => THREE.Group; at: THREE.Matrix4 }[] {
  return grown.trees
    .filter(({ kind }) => kind === 'linden')
    .map(({ at, size, rotation }) => {
      const tree: HouseObject = {
        id: 'linden',
        type: 'tree',
        position: at,
        rotation,
        size: [4.6 * size, 4.6 * size, 6 * size],
      }
      return {
        key: JSON.stringify(tree),
        build: () => buildObject(tree, lib, blankHouse('Square', { floor: 'Ground floor', room: 'Room' }).scene),
        at: new THREE.Matrix4()
          .makeRotationY(THREE.MathUtils.degToRad(rotation))
          .setPosition(at[0], heightAt(grown, at), -at[1]),
      }
    })
}

const SHAPES: Record<Exclude<Tree['kind'], 'linden'>, () => Piece[]> = {
  round: () => [trunk(2.9), ...crown()],
  fir: () => [trunk(1.4), ...tiers()],
}

function whole(pieces: Piece[]): THREE.BufferGeometry {
  const [position, normal, colors]: number[][] = [[], [], []]
  for (const [indexed, color] of pieces) {
    const geometry = indexed.index ? indexed.toNonIndexed() : indexed
    position!.push(...geometry.attributes.position!.array)
    normal!.push(...geometry.attributes.normal!.array)
    const { r, g, b } = new THREE.Color(color)
    for (let i = 0; i < geometry.attributes.position!.count; i++) colors!.push(r, g, b)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal!, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors!, 3))
  return geometry
}

export function buildTrees(grown: Grown, lib: Materials): THREE.InstancedMesh[] {
  return (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).flatMap((kind) => {
    const trees = grown.trees.filter((tree) => tree.kind === kind)
    if (!trees.length) return []
    const mesh = new THREE.InstancedMesh(whole(SHAPES[kind]()), lib.get(PAINT), trees.length)
    for (const [i, { at, size, rotation }] of trees.entries()) {
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rotation * Math.PI) / 180)
      const foot = new THREE.Vector3(at[0], heightAt(grown, at), -at[1])
      mesh.setMatrixAt(i, new THREE.Matrix4().compose(foot, turn, new THREE.Vector3(size, size, size)))
      // No two quite alike in color.
      const shade = 0.88 + 0.24 * ((rotation * 7.3) % 1)
      mesh.setColorAt(i, new THREE.Color(shade, shade, shade * 0.95))
    }
    mesh.castShadow = mesh.receiveShadow = true
    return [mesh]
  })
}
