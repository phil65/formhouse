import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary, SceneryBuilder, surfaceColor } from '../src/build/index.js'
import { coverOf, landSteps, lieOf, pavedIn, rowsOf } from '../src/build/scenery/land.js'
import { cutSurfaces } from '../src/build/scenery/cut.js'
import { areaOf, rect, subtract } from '../src/house/clipping.js'
import { convexPieces } from '../src/house/convex.js'
import { bounds, pointInPolygon } from '../src/house/plan.js'
import type { P2 } from '../src/house/schema.js'
import { deepOverlap, inWater } from '../src/scenery/regions.js'
import type { Region } from '../src/scenery/schema.js'
import { buildShell } from '../src/build/scenery/shell.js'
import { CSS_COLORS, splitSurface, TEXTURES } from '../src/house/surface.js'
import { farFrom } from '../src/scenery/box.js'
import { cutsOf, landAt, nearestOn } from '../src/scenery/ground.js'
import { patchesOf } from '../src/scenery/kinds.js'
import {
  checkScenery,
  describeScenery,
  GROUND_KINDS,
  type GroundKind,
  groundSurfaces,
  growScenery,
  type Grown,
  heightAt,
  HORIZONS,
  type Scenery,
  standAt,
} from '../src/scenery/index.js'
import { atOnce } from '../src/steps.js'

/** Dry: a beach would have a sea, which is another matter: test/scenery-water.test.ts. */
const file = (ground: object = {}, more: object = {}): Scenery => ({
  seed: 3,
  style: 'fachwerk',
  ground: { size: 140, hills: 3, ...ground },
  village: { houses: 8, ways: ['Mill Lane', 'Church Way'] },
  water: 'none',
  ...more,
})
const grow = async (scenery: Scenery, text?: string): Promise<Grown> => {
  const { grown, problems } = await growScenery(scenery, { styleOf: () => text })
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  return grown
}
const lib = new MaterialLibrary()
const meshes = (grown: Grown) => buildScenery(grown, lib).group.children as THREE.Mesh[]
const nameOf = ({ material }: THREE.Mesh) => (material as THREE.Material).name
const places = new Map<GroundKind, Grown>()
for (const kind of GROUND_KINDS) places.set(kind, await grow(file({ kind })))
const place = (kind: GroundKind) => places.get(kind)!

