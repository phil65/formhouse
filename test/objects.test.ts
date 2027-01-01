import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import example from './house.json'
import { MaterialLibrary } from '../src/build/materials'
import { leafOf, leavesIn } from '../src/build/moving'
import { buildObject } from '../src/build/objects'
import { partGeometry } from '../src/build/shapes'
import { blankHouse } from '../src/house/blank'
import { CATALOG, objectSize, partsSize } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { jointsOf } from '../src/house/joints'
import { leavesOfThing, openAt } from '../src/house/leaf'
import { corners } from '../src/house/motion'
import { placementWarnings } from '../src/house/place'
import { liftOf } from '../src/house/rests'
import { canMirror } from '../src/house/stairs'
import { validateHouse } from '../src/house/validate'
import type { House, HouseObject, P3, Part, Scene } from '../src/house/schema'

const lib = new MaterialLibrary()
const base = (example as unknown as House).scene
const scene = (time: Scene['time'], season: Scene['season']): Scene => ({ ...base, time, season })
const object = (type: string, more: Partial<HouseObject> = {}): HouseObject => ({
  id: `a-${type}`,
  type,
  position: [3, 4],
  rotation: 90,
  ...more,
})

function measure(group: THREE.Group) {
  let meshes = 0
  let triangles = 0
  let finite = true
  group.updateMatrixWorld(true)
  const box = new THREE.Box3()
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    meshes++
    const geometry = child.geometry as THREE.BufferGeometry
    const points = (geometry.index ?? geometry.getAttribute('position')).count
    triangles += (points / 3) * (child instanceof THREE.InstancedMesh ? child.count : 1)
    for (const attribute of Object.values(geometry.attributes)) finite &&= attribute.array.every(Number.isFinite)
    box.expandByObject(child, true)
  })
  return { meshes, triangles, finite, box }
}

const types = Object.keys(CATALOG).filter((type) => type !== 'custom')

function check(item: HouseObject, at: Scene): void {
  const group = buildObject(item, lib, at)
  expect(group.userData).toEqual({ id: item.id, kind: 'object' })
  expect(group.position.length() + Math.abs(group.rotation.y)).toBe(0)
  const { meshes, triangles, finite, box } = measure(group)
  const [w, d, h] = objectSize(item)
  const hangs = CATALOG[item.type]?.stands === 'ceiling'
  const where = `${item.type} ${at.season} ${at.time} ${w}x${d}x${h}`
  // Few for what stands still and few for each door; in a scenery, where nothing opens, few altogether.
  const leaves = leavesIn(group).map((leaf) => measure(leaf.object as THREE.Group).meshes)
  const still = meshes - leaves.reduce((sum, one) => sum + one, 0)
  const shut = measure(buildObject(item, lib, at, { shut: true }))
  const few = [still, shut.meshes].every((one) => one >= 1 && one <= 5) && leaves.every((one) => one >= 1 && one <= 3)
  expect({ where, finite, few }).toEqual({ where, finite: true, few: true })
  expect(leaves.length).toBe(jointsOf(item).length)
  expect(shut.triangles).toBeLessThanOrEqual(triangles)
  const limit = /tree|conifer/.test(item.type) ? 16_000 : 9_500
  expect({ where, triangles: triangles <= limit ? 'ok' : triangles }).toEqual({ where, triangles: 'ok' })
  // The banister of stairs reaches above the floor they lead to.
  const banister = canMirror(item.type) ? 1.05 : 0
  const over = Math.max(
    box.max.x - w / 2,
    -w / 2 - box.min.x,
    box.max.z - d / 2,
    -d / 2 - box.min.z,
    box.max.y - (hangs ? 0 : h) - banister,
    (hangs ? -h : 0) - box.min.y,
  )
  expect({ where, over: over <= 0.05 ? 'ok' : over }).toEqual({ where, over: 'ok' })
  // It stands on the ground or touches the ceiling, and is about as large as asked for.
  if (hangs) expect(box.max.y).toBeCloseTo(0, 2)
  else expect(box.min.y).toBeLessThan(0.05)
  expect(box.max.y - box.min.y).toBeGreaterThan(h * 0.75)
  // Round things stay round, so they may be narrower.
  expect(box.max.x - box.min.x).toBeGreaterThan(w * 0.6)
}

