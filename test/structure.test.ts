import { describe, expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import example from './house.json'
import { joinRoofs } from '../src/build/context'
import { MaterialLibrary } from '../src/build/materials'
import { leafOf } from '../src/build/moving'
import { buildSeeThrough, buildStructure } from '../src/build/structure'
import type { Materials } from '../src/build/types'
import { shared } from '../src/build/shared'
import { footprintOf } from '../src/build/walls'
import { applyOps } from '../src/house/edit'
import { blankFlat } from '../src/house/blank'
import { testHouse } from './house'
import { outlineOf } from '../src/house/doors'
import { area, floorElevation } from '../src/house/plan'
import { roofFootprint, roofHeight, roofPolygons } from '../src/house/roof'
import type { House, Opening, P2, P3, Roof, Wall } from '../src/house/schema'
import { CUT_HEIGHT } from '../src/house/schema'

/** One plain material per surface, named after it. */
function fakeMaterials(): Materials {
  const cache = new Map<string, THREE.Material>()
  const make = (name: string) => {
    let material = cache.get(name)
    if (!material) {
      material = new THREE.MeshBasicMaterial()
      material.name = name
      cache.set(name, material)
    }
    return material
  }
  return { get: make, glass: (lit) => make(lit ? 'glass-lit' : 'glass'), glow: (color) => make(`glow ${color}`) }
}

const house = example as unknown as House

const wall = (id: string, from: P2, to: P2, openings: Opening[] = [], more: Partial<Wall> = {}): Wall => ({
  id,
  from,
  to,
  thickness: 0.3,
  exterior: true,
  surface: 'outside',
  openings,
  ...more,
})
const opening = (id: string, at: number, more: Partial<Opening> = {}): Opening => ({
  id,
  type: 'window',
  at,
  width: 1.2,
  height: 1,
  sill: 0.9,
  ...more,
})
const gable = (id: string, rect: Roof['rect'], ridge: 'x' | 'y', more: Partial<Roof> = {}): Roof => ({
  id,
  type: 'gable',
  rect,
  eaves: 2.65,
  pitch: 45,
  ridge,
  overhang: 0.4,
  surface: 'tiles',
  items: [],
  ...more,
})

/** One room of 8 x 6 m, walls 2.5 m high from 0.15 m on. */
function box(change: (house: House) => void = () => {}): House {
  const made: House = {
    version: 1,
    name: 'Box',
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: [-5, -5, 13, 11],
      zones: [],
    },
    materials: {},
    floors: [
      {
        id: 'g',
        name: 'Ground',
        height: 2.5,
        walls: [
          wall('s', [0, 0], [8, 0], [opening('win', 3)]),
          wall('e', [8, 0], [8, 6]),
          wall('n', [8, 6], [0, 6]),
          wall('w', [0, 6], [0, 0]),
        ],
        rooms: [
          {
            id: 'room',
            name: 'Room',
            outline: [
              [0, 0],
              [8, 0],
              [8, 6],
              [0, 6],
            ],
            floor: 'floor',
            walls: 'inside',
          },
        ],
      },
    ],
    roofs: [],
    objects: [],
  }
  change(made)
  return made
}

/** The main house along x, a wing to the south; both with a gable roof. */
const lShape = (): House =>
  box((made) => {
    const [floor] = made.floors
    floor!.walls = [
      wall('s', [4, 0], [10, 0]),
      wall('e', [10, 0], [10, 6]),
      wall('n', [10, 6], [0, 6]),
      wall('w', [0, 6], [0, -4]),
      wall('ws', [0, -4], [4, -4]),
      wall('we', [4, -4], [4, 0]),
      wall('mid', [0, 0], [4, 0], [], { exterior: false, thickness: 0.12 }),
    ]
    floor!.rooms = [
      {
        id: 'main',
        name: 'Main',
        outline: [
          [0, 0],
          [10, 0],
          [10, 6],
          [0, 6],
        ],
        floor: 'floor',
        walls: 'main',
      },
      {
        id: 'wing',
        name: 'Wing',
        outline: [
          [0, -4],
          [4, -4],
          [4, 0],
          [0, 0],
        ],
        floor: 'floor',
        walls: 'wing',
      },
    ]
    made.roofs = [
      gable('main-roof', [-0.15, -0.15, 10.15, 6.15], 'x'),
      gable('wing-roof', [-0.15, -4.15, 4.15, -0.15], 'y'),
    ]
  })

interface Triangle {
  /** Corners in plan coordinates. */
  corners: THREE.Vector3[]
  normal: THREE.Vector3
  uv: THREE.Vector2[]
  area: number
  material: string
}

function triangles(root: THREE.Object3D, instanced = false): Triangle[] {
  const out: Triangle[] = []
  // The leaf of a door has a place of its own.
  root.updateWorldMatrix(true, true)
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || (object instanceof THREE.InstancedMesh && !instanced)) return
    const { position, normal, uv } = object.geometry.attributes
    for (let i = 0; i < position!.count; i += 3) {
      const at = (attribute: THREE.BufferAttribute, k: number) => {
        const v = new THREE.Vector3().fromBufferAttribute(attribute, k)
        if (attribute === normal) v.transformDirection(object.matrixWorld)
        else v.applyMatrix4(object.matrixWorld)
        return new THREE.Vector3(v.x, -v.z, v.y)
      }
      const corners = [0, 1, 2].map((k) => at(position as THREE.BufferAttribute, i + k))
      const [a, b, c] = corners as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      out.push({
        corners,
        normal: at(normal as THREE.BufferAttribute, i),
        uv: [0, 1, 2].map((k) => new THREE.Vector2().fromBufferAttribute(uv as THREE.BufferAttribute, i + k)),
        area: b.clone().sub(a).cross(c.clone().sub(a)).length() / 2,
        material: (object.material as THREE.Material).name,
      })
    }
  })
  return out
}

function part(root: THREE.Object3D, id: string): THREE.Object3D {
  let found: THREE.Object3D | undefined
  root.traverse((object) => {
    if (object.userData.id === id) found ??= object
  })
  if (!found) throw new Error(`No part "${id}"`)
  return found
}

const has = (root: THREE.Object3D, id: string) => {
  let found = false
  root.traverse((object) => (found ||= object.userData.id === id))
  return found
}
const total = (list: Triangle[]) => list.reduce((sum, t) => sum + t.area, 0)
const top = (list: Triangle[]) => Math.max(...list.flatMap((t) => t.corners.map((c) => c.z)))
const facing = (list: Triangle[], x: number, y: number) =>
  list.filter((t) => t.normal.dot(new THREE.Vector3(x, y, 0)) > 0.99)
const outside = (made: House) => buildStructure(made, 'outside', fakeMaterials())

/** One of each that has a curved top, in the four walls and in one across the room. */
const curved = (): Wall[] => [
  wall('s', [0, 0], [8, 0], [
    opening('half', 1.5, { arch: 0.6, shutters: 'green' }),
    opening('front', 4, { type: 'door', sill: 0, height: 2.2, arch: 0.7 }),
    opening('flat', 6.5, { arch: 0.15, panes: 2, shutters: 'green' }),
  ]),
  wall('e', [8, 0], [8, 6], [
    opening('disc', 1.5, { width: 1, round: 0.5 }),
    opening('terrace', 4, { type: 'glassdoor', sill: 0, height: 2.1, panes: 1, arch: 0.8 }),
  ]),
  wall('n', [8, 6], [0, 6], [opening('soft', 3, { round: 0.2 })]),
  wall('w', [0, 6], [0, 0]),
  wall('mid', [4, 0], [4, 6], [
    opening('inner', 1.5, { type: 'door', sill: 0, width: 0.9, height: 2, arch: 0.45 }),
    opening('through', 4, { type: 'passage', sill: 0, width: 1.6, height: 2.2, round: 0.4 }),
  ], { exterior: false, thickness: 0.12 }),
] // prettier-ignore