describe('the kind of ground', () => {
  test('moves no house, no way and no hill, and has trees of its own', () => {
    // What is around the houses is another matter: test/scenery-outside.test.ts.
    const { trees, ground, outside: _, ...rest } = place('meadow')
    for (const kind of GROUND_KINDS) {
      const { trees: own, ground: under, outside: __, ...others } = place(kind)
      expect(others).toEqual(rest)
      expect(under).toEqual({ ...ground, kind })
      if (kind !== 'meadow') expect(own).not.toEqual(trees)
    }
    const kinds = (kind: GroundKind) => [...new Set(place(kind).trees.map((tree) => tree.kind))].sort()
    expect(kinds('meadow')).toEqual(['fir', 'linden', 'round'])
    expect(kinds('beach')).toEqual(['palm', 'pine', 'shrub'])
    expect(kinds('snow')).toEqual(['bare', 'linden', 'snowfir'])
    expect(place('desert').trees.length).toBeLessThan(place('meadow').trees.length)
  })

  test('is a meadow without a word, as it always was; the file says how many trees', async () => {
    expect(await grow(file())).toEqual(place('meadow'))
    const bare = (ground: object, trees?: number) =>
      grow(file(ground, { outside: 'none', ...(trees !== undefined && { trees }) }))
    expect((await bare({})).trees).toHaveLength(60)
    expect((await bare({ kind: 'desert' }, 40)).trees).toHaveLength(40)
    expect((await bare({ kind: 'desert' }, 0)).trees).toEqual([])
  })

  test('is proposed by the style, over that is the look, then an option, and the file decides', async () => {
    const kindOf = async (text: string, scenery: Scenery) =>
      (await grow({ ...scenery, style: 'own.style.ts' }, `${text}\nexport default () => { throw new Error('none') }`))
        .ground
    const style = `export const ground = 'heath'`
    const option = `export const options = { ground: { type: 'string', enum: ['beach', 'snow'], default: 'beach' } }`
    const look = { values: { ground: 'snow' } }
    expect((await kindOf(style, file())).kind).toBe('heath')
    expect((await kindOf(style, file({}, { look }))).kind).toBe('snow')
    expect((await kindOf(style, file({ kind: 'desert' }, { look }))).kind).toBe('desert')
    expect((await kindOf(option, file())).kind).toBe('beach')
    expect((await kindOf(option, file({}, { look }))).kind).toBe('snow')
    expect((await kindOf(option, file({}, { look, options: { ground: 'beach' } }))).kind).toBe('beach')
    // An option that means something else by the word leaves it to the look, and a color in a look goes with a kind.
    const stone = `export const options = { ground: { type: 'string', enum: ['stone', 'brick'], default: 'stone' } }`
    expect((await kindOf(stone, file({}, { look }))).kind).toBe('snow')
    expect(await kindOf(option, file({}, { look: { values: { ground: '#aa5522' } } }))).toMatchObject({
      kind: 'beach',
      color: '#aa5522',
    })
    // A look that means something else by the word does nothing.
    expect(await kindOf(style, file({}, { look: { values: { ground: 'brick' } } }))).toMatchObject({ kind: 'heath' })
    expect(await kindOf(style, file({}, { look: { values: { ground: '#aa5522' } } }))).toMatchObject({
      kind: 'heath',
      color: '#aa5522',
    })
    const { style: problems } = await growScenery(
      { ...file(), style: 'own.style.ts' },
      { styleOf: () => `\nexport const ground = 'moon'\nexport default () => 1` },
    )
    expect(problems).toMatchObject([
      { line: 2, message: expect.stringMatching(/^ground must be "meadow", .*got "moon"$/) },
    ])
    expect((await grow({ ...file(), style: 'coast', village: { houses: 1 } })).ground.kind).toBe('beach')
  })

  test('is checked, and told in words', () => {
    const said = checkScenery(file({ kind: 'beech', color: 'red' })).map(({ message }) => message)
    expect(said).toEqual([
      'ground: kind must be "meadow", "beach", "heath", "desert" or "snow", got "beech"',
      'ground: color must be a color like "#d9b98a", got "red"',
    ])
    expect(describeScenery(place('beach'))).toContain('The ground is a beach')
    expect(describeScenery(place('beach'))).toMatch(/\d+ trees, \d+ shrubs on/)
  })
})

