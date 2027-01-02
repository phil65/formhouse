/** Every type of the catalog as a 3D object, built from its size and surfaces. */
import * as THREE from 'three'
import { CATALOG, partBoxes, partSize, partsSize } from '../house/catalog.js'
import { expanded } from '../house/expand.js'
import { stretchedJoint } from '../house/joints.js'
import { isModel } from '../house/model.js'
import { partName } from '../house/order.js'
import type { HouseObject, Part, Scene } from '../house/schema.js'
import { CHRISTMAS } from './objects/christmas.js'
import { CUPBOARDS } from './objects/cupboards.js'
import { GARDEN } from './objects/garden.js'
import { HOME } from './objects/home.js'
import { KITCHEN } from './objects/kitchen.js'
import { type Builder, Kit, type V3, shine } from './objects/kit.js'
import { LIVING } from './objects/living.js'
import { OUTDOOR } from './objects/outdoor.js'
import { surfaceColor } from './materials.js'
import { modelAs } from './models.js'
import { mirrored, partGeometry } from './shapes.js'
import type { Materials } from './types.js'

const BUILDERS: Record<string, Builder> = {
  ...LIVING,
  ...HOME,
  ...KITCHEN,
  ...CUPBOARDS,
  ...GARDEN,
  ...OUTDOOR,
  ...CHRISTMAS,
  custom,
}

/**
 * An object in its own frame: origin at the centre of its base, front towards +z, not moved or
 * turned. "ceiling" types hang down from y = 0, "hung" types have their back at z = -depth / 2.
 * Lights in it have `userData.light`. A type nobody knows becomes a plain box. Its doors, drawers and lids are groups of
 * their own (`leavesIn`), as far open as the object says; `shut` builds it in one piece, with nothing that opens. `rough`: so many
 * metres its parts may be from round, for things nobody comes close to. `apart`: each part of a piece of one's own in a group
 * of its own, and nothing opens (`buildInParts`).
 */
export function buildObject(
  object: HouseObject,
  lib: Materials,
  scene: Scene,
  { shut = false, rough = 0, apart = false }: { shut?: boolean; rough?: number; apart?: boolean } = {},
): THREE.Group {
  const kit = new Kit(object, lib, scene, { shut, rough, apart })
  const build = Object.hasOwn(BUILDERS, object.type) ? BUILDERS[object.type]! : unknown
  build(kit)
  return kit.finish()
}

function unknown(k: Kit): void {
  k.box(k.surface, [k.w, k.h, k.d], [0, 0, 0], { r: 0.02 })
}

/** The same from left and right, front and back: a mirrored one is only turned. */
const TURNABLE = new Set<Part['shape']>(['box', 'cylinder', 'sphere', 'cone', 'cushion', 'turned', 'text', 'piece'])