const variants: [string, House][] = [
  ['the example', house],
  ['an L-shaped house', lShape()],
  ['a box without a roof', box()],
  ['a hip roof', box((h) => (h.roofs = [gable('r', [-0.15, -0.15, 8.15, 6.15], 'x', { type: 'hip' })]))],
  ...(['mansard', 'gambrel', 'barrel'] as const).map((type): [string, House] => [
    `a ${type} roof`,
    box((h) => (h.roofs = [gable('r', [-0.15, -0.15, 8.15, 6.15], 'x', { type, pitch: type === 'barrel' ? 60 : 25 })])),
  ]),
  ['a shed roof', box((h) => (h.roofs = [gable('r', [-0.15, -0.15, 8.15, 6.15], 'x', { type: 'shed', pitch: 12 })]))],
  ['arches and round windows', box((h) => (h.floors[0]!.walls = curved()))],
  [
    'slanted walls',
    box((h) => {
      h.floors[0]!.walls = [
        wall('a', [0, 0], [8, 1], [opening('win', 3)]),
        wall('b', [8, 1], [4, 6]),
        wall('c', [4, 6], [0, 0]),
      ]
      h.floors[0]!.rooms[0]!.outline = [
        [0, 0],
        [8, 1],
        [4, 6],
      ]
      h.roofs = [gable('r', [-0.3, -0.3, 8.3, 6.3], 'x', { items: [] })]
    }),
  ],
]

describe('geometry', () => {
  for (const [name, made] of variants) {
    for (const view of ['outside', ...made.floors.map((f) => f.id)]) {
      for (const season of ['summer', 'winter'] as const) {
        test(`${name}, ${view}, ${season}: clean triangles`, () => {
          const scene = { ...made.scene, season }
          for (const t of triangles(buildStructure({ ...made, scene }, view, fakeMaterials()), true)) {
            const numbers = [...t.corners, t.normal].flatMap((v) => [v.x, v.y, v.z])
            expect([...numbers, ...t.uv.flatMap((v) => [v.x, v.y])].every(Number.isFinite)).toBe(true)
            expect(t.area).toBeGreaterThan(1e-8)
            expect(t.normal.length()).toBeCloseTo(1, 4)
          }
        })
      }
    }
  }

  test('UVs are metres', () => {
    for (const t of triangles(outside(house))) {
      const [a, b, c] = t.uv as [THREE.Vector2, THREE.Vector2, THREE.Vector2]
      const size = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
      // Large faces only: tiny ones and the snow's rounded edges are not textured visibly.
      if (t.area < 0.02 || t.material === 'snow') continue
      expect(size / t.area).toBeCloseTo(1, 1)
    }
  })

  test('few draw calls, quickly built', () => {
    let meshes = 0
    const lib = fakeMaterials()
    outside(house).traverse((o) => (meshes += o instanceof THREE.Mesh ? 1 : 0))
    expect(meshes).toBeLessThan(230)
    expect(buildStructure(house, 'upper', lib).children.length).toBeGreaterThan(10)
  })
})

describe('walls', () => {
  test('the facade is the wall without its window', () => {
    const facade = facing(triangles(part(outside(box()), 's')), 0, -1).filter((t) => t.material === 'outside')
    // From outer corner to outer corner.
    expect(total(facade)).toBeCloseTo(8.3 * 2.5 - 1.2, 4)
    const xs = facade.flatMap((t) => t.corners.map((c) => c.x))
    expect(Math.min(...xs)).toBeCloseTo(-0.15, 5)
    expect(Math.max(...xs)).toBeCloseTo(8.15, 5)
  })

  test('the inside has the surface of the room', () => {
    const inner = facing(triangles(part(outside(box()), 's')), 0, 1).filter((t) => t.corners[0]!.y > 0.1)
    expect(new Set(inner.map((t) => t.material))).toEqual(new Set(['inside']))
    expect(total(inner)).toBeCloseTo(7.7 * 2.5 - 1.2, 4)
  })

  test('each side of an inner wall belongs to its room', () => {
    const built = triangles(part(outside(lShape()), 'mid'))
    expect(new Set(facing(built, 0, 1).map((t) => t.material))).toEqual(new Set(['main']))
    expect(new Set(facing(built, 0, -1).map((t) => t.material))).toEqual(new Set(['wing']))
  })

  test('one wall along several rooms and the garage', () => {
    const built = triangles(part(outside(house), 'g-east'))
    const kitchen = facing(built, -1, 0).filter((t) => t.corners.every((c) => c.y < 4.4 && c.x < 9.9))
    expect(new Set(kitchen.map((t) => t.material))).toEqual(new Set(['#e3ead9']))
    const garage = facing(built, 1, 0).filter((t) => t.corners.every((c) => c.y > 1.2 && c.y < 6.8 && c.z < 2.7))
    expect(new Set(garage.map((t) => t.material))).toEqual(new Set(['#e4e2dc']))
    const free = facing(built, 1, 0).filter((t) => t.corners.every((c) => c.y < 0.9 && c.z > 0.16))
    expect(new Set(free.map((t) => t.material))).toEqual(new Set(['plaster:#f3e6c8']))
  })

  test('the gable reaches the ridge, the eaves walls the eaves', () => {
    const made = box((h) => (h.roofs = [gable('r', [-0.15, -0.15, 8.15, 6.15], 'x')]))
    const built = outside(made)
    expect(top(triangles(part(built, 'e')))).toBeCloseTo(2.65 + 3.15, 4)
    expect(top(facing(triangles(part(built, 's')), 0, -1))).toBeCloseTo(2.65, 4)
    // Eaves walls follow the slope inwards.
    expect(top(facing(triangles(part(built, 's')), 0, 1))).toBeCloseTo(2.65 + 0.3, 4)
  })

  test('an L-shaped house has two gables and closed corners', () => {
    const built = outside(lShape())
    expect(top(triangles(part(built, 'e')))).toBeCloseTo(2.65 + 3.15, 4)
    expect(top(triangles(part(built, 'ws')))).toBeCloseTo(2.65 + 2.15, 4)
    // At the inner corner the faces meet, at the outer ones they reach around.
    const xs = (id: string, x: number, y: number) => {
      const face = facing(triangles(part(built, id)), x, y).filter((t) => t.material === 'outside')
      const along = face.flatMap((t) => t.corners.map((c) => (x === 0 ? c.x : c.y)))
      return [Math.min(...along), Math.max(...along)]
    }
    expect(xs('s', 0, -1)[0]).toBeCloseTo(4.15, 5)
    expect(xs('we', 1, 0)[1]).toBeCloseTo(-0.15, 5)
    expect(xs('ws', 0, -1)[0]).toBeCloseTo(-0.15, 5)
  })

  test('the roofs of an L-shaped house do not run into each other', () => {
    const built = triangles(part(outside(lShape()), 'wing-roof')).filter((t) => t.material === 'tiles')
    // The wing's ridge ends in the main slope: 45°, so as far inside as it is high.
    const north = Math.max(...built.flatMap((t) => t.corners.map((c) => c.y)))
    expect(north).toBeGreaterThan(1.8)
    expect(north).toBeLessThan(2.3)
  })

  test('nothing sticks out of the roof', () => {
    const made = box((h) => {
      h.roofs = [gable('r', [-0.15, -0.15, 8.15, 6.15], 'x')]
      h.floors[0]!.walls[1]!.openings = [opening('high', 1, { sill: 2.2, height: 2 })]
    })
    const built = outside(made)
    for (const id of ['s', 'e', 'n', 'w', 'high']) {
      for (const { corners } of triangles(part(built, id))) {
        for (const c of corners) expect(c.z).toBeLessThan(2.65 + Math.min(c.y + 0.15, 6.15 - c.y) + 1e-3)
      }
    }
  })
})

