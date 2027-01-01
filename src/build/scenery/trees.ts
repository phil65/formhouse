/** Plain trees for looking at from some way off: one shape of a kind, set up many times. */
import * as THREE from 'three'
import { blankHouse } from '../../house/blank.js'
import type { HouseObject } from '../../house/schema.js'
import { heightAt } from '../../scenery/ground.js'
import type { Grown, Tree } from '../../scenery/schema.js'
import { PAINT, TREE_BARK } from '../materials.js'
import { buildObject } from '../objects.js'
import type { Materials } from '../types.js'
import { atOnce, type Steps } from '../../steps.js'
import { Branches } from './branches.js'
import { forest, nearest } from './growth.js'
import { isLeafy, leafyShapes } from './leafy.js'
import { isWinter } from './winter.js'

type Piece = [geometry: THREE.BufferGeometry, color: string, foliage?: boolean]
const BARK = '#6b5641'
const PINE_BARK = '#8a6248'
const SNOW = '#f7fafd'

/** Balls of leaves with a rough skin. */
function crown([dark, light]: readonly [string, string] = ['#5c8642', '#668f48']): Piece[] {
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
    return [ball.translate(x, y, z), i % 2 ? light : dark]
  })
}

function tiers(): Piece[] {
  return [
    [1.75, 2.9, 2.3],
    [1.4, 2.6, 3.8],
    [0.95, 2.4, 5.4],
  ].map(([r, high, middle]) => [new THREE.ConeGeometry(r, high, 9, 1).translate(0, middle!, 0), '#40633f'])
}

/** Snow on the tiers of a fir: their upper parts once more, a little larger. */
function caps(): Piece[] {
  return [
    [1.36, 2, 2.95],
    [1.06, 1.75, 4.43],
    [0.78, 1.8, 5.88],
  ].map(([r, high, middle]) => [new THREE.ConeGeometry(r, high, 9, 1).translate(0, middle!, 0), SNOW])
}

/** A thin piece of a tree from one point to another. */
function limb(from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, thick: number, thin: number, color = BARK): Piece {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const way = b.clone().sub(a)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
  const middle = a.add(b).multiplyScalar(0.5)
  const shape = new THREE.CylinderGeometry(thin, thick, way.length(), 5, 1, true)
  return [shape.applyQuaternion(turn).translate(middle.x, middle.y, middle.z), color]
}

/** A pine of the coast: a bare trunk that leans, and flat crowns like umbrellas. */
function pine(): Piece[] {
  const umbrellas = [
    [0.35, 5.9, 0.1, 2.1, 0.95],
    [-1.05, 5.3, 0.6, 1.4, 0.65],
    [1.3, 5.2, -0.8, 1.35, 0.6],
  ] as const
  return [
    limb([0, -0.3, 0], [0.12, 2.6, 0], 0.24, 0.18, PINE_BARK),
    limb([0.12, 2.5, 0], [0.35, 5.8, 0.1], 0.18, 0.09, PINE_BARK),
    limb([0.2, 3.7, 0], [-0.9, 5.2, 0.5], 0.09, 0.05, PINE_BARK),
    limb([0.22, 3.9, 0.02], [1.2, 5.15, -0.7], 0.09, 0.05, PINE_BARK),
    ...umbrellas.map(([x, y, z, r, high], i): Piece => {
      const crown = new THREE.IcosahedronGeometry(1, i ? 1 : 2)
      const p = crown.attributes.position!
      for (let k = 0; k < p.count; k++) {
        const by = 1 + 0.12 * Math.sin(p.getX(k) * 9 + p.getY(k) * 7 + p.getZ(k) * 8)
        // Flat below, round above.
        p.setXYZ(k, p.getX(k) * by, Math.max(-0.4, p.getY(k) * by), p.getZ(k) * by)
      }
      crown.scale(r, high, r).computeVertexNormals()
      return [crown.translate(x, y, z), i ? '#55743f' : '#4c6b3a']
    }),
  ]
}

const FRONDS = 15
/** A trunk with a bow in it, and long leaves that hang down at their ends. */
function palm(): Piece[] {
  const bow: THREE.Vector3Tuple[] = [
    [0, -0.3, 0],
    [0.12, 1.7, 0],
    [0.38, 3.6, 0.05],
    [0.85, 5.5, 0.1],
  ]
  const [x, y, z] = bow.at(-1)!
  const trunks = bow.slice(1).map((to, i) => limb(bow[i]!, to, 0.2 - i * 0.03, 0.17 - i * 0.03, '#8b7355'))
  const leaves = Array.from({ length: FRONDS }, (_, i): Piece => {
    const angle = (i / FRONDS) * Math.PI * 2 + (i % 2) * 0.2
    const [long, up] = [2.5 - (i % 3) * 0.25, i % 2 ? 0.75 : 0.25]
    // Along the leaf: how far out, how high, how wide on each side; the middle is a ridge.
    const cuts = [0, 0.3, 0.62, 1].map((t) => ({
      out: long * t,
      high: up * Math.sin(t * Math.PI * 0.75) * 1.4 - 1.5 * t * t * t,
      half: 0.03 + 0.21 * Math.sqrt(Math.max(0, Math.sin((t * 0.88 + 0.12) * Math.PI))),
    }))
    const at = (k: number, side: number): THREE.Vector3Tuple => {
      const { out, high, half } = cuts[k]!
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      return [x + c * out - s * half * side, y + high - Math.abs(side) * half * 0.55, z + s * out + c * half * side]
    }
    const points = [0, 1, 2].flatMap((k) =>
      [-1, 0].flatMap((side) => {
        const [a, b, c, d] = [at(k, side), at(k + 1, side), at(k + 1, side + 1), at(k, side + 1)]
        return [a, d, c, a, c, b].flat()
      }),
    )
    const leaf = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    leaf.computeVertexNormals()
    return [leaf, i % 2 ? '#6d8f45' : '#5d8040']
  })
  return [...trunks, ...leaves]
}