describe('every type of the catalog', () => {
  test.each(types)('%s', (type) => {
    check(object(type, { floor: 'ground' }), scene('day', 'summer'))
    check(object(type), scene('evening', 'winter'))
    check(object(type), scene('night', 'autumn'))
  })

  test.each(types)('%s in other sizes and surfaces', (type) => {
    const [w, d, h] = CATALOG[type]!.size
    check(object(type, { size: [w * 1.6, d * 1.15, h * 1.1], surface: 'brick:#998877' }), scene('evening', 'winter'))
    check(object(type, { size: [w * 0.8, d * 0.9, h * 0.85], accent: 'planks' }), scene('day', 'summer'))
  })
})

test('doors and drawers of the catalog open in front of it, and are where the check has them', () => {
  const house = blankHouse('Cabin', { floor: 'Ground', room: 'Room' })
  for (const type of ['wardrobe', 'dresser', 'stove', 'fridge']) {
    for (const by of [1, 0.6, 1.7]) {
      const item = object(type, { size: CATALOG[type]!.size.map((side) => side * by) as P3, rotation: 0 })
      item.position = [0, 0]
      const front = objectSize(item)[1] / 2
      const root = buildObject(item, lib, base)
      const leaves = leavesOfThing(house, item)
      expect(leaves.length).toBeGreaterThan(0)
      for (const leaf of leaves) {
        const shown = leafOf(root, item.id, leaf.name)!
        const where = `${type} x ${by} ${leaf.name}`
        for (const share of [0, 1]) {
          shown.open(share)
          root.updateMatrixWorld(true)
          const got = new THREE.Box3().setFromObject(shown.object, true)
          const wanted = new THREE.Box3().setFromPoints(
            openAt(leaf, share).flatMap(corners).map(([x, y, z]) => new THREE.Vector3(x, z, -y)), // prettier-ignore
          )
          // Handles stick out a little, and the floor of a drawer lies behind its front.
          expect([where, share, got.max.distanceTo(wanted.max) < 0.08]).toEqual([where, share, true])
          if (share) expect([where, got.max.z > front + 0.1]).toEqual([where, true])
        }
      }
    }
  }
})

test('hung things touch the wall behind them', () => {
  for (const type of types.filter((name) => CATALOG[name]!.stands === 'hung')) {
    const { box } = measure(buildObject(object(type), lib, scene('day', 'summer')))
    expect(Math.abs(box.min.z + CATALOG[type]!.size[1] / 2)).toBeLessThan(0.02)
  }
})