test('a gable or hip roof without a pitch is one level slope, and the walls end at it', () => {
  for (const type of ['gable', 'hip', 'shed'] as const) {
    const roof = gable('r', [-0.15, -0.15, 8.15, 6.15], 'x', { type, pitch: 0 })
    expect(roofPolygons(roof).map(({ outline }) => area(outline))).toEqual([expect.closeTo(9.1 * 7.1)])
    const built = outside(box((h) => (h.roofs = [roof])))
    const tiles = triangles(part(built, 'r')).filter((t) => t.material === 'tiles' && t.normal.z > 0.99)
    expect(total(tiles)).toBeCloseTo(9.1 * 7.1, 4)
    for (const id of ['s', 'e', 'n', 'w']) expect(top(triangles(part(built, id)))).toBeCloseTo(2.65, 6)
  }
})

describe('roofs steep below and flatter above', () => {
  const rect: Roof['rect'] = [-0.15, -0.15, 8.15, 6.15]
  const kinked = (type: Roof['type'], more: Partial<Roof> = {}) => gable('r', rect, 'x', { type, pitch: 25, ...more })
  const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)
  const under = (roof: Roof, x: number, y: number) => roofHeight(roof, x, y) - roof.eaves

  test('are as high as their two pitches say', () => {
    const gambrel = kinked('gambrel', { steep: 60, kink: 1.5 })
    const at = 1.5 / tan(60)
    expect(under(gambrel, 4, -0.15)).toBeCloseTo(0, 6)
    expect(under(gambrel, 4, -0.15 + at)).toBeCloseTo(1.5, 6)
    expect(under(gambrel, 4, 3)).toBeCloseTo(1.5 + (3.15 - at) * tan(25), 6)
    // Upright gables here, a slope there.
    expect(under(gambrel, -0.15, 3)).toBeCloseTo(under(gambrel, 4, 3), 6)
    expect(under({ ...gambrel, type: 'mansard' }, -0.15, 3)).toBeCloseTo(0, 6)
    const flat = kinked('mansard', { pitch: 0 })
    expect(under(flat, 4, 3)).toBeCloseTo(2.2, 6)
    expect(under(flat, 2, 2)).toBeCloseTo(2.2, 6)
    expect(roofPolygons(flat)).toHaveLength(5)
    // The arc of a circle.
    const barrel = kinked('barrel', { pitch: 60 })
    const radius = 3.15 / Math.sin(Math.PI / 3)
    expect(under(barrel, 4, 3)).toBeCloseTo(radius * 0.5, 6)
  })

  test('cover the house without a gap', () => {
    for (const type of ['mansard', 'gambrel', 'barrel'] as const) {
      for (const pitch of [0, 25, 60]) {
        const roof = kinked(type, { pitch })
        const [w, s, e, n] = roofFootprint(roof)
        const sum = roofPolygons(roof).reduce((all, { outline }) => all + area(outline), 0)
        expect(sum).toBeCloseTo((e - w) * (n - s), 6)
      }
    }
  })

  test('hang only a little over the walls at their eaves', () => {
    const [w, s] = roofFootprint(kinked('gambrel', { overhang: 0.5 }))
    expect(w).toBeCloseTo(-0.65, 6)
    expect(roofHeight(kinked('gambrel', { overhang: 0.5 }), 4, s)).toBeCloseTo(2.65 - 0.25, 6)
  })

  test('the walls under them end at them, snow lies on the flat part only', () => {
    for (const type of ['mansard', 'gambrel', 'barrel'] as const) {
      const roof = kinked(type, { pitch: type === 'barrel' ? 70 : 25 })
      const made = box((h) => {
        h.roofs = [roof]
        h.scene.season = 'winter'
      })
      const built = outside(made)
      const highest = under(roof, 4, 3) + 2.65
      expect(top(triangles(part(built, 'e')))).toBeCloseTo(type === 'mansard' ? 2.65 + 0.3 * tan(70) : highest, 2)
      for (const id of ['s', 'e', 'n', 'w'])
        for (const { corners } of triangles(part(built, id)))
          for (const c of corners) expect(c.z).toBeLessThan(roofHeight(roof, c.x, c.y) + 1e-3)
      const snow = triangles(part(built, 'r')).filter((t) => t.material === 'snow')
      expect(snow.length).toBeGreaterThan(0)
      for (const { corners } of snow) for (const c of corners) expect(c.z).toBeGreaterThan(2.65 + 0.7)
    }
  })

  test('a wing with one runs on into the main roof', () => {
    const made = lShape()
    const [main, wing] = made.roofs as [Roof, Roof]
    const joined = joinRoofs([main, { ...wing, type: 'gambrel', pitch: 25, steep: 60, kink: 1 }])
    expect(joined[1]!.rect[3]).toBeGreaterThan(wing.rect[3] + 0.5)
  })
})

describe('openings', () => {
  test('glass glows in the evening', () => {
    const at = (time: 'day' | 'evening') => {
      const lit = box((h) => (h.scene.time = time))
      return triangles(part(outside(lit), 'win')).map((t) => t.material)
    }
    expect(at('day')).toContain('glass')
    expect(at('evening')).toContain('glass-lit')
  })

  test('every opening can be picked', () => {
    const built = outside(house)
    for (const w of house.floors.flatMap((f) => f.walls)) {
      for (const o of w.openings) expect(part(built, o.id).userData.kind).toBe('opening')
    }
  })

  test('open shutters stay beside the window and off the next one', () => {
    const made = box((h) => {
      h.floors[0]!.walls[0]!.openings = [
        opening('a', 2, { shutters: 'green' }),
        opening('b', 4.2, { shutters: 'green' }),
      ]
    })
    const xs = triangles(part(outside(made), 'a'))
      .filter((t) => t.material === 'green')
      .flatMap((t) => t.corners.map((c) => c.x))
    expect(xs.some((x) => x > 1.4 && x < 2.6)).toBe(false)
    expect(Math.max(...xs)).toBeLessThan(3.1)
  })
})