/** In winter: a trunk and its branches, with snow on those that lie. */
function bare(): Piece[] {
  const pieces: Piece[] = [limb([0, -0.3, 0], [0, 2.4, 0], 0.22, 0.15), limb([0, 2.4, 0], [0.1, 5.6, 0], 0.15, 0.03)]
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4
    const [low, long] = [1.9 + i * 0.36, 2 - i * 0.13]
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const tip: THREE.Vector3Tuple = [c * long, low + long * 0.8, s * long]
    const [mx, my, mz] = [c * long * 0.5, low + long * 0.4, s * long * 0.5]
    pieces.push(limb([0, low, 0], tip, 0.08, 0.02))
    for (const side of [-0.7, 0.8]) {
      const [cc, ss] = [Math.cos(angle + side), Math.sin(angle + side)]
      pieces.push(limb([mx, my, mz], [mx + cc * long * 0.5, my + long * 0.45, mz + ss * long * 0.5], 0.04, 0.012))
    }
    pieces.push(limb([c * 0.15, low + 0.19, s * 0.15], [mx, my + 0.07, mz], 0.06, 0.05, SNOW))
  }
  return pieces
}

const BLADES = 46
/** A low tuft of twigs, one metre high, on a cushion of leaves. */
function shrub(): Piece[] {
  const [points, light]: number[][] = [[], []]
  for (let i = 0; i < BLADES; i++) {
    const angle = i * 2.4
    const far = Math.sqrt((i + 0.5) / BLADES)
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const [foot, tip, high] = [far * 0.34, far * 0.9, 1.05 - far * 0.5 + 0.12 * Math.sin(i * 5)]
    const [x, z] = [c * foot, s * foot]
    const list = i % 3 ? points! : light!
    // Its front is outside.
    list.push(x + s * 0.13, 0, z - c * 0.13, c * tip, high, s * tip, x - s * 0.13, 0, z + c * 0.13)
  }
  const twigs = [points!, light!].map((list) => {
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(list, 3))
    const facing = list.map((n, k) => (k % 3 === 1 ? 0.45 : n))
    return shape.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3))
  })
  const cushion = new THREE.IcosahedronGeometry(1, 1).scale(0.46, 0.4, 0.46).translate(0, 0.1, 0)
  return [
    [cushion, '#7c8653'],
    [twigs[0]!, '#8f9a5f', true],
    [twigs[1]!, '#a9ab70', true],
  ]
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
  const { scene } = blankHouse('Square', { floor: 'Ground floor', room: 'Room' })
  const season = isWinter(grown) ? 'winter' : grown.foliage?.season === 'autumn' ? 'autumn' : 'summer'
  // Leafy trees are all made in one way.
  if (isLeafyPlace(grown, lib)) return []
  return grown.trees
    .filter(({ kind, species }) => !species && kind === 'linden')
    .map(({ at, size, rotation }) => {
      const tree: HouseObject = {
        id: 'linden',
        type: 'tree',
        position: [0, 0],
        rotation: 0,
        size: [4.6 * size, 4.6 * size, 6 * size],
      }
      return {
        key: JSON.stringify([tree, season]),
        build: () => buildObject(tree, lib, { ...scene, season }),
        at: new THREE.Matrix4()
          .makeRotationY(THREE.MathUtils.degToRad(rotation))
          .setPosition(at[0], heightAt(grown, at), -at[1]),
      }
    })
}

const SHAPES: Record<Exclude<Tree['kind'], 'linden'>, () => Piece[]> = {
  round: () => [trunk(2.9), ...crown()],
  fir: () => [trunk(1.4), ...tiers()],
  snowfir: () => [trunk(1.4), ...tiers(), ...caps()],
  pine: () => pine(),
  palm: () => palm(),
  bare: () => bare(),
  shrub: () => shrub(),
}