describe('is drawn', () => {
  test('in surfaces that have a color of their own, also without their texture', () => {
    for (const kind of GROUND_KINDS) {
      const { path, ...others } = groundSurfaces({ kind })
      const surfaces = Object.values(others)
      expect([others.way, others.square]).toContain(path)
      for (const surface of surfaces) expect(Object.keys(TEXTURES)).toContain(splitSurface(surface).name)
      expect(new Set(surfaces.map((surface) => surfaceColor(surface).getHexString())).size).toBe(surfaces.length)
      const names = meshes(place(kind)).map(nameOf)
      expect(names).toEqual(expect.arrayContaining(surfaces))
    }
    expect(CSS_COLORS.has('sand')).toBe(false)
  })

  test('with a color of its own on all that is of the same material', () => {
    expect(groundSurfaces({ kind: 'desert', color: '#c86432' })).toEqual({
      ground: 'sand:#c86432',
      patches: 'sand:#a05028',
      way: 'sand:#ae572c',
      square: 'paving:#d3b48c',
      path: 'sand:#ae572c',
    })
    expect(groundSurfaces({}).ground).toBe('grass')
  })

  test('only the hills and their coverings get the slope shader, also after cloning', () => {
    const grown = structuredClone(place('snow'))
    grown.ground.heights[1] = 12
    const [ground, patches] = atOnce(landSteps(grown, lib))
    const surface = groundSurfaces(grown.ground)
    for (const [mesh, original] of [
      [ground!, lib.get(surface.ground)],
      [patches!, lib.fading(surface.patches!)],
    ] as const) {
      const material = mesh.material as THREE.Material
      expect(material.customProgramCacheKey()).not.toBe(original.customProgramCacheKey())
      expect(material.clone().customProgramCacheKey()).toBe(material.customProgramCacheKey())
    }
    const flat = structuredClone(grown)
    flat.ground.heights.fill(0)
    expect(atOnce(landSteps(flat, lib))[0]!.material).toBe(lib.get(surface.ground))
  })

  test('blades stop at a steep bank', () => {
    const grown = structuredClone(place('meadow'))
    const { heights, count } = grown.ground
    for (let i = 0; i < heights.length; i++) heights[i] = i % (count + 1) < count / 2 ? 0 : 12
    const [ground] = atOnce(landSteps(grown, lib))
    const { points } = atOnce(lieOf(grown, ground!, false))
    const row = cutsOf(grown.ground).length
    const middle = Math.floor(row / 2) * (row + 1)
    expect(points[2 * middle + 1]).toBeLessThan(0)
    expect(points[2 * (middle + 4) + 1]).toBeGreaterThan(0)
  })

  test('with patches that lie on it and begin softly, for a host with plain materials, too', () => {
    const grown = place('heath')
    const { patches: surface, ground: under } = groundSurfaces(grown.ground)
    const all = meshes(grown)
    const [ground, patches] = [under, surface].map((name) => all.find((mesh) => nameOf(mesh) === name)!)
    const { position, color } = patches!.geometry.attributes
    let soft = 0
    for (let i = 0; i < position!.count; i++) {
      const alpha = color!.getW(i)
      expect(alpha).toBeGreaterThanOrEqual(0)
      if (alpha < 0.01) soft++
      const [x, z] = [position!.getX(i), position!.getZ(i)]
      if (Math.max(Math.abs(x), Math.abs(z)) > 70) continue
      const over = position!.getY(i) - heightAt(grown, [x, -z])
      // Under a way it lies lower, like the ground.
      expect(over).toBeLessThan(0.021)
    }
    expect(soft).toBeGreaterThan(100)
    expect(ground!.renderOrder).toBeLessThan(patches!.renderOrder)
    expect((patches!.material as THREE.Material).transparent).toBe(true)
    expect((lib.get(surface!) as THREE.Material).transparent).toBe(false)
    const plain = {
      get: (name: string) => Object.assign(new THREE.MeshBasicMaterial(), { name }),
      glass: () => new THREE.Material(),
      glow: () => new THREE.Material(),
    }
    expect(buildScenery(grown, plain).group.children.map((one) => nameOf(one as THREE.Mesh))).toContain(surface!)
  })

  test('with low hills beyond its edge that leave the ways free; a meadow has none', () => {
    const rises = (grown: Grown) => {
      const high = Array.from({ length: 72 }, (_, i): [number, number] => [
        250 * Math.cos((i * Math.PI) / 36),
        250 * Math.sin((i * Math.PI) / 36),
      ]).map((p) => heightAt(grown, p) - heightAt({ ground: grown.ground }, p))
      return Math.max(...high)
    }
    expect(rises(place('meadow'))).toBe(0)
    expect(rises(place('beach'))).toBeGreaterThan(3)
    const grown = place('desert')
    for (const { line } of grown.ways) {
      const [before, last] = [line.at(-2)!, line.at(-1)!]
      const on: [number, number] = [last[0] + (last[0] - before[0]) * 30, last[1] + (last[1] - before[1]) * 30]
      expect(heightAt(grown, on) - heightAt({ ground: grown.ground }, on)).toBeLessThan(1)
      expect(heightAt(grown, last)).toBe(heightAt({ ground: grown.ground }, last))
    }
  })

  test('with snow on every roof where it lies, and none in the data', () => {
    const { house } = place('snow').houses[0]!
    expect(house.scene.season).toBe('summer')
    const winter = { ...house, scene: { ...house.scene, season: 'winter' as const } }
    const names = (one: typeof house) => (buildShell(one, lib).children as THREE.Mesh[]).map(nameOf)
    expect(names(house)).not.toContain('snow')
    expect(names(winter)).toContain('snow')
    const above = (grown: Grown, at: readonly [number, number]) => {
      const { group } = buildScenery(grown, lib)
      group.updateMatrixWorld(true)
      const ray = new THREE.Raycaster(new THREE.Vector3(at[0], 100, -at[1]), new THREE.Vector3(0, -1, 0))
      return nameOf(ray.intersectObject(group)[0]!.object as THREE.Mesh)
    }
    const [{ at, half }] = place('snow').houses as [Grown['houses'][number]]
    const spot = [at[0] + half[0] / 9, at[1] + half[1] / 9] as const
    expect(above(place('snow'), spot)).toBe('snow')
    expect(above(place('meadow'), spot)).not.toBe('snow')
  })

  test('around houses that are built apart, in winter as well, and without reflections', async () => {
    const own = new MaterialLibrary(undefined, undefined, { reflections: false })
    for (const kind of ['snow', 'beach'] as const) {
      const [{ id }] = place(kind).houses as [Grown['houses'][number]]
      const { apart, group } = buildScenery(place(kind), own, { apart: [id] })
      const names = new Set<string>()
      apart.get(id)!.traverse((node) => node instanceof THREE.Mesh && names.add(nameOf(node)))
      expect(names.has('snow')).toBe(kind === 'snow')
      const { ground, patches } = groundSurfaces({ kind })
      const under = group.children.filter((one): one is THREE.Mesh => one instanceof THREE.Mesh).map(nameOf)
      expect(under).toEqual(expect.arrayContaining([ground, patches]))
      for (const material of [own.get(ground), own.fading(patches!)])
        expect((material as THREE.MeshStandardMaterial).envMap).toBeNull()
    }
  })

  test('anew by a builder that had the same place on another ground', async () => {
    const builder = new SceneryBuilder(lib)
    for (const kind of ['meadow', 'snow', 'beach'] as const) {
      const { group } = await builder.build(place(kind))
      const fresh = buildScenery(place(kind), lib).group
      const shape = ({ children }: THREE.Group) =>
        (children as THREE.Mesh[]).map((mesh) => [
          nameOf(mesh),
          mesh.renderOrder,
          mesh.geometry.attributes.position!.count,
        ])
      expect(shape(group)).toEqual(shape(fresh))
    }
  })

  test('without patches over the terraces of its houses', () => {
    const grown = structuredClone(place('beach'))
    const { patches: surface } = groundSurfaces(grown.ground)
    const above = (one: Grown) => {
      const patches = meshes(one).find((mesh) => nameOf(mesh) === surface)!
      return one.houses.map(({ at: [x, y] }) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 200, -y), new THREE.Vector3(0, -1, 0))
        return ray.intersectObject(patches, false).length
      })
    }
    expect(above(grown).some(Boolean)).toBe(true)
    for (const { house, walls } of grown.houses) {
      const [west, south, east, north] = walls
      const outline: [number, number][] = [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
      ]
      house.scene.zones = [{ id: 'terrace', name: 'Terrace', outline, surface: 'tiles' }]
    }
    expect(above(grown).some(Boolean)).toBe(false)
    // Pruned coverOf matches checking every paved box directly at every grid point.
    const cover = patchesOf(grown)!
    const fast = coverOf(grown, cover)
    const boxes = pavedIn(grown)
    expect(boxes.length).toBeGreaterThan(0)
    const [water] = grown.water?.waters ?? []
    const cuts = cutsOf(grown.ground)
    for (let j = 0; j < cuts.length; j += 4) {
      for (let i = 0; i < cuts.length; i += 4) {
        const [x, y] = [cuts[i]!, cuts[j]!]
        const z = landAt(grown, [x, y])
        const brute = boxes.reduce(
          (most, box) => Math.min(most, (farFrom(box, [x, y]) - 3.2) / 2),
          water ? Math.min(cover([x, y]), (z - water.level - 0.5) / 0.3) : cover([x, y]),
        )
        expect(fast([x, y, z])).toBe(brute)
      }
    }
  })

  test('has the height one stands at, as it is drawn: on the ground, the ways and the square, also beyond the edge', () => {
    for (const kind of GROUND_KINDS) {
      const grown = place(kind)
      const { ground, way, square } = groundSurfaces(grown.ground)
      const names = new Set([ground, way, square])
      // Without the houses, the trees and the patches, which are 2 cm over the ground.
      const drawn = meshes(grown).filter((mesh) => names.has(nameOf(mesh)) && !mesh.geometry.attributes.color)
      const top = ([x, y]: [number, number]) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 200, -y), new THREE.Vector3(0, -1, 0))
        return ray.intersectObjects(drawn, false)[0]!.point.y
      }
      const on = (p: [number, number]) => expect(Math.abs(standAt(grown, p) - top(p))).toBeLessThan(0.05)
      on([0.5, 0.3])
      expect(standAt(grown, [0.5, 0.3])).toBeCloseTo(0.1, 2)
      for (const { line } of grown.ways) {
        for (const [i, b] of line.entries()) if (i) on([(line[i - 1]![0] + b[0]) / 2, (line[i - 1]![1] + b[1]) / 2])
        const [before, last] = [line.at(-2)!, line.at(-1)!]
        on([last[0] * 2 - before[0], last[1] * 2 - before[1]])
        const middle: [number, number] = [(before[0] + last[0]) / 2, (before[1] + last[1]) / 2]
        expect(standAt(grown, middle) - heightAt(grown, middle)).toBeCloseTo(0.06, 6)
      }
      for (const at of [-170, -90, -50, 50, 90, 170]) on([at, at / 3])
    }
  })
})