test('what is put on a thing stands on it, however high its back is and wherever the kitchen has its sink', () => {
  const empty = blankHouse('Cabin', { floor: 'Ground', room: 'Room' })
  const items: [string, [number, number, number]][] = [
    ...[0.5, 0.95, 1.25, 1.5].map((h): [string, [number, number, number]] => ['bed', [1.8, 2.1, h]]),
    ...[0.7, 0.9, 1.15].map((h): [string, [number, number, number]] => ['chair', [0.45, 0.5, h]]),
    ...[0.6, 0.8, 1.1].map((h): [string, [number, number, number]] => ['toilet', [0.38, 0.65, h]]),
    ...[0.7, 0.85, 1.2].map((h): [string, [number, number, number]] => ['bench', [1.5, 0.6, h]]),
    ...[1.4, 1.8, 2.4, 4].map((w): [string, [number, number, number]] => ['kitchen', [w, 0.62, 2.1]]),
    ['kitchen', [2.4, 0.62, 2.4]],
    ['kitchen', [2.4, 0.62, 0.92]],
  ]
  for (const [type, size] of items) {
    for (const rotation of [0, 90]) {
      const { house } = applyOps(empty, [
        { op: 'add', to: 'objects', item: { id: 'base', type, floor: 'ground', position: [5, 4], rotation, size } },
        { op: 'add', to: 'objects', item: { id: 'pot', type: 'plant', size: [0.2, 0.2, 0.3], place: { on: 'base' } } },
      ])
      const [on, thing] = house.objects as [HouseObject, HouseObject]
      const root = buildObject(on, lib, house.scene)
      root.position.set(on.position[0], 0, -on.position[1])
      root.rotation.y = THREE.MathUtils.degToRad(rotation)
      root.updateMatrixWorld(true)
      // At its middle and, in a kitchen with a sink and cupboards around it, at its corners, too.
      for (const [a, b] of type === 'kitchen' ? [0, 1, 2, 3, 4].map((i) => [i % 3, i >> 1]) : [[1, 1]]) {
        const [x, y] = [thing.position[0] + (a! - 1) * 0.09, thing.position[1] + (b! - 1) * 0.09]
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, -y), new THREE.Vector3(0, -1, 0))
        const top = ray.intersectObject(root)[0]!.point.y
        const where = `${type} ${size.join(' x ')} turned by ${rotation}`
        const lift = liftOf(house, thing)
        expect([where, Math.abs(lift - top) < 0.015 ? 'on top' : [lift, top]]).toEqual([where, 'on top'])
      }
      expect(placementWarnings(house, ['pot', 'base'])).toEqual([])
    }
  }
})

test('the feet of a round table carry it, and one sees its column from outside', () => {
  for (const size of [
    [1.1, 1.1, 0.75],
    [0.7, 0.7, 0.75],
    [1.6, 1.2, 0.7],
    [0.8, 0.8, 1.1],
  ] as [number, number, number][]) {
    const root = buildObject(object('roundtable', { size }), lib, base)
    const mesh = root.children[0] as THREE.Mesh
    mesh.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const hits = (from: THREE.Vector3, way: THREE.Vector3) => new THREE.Raycaster(from, way).intersectObject(mesh)
    const ahead = new THREE.Vector3(0, 0, -1)
    expect(hits(new THREE.Vector3(0, size[2] / 2, 2), ahead)[0]!.face!.normal.z).toBeGreaterThan(0)
    // Down through the end of a leg: it begins below the top of its foot, or there is a gap.
    const far = (Math.min(size[0], size[1]) * 0.34 - 0.03) * Math.SQRT1_2
    const heights = hits(new THREE.Vector3(far, size[2] / 2, far), new THREE.Vector3(0, -1, 0)).map((h) => h.point.y)
    const [, legEnds = 1] = heights
    expect([size, heights.length, legEnds < 0.05]).toEqual([size, 4, true])
  }
})

test('nobody looks through a lampshade from above or a parasol from below', () => {
  const seen = (type: string, more: Partial<HouseObject>, from: THREE.Vector3, to: THREE.Vector3) => {
    const root = buildObject(object(type, more), lib, base)
    const [hit] = new THREE.Raycaster(from, to.sub(from).normalize()).intersectObject(root)
    return hit && Math.round(hit.point.y * 10) / 10
  }
  // The inside of the shade, and what shines in it.
  for (const on of [true, false]) {
    expect(seen('floorlamp', { on }, new THREE.Vector3(0, 2.2, 0.6), new THREE.Vector3(0, 1.5, -0.15))).toBe(1.5)
    expect(seen('floorlamp', { on }, new THREE.Vector3(0.05, 3, 0), new THREE.Vector3(0.05, 0, 0))).toBe(1.3)
  }
  for (const surface of ['red', 'stripes', 'wicker'])
    for (const x of [0.45, -0.45])
      for (const z of [0.2, 0.45]) {
        const to = new THREE.Vector3(x, 2.1, z)
        expect(seen('parasol', { surface }, new THREE.Vector3(x * 1.3, 1.5, z * 1.8), to)).toBeGreaterThanOrEqual(1.9)
      }
})