function whole(pieces: Piece[]): THREE.BufferGeometry {
  const [position, normal, colors]: number[][] = [[], [], []]
  const foliage = pieces.some((piece) => piece[2]) ? ([] as number[]) : undefined
  for (const [indexed, color, leaves] of pieces) {
    const geometry = indexed.index ? indexed.toNonIndexed() : indexed
    position!.push(...geometry.attributes.position!.array)
    normal!.push(...geometry.attributes.normal!.array)
    const { r, g, b } = new THREE.Color(color)
    for (let i = 0; i < geometry.attributes.position!.count; i++) {
      colors!.push(r, g, b)
      foliage?.push(leaves ? 1 : 0)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal!, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors!, 3))
  if (foliage) geometry.setAttribute('foliage', new THREE.Uint8BufferAttribute(foliage, 1))
  return geometry
}

const HEATHER = [1.35, 0.85, 1.75]
const RUSSET = ['#a9651f', '#bd8a2a'] as const

/** In snow all trees are bare, or firs with snow. */
const isLeafyPlace = (grown: Grown, lib: Materials): boolean =>
  grown.foliage?.kind === 'leafy' && lib.leaves !== undefined && !isWinter(grown)

/** Where a tree stands, how it is turned and how large it is. */
function standing(grown: Grown, { at, size, rotation }: Tree): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rotation * Math.PI) / 180)
  const foot = new THREE.Vector3(at[0], heightAt(grown, at), -at[1])
  return new THREE.Matrix4().compose(foot, turn, new THREE.Vector3(size, size, size))
}

/** Crowns that are made of leaves, and their wood. */
function leafyTrees(grown: Grown, lib: Materials, near: Set<Tree>, bark: Branches): THREE.InstancedMesh[] {
  const { material, depth } = lib.leaves!()
  return leafyShapes(
    grown.trees.filter((tree) => !tree.species && isLeafy(tree)),
    grown.foliage!,
  ).flatMap(({ leaves, wood, trees, colors }) => {
    const crowns = new THREE.InstancedMesh(leaves, material, trees.length)
    crowns.castShadow = crowns.receiveShadow = true
    const distant: THREE.Matrix4[] = []
    const color = new THREE.Color(BARK)
    crowns.customDepthMaterial = depth
    for (const [i, tree] of trees.entries()) {
      const matrix = standing(grown, tree)
      crowns.setMatrixAt(i, matrix)
      if (near.has(tree)) {
        for (const [a, b, r, end] of wood)
          bark.limb(
            a.clone().applyMatrix4(matrix),
            b.clone().applyMatrix4(matrix),
            r * tree.size,
            end * tree.size,
            color,
            5,
          )
      } else distant.push(matrix)
      crowns.setColorAt(i, colors[i]!)
    }
    if (!distant.length) return [crowns]
    const pieces = wood.map(([from, to, thick, thin]) => limb(from.toArray(), to.toArray(), thick, thin))
    const trunks = new THREE.InstancedMesh(whole(pieces), lib.get(PAINT), distant.length)
    distant.forEach((matrix, i) => trunks.setMatrixAt(i, matrix))
    trunks.castShadow = trunks.receiveShadow = true
    return [crowns, trunks]
  })
}

export function buildTrees(grown: Grown, lib: Materials, focus?: readonly [number, number] | false) {
  return atOnce(treeSteps(grown, lib, focus))
}

export function* treeSteps(
  grown: Grown,
  lib: Materials,
  focus?: readonly [number, number] | false,
): Steps<THREE.Mesh[]> {
  const isLeafed = isLeafyPlace(grown, lib)
  const simple = (Object.keys(SHAPES) as (keyof typeof SHAPES)[]).flatMap((kind) => {
    const trees = grown.trees.filter(
      (tree) => !tree.species && !tree.brush && tree.kind === kind && !(isLeafed && isLeafy(tree)),
    )
    if (!trees.length) return []
    const pieces =
      kind === 'round' && grown.foliage?.season === 'autumn' ? [trunk(2.9), ...crown(RUSSET)] : SHAPES[kind]()
    const mesh = new THREE.InstancedMesh(whole(pieces), lib.get(PAINT), trees.length)
    for (const [i, tree] of trees.entries()) {
      const { rotation } = tree
      mesh.setMatrixAt(i, standing(grown, tree))
      // No two quite alike in color.
      const shade = 0.88 + 0.24 * ((rotation * 7.3) % 1)
      // On a heath two shrubs of three are heather.
      const [r, g, b] = kind === 'shrub' && grown.ground.kind === 'heath' && i % 3 ? HEATHER : [1, 1, 0.95]
      mesh.setColorAt(i, new THREE.Color(shade * r!, shade * g!, shade * b!))
    }
    mesh.castShadow = mesh.receiveShadow = true
    return [mesh]
  })
  const near = nearest(
    grown.trees.filter((tree) => tree.species || (isLeafed && isLeafy(tree))),
    focus,
  )
  const bark = new Branches(true)
  const leafy = isLeafed ? leafyTrees(grown, lib, near, bark) : []
  const meshes = [...simple, ...leafy, ...(yield* forest(grown, lib, near, bark))]
  if (bark.positions.length) meshes.push(bark.mesh(lib.get(TREE_BARK)))
  return meshes
}