describe('arches and round corners', () => {
  const made = box((h) => (h.floors[0]!.walls = curved()))
  const built = outside(made)
  const each = made.floors[0]!.walls.flatMap((w) => w.openings.map((o) => [o.id, o, w] as const))
  const holes = (w: Wall) => w.openings.reduce((sum, o) => sum + Math.abs(area(outlineOf(o))), 0)

  test('take as much out of the wall as their shape has', () => {
    const disc = Math.abs(area(outlineOf(each.find(([id]) => id === 'disc')![1])))
    expect(disc).toBeGreaterThan(Math.PI * 0.25 * 0.98)
    expect(disc).toBeLessThan(Math.PI * 0.25)
    for (const [id, x, y, length] of [
      ['s', 0, -1, 8.3],
      ['e', 1, 0, 6.3],
      ['n', 0, 1, 8.3],
    ] as const) {
      const face = facing(triangles(part(built, id)), x, y).filter((t) => t.material === 'outside')
      expect(total(face)).toBeCloseTo(length * 2.5 - holes(made.floors[0]!.walls.find((w) => w.id === id)!), 4)
    }
  })

  test('also two round windows whose boxes overlap', () => {
    const disc = (id: string, at: number, sill: number) => opening(id, at, { width: 1, height: 1, sill, round: 0.5 })
    const near = box((h) => (h.floors[0]!.walls[0]!.openings = [disc('a', 3, 0.2), disc('b', 3.75, 0.95)]))
    const face = facing(triangles(part(outside(near), 's')), 0, -1).filter((t) => t.material === 'outside')
    expect(total(face)).toBeCloseTo(8.3 * 2.5 - 2 * area(outlineOf(disc('a', 0, 0.2))), 4)
  })

  test('are as wide and high as the opening says, with one side that turns up', () => {
    for (const [, o] of each) {
      const points = outlineOf(o)
      expect(area(points)).toBeGreaterThan(0)
      const [xs, zs] = [points.map((p) => p[0]), points.map((p) => p[1])]
      expect(Math.max(...xs)).toBeCloseTo(o.width / 2, 5)
      expect(Math.min(...xs)).toBeCloseTo(-o.width / 2, 5)
      expect(Math.min(...zs)).toBeCloseTo(0, 5)
      expect(Math.max(...zs)).toBeCloseTo(o.height, 5)
    }
  })

  test('nothing of a door, a frame or a pane is outside the arch', () => {
    for (const [id, o, w] of each) {
      if (o.type === 'passage') continue
      const shape = outlineOf(o)
      const [ox, oy] = w.from
      const [dx, dy] = [Math.sign(w.to[0] - ox), Math.sign(w.to[1] - oy)]
      for (const { corners, material } of triangles(part(built, id))) {
        if (material === 'green' || material === 'stone') continue
        for (const c of corners) {
          // Casing and sills are a little wider; a leaf that is ajar is somewhere else along the wall.
          const x = (c.x - ox) * dx + (c.y - oy) * dy - o.at
          const z = c.z - 0.15 - o.sill
          if (z < 0.02 || id === 'inner') continue
          const over = shape.some((p, i) => {
            const q = shape[(i + 1) % shape.length]!
            const [ax, az] = [q[0] - p[0], q[1] - p[1]]
            return (ax * (z - p[1]) - az * (x - p[0])) / Math.hypot(ax, az) < -0.06
          })
          expect(over).toBe(false)
        }
      }
    }
  })

  test('shutters have half the arch each, a round window no sill', () => {
    const green = triangles(part(built, 'half')).filter((t) => t.material === 'green')
    const highest = (from: number, to: number) =>
      Math.max(...green.flatMap((t) => t.corners).filter((c) => c.x > from && c.x < to).map((c) => c.z)) // prettier-ignore
    // The high side is away from the window, as when it is turned back over its hinge.
    expect(highest(0.2, 0.35)).toBeGreaterThan(highest(0.75, 0.9) + 0.2)
    const lowest = Math.min(...triangles(part(built, 'disc')).flatMap((t) => t.corners.map((c) => c.z)))
    expect(lowest).toBeCloseTo(0.15 + 0.9, 2)
  })
})