test('a fire that is off has no flames', () => {
  const green = (on?: boolean) => {
    let count = 0
    buildObject(object('fireplace', { accent: '#00ff00', on }), lib, base).traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      if ((node.material as THREE.Material).name.startsWith('@glow')) count++
      const color = node.geometry.getAttribute('color')
      for (let i = 0; color && i < color.count; i++)
        if (color.getX(i) < 0.01 && color.getY(i) > 0.5 && color.getZ(i) < 0.01) count++
    })
    return count
  }
  expect(green()).toBeGreaterThan(0)
  expect(green(true)).toBeGreaterThan(0)
  expect(green(false)).toBe(0)
})

test('one skates on the ice of a pond, whatever shape it has', () => {
  for (const size of [
    [2.6, 1.8, 0.1],
    [6, 2, 0.1],
    [12, 2, 0.1],
    [2, 6, 0.1],
  ] as [number, number, number][]) {
    const { box } = measure(buildObject(object('pond', { size }), lib, scene('day', 'winter')))
    const summer = measure(buildObject(object('pond', { size }), lib, scene('day', 'summer'))).box
    expect([size, box.max.z <= summer.max.z + 0.02, box.max.x <= summer.max.x + 0.02]).toEqual([size, true, true])
  }
})

test('longer things get more parts, not wider ones', () => {
  for (const type of ['sofa', 'fence', 'shelf', 'kitchen', 'bench']) {
    const [w, d, h] = CATALOG[type]!.size
    const count = (width: number) =>
      measure(buildObject(object(type, { size: [width, d, h] }), lib, scene('day', 'summer'))).triangles
    expect(count(w * 2.5)).toBeGreaterThan(count(w) * 1.05)
  }
})

test('one weak light at most, and only in the dark', () => {
  const lights = (type: string, time: Scene['time']) => {
    const found: THREE.Object3D[] = []
    buildObject(object(type), lib, scene(time, 'winter')).traverse((child) => {
      if (child instanceof THREE.Light) found.push(child)
    })
    return found
  }
  for (const type of types) {
    expect(lights(type, 'day')).toEqual([])
    const [light, ...more] = lights(type, 'evening')
    expect(more).toEqual([])
    if (light) expect([light.userData.light, light.castShadow]).toEqual([true, false])
  }
  expect(lights('floorlamp', 'evening')).toHaveLength(1)
  expect(lights('christmastree', 'night')).toHaveLength(1)
})

test('the same object always looks the same', () => {
  const positions = () => {
    const mesh = buildObject(object('shelf'), lib, base).children[0] as THREE.Mesh
    return mesh.geometry.getAttribute('position').array
  }
  expect(positions()).toEqual(positions())
})

test('a picture shows a photo once, whatever size the photo has as a surface', () => {
  const photos = new MaterialLibrary({
    ...(example as unknown as House),
    materials: { beach: { image: 'beach.jpg', size: [3, 2] } },
  })
  // No picture loads without a DOM: give the material a texture as the browser would.
  const map = new THREE.Texture()
  map.repeat.set(1 / 3, 1 / 2)
  const material = photos.get('beach') as THREE.MeshStandardMaterial
  material.map = map
  const group = buildObject(object('picture', { accent: 'beach' }), photos, base)
  const canvas = group.children.find((child) => (child as THREE.Mesh).material === material) as THREE.Mesh
  const uv = canvas.geometry.getAttribute('uv')
  const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
  const vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i))
  expect([Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]).toEqual([0, 3, 0, 2])
})