describe('the horizon', () => {
  const ranges = (grown: Grown) => meshes(grown).filter(({ name }) => name.startsWith('horizon-'))
  /** The highest point of a mesh within some metres of a line that goes north from the middle. */
  const highest = ({ geometry }: THREE.Mesh, isNear: (east: number, north: number) => boolean) => {
    const at = geometry.attributes.position!
    let top = -Infinity
    for (let i = 0; i < at.count; i++) if (isNear(at.getX(i), -at.getZ(i))) top = Math.max(top, at.getY(i))
    return top
  }

  test('is nothing without a word, and changes nothing else of the place', async () => {
    expect(ranges(place('meadow'))).toHaveLength(0)
    for (const horizon of HORIZONS) {
      const grown = await grow(file({ horizon }))
      const { ground, ...others } = grown
      const { ground: under, ...rest } = place('meadow')
      expect(others).toEqual(rest)
      expect(ground).toEqual({ ...under, horizon })
      expect(describeScenery(grown)).toContain(`There are ${horizon} on the horizon.`)
      expect(ranges(grown)).toHaveLength(3)
    }
  })

  test('stands beyond the edge, the same each time, and in few triangles', async () => {
    const grown = await grow(file({ horizon: 'mountains' }))
    const [first, again] = [ranges(grown), ranges(grown)]
    let triangles = 0
    for (const [i, mesh] of first.entries()) {
      const position = mesh.geometry.attributes.position!
      expect(again[i]!.geometry.attributes.position!.array).toEqual(position.array)
      expect(highest(mesh, (x, y) => Math.max(Math.abs(x), Math.abs(y)) < grown.ground.size / 2)).toBe(-Infinity)
      triangles += (mesh.geometry.index?.count ?? position.count) / 3
    }
    expect(triangles).toBeLessThan(10_000)
  })

  test('stays out of the corners of the largest place', async () => {
    for (const horizon of HORIZONS) {
      const grown = await grow(file({ horizon, size: 400 }))
      for (const mesh of ranges(grown))
        expect(highest(mesh, (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 200)).toBe(-Infinity)
    }
  })

  test('leaves the sea open', async () => {
    const grown = await grow({ ...file({ horizon: 'hills', size: 200 }), water: { sea: 'north' } })
    const { level } = grown.water!.waters[0]!
    for (const mesh of ranges(grown)) {
      expect(highest(mesh, (x, y) => Math.abs(x) < 40 && y > 0)).toBeLessThan(level)
      expect(highest(mesh, (_, y) => y < -100)).toBeGreaterThan(8)
    }
  })

  test('a wrong word is told with the right ones', () => {
    const [problem] = checkScenery(file({ horizon: 'alps' }) as Scenery)
    expect(problem?.message).toMatch(/horizon.*"hills".*"mountains".*"mesas"/)
  })
})

test('nearestOn slices by index without allocating', () => {
  const line: [number, number][] = [
    [-40, 0],
    [-20, 4],
    [0, -3],
    [20, 6],
    [40, 1],
  ]
  for (const p of [
    [-10, 5],
    [12, -2],
    [30, 8],
  ] as [number, number][])
    expect(nearestOn(line, p, 1, 4)).toEqual(nearestOn(line.slice(1, 4), p))
})

test('rowsOf skips duplicate consecutive points without NaN', async () => {
  const grown = await grow(file())
  const { points } = rowsOf(grown, {
    id: 'dup',
    name: 'Dup',
    wide: 3,
    line: [
      [0, 0],
      [0, 0],
      [10, 0],
    ],
  })
  expect(points.length).toBeGreaterThan(0)
  expect(points.flat().every(Number.isFinite)).toBe(true)
})

function region(...pieces: P2[][]): Region {
  return {
    id: 'house',
    height: 0,
    bounds: bounds(pieces.flat()),
    area: areaOf(pieces),
    pieces,
    edges: pieces.flatMap((poly) => poly.map((a, i): [P2, P2] => [a, poly[(i + 1) % poly.length]!])),
  }
}

test('an empty cut leaves the polygon intact even when a difference hull collapses', () => {
  const box = rect(0, 0, 2, 2)
  expect(subtract(box, [])).toEqual([box])
  const a = region(rect(-3, -3, -1, -1), [[0, 0]], rect(3, 3, 5, 5))
  const b = region([[1, 0]], rect(0, 2, 1, 3))
  expect(deepOverlap(a, b)).toBe(false)
})

test('water can touch a corner, but cannot occupy the same outline', () => {
  const land = region(rect(0, 0, 2, 2))
  expect(inWater(land, rect(-2, -2, 0, 0))).toBe(false)
  expect(inWater(land, rect(0, 0, 2, 2))).toBe(true)
  const opposite = region([
    [2, 2],
    [0, 2],
    [0, 0],
    [2, 0],
  ])
  expect(inWater(opposite, rect(0, 0, 2, 2))).toBe(true)
  expect(inWater(opposite, rect(2, 2, 4, 4))).toBe(false)
})

test('closing a concave outline or meeting again at a corner keeps both wings', () => {
  const closed = convexPieces([
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 2],
    [2, 4],
    [0, 4],
    [0, 0],
  ])
  expect(areaOf(closed)).toBe(12)
  expect(closed.some((p) => pointInPolygon([3, 3], p))).toBe(false)
  const wings = convexPieces([
    [2, 0],
    [2, 2],
    [0, 2],
    [0, 0],
    [-2, 0],
    [-2, -2],
    [0, -2],
    [0, 0],
  ])
  expect(areaOf(wings)).toBe(8)
  const court = convexPieces([
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
    [0, 0],
    [1, 2],
    [2, 1],
  ])
  expect(areaOf(court)).toBeCloseTo(14.5)
  expect(wings.some((p) => pointInPolygon([-1, 1], p))).toBe(false)
})

function cut(points: number[]) {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  atOnce(
    cutSurfaces(
      [
        region([
          [0, 0],
          [2, 0],
          [2, 2],
        ]),
      ],
      [g],
    ),
  )
  return g.index?.count ?? 3
}

test('a triangle just outside a diagonal wall survives within a micron of it', () => {
  expect(cut([0, 0, -0.0000003, 1, 0, -1.0000003, 0, 1, -0.0000007])).toBe(3)
})

test('a very large triangle only needs the occupied cells checked', () => {
  // Its bounds span billions of cells, but it crosses the wall at the origin.
  expect(cut([-1e6, 0, 1e6, 1e6, 0, -1e6, 1e6, 0, 1e6])).toBeGreaterThan(3)
})