describe('the leaf of a door', () => {
  const door = (more: Partial<Opening>, wallOf = 0, turned = false) =>
    outside(
      box((h) => {
        const { walls } = h.floors[0]!
        const one = opening('door', 3, { type: 'door', width: 1, height: 2.1, sill: 0, ...more })
        // An inner wall across the room; `turned`: it runs the other way.
        if (wallOf === 1) {
          const ends: [P2, P2] = turned
            ? [
                [4, 6],
                [4, 0],
              ]
            : [
                [4, 0],
                [4, 6],
              ]
          walls.push(wall('mid', ...ends, [one], { exterior: false, thickness: 0.12 }))
          return
        }
        if (turned) [walls[0]!.from, walls[0]!.to] = [walls[0]!.to, walls[0]!.from]
        walls[0]!.openings = [one]
      }),
    )
  const spots = (root: THREE.Object3D) =>
    triangles(root)
      .flatMap(({ material, corners }) =>
        corners.map(
          (c) => `${material} ${[c.x, c.y, c.z].map((n) => (Math.round(n * 1e3) / 1e3 + 0).toFixed(3)).join()}`,
        ),
      )
      .toSorted()

  for (const [what, more, wallOf] of [
    ['front door', {}, 0],
    ['hinged on the right', { hinge: 'right' }, 0],
    ['glass door', { type: 'glassdoor', panes: 1 }, 0],
    ['between rooms', {}, 1],
    ['between rooms, hinged on the right', { hinge: 'right' }, 1],
  ] as [string, Partial<Opening>, number][])
    for (const turned of [false, true])
      test(`turns about its hinge, as the house has it when it is open: ${what}${turned ? ', other way' : ''}`, () => {
        const built = door({ ...more, open: false }, wallOf, turned)
        const { object, kind, open } = leafOf(built, 'door')!
        expect(kind).toBe('turns')
        expect(object.rotation.y).toBeCloseTo(0)
        const shut = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3())
        // It fills the frame, thin as it is, and its hinge is at one end of it.
        const [wide, thick] = wallOf ? [shut.z, shut.x] : [shut.x, shut.z]
        expect(wide).toBeGreaterThan(0.85)
        expect(thick).toBeLessThan(0.25)
        const local = new THREE.Box3().setFromObject(object).translate(object.position.clone().negate())
        const [low, high] = wallOf ? [local.min.z, local.max.z] : [local.min.x, local.max.x]
        expect(Math.min(-low, high)).toBeLessThan(0.02)

        const closed = spots(built)
        open(1)
        expect(spots(built)).toEqual(spots(door({ ...more, open: true }, wallOf, turned)))
        const angle = object.rotation.y
        expect(Math.abs(angle)).toBeGreaterThan(1.3)
        expect(Math.abs(angle)).toBeLessThan(Math.PI / 2)
        open(0.5)
        expect(object.rotation.y).toBeCloseTo(angle / 2)
        open(0)
        expect(spots(built)).toEqual(closed)
        open(1)
        // The front door goes into the house: north, on the plan.
        if (!wallOf) expect(new THREE.Box3().setFromObject(object).min.z).toBeLessThan(-0.8)
        // Whoever clicks it means the door.
        expect(object.userData.id).toBeUndefined()
        expect(object.parent!.userData).toEqual({ id: 'door', kind: 'opening' })
      })

  test('is hinged on the side the house says, seen from outside', () => {
    for (const turned of [false, true]) {
      const x = (hinge?: 'left' | 'right') =>
        leafOf(door({ ...(hinge && { hinge }) }, 0, turned), 'door')!.object.position.x
      const middle = 3 + (turned ? 2 : 0)
      expect([x('left') < middle, x('right') > middle, x() < middle]).toEqual([true, true, true])
    }
  })

  test('stands as far open as the house has it, ajar between rooms', () => {
    const share = (more: Partial<Opening>, wallOf: number) => {
      const { object, open } = leafOf(door(more, wallOf), 'door')!
      const now = object.rotation.y
      open(1)
      return now / object.rotation.y
    }
    expect([share({}, 0), share({ open: true }, 0), share({ open: false }, 1)]).toEqual([0, 1, 0])
    expect(share({}, 1)).toBeGreaterThan(0.2)
    expect(share({}, 1)).toBeLessThan(0.9)
  })

  const boxOf = (one: THREE.Object3D) => {
    one.updateWorldMatrix(true, true)
    return new THREE.Box3().setFromObject(one)
  }
  /** As a host has it that puts every part around a middle of its own: all in it moved, and the part back. */
  const recentred = (built: THREE.Object3D) => {
    const part = built.getObjectByProperty('name', 'door')!
    const by = new THREE.Vector3(1.5, -0.7, 2)
    for (const child of part.children) child.position.sub(by)
    part.position.add(by)
    return built
  }
  // The south wall is 0.3 m thick, its outer face at z = 0.15 and its inner one at -0.15.
  for (const turned of [false, true])
    test(`slides behind the pane beside it${turned ? ', other way' : ''}`, () => {
      const built = recentred(door({ type: 'glassdoor', panes: 3, width: 2.4, open: false }, 0, turned))
      const { object, kind, open } = leafOf(built, 'door')!
      expect(kind).toBe('slides')
      const closed = spots(built)
      const shut = boxOf(object)
      const pane = shut.max.x - shut.min.x
      expect(pane).toBeGreaterThan(0.7)
      expect(pane).toBeLessThan(0.8)
      const moved = (share: number) => {
        open(share)
        const { min, max } = boxOf(object)
        expect([max.y, max.x - min.x, max.z - min.z]).toEqual([
          expect.closeTo(shut.max.y),
          expect.closeTo(pane),
          expect.closeTo(shut.max.z - shut.min.z),
        ])
        return [(min.x - shut.min.x) * (turned ? 1 : -1), shut.max.z - max.z]
      }
      const [along, into] = moved(1) as P2
      expect(spots(built)).toEqual(spots(door({ type: 'glassdoor', panes: 3, width: 2.4, open: true }, 0, turned)))
      expect(along).toBeCloseTo(pane, 1)
      // Behind the other one, not in it.
      expect(into).toBeGreaterThan(0.08)
      expect(moved(0.5)).toEqual([expect.closeTo(along / 2), expect.closeTo(into)])
      open(0)
      expect(spots(built)).toEqual(closed)
    })

  for (const turned of [false, true])
    test(`goes up under the ceiling and never sticks out, for a garage${turned ? ', other way' : ''}`, () => {
      const more = { type: 'garage', width: 2.5, height: 2.1 } as const
      const built = recentred(door({ ...more, open: false }, 0, turned))
      const { object, kind, open } = leafOf(built, 'door')!
      expect(kind).toBe('lifts')
      const closed = spots(built)
      const shut = boxOf(object)
      expect(shut.max.y - shut.min.y).toBeGreaterThan(2)
      let low = shut.min.y
      for (const share of [0.1, 0.3, 0.5, 0.8, 1]) {
        open(share)
        const { min, max } = boxOf(object)
        expect(max.y).toBeLessThan(shut.max.y + 1e-6)
        expect(max.z).toBeLessThan(shut.max.z + 1e-6)
        expect([min.x, max.x]).toEqual([expect.closeTo(shut.min.x), expect.closeTo(shut.max.x)])
        // So far open as it says.
        expect(Math.abs(min.y - shut.min.y - share * (shut.max.y - shut.min.y))).toBeLessThan(0.1)
        low = min.y
      }
      // All of the way is free, and it lies in the house.
      expect(low).toBeGreaterThan(shut.max.y - 0.15)
      expect(boxOf(object).min.z).toBeLessThan(-1.9)
      expect(spots(built)).toEqual(spots(door({ ...more, open: true }, 0, turned)))
      open(0)
      expect(spots(built)).toEqual(closed)
    })

  test('of a garage is not in a floor that is cut open once it is up', () => {
    const made = (open: boolean) => {
      const h = box(
        (h) =>
          (h.floors[0]!.walls[0]!.openings = [
            opening('door', 3, { type: 'garage', width: 2.5, height: 2.1, sill: 0, open }),
          ]),
      )
      return leafOf(buildStructure(h, h.floors[0]!.id, fakeMaterials()), 'door')!
    }
    expect([made(false).object.visible, made(true).object.visible]).toEqual([true, false])
    const { object, open } = made(true)
    open(0.2)
    expect(object.visible).toBe(true)
  })

  test('is only where something opens', () => {
    for (const more of [{ type: 'window' }, { type: 'window', panes: 2 }, { type: 'passage' }])
      expect(leafOf(door(more as Partial<Opening>), 'door')).toBeUndefined()
    expect(leafOf(door({}), 's')).toBeUndefined()
  })
})

test('nothing at a window under a slope is above the roof', () => {
  const made = box((h) => {
    const floor = h.floors[0]!
    floor.height = 5
    // The left one is cut by the slope, the shutters of the other a little too high for it.
    const cut = opening('cut', 1.3, { width: 1, sill: 0.3, height: 2.2, panes: 1 })
    const whole = opening('whole', 3, { height: 2.35 })
    floor.walls[1]!.openings = [cut, whole].map((one) => ({ ...one, shutters: 'green' }))
    h.roofs = [gable('roof', [0, 0, 8, 6], 'x', { eaves: 1.2 })]
  })
  const built = outside(made)
  for (const id of ['cut', 'whole']) {
    const corners = triangles(part(built, id)).flatMap((t) => t.corners)
    for (const { y, z } of corners) expect(z).toBeLessThan(1.2 + Math.min(y, 6 - y) + 0.02)
  }
  const green = (id: string) => triangles(part(built, id)).filter((t) => t.material === 'green').length > 0
  expect([green('cut'), green('whole')]).toEqual([false, true])
  // The handle is on the pane, whose middle is lower there.
  const metal = triangles(part(built, 'cut')).filter((t) => t.material === '#b9b7b0')
  expect(metal.length).toBeGreaterThan(0)
})

test('no steps go through a terrace', () => {
  const door = opening('door', 3, { type: 'glassdoor', sill: 0, height: 2.1 })
  const steps = (open: boolean) => {
    const made = box((h) => {
      const floor = h.floors[0]!
      floor.elevation = 0.5
      floor.walls[1]!.openings = [door]
      const outline: P2[] = [
        [8, 0],
        [11, 0],
        [11, 6],
        [8, 6],
      ]
      if (open) floor.rooms.push({ id: 'deck', name: 'Deck', outline, floor: 'planks', walls: '#fff', open })
    })
    return Math.min(...triangles(part(outside(made), 'door')).flatMap((t) => t.corners.map((c) => c.z)))
  }
  expect(steps(false)).toBeLessThan(0)
  expect(steps(true)).toBeGreaterThan(0.4)
})

describe('views', () => {
  test('a floor is cut open', () => {
    const built = buildStructure(house, 'ground', fakeMaterials())
    for (const w of house.floors[0]!.walls) {
      expect(top(triangles(part(built, w.id)))).toBeLessThanOrEqual(0.15 + CUT_HEIGHT + 1e-5)
      for (const o of w.openings) {
        if (!has(built, o.id)) continue
        expect(top(triangles(part(built, o.id)))).toBeLessThanOrEqual(0.15 + CUT_HEIGHT + 1e-5)
      }
    }
    for (const id of ['u-south', 'bedroom', 'main-roof', 'garage-roof', 'child-window'])
      expect(has(built, id)).toBe(false)
  })

  test('from upstairs the garage keeps its roof', () => {
    const built = buildStructure(house, 'upper', fakeMaterials())
    expect(has(built, 'garage-roof')).toBe(true)
    expect(has(built, 'main-roof')).toBe(false)
    expect(has(built, 'g-south')).toBe(true)
    expect(top(triangles(part(built, 'u-south')))).toBeLessThanOrEqual(3 + CUT_HEIGHT + 1e-5)
  })

  test('the floors join without a gap', () => {
    const built = outside(house)
    const lower = top(facing(triangles(part(built, 'g-south')), 0, -1))
    const upper = facing(triangles(part(built, 'u-south')), 0, -1).flatMap((t) => t.corners.map((c) => c.z))
    expect(lower).toBeCloseTo(3, 5)
    expect(Math.min(...upper)).toBeCloseTo(3, 5)
  })
})