describe('custom objects', () => {
  const box = (part: Partial<Part>) =>
    measure(
      buildObject(
        object('custom', {
          parts: [{ shape: 'box', size: [0.4, 0.2, 1], at: [0, 0, 0], surface: '#aa3333', ...part }],
        }),
        lib,
        base,
      ),
    ).box
  const near = (actual: THREE.Vector3, expected: [number, number, number]) =>
    actual.toArray().forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 4))

  test('x is right, y goes away from the viewer, z is up; `at` is the middle of the lower face', () => {
    const { min, max } = box({ at: [1, 2, 0.5] })
    near(min, [0.8, 0.5, -2.1])
    near(max, [1.2, 1.5, -1.9])
  })

  test('turns counter-clockwise seen from above', () => {
    // A long part on the x axis, turned by 90 degrees, lies along y; its right end goes to the back.
    const { min, max } = box({ size: [2, 0.2, 0.1], rotate: 90 })
    near(min, [-0.1, 0, -1])
    near(max, [0.1, 0.1, 1])
    const half = box({ size: [2, 0.02, 0.1], at: [0, 0, 0], rotate: [0, 0, 30] })
    expect(half.max.x).toBeCloseTo(Math.cos(Math.PI / 6) + 0.01 * 0.5, 2)
  })

  test('`size` stretches the whole piece', () => {
    const { min, max } = measure(
      buildObject(
        object('custom', {
          size: [1, 1, 2],
          parts: [{ shape: 'box', size: [0.1, 0.1, 1], at: [0.2, 0.2, 0], mirror: 'xy', surface: 'wood' }],
        }),
        lib,
        base,
      ),
    ).box
    near(min, [-0.5, 0, -0.5])
    near(max, [0.5, 2, 0.5])
  })

  test('mirrored parts lean the other way', () => {
    const leg: Part = {
      shape: 'cylinder',
      size: [0.05, 0.05, 1],
      at: [0.3, 0.2, 0],
      rotate: [10, 20, 0],
      surface: 'red',
    }
    const one = box(leg)
    const four = box({ ...leg, mirror: 'xy' })
    expect(four.max.x).toBeCloseTo(one.max.x, 4)
    expect(four.min.x).toBeCloseTo(-one.max.x, 4)
    expect(four.max.z).toBeCloseTo(-one.min.z, 4)
  })

  test('its size counts the tilt', () => {
    // A handle: a cylinder that lies along x.
    const parts: Part[] = [
      { shape: 'cylinder', size: [0.02, 0.02, 0.5], at: [-0.25, 0, 0.7], rotate: [0, 90, 0], surface: 'red' },
    ]
    const [w, d, h] = objectSize({ type: 'custom', parts })
    expect([w, d, h]).toEqual([0.5, 0.02, 0.71])
    const { min, max } = box(parts[0]!)
    expect([max.x - min.x, max.y]).toEqual([expect.closeTo(0.5, 3), expect.closeTo(0.71, 3)])
  })

  test('every shape fills its size', () => {
    const size: Part['size'] = [0.3, 0.2, 0.5]
    const shapes: Partial<Part>[] = [
      { shape: 'box', round: 0.05 },
      { shape: 'cushion' },
      { shape: 'cylinder', top: 0.4 },
      {
        shape: 'turned',
        profile: [
          [1, 0],
          [0.3, 0.5],
          [0.8, 1],
        ],
      },
    ]
    for (const part of shapes) {
      const { min, max } = box({ size, ...part })
      expect(
        [part.shape, max.x - min.x, max.y - min.y].map((v) => (typeof v === 'number' ? Math.round(v * 50) / 50 : v)),
      ).toEqual([part.shape!, 0.3, 0.5])
      expect(min.y).toBeCloseTo(0, 3)
    }
    // Wider at the top, such as a flower pot.
    expect(box({ size, top: 1.5 }).max.x).toBeCloseTo(0.225, 3)
  })

  test('the faces of tubes and bodies look outwards, as those of a cylinder do', () => {
    const volume = (part: Partial<Part>) => {
      const geometry = partGeometry({ surface: 'wood', ...part } as Part)
      const points = (geometry.index ? geometry.toNonIndexed() : geometry).getAttribute('position')
      const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
      let sum = 0
      for (let i = 0; i < points.count; i += 3) {
        a.fromBufferAttribute(points, i)
        b.fromBufferAttribute(points, i + 1)
        sum += a.dot(b.cross(c.fromBufferAttribute(points, i + 2))) / 6
      }
      return sum
    }
    const upright: Part['path'] = [
      [0, 0, 0],
      [0, 0, 0.7],
    ]
    const leaning: Part['path'] = [
      [0, 0, 0],
      [0.2, 0, 0.3],
      [0.1, 0.3, 0.7],
    ]
    const ring: Part['path'] = [
      [-0.3, -0.3, 0],
      [0.3, -0.3, 0],
      [0.3, 0.3, 0],
      [-0.3, 0.3, 0],
    ]
    const cylinder = volume({ shape: 'cylinder', size: [0.1, 0.1, 0.7] })
    const tube = volume({ shape: 'tube', path: upright, thick: 0.1 })
    expect(cylinder).toBeGreaterThan(0.005)
    expect(tube / cylinder).toBeCloseTo(0.95, 1)
    const section = [0.1, 0.1] as const
    expect(
      volume({
        shape: 'body',
        sections: [
          [0, ...section],
          [0.7, ...section],
        ],
      }),
    ).toBeGreaterThan(0.005)
    for (const more of [
      { path: leaning, thick: 0.1 },
      { path: leaning, thick: 0.1, sharp: true, top: 0.5 },
      { path: leaning, thick: [0.1, 0.02] as [number, number] },
      { path: ring, thick: 0.1, closed: true },
      { path: ring.toReversed(), thick: 0.1, closed: true },
    ])
      expect(volume({ shape: 'tube', ...more })).toBeGreaterThan(0.0005)
    // A turned profile written from the top down still faces outwards.
    expect(
      volume({
        shape: 'turned',
        size: [1, 1, 1],
        profile: [
          [0.5, 1],
          [1, 0.5],
          [0.5, 0],
        ],
      }),
    ).toBeGreaterThan(0.2)
  })

  test('a smooth board or tube counts as large as it is between its points, and still fits a given size', () => {
    const corners: Part['outline'] = [
      [-0.5, -0.4],
      [0.5, -0.4],
      [0.5, 0.4],
      [-0.5, 0.4],
    ]
    const bent: Part['path'] = [
      [-0.4, 0, 0],
      [-0.35, 0.1, 0.8],
      [0.35, 0.1, 0.8],
      [0.4, 0, 0],
    ]
    const surface = 'red'
    const pieces: Part[] = [
      { shape: 'outline', flat: true, smooth: true, thick: 0.03, at: [0, 0, 0.7], outline: corners, surface },
      { shape: 'outline', smooth: true, thick: 0.03, at: [0, 0, 0.5], outline: corners, rotate: 30, surface },
      { shape: 'tube', closed: true, thick: 0.02, path: corners.map(([x, y]) => [x, y, 0.2]), surface },
      { shape: 'tube', thick: 0.04, path: bent, surface },
      { shape: 'tube', thick: 0.04, path: bent, sharp: true, surface },
    ]
    for (const [i, part] of pieces.entries()) {
      const { min, max } = box(part)
      const reach = [2 * Math.max(max.x, -min.x), 2 * Math.max(max.z, -min.z), max.y]
      partsSize([part]).forEach((n, k) => expect([i, k, Math.abs(n - reach[k]!) < 0.006]).toEqual([i, k, true]))
      const size: Part['size'] = [1, 0.5, 0.8]
      const fitted = measure(buildObject(object('custom', { size, parts: [part] }), lib, base)).box
      expect(fitted.max.x - fitted.min.x).toBeCloseTo(1, 1)
    }
    // Sharp corners are where they are said to be.
    expect(partsSize([{ ...pieces[0]!, smooth: false }])).toEqual([1, 0.8, 0.73])
    expect(partsSize([pieces[0]!])[0]).toBeGreaterThan(1.2)

    // A house from before, whose round table now reaches into the wall, stays as valid as it was.
    const empty = blankHouse('Cabin', { floor: 'Ground', room: 'Room' })
    const table = {
      id: 'table',
      type: 'custom',
      floor: 'ground',
      position: [5, 7.42],
      rotation: 0,
      parts: [pieces[0]!],
    }
    const old: House = { ...empty, objects: [table as HouseObject] }
    expect(validateHouse(old)).toEqual([])
    expect(placementWarnings(old, ['table'])[0]).toContain('partly inside the wall')
    expect(applyOps(old, [{ op: 'set', id: 'table', name: 'Table' }]).house.objects[0]!.position).toEqual([5, 7.42])
  })

  test('tilts around the plan axes', () => {
    // Around x by 90 degrees: what was up now points to -y (the front, three's +z).
    const { min, max } = box({ rotate: [90, 0, 0] })
    near(min, [-0.2, -0.1, 0])
    near(max, [0.2, 0.1, 1])
    // Around y by 90 degrees: up points to +x.
    near(box({ rotate: [0, 90, 0] }).max, [1, 0.2, 0.1])
  })

  test('all shapes, shining or not, fill their size', () => {
    for (const shape of ['box', 'cylinder', 'sphere', 'cone'] as const) {
      const { min, max } = box({ shape, size: [0.6, 0.4, 0.8], glow: shape === 'sphere' })
      expect(max.y).toBeCloseTo(0.8, 2)
      expect(min.y).toBeCloseTo(0, 2)
      expect(max.x - min.x).toBeCloseTo(0.6, 1)
      expect(max.z - min.z).toBeCloseTo(0.4, 1)
    }
  })
})