/** The shapes of `parts`; plan axes x, y, z are three's x, -z, y. A `size` stretches the whole. */
function custom(k: Kit): void {
  const { parts, size, from, options } = k.object
  if (!parts?.length) return unknown(k)
  const natural = partsSize(parts)
  const [sx, sy, sz] = (size ?? natural).map((n, i) => n / natural[i]!) as [number, number, number]
  const model = isModel(from) ? k.library.model?.(from) : undefined
  if (model) {
    const { turn = 0, scale = 1 } = options ?? {}
    const times = [sx, sy, sz].map((n) => n * Number(scale)) as V3
    return k.extra(modelAs(model, times, Number(turn)), new THREE.Matrix4())
  }
  const stretch = new THREE.Matrix4().makeScale(sx, sz, sy)
  const rough = k.rough / Math.max(sx, sy, sz)
  const named = parts.flatMap((one, i) => expanded(one).map((part) => ({ part, name: partName(one, i) })))
  const lights: Part[] = []
  for (const { part, name } of named) {
    if (typeof part.glow === 'number') lights.push(part)
    k.part(name)
    k.hang(part.joint && stretchedJoint(part.joint, [sx, sy, sz]))
    const { shape, at = [0, 0, 0], rotate = 0, mirror = '', surface = '#cccccc', glow } = part
    const [rx, ry, rz] = (typeof rotate === 'number' ? [0, 0, rotate] : rotate).map(THREE.MathUtils.degToRad) as V3
    const uneven = !TURNABLE.has(shape) || part.cut
    for (const mx of mirror.includes('x') ? [1, -1] : [1]) {
      for (const my of mirror.includes('y') ? [1, -1] : [1]) {
        // Tilted around the plan's x, then y, then z, about the middle of the lower face.
        const turn = (a: number, b: number) => {
          const euler = new THREE.Euler(rx * b, rz * a * b, -ry * a, 'YZX')
          return new THREE.Matrix4().makeRotationFromEuler(euler).setPosition(at[0] * a, at[2], -at[1] * b)
        }
        if (uneven) {
          const geometry = mirrored(partGeometry(part, rough).applyMatrix4(turn(1, 1)), mx, my)
          k.add(glow ? shine(surface, k.power) : surface, geometry.applyMatrix4(stretch))
          continue
        }
        const matrix = turn(mx, my).premultiply(stretch)
        if (shape === 'piece') k.extra(finished(part, k, rough), matrix)
        else if (shape === 'text') write(k, part, matrix)
        else k.add(glow ? shine(surface, k.power) : surface, partGeometry(part, rough).applyMatrix4(matrix))
      }
    }
  }
  if (lights.length) lightUp(k, lights, [sx, sy, sz])
}

/** One light for all of them, in their middle: there is only room for a few in a picture. */
function lightUp(k: Kit, parts: Part[], [sx, sy, sz]: V3): void {
  const boxes = parts.flatMap(partBoxes)
  const [x, y, z] = [0, 1, 2].map(
    (i) => boxes.reduce((sum, { min, max }) => sum + min[i]! + max[i]!, 0) / 2 / boxes.length,
  ) as V3
  const strength = Math.max(...parts.map(({ glow }) => Number(glow)))
  k.hang()
  k.light(parts[0]!.surface ?? '#ffe2ad', [x * sx, z * sz, -y * sy], strength, 1.5 + 3 * strength)
}

/** Something from the catalog as a part. */
function finished(part: Part, k: Kit, rough: number): THREE.Group {
  const { piece = '', size, surface, accent, name = piece } = part
  const { floor, on } = k.object
  const object = { id: name, type: piece, size, surface, accent, floor, on, position: [0, 0], rotation: 0 }
  const group = buildObject(object as HouseObject, k.library, k.scene, { shut: true, rough })
  // A lamp is built from the ceiling down, a part from its lower face up.
  if (CATALOG[piece]?.stands === 'ceiling') for (const child of group.children) child.position.y += partSize(part)[2]
  // Taps are meant for the whole piece.
  group.userData = {}
  return group
}

function write(k: Kit, part: Part, matrix: THREE.Matrix4): void {
  const { text = '', surface = '#333333', font, glow } = part
  const [wide, depth, high] = partSize(part)
  if (depth && k.library.solidLetters) {
    const geometry = k.library.solidLetters(text, font)
    if (!geometry) return
    const size = geometry.boundingBox!.getSize(new THREE.Vector3())
    const scale = Math.min(wide / size.x, high / size.y)
    matrix.scale(new THREE.Vector3(scale, scale, depth))
    k.add(glow ? shine(surface, k.power) : surface, geometry.applyMatrix4(matrix))
    return
  }
  const color = `#${surfaceColor(surface).getHexString()}`
  const letters = k.library.lettering?.(text, color, font, Boolean(glow))
  if (!letters) return
  const height = Math.min(high, wide / letters.ratio)
  const plane = new THREE.PlaneGeometry(height * letters.ratio, height).translate(0, high / 2, 0.001)
  const mesh = new THREE.Mesh(plane, letters.material)
  mesh.receiveShadow = true
  k.extra(mesh, matrix)
}