test('a storey longer than the one above ends below it everywhere', () => {
  const box = (w: number, s: number, e: number, n: number): P2[] => [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]
  const around = (id: string, outline: P2[]) => outline.map((p, i) => wall(`${id}-${i}`, p, outline[(i + 1) % 4]!))
  const room = (id: string, outline: P2[]) => ({ id, name: id, outline, floor: 'parquet', walls: '#fff' })
  const set: House = {
    ...house,
    floors: [
      {
        id: 'low',
        name: 'low',
        height: 2.5,
        walls: around('l', box(0, 0, 10, 8)),
        rooms: [room('a', box(0, 0, 10, 8))],
      },
      {
        id: 'high',
        name: 'high',
        height: 2.5,
        walls: around('h', box(0, 0, 6, 8)),
        rooms: [room('b', box(0, 0, 6, 8)), { ...room('deck', box(6, 0, 10, 8)), open: true }],
      },
    ],
    roofs: [gable('over', [-0.15, -0.15, 6.15, 8.15], 'y', { eaves: 5.5 })],
    objects: [],
  }
  const next = floorElevation(set, 'high')
  for (const view of ['high', 'outside']) {
    const built = buildStructure(set, view, fakeMaterials())
    for (const w of set.floors[0]!.walls) expect(top(triangles(part(built, w.id)))).toBeLessThanOrEqual(next + 1e-5)
  }
  expect(top(facing(triangles(part(outside(set), 'l-0')), 0, -1))).toBeCloseTo(next, 5)
})

test('a lean-to below a gable leaves the gable roof as it is', () => {
  const roof = { overhang: 0.3, surface: 'rooftiles', items: [] }
  const main: Roof = { ...roof, id: 'main', type: 'gable', rect: [0, 0, 10, 8], eaves: 6, pitch: 40, ridge: 'x' }
  for (const pitch of [10, 0.0001]) {
    const shed: Roof = { ...roof, id: 'shed', type: 'shed', rect: [10, 1, 14, 7], eaves: 2.5, pitch, fall: 'west' }
    expect(joinRoofs([main, shed])[0]!.rect).toEqual(main.rect)
  }
})

test('a gable roof does not run out over a lower one, and a wing keeps its roof in the view above it', () => {
  const main = gable('main', [0, 0, 8, 6], 'x', { eaves: 5.4, pitch: 35 })
  const garage = gable('garage', [8, 0, 12, 5], 'y', { eaves: 2.75, pitch: 30 })
  expect(joinRoofs([main, garage])[0]!.rect).toEqual(main.rect)
  const made = lShape()
  const [main2, wing] = joinRoofs(made.roofs)
  expect(main2!.rect).toEqual(made.roofs[0]!.rect)
  expect(wing!.rect[3]).toBeGreaterThan(1)
  const [low] = made.floors
  made.floors.push({ id: 'high', name: 'High', height: 2.4, walls: [], rooms: [{ ...low!.rooms[0]!, id: 'loft' }] })
  const built = buildStructure(made, 'high', fakeMaterials())
  expect([has(built, 'main-roof'), has(built, 'wing-roof')]).toEqual([false, true])
  expect(Math.max(...triangles(part(built, 'wing-roof')).flatMap((t) => t.corners.map((c) => c.y)))).toBeLessThan(0.5)
})

test('the stairs come up through a hole in the floor above', () => {
  const house = testHouse('de')
  const stairs = house.objects.find((o) => o.type === 'stairs')!
  const upper = house.floors[1]!
  const under = (x: number, y: number, view: string, among = house) => {
    const group = buildStructure(among, view, new MaterialLibrary(among))
    group.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, floorElevation(house, upper.id) + 1, -y),
      new THREE.Vector3(0, -1, 0),
      0,
      1.1,
    )
    return ray.intersectObject(group, true).length > 0
  }
  const [x, y] = stairs.position
  expect(under(x, y, upper.id)).toBe(false)
  expect(under(x, y, 'outside')).toBe(false)
  expect(under(x + 1.2, y, upper.id)).toBe(true)
  const without = { ...house, objects: house.objects.filter((o) => o !== stairs) }
  expect(under(x, y, upper.id, without)).toBe(true)
  const chair = { op: 'add', to: 'objects', item: { type: 'chair', floor: upper.id, position: [x, y] } }
  expect(applyOps(house, [chair]).warnings.join()).toContain('over the opening the stairs come up through')
})

test('the house one sees through: whole walls, nothing solid but the floor on view, no shadows', () => {
  for (const view of ['outside', 'ground', 'upper']) {
    const group = buildSeeThrough(house, view, fakeMaterials())
    const box = new THREE.Box3().setFromObject(group)
    // Not cut open at 1.3 m
    expect(box.max.y - box.min.y).toBeGreaterThan(2.4)
    group.traverse((node) => {
      expect(node.castShadow).toBe(false)
      if (!(node instanceof THREE.Mesh)) return
      const pale = (node.material as THREE.Material).transparent
      let above: THREE.Object3D | null = node
      while (above && !above.userData.id) above = above.parent
      if (view === 'outside' || above?.userData.kind !== 'room') expect(pale).toBe(true)
    })
  }
})

test('down the stairs to a cellar one sees the cellar, not the grass over it', () => {
  const box: P2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  const deep = applyOps(house, [
    { op: 'add', to: 'floors', item: { id: 'cellar', height: 2.2, elevation: -2.3 } },
    { op: 'add', to: 'cellar', item: { kind: 'room', id: 'c-room', outline: box } },
    { op: 'add', to: 'cellar', item: { type: 'stairs', id: 'c-stairs', position: [1.5, 5.5], rotation: 0 } },
  ]).house
  const group = buildStructure(deep, 'ground', fakeMaterials())
  group.updateMatrixWorld(true)
  const seen = (x: number, y: number) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 1, -y), new THREE.Vector3(0, -1, 0))
    return ray.intersectObject(group, true)[0]!.point.y
  }
  expect(seen(1.5, 5.5)).toBeCloseTo(-2.3)
  expect(seen(1.5, 2)).toBeCloseTo(0.15)
  expect(seen(-6, 20)).toBeCloseTo(0)
})

test('what is shared by all houses is known, so that a view that goes can let go of it', () => {
  const found = new Set<unknown>()
  for (const view of ['outside', 'ground']) {
    buildSeeThrough(house, view, fakeMaterials()).traverse((node) => {
      if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments) found.add(node.material)
    })
  }
  expect(found.size).toBe(4)
  expect([...found].filter((material) => !shared.has(material as THREE.Material))).toEqual([])
})