test('an unknown type is a plain box of its size', () => {
  const { box, meshes } = measure(buildObject(object('constructor', { size: [1, 2, 3] }), lib, base))
  expect(meshes).toBe(1)
  expect(
    box
      .getSize(new THREE.Vector3())
      .toArray()
      .map((v) => Math.round(v * 100) / 100),
  ).toEqual([1, 3, 2])
})

test('a size in centimetres gives larger books, drawers and tiles, not millions of them', () => {
  const count = (type: string, size: [number, number, number]) => {
    let triangles = 0
    buildObject(object(type, { size }), lib, scene('day', 'summer')).traverse((child) => {
      if (child instanceof THREE.Mesh) triangles += child.geometry.getAttribute('position').count / 3
    })
    return triangles
  }
  for (const type of ['shelf', 'dresser', 'tiledstove']) {
    for (const size of [
      [90, 30, 90],
      [100, 0.3, 2],
    ] as [number, number, number][])
      expect([type, size, count(type, size) < 260_000]).toEqual([type, size, true])
  }
  // A whole wall of them still has as many as it needs.
  expect(count('shelf', [12, 0.4, 4])).toBeGreaterThan(count('shelf', [6, 0.4, 4]) * 1.8)
  expect(count('dresser', [12, 0.4, 4])).toBeGreaterThan(count('dresser', [6, 0.4, 4]) * 1.8)
})

test('a large flower bed stays bounded in geometry', () => {
  for (const [w, d] of [
    [20, 10],
    [40, 40],
    [100, 100],
  ] as const) {
    const { triangles, finite } = measure(
      buildObject(object('flowerbed', { size: [w, d, 0.35] }), lib, scene('day', 'summer')),
    )
    expect(finite).toBe(true)
    expect(triangles).toBeLessThan(200_000)
  }
  const winter = measure(buildObject(object('flowerbed', { size: [100, 100, 0.35] }), lib, scene('day', 'winter')))
  expect(winter.finite).toBe(true)
  expect(winter.triangles).toBeLessThan(200_000)
})

test('garden bark wraps a whole number of times around a trunk', () => {
  const group = buildObject(object('conifer', { size: [3, 3, 8] }), lib, base)
  const trunk = group.children.find(
    (child) => child instanceof THREE.Mesh && child.material === lib.get('bark'),
  ) as THREE.Mesh
  const uv = trunk.geometry.attributes.uv!
  expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toBeCloseTo(1.4)
  expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getY(i)))).toBeCloseTo(2.4)
})