test('a storey without walls and rooms is built without a complaint, in a house and in a flat', () => {
  const said = spyOn(console, 'error').mockImplementation(() => {})
  try {
    const flat = blankFlat('Flat', 2, { floor: 'Flat', room: 'Room', stairwell: 'Stairs', balcony: 'Balcony' })
    const below = { id: 'bare', name: 'Bare', height: 2.5, elevation: floorElevation(flat, 'flat') - 2.75 }
    for (const one of [
      applyOps(house, [{ op: 'add', to: 'floors', item: { id: 'bare', name: 'Bare', height: 2.5 } }]).house,
      applyOps(flat, [{ op: 'add', to: 'floors', item: below }]).house,
    ]) {
      expect(one.floors.find((floor) => floor.id === 'bare')).toMatchObject({ walls: [], rooms: [] })
      for (const season of ['summer', 'winter'] as const) {
        const now = { ...one, scene: { ...one.scene, season } }
        for (const view of ['outside', ...one.floors.map((floor) => floor.id)]) {
          buildStructure(now, view, fakeMaterials())
          buildSeeThrough(now, view, fakeMaterials())
        }
      }
    }
    expect(said.mock.calls).toEqual([])
  } finally {
    said.mockRestore()
  }
})

/** What a look from one point of the plan to another meets first of what is drawn, and where. */
function look(root: THREE.Object3D, from: P3, to: P3) {
  root.updateMatrixWorld(true)
  const at = ([x, y, z]: P3) => new THREE.Vector3(x, z, -y)
  const ray = new THREE.Raycaster(at(from), at(to).sub(at(from)).normalize())
  const [hit] = ray.intersectObject(root)
  if (!hit) return undefined
  const material = ((hit.object as THREE.Mesh).material as THREE.Material).name
  return { id: hit.object.parent!.name, material, at: [hit.point.x, -hit.point.z, hit.point.y] as P3 }
}

describe('walls close where their faces do not meet', () => {
  test('of different thickness in one line', () => {
    const made = box((h) => {
      const [first, ...others] = h.floors[0]!.walls
      const thick = { ...first!, to: [4, 0] as P2, thickness: 0.4, openings: [] }
      h.floors[0]!.walls = [thick, { ...thick, id: 'thin', from: [4, 0], to: [8, 0], thickness: 0.15 }, ...others]
    })
    for (const view of ['outside', 'g']) {
      const built = buildStructure(made, view, fakeMaterials())
      const outer = look(built, [6, -2, 1.2], [4, -0.15, 1])!
      expect(outer).toMatchObject({ id: 's', material: 'outside' })
      expect(outer.at[0]).toBeCloseTo(4)
      // In the room the step has its wallpaper, below it the base goes on.
      expect(look(built, [6, 2, 1.2], [4, 0.15, 1])).toMatchObject({ id: 's', material: 'inside' })
      const base = look(built, [6, -2, 0.3], [4, -0.15, 0.1])!
      expect(base).toMatchObject({ id: 's', material: 'stone' })
      expect(base.at[0]).toBeCloseTo(4)
    }
  })

  const sides = (p: P2[]) => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const)
  const turned = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  /** Whether an outline crosses itself. */
  const crosses = (p: P2[]) =>
    sides(p).some(([a, b], i) =>
      sides(p).some(
        ([c, d], k) =>
          k > i + 1 && turned(a, b, c) * turned(a, b, d) < -1e-9 && turned(c, d, a) * turned(c, d, b) < -1e-9,
      ),
    )

  test('of different thickness at a slight bend, and at every other one', () => {
    for (const thin of [0.12, 0.15, 0.24]) {
      for (let degrees = -160; degrees <= 160; degrees += 4) {
        const angle = Math.PI + (degrees * Math.PI) / 180
        const far: P2 = [Math.cos(angle) * 8, Math.sin(angle) * 8]
        for (const back of [false, true]) {
          const walls = [
            { ...wall('thick', [0, 0], [8, 0]), thickness: 0.4 },
            { ...wall('thin', back ? far : [0, 0], back ? [0, 0] : far), thickness: thin },
          ]
          for (const one of walls)
            expect([thin, degrees, one.id, crosses(footprintOf(walls, one))]).toEqual([thin, degrees, one.id, false])
        }
      }
    }
    const bent = box((h) => {
      const thick = { ...wall('thick', [0, 0], [8, 0]), thickness: 0.4 }
      h.floors[0]!.walls = [thick, { ...wall('thin', [0, 0], [-8, 0.7]), thickness: 0.15 }]
      h.floors[0]!.rooms[0]!.outline = [
        [0, 0],
        [8, 0],
        [8, 6],
        [-8, 6],
        [-8, 0.7],
      ]
    })
    // Along the thin wall one sees the end of the thick one, and the stone below it.
    for (const [z, material] of [
      [1, 'outside'],
      [0.05, 'stone'],
    ] as const) {
      const hit = look(outside(bent), [-2, -0.17, z], [1, -0.17, z])!
      expect([z, hit.material]).toEqual([z, material])
      expect(hit.at[0]).toBeGreaterThan(0.3)
      expect(hit.at[0]).toBeLessThan(0.5)
    }
    // Under a roof the outer one goes on over a wall between rooms: closed there, too.
    bent.roofs = [gable('high', [0, -0.3, 8.3, 6.3], 'x', { type: 'shed', eaves: 4.5, pitch: 5 })]
    bent.floors[0]!.walls[1]!.exterior = false
    for (const z of [2.7, 3.8, 4.4]) {
      const hit = look(outside(bent), [-2, -0.17, z], [1, -0.17, z])!
      expect([z, hit.material]).toEqual([z, 'outside'])
      expect(hit.at[0]).toBeGreaterThan(0.3)
      expect(hit.at[0]).toBeLessThan(0.5)
    }
  })

  test('the base is closed where only it is cut short at a corner', () => {
    for (let degrees = 48; degrees < 57; degrees++) {
      const angle = (degrees * Math.PI) / 180
      const end: P2 = [Math.cos(angle) * 8, Math.sin(angle) * 8]
      const built = outside(
        box((h) => {
          h.floors[0]!.walls = [
            { ...wall('a', [0, 0], [8, 0]), thickness: 0.4 },
            { ...wall('b', [8, 0], end), thickness: 0.3 },
            { ...wall('c', end, [0, 0]), thickness: 0.3 },
          ]
          h.floors[0]!.rooms[0]!.outline = [[0, 0], [8, 0], end]
        }),
      )
      // Past the tip from both sides: nowhere one looks in between the two walls.
      for (let turn = -1.2; turn <= 1.2; turn += 0.01) {
        const way = angle / 2 + Math.PI + turn
        const hit = look(built, [Math.cos(way) * 3, Math.sin(way) * 3, 0.05], [0, 0, 0.05])!
        expect([degrees, turn, hit.material]).toEqual([degrees, turn, 'stone'])
        expect(Math.hypot(hit.at[0], hit.at[1])).toBeGreaterThan(0.15)
      }
    }
  })

  test('at a sharp corner', () => {
    const outline: P2[] = [
      [0, 0],
      [8, 0],
      [8, 8],
    ]
    const made = box((h) => {
      h.floors[0]!.walls = outline.map((p, i) => wall(`w${i}`, p, outline[(i + 1) % 3]!))
      h.floors[0]!.rooms[0]!.outline = outline
    })
    const built = outside(made)
    const angle = Math.PI / 8
    const tip = (far: number, z: number): P3 => [-Math.cos(angle) * far, -Math.sin(angle) * far, z]
    for (const [z, material] of [
      [1.4, 'outside'],
      [0.05, 'stone'],
    ] as const) {
      const hit = look(built, tip(3, z), tip(0, z))!
      expect(hit.material).toBe(material)
      expect(Math.hypot(...(hit.at.slice(0, 2) as P2))).toBeGreaterThan(0.3)
    }
    // Cut open, the tip has its cap, too.
    const above = tip(0.32, 5)
    const cut = buildStructure(made, 'g', fakeMaterials())
    expect(look(cut, above, [above[0], above[1], 0])!.at[2]).toBeCloseTo(0.15 + CUT_HEIGHT)
  })
})

describe('storeys half in the ground', () => {
  /** The box with another storey under it that reaches up to 65 cm above the garden, its windows in the base. */
  const souterrain = (thickness = 0.3) =>
    box((h) => {
      const [ground] = h.floors
      ground!.elevation = 0.9
      const walls = ground!.walls.map((one) => ({
        ...one,
        id: `c-${one.id}`,
        thickness,
        openings: [opening(`c-${one.id}-win`, 4, { width: 1, height: 0.5, sill: 1.65 })],
      }))
      h.floors.unshift({ ...ground!, id: 'low', elevation: -1.6, height: 2.25, walls })
      h.floors[0]!.rooms = ground!.rooms.map((room) => ({ ...room, id: 'store', floor: 'concrete' }))
    })

  test('their windows are seen in the base of the house', () => {
    for (const thickness of [0.2, 0.3, 0.4]) {
      const built = outside(souterrain(thickness))
      // Straight at a pane, 30 cm above the garden, from the south and the north.
      expect(look(built, [3.8, -5, 0.3], [3.8, 0, 0.3])).toMatchObject({ id: 'c-s-win', material: 'glass' })
      expect(look(built, [3.8, 11, 0.3], [3.8, 6, 0.3])).toMatchObject({ id: 'c-n-win', material: 'glass' })
      // A thicker wall stands before the base.
      if (thickness === 0.4) continue
      expect(look(built, [2, -5, 0.3], [2, 0, 0.3])).toMatchObject({ id: 's', material: 'stone' })
      // Between the base and the wall behind it the hole has sides.
      const y = -thickness / 2 - 0.005
      const side = look(built, [3.9, y, 0.4], [5, y, 0.4])!
      expect(side).toMatchObject({ id: 's', material: 'stone' })
      expect(side.at[0]).toBeCloseTo(4.5)
    }
  })

  test('a window that goes on beside the next wall of the storey above has no side in its middle', () => {
    const made = souterrain()
    const south = made.floors[1]!.walls[0]!
    const [from, to] = [south.from, south.to]
    const half: P2 = [4, from[1]]
    made.floors[1]!.walls.splice(0, 1, { ...south, to: half }, { ...south, id: 's2', from: half, to })
    const y = -0.155
    expect(look(outside(made), [3.6, y, 0.3], [5, y, 0.3])!.at[0]).toBeCloseTo(4.5)
    expect(look(outside(made), [4.4, y, 0.3], [3, y, 0.3])!.at[0]).toBeCloseTo(3.5)
  })

  test('a terrace higher than their ceiling has no sides in them, only above', () => {
    const made = souterrain()
    const outline: P2[] = [
      [2, -3],
      [6, -3],
      [6, 3],
      [2, 3],
    ]
    made.scene.zones = [{ id: 'terrace', name: 'Terrace', outline, surface: 'gravel', elevation: 0.85 }]
    const corners = triangles(part(outside(made), 'terrace')).map((t) => t.corners)
    const inside = corners.filter((c) => c.every((p) => p.y > -0.1))
    expect(inside.length).toBeGreaterThan(0)
    expect(Math.min(...inside.flat().map((c) => c.z))).toBeGreaterThan(0.6)
    // In the garden they go down to the ground.
    expect(Math.min(...corners.flat().map((c) => c.z))).toBeCloseTo(-0.05)
  })

  test('the ground is not in the cellar of a flat upstairs either', () => {
    const made = souterrain()
    made.roofs = []
    made.building = { storey: 2, storeys: 4 } as House['building']
    const ground = triangles(part(outside(made), 'ground')).flatMap((t) => [t.corners])
    const over = ground.filter((c) => {
      const [x, y] = [0, 1].map((i) => c.reduce((sum, p) => sum + (i ? p.y : p.x), 0) / 3)
      return x! > 0.2 && x! < 7.8 && y! > 0.2 && y! < 5.8
    })
    expect(over).toEqual([])
  })

  test('nothing of the garden goes through their rooms', () => {
    const made = souterrain()
    const under: P2[] = [
      [2, -3],
      [4, -3],
      [4, 3],
      [2, 3],
    ]
    made.scene.zones = [{ id: 'path', name: 'Path', outline: under, surface: 'gravel' }]
    // Nor its sides, a terrace before a window or the snow beside a path.
    const terrace: P2[] = [
      [2, -3],
      [6, -3],
      [6, 0],
      [2, 0],
    ]
    for (const [outline, elevation] of [
      [under, undefined],
      [terrace, undefined],
      [terrace, 0.45],
    ] as const) {
      const winter = structuredClone(made)
      winter.scene.season = 'winter'
      winter.scene.zones = [
        { id: 'path', name: 'Path', outline: [...outline], surface: 'gravel', ...(elevation && { elevation }) },
      ]
      const all = triangles(part(outside(winter), 'path')).flatMap((t) => t.corners)
      expect(all.length).toBeGreaterThan(0)
      expect(Math.max(...all.map((c) => c.y))).toBeLessThan(-0.13)
    }
    const down = (house: House, [x, y]: P2) => look(outside(house), [x, y, 0.5], [x, y, 0])!.material
    expect(down(made, [6, 3])).toBe('concrete')
    expect(down(made, [3, 2])).toBe('concrete')
    // Not in the depth of a window either.
    const ground = triangles(part(outside(made), 'path')).filter((t) => t.normal.z > 0.9)
    expect(Math.max(...ground.flatMap((t) => t.corners.map((c) => c.y)))).toBeCloseTo(-0.15)
    // Outside everything is as it was.
    for (const [x, y] of [
      [-0.2, 3],
      [8.2, 3],
      [6, -0.2],
      [6, 6.2],
      [90, 90],
    ] as P2[])
      expect(look(buildStructure(made, 'g', fakeMaterials()), [x, y, 5], [x, y, 0])!.material).toBe('grass')
    // Where nothing stands on such a room the lawn stays on it, and over a cellar that is wholly in the ground.
    const lid = structuredClone(made)
    lid.floors[1]!.rooms[0]!.outline = lid.floors[1]!.rooms[0]!.outline.map(([x, y]) => [Math.min(x, 5), y])
    expect(down(lid, [6, 3])).toBe('grass')
    const deep = structuredClone(made)
    deep.floors[0]!.height = 1.5
    expect(down(deep, [6, 3])).toBe('grass')
  })
})

test('the wall goes up to the frames of its windows and glass doors', () => {
  for (const type of ['window', 'glassdoor'] as const) {
    const sill = type === 'window' ? 0.9 : 0
    const built = outside(
      box((h) => (h.floors[0]!.walls[0]!.openings = [opening('win', 3, { type, sill, height: 1.5 })])),
    )
    for (const depth of [0.09, 0.104, 0.11]) {
      const from: P3 = [3.5985, depth - 0.15, 1.3]
      const hit = look(built, from, [from[0] + 1, from[1], from[2]])!
      expect(hit.at[0]).toBeCloseTo(3.6)
    }
  }
})
