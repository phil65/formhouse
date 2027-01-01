import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary, SceneryBuilder } from '../src/build/index.js'
import {
  buildGeoScenery,
  cropGeoScene,
  mergeGeoScenes,
  parseOverpass,
  reprojectGeoScene,
  type GeoScene,
  type OverpassResponse,
} from '../src/geo/index.js'
import { farFrom } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import {
  checkScenery,
  freezeLayout,
  growScenery,
  type Drawn,
  type PlacedTree,
  type RailTrack,
  type Scenery,
} from '../src/scenery/index.js'
import { HABITS } from '../src/scenery/species.js'

const BASE_SQUARE: [number, number][] = [
  [-10, -10],
  [10, -10],
  [10, 10],
  [-10, 10],
]

const BASE_WAY = {
  name: 'Main Street',
  line: [
    [-80, 0],
    [0, 0],
    [80, 0],
  ] as [number, number][],
  is: 'street' as const,
  wide: 6,
}

function drawnScenery(
  extra: Partial<Omit<Extract<Drawn, { square: [number, number][] }>, 'open'>> = {},
  overrides: Partial<Scenery> = {},
): Scenery {
  return {
    version: 0,
    seed: 1,
    style: 'fachwerk',
    ground: { size: 160 },
    layout: {
      square: BASE_SQUARE,
      ways: [BASE_WAY],
      houses: 0,
      ...extra,
    },
    ...overrides,
  }
}

function allMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) found.push(node)
  })
  return found
}

describe('scenery layout.rails and layout.trees schema, validation, and freezeLayout', () => {
  test('validates clean rails and trees and preserves them through growScenery and freezeLayout', async () => {
    const rails: RailTrack[] = [
      {
        id: 'main-line',
        kind: 'rail',
        gauge: 1.435,
        electrified: true,
        line: [
          [-60, 24],
          [0, 24],
          [60, 24],
        ],
      },
      {
        id: 'tram-1',
        kind: 'tram',
        gauge: 1.0,
        electrified: false,
        line: [
          [-50, 0],
          [50, 0],
        ],
      },
    ]
    const trees: PlacedTree[] = [
      { at: [-20, -18], size: 1.2, species: 'oak' },
      { at: [22, -18], size: 0.9, species: 'birch' },
      { at: [35, 16] },
    ]
    const scenery = drawnScenery({ rails, trees })

    expect(checkScenery(scenery)).toEqual([])

    const growth = await growScenery(scenery)
    expect(growth.problems).toEqual([])
    expect(growth.grown).toBeDefined()
    expect(growth.grown!.rails).toEqual(rails)
    // Explicit trees alone: no flooding with 60 random trees when scenery.trees is omitted.
    expect(growth.grown!.trees.length).toBe(3)
    expect(growth.grown!.trees[0]!.at).toEqual([-20, -18])
    expect(growth.grown!.trees[0]!.species).toBe('oak')
    expect(growth.grown!.trees[0]!.size).toBe(1.2)
    expect(growth.grown!.trees[1]!.at).toEqual([22, -18])
    expect(growth.grown!.trees[1]!.species).toBe('birch')

    const frozen = freezeLayout(growth.grown!)
    expect(frozen.rails).toEqual(rails)
    expect(frozen.trees).toEqual(trees)
    expect(checkScenery({ ...scenery, layout: frozen })).toEqual([])
  })

  test('fills remaining woodland count only when scenery.trees exceeds explicit layout.trees', async () => {
    const trees: PlacedTree[] = [
      { at: [-20, -18], species: 'maple', size: 1.1 },
      { at: [20, -18], species: 'oak', size: 1.0 },
    ]
    const exact = await growScenery(drawnScenery({ trees }))
    expect(exact.grown!.trees.length).toBe(2)

    const withWoodland = await growScenery(drawnScenery({ trees }, { trees: 10, outside: 'none' }))
    expect(withWoodland.grown!.trees.length).toBe(10)
    // Explicit trees come first at their exact positions.
    expect(withWoodland.grown!.trees[0]!.at).toEqual([-20, -18])
    expect(withWoodland.grown!.trees[0]!.species).toBe('maple')
    expect(withWoodland.grown!.trees[1]!.at).toEqual([20, -18])
    expect(withWoodland.grown!.trees[1]!.species).toBe('oak')
  })

  test('rejects explicit trees colliding with a used plot while keeping clear trees', async () => {
    const scenery = drawnScenery({
      plots: [
        {
          id: 'p1',
          at: [20, -10],
          rotation: 180,
          half: [5, 5],
          way: 'main-street',
          height: 0,
        },
      ],
      houses: 1,
      trees: [
        { at: [20, -10], species: 'oak' }, // inside used plot p1
        { at: [-25, -18], species: 'birch' }, // clear
      ],
    })
    const problems = checkScenery(scenery)
    expect(problems.length).toBe(1)
    expect(problems[0]!.path).toEqual(['layout', 'trees', 0, 'at'])

    const clearScenery = drawnScenery({
      plots: [
        {
          id: 'p1',
          at: [20, -10],
          rotation: 180,
          half: [5, 5],
          way: 'main-street',
          height: 0,
        },
      ],
      houses: 1,
      trees: [{ at: [-25, -18], species: 'birch' }],
    })
    expect(checkScenery(clearScenery)).toEqual([])
    const growth = await growScenery(clearScenery)
    expect(growth.grown!.trees.length).toBe(1)
    expect(growth.grown!.trees[0]!.at).toEqual([-25, -18])
  })

  test('reports schema and drawing faults for invalid rails and trees', () => {
    // Duplicate rail ID colliding with way id
    const dupWay = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'main-street',
            line: [
              [-20, 20],
              [20, 20],
            ],
          },
        ],
      }),
    )
    expect(dupWay.some((p) => p.severity === 'error' && p.message.includes('main-street'))).toBe(true)

    // Duplicate rail IDs among rails
    const dupRail = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'r1',
            line: [
              [-20, 20],
              [20, 20],
            ],
          },
          {
            id: 'r1',
            line: [
              [-20, 30],
              [20, 30],
            ],
          },
        ],
      }),
    )
    expect(dupRail.some((p) => p.severity === 'error' && p.message.includes('r1'))).toBe(true)

    // Repeated consecutive points
    const repeated = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'r1',
            line: [
              [-20, 20],
              [0, 20],
              [0, 20],
              [20, 20],
            ],
          },
        ],
      }),
    )
    expect(repeated.some((p) => p.severity === 'error' && p.message.includes('repeated points'))).toBe(true)

    // Mismatched levels length
    const badLevels = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'r1',
            line: [
              [-20, 20],
              [0, 20],
              [20, 20],
            ],
            levels: [0, 1],
          },
        ],
      }),
    )
    expect(badLevels.some((p) => p.severity === 'error' && p.message.includes('one height per point'))).toBe(true)

    // Total rail points > 1000
    const manyRails: RailTrack[] = Array.from({ length: 11 }, (_, i) => ({
      id: `r-${i}`,
      line: Array.from({ length: 100 }, (_, k): [number, number] => [-50 + k, -40 + i * 7]),
    }))
    const tooManyPts = checkScenery(drawnScenery({ rails: manyRails }))
    expect(tooManyPts.some((p) => p.severity === 'error' && p.message.includes('1000'))).toBe(true)

    // Invalid gauge and invalid tree species/size
    const badField = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'r1',
            line: [
              [-10, 20],
              [10, 20],
            ],
            gauge: 3.5,
          },
        ],
        trees: [
          {
            at: [15, 15],
            size: 5.0,
            species: 'banana' as PlacedTree['species'],
          },
        ],
      }),
    )
    expect(badField.some((p) => p.severity === 'error' && p.message.includes('gauge'))).toBe(true)
    expect(badField.some((p) => p.severity === 'error' && p.message.includes('size'))).toBe(true)
    expect(badField.some((p) => p.severity === 'error' && p.message.includes('species'))).toBe(true)

    // Out-of-bounds rail (> size / 2 + 1) and out-of-bounds tree (>= size / 2)
    const outBounds = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'oob-rail',
            line: [
              [-90, 20],
              [20, 20],
            ],
          },
        ],
        trees: [{ at: [80, 20] }],
      }),
    )
    expect(outBounds.some((p) => p.severity === 'error' && p.message.includes('oob-rail'))).toBe(true)
    expect(
      outBounds.some(
        (p) => p.severity === 'error' && p.path[0] === 'layout' && p.path[1] === 'trees' && p.path[2] === 0,
      ),
    ).toBe(true)
  })

  test('rejects explicit trees placed in water', () => {
    const scenery = drawnScenery({
      canals: [
        {
          id: 'canal-1',
          line: [
            [-60, -30],
            [60, -30],
          ],
          wide: 10,
        },
      ],
      trees: [
        { at: [0, -30], species: 'willow' }, // right in the canal
        { at: [0, 30], species: 'oak' }, // dry land
      ],
    })
    const problems = checkScenery(scenery)
    expect(problems.length).toBe(1)
    expect(problems[0]!.path).toEqual(['layout', 'trees', 0, 'at'])
  })
})

describe('Overpass treePoints parsing and compose helpers', () => {
  test('parseOverpass extracts node["natural"="tree"] into treePoints with height and species while keeping trees count', () => {
    const origin = { lon: 6.958, lat: 50.941 }
    const data: OverpassResponse = {
      elements: [
        {
          type: 'node',
          id: 1,
          lon: origin.lon + 0.0002,
          lat: origin.lat + 0.0002,
          tags: { natural: 'tree', species: 'Quercus robur', height: '12.5 m' },
        },
        {
          type: 'node',
          id: 2,
          lon: origin.lon - 0.0003,
          lat: origin.lat + 0.0001,
          tags: { natural: 'tree', genus: 'Betula', height: '9' },
        },
        {
          type: 'node',
          id: 3,
          lon: origin.lon + 0.0004,
          lat: origin.lat - 0.0002,
          tags: { natural: 'tree', leaf_type: 'needleleaved' },
        },
      ],
    }

    const scene = parseOverpass(data, {
      origin: { ...origin, elevation: 0 },
      size: 200,
    })
    expect(scene.trees).toBe(3)
    expect(scene.treePoints?.length).toBe(3)
    expect(scene.treePoints![0]!.species).toBe('Quercus robur')
    expect(scene.treePoints![0]!.height).toBe(12.5)
    expect(scene.treePoints![1]!.species).toBe('Betula')
    expect(scene.treePoints![1]!.height).toBe(9)
    expect(scene.treePoints![2]!.species).toBe('needleleaved')
    expect(scene.treePoints![2]!.height).toBeUndefined()
  })

  test('reprojectGeoScene, cropGeoScene and mergeGeoScenes preserve and deduplicate treePoints', () => {
    const base: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 50 },
      buildings: [],
      ways: [],
      open: [],
      treePoints: [
        { at: [10, 10], species: 'Quercus' },
        { at: [11.5, 10], species: 'Betula' }, // within 2.5 m of first tree, both in base -> both stay!
        { at: [120, 120], species: 'Pinus' },
      ],
    }

    const reprojected = reprojectGeoScene(base, {
      lon: 6.959,
      lat: 50.941,
      elevation: 50,
    })
    expect(reprojected.treePoints?.length).toBe(3)
    expect(reprojected.treePoints![0]!.at[0]).toBeLessThan(base.treePoints![0]!.at[0] - 50)

    const cropped = cropGeoScene(base, { radius: 50 })
    expect(cropped.treePoints?.length).toBe(2)

    const overlay: GeoScene = {
      origin: base.origin,
      buildings: [],
      ways: [],
      open: [],
      treePoints: [
        { at: [10.4, 10.2], height: 14, species: 'Quercus robur' }, // matches base[0], fills height
        { at: [-30, 15], height: 8, species: 'Acer' }, // new tree
        { at: [-31.0, 15], height: 7, species: 'Acer' }, // close to other overlay tree, not base -> kept!
      ],
    }

    const merged = mergeGeoScenes(base, overlay)
    expect(merged.treePoints?.length).toBe(5)
    expect(merged.treePoints![0]!.height).toBe(14)
    expect(merged.treePoints![0]!.species).toBe('Quercus')
    expect(merged.treePoints![1]!.species).toBe('Betula')
    expect(merged.treePoints!.some((t) => t.at[0] === -30 && t.species === 'Acer')).toBe(true)
    expect(merged.treePoints!.some((t) => t.at[0] === -31 && t.height === 7)).toBe(true)
  })
})

describe('buildGeoScenery rails and explicit street trees', () => {
  test('converts railways (gauge mm -> m) and OSM treePoints while skipping road/plot/canal/thing/water overlaps', async () => {
    const scene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 50 },
      buildings: [
        {
          id: 'house-1',
          name: 'Corner House',
          footprint: [
            [14, -14],
            [24, -14],
            [24, -6],
            [14, -6],
          ],
          floors: 3,
        },
      ],
      ways: [
        {
          id: 'w-main',
          name: 'Hauptstrasse',
          is: 'street',
          wide: 8,
          line: [
            [-95, 0],
            [0, 0],
            [95, 0],
          ],
        },
      ],
      open: [],
      canals: [
        {
          id: 'canal-south',
          line: [
            [-70, -45],
            [70, -45],
          ],
          wide: 8,
        },
      ],
      pois: [
        {
          id: 'stop-1',
          kind: 'fountain',
          at: [-25, -18],
          name: 'Old Fountain',
        },
      ],
      railways: [
        {
          id: 'db-main',
          kind: 'rail',
          gauge: 1435,
          electrified: true,
          line: [
            [-120, 32],
            [0, 32],
            [120, 32],
          ],
        },
        {
          id: 'kvb-tram',
          kind: 'tram',
          gauge: 1000,
          electrified: true,
          line: [
            [-80, 0],
            [80, 0],
          ],
        },
      ],
      treePoints: [
        { at: [-15, 14], height: 13.5, species: 'Quercus robur' }, // valid -> oak, size 1.5
        { at: [30, 14], height: 9, species: 'Betula pendula' }, // valid -> birch, size 1.0
        { at: [-35, 14], height: 22, species: 'Pinus pinea' }, // valid -> stone-pine, size clamped 1.8
        { at: [45, 14], species: 'needleleaved' }, // valid -> spruce
        { at: [0, 1], height: 10, species: 'oak' }, // ON road carriageway -> skipped
        { at: [19, -10], height: 10, species: 'oak' }, // INSIDE house-1 plot -> skipped
        { at: [0, -45], height: 10, species: 'willow' }, // IN canal -> skipped
        { at: [-25, -18], height: 10, species: 'linden' }, // ON fountain thing -> skipped
        { at: [0, 32], height: 10, species: 'oak' }, // ON rail track -> skipped
        { at: [105, 15], height: 10, species: 'oak' }, // OUTSIDE bounds -> skipped
      ],
      trees: 10,
    }

    const res = buildGeoScenery(scene, { size: 180 })
    expect(checkScenery(res.scenery).filter((p) => p.severity === 'error')).toEqual([])

    const layout = res.scenery.layout as Drawn
    expect(res.stats.railways).toBe(2)
    expect(res.stats.placedRails).toBe(2)
    expect(layout.rails?.length).toBe(2)

    const mainRail = layout.rails!.find((r) => r.kind === 'rail')!
    const tram = layout.rails!.find((r) => r.kind === 'tram')!
    expect(mainRail.gauge).toBe(1.435)
    expect(mainRail.electrified).toBe(true)
    expect(tram.gauge).toBe(1)
    expect(tram.electrified).toBe(true)

    expect(res.stats.placedTrees).toBe(4)
    expect(layout.trees?.length).toBe(4)
    const oak = layout.trees!.find((t) => t.at[0] === -15)!
    const birch = layout.trees!.find((t) => t.at[0] === 30)!
    const pine = layout.trees!.find((t) => t.at[0] === -35)!
    const spruce = layout.trees!.find((t) => t.at[0] === 45)!
    expect(oak).toEqual({ at: [-15, 14], size: 1.5, species: 'oak' })
    expect(birch).toEqual({ at: [30, 14], size: 0.82, species: 'birch' })
    expect(pine).toEqual({ at: [-35, 14], size: 2, species: 'stone-pine' })
    expect(spruce).toEqual({ at: [45, 14], species: 'spruce' })

    const growth = await growScenery(res.scenery)
    expect(growth.problems.filter((p) => p.severity === 'error')).toEqual([])
    expect(growth.grown).toBeDefined()
    expect(growth.grown!.rails?.length).toBe(2)
    expect(growth.grown!.trees.length).toBe(4)
  })

  test('surgically drops explicit trees overlapped by procedural water without failing validation', async () => {
    const gridTrees = []
    for (let x = -70; x <= 70; x += 15) {
      for (let y = -70; y <= 70; y += 15) {
        if (Math.abs(y) > 12) gridTrees.push({ at: [x, y] as [number, number], species: 'oak' })
      }
    }
    const scene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 0 },
      buildings: [],
      ways: [
        {
          id: 'w1',
          name: 'Coast Road',
          is: 'street',
          wide: 6,
          line: [
            [-90, 0],
            [0, 0],
            [90, 0],
          ],
        },
      ],
      open: [],
      water: { sea: 'south' },
      treePoints: gridTrees,
      trees: gridTrees.length,
    }

    const res = buildGeoScenery(scene, { size: 160 })
    expect(checkScenery(res.scenery).filter((p) => p.severity === 'error')).toEqual([])
    expect(res.scenery.water).toEqual({ sea: 'south' })
    // Some trees on dry northern land survived while southern submerged ones were dropped.
    expect(res.stats.placedTrees).toBeGreaterThan(0)
    expect(res.stats.placedTrees).toBeLessThan(gridTrees.length)

    const growth = await growScenery(res.scenery)
    expect(growth.problems.filter((p) => p.severity === 'error')).toEqual([])
    expect(growth.grown!.trees.length).toBe(res.stats.placedTrees)
  })
})

describe('headless Three.js 3D rail track renderer', () => {
  const lib = new MaterialLibrary()

  test('builds ballast, sleepers, steel rails, catenary masts and contact wire for electrified rail', async () => {
    const scenery = drawnScenery({
      rails: [
        {
          id: 'express',
          kind: 'rail',
          gauge: 1.435,
          electrified: true,
          line: [
            [-60, 25],
            [0, 25],
            [60, 25],
          ],
        },
      ],
    })
    const { grown } = await growScenery(scenery)
    const built = buildScenery(grown!, lib)
    const railParts = allMeshes(built.group).filter((m) => m.userData.kind === 'rail')
    const names = new Set(railParts.map((m) => m.name))

    expect(names).toEqual(new Set(['rail-ballast', 'rail-sleepers', 'rail-steel', 'rail-catenary', 'rail-wire']))
    for (const mesh of railParts) {
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
      expect(pos.count).toBeGreaterThan(0)
      expect(mesh.geometry.boundingSphere).not.toBeNull()
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true)
        expect(Number.isFinite(pos.getY(i))).toBe(true)
        expect(Number.isFinite(pos.getZ(i))).toBe(true)
      }
    }

    // Track geometry stays cleanly disposed on built.dispose().
    let disposed = 0
    for (const mesh of railParts) mesh.geometry.addEventListener('dispose', () => disposed++)
    built.dispose()
    expect(disposed).toBe(railParts.length)
  })

  test('builds flush street-running rails without ballast or sleepers for tram tracks', async () => {
    const plainTram = await growScenery(
      drawnScenery({
        rails: [
          {
            id: 'tram-plain',
            kind: 'tram',
            gauge: 1.435,
            electrified: false,
            line: [
              [-45, 0],
              [45, 0],
            ],
          },
        ],
      }),
    )
    const builtPlain = buildScenery(plainTram.grown!, lib)
    const plainParts = allMeshes(builtPlain.group).filter((m) => m.userData.kind === 'rail')
    expect(plainParts.map((m) => m.name)).toEqual(['rail-steel'])
    const steelPos = plainParts[0]!.geometry.getAttribute('position') as THREE.BufferAttribute
    let maxY = -Infinity
    for (let i = 0; i < steelPos.count; i++) maxY = Math.max(maxY, steelPos.getY(i))
    // Flush above street level (~0.06..0.10 + 0.035), well below raised ballasted rails (~0.28).
    expect(maxY).toBeLessThan(0.18)
    builtPlain.dispose()

    const elecTram = await growScenery(
      drawnScenery({
        rails: [
          {
            id: 'tram-elec',
            kind: 'tram',
            gauge: 1.0,
            electrified: true,
            line: [
              [-45, 0],
              [45, 0],
            ],
          },
        ],
      }),
    )
    const builtElec = buildScenery(elecTram.grown!, lib)
    const elecNames = new Set(
      allMeshes(builtElec.group)
        .filter((m) => m.userData.kind === 'rail')
        .map((m) => m.name),
    )
    expect(elecNames).toEqual(new Set(['rail-steel', 'rail-catenary', 'rail-wire']))
    builtElec.dispose()
  })

  test('follows explicit rail.levels elevation profile and rebuilds identically with SceneryBuilder', async () => {
    const elevated = await growScenery(
      drawnScenery({
        rails: [
          {
            id: 'viaduct',
            kind: 'light_rail',
            electrified: false,
            line: [
              [-40, 26],
              [0, 26],
              [40, 26],
            ],
            levels: [4, 6, 4],
          },
        ],
      }),
    )
    const flat = await growScenery(drawnScenery())

    const builder = new SceneryBuilder(lib)
    const builtElev = await builder.build(elevated.grown!)
    const freshElev = buildScenery(elevated.grown!, lib)
    const elevSteel = allMeshes(builtElev.group).find((m) => m.name === 'rail-steel')!
    const pos = elevSteel.geometry.getAttribute('position') as THREE.BufferAttribute
    let maxY = -Infinity
    for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i))
    // Peak at 6 m + sleepers (0.16) + rail head (0.12) = 6.28 m.
    expect(maxY).toBeGreaterThan(6.2)
    expect(maxY).toBeLessThan(6.4)
    expect(allMeshes(builtElev.group).map((m) => m.name)).toEqual(allMeshes(freshElev.group).map((m) => m.name))

    // Switching to a place without rails invalidates the land cache cleanly.
    const builtFlat = await builder.build(flat.grown!)
    expect(allMeshes(builtFlat.group).filter((m) => m.userData.kind === 'rail')).toEqual([])

    builtElev.dispose()
    freshElev.dispose()
    builtFlat.dispose()
    builder.dispose()
  })
})

describe('Stage 2 cross-review regressions', () => {
  const lib = new MaterialLibrary()

  test('#4 rejects excessive cumulative rail length (> 4000 m) and supports aborting railSteps', async () => {
    // 50 rails x 60 points zig-zagging 130 m each ~= 383.5 km (well over 4000 m cap, under 1000-pt cap? Use 10 rails x 90 pts = 900 pts, ~115 km).
    const hugeRails: RailTrack[] = Array.from({ length: 10 }, (_, r) => ({
      id: `long-${r}`,
      line: Array.from({ length: 90 }, (_, k): [number, number] => [k % 2 === 0 ? -65 : 65, 15 + r * 5 + k * 0.05]),
    }))
    const faults = checkScenery(drawnScenery({ rails: hugeRails }))
    expect(faults.some((p) => p.severity === 'error' && p.message.includes('4000'))).toBe(true)

    // Verify SceneryBuilder honors AbortSignal during rail rendering.
    const scenery = drawnScenery({
      rails: [
        {
          id: 'cancel-rail',
          kind: 'rail',
          electrified: true,
          line: [
            [-70, 25],
            [70, 25],
          ],
        },
      ],
    })
    const { grown } = await growScenery(scenery)
    const builder = new SceneryBuilder(lib)
    const ac = new AbortController()
    ac.abort()
    await expect(builder.build(grown!, { signal: ac.signal })).rejects.toThrow()
    builder.dispose()
  })

  test('#5 SceneryBuilder invalidates land cache when open space changes green -> yard under a rail', async () => {
    const make = (is: 'green' | 'yard'): Scenery => ({
      version: 0,
      seed: 1,
      style: 'fachwerk',
      ground: { size: 160 },
      layout: {
        open: [
          { id: 'square', outline: BASE_SQUARE, is: 'square' },
          {
            id: 'plaza',
            outline: [
              [-30, 18],
              [30, 18],
              [30, 34],
              [-30, 34],
            ],
            is,
          },
        ],
        ways: [BASE_WAY],
        houses: 0,
        rails: [
          {
            id: 'surface-rail',
            kind: 'rail',
            line: [
              [-40, 26],
              [40, 26],
            ],
          },
        ],
      },
    })

    const greenGrown = (await growScenery(make('green'))).grown!
    const yardGrown = (await growScenery(make('yard'))).grown!

    const builder = new SceneryBuilder(lib)
    const builtGreen = await builder.build(greenGrown)
    const builtYardCached = await builder.build(yardGrown)
    const builtYardFresh = buildScenery(yardGrown, lib)

    const maxRailY = (root: THREE.Object3D) => {
      const steel = allMeshes(root).find((m) => m.name === 'rail-steel')!
      const pos = steel.geometry.getAttribute('position') as THREE.BufferAttribute
      let maxY = -Infinity
      for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i))
      return maxY
    }

    const greenY = maxRailY(builtGreen.group)
    const yardCachedY = maxRailY(builtYardCached.group)
    const yardFreshY = maxRailY(builtYardFresh.group)

    // Yard raises standAt by +0.10 m over green; cached rebuild must match fresh build bit-for-bit.
    expect(yardCachedY).toBeCloseTo(yardFreshY, 6)
    expect(yardCachedY - greenY).toBeGreaterThan(0.08)

    builtGreen.dispose()
    builtYardCached.dispose()
    builtYardFresh.dispose()
    builder.dispose()
  })

  test('#6 rejects plots/sites overlapping surface rail corridors and warns for intersecting free houses', () => {
    // Explicit plot sitting directly on top of a surface railway -> rejected.
    const overlapPlot = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'surface-track',
            kind: 'rail',
            line: [
              [-60, 10],
              [60, 10],
            ],
          },
        ],
        plots: [
          {
            id: 'p-hit',
            at: [25, 10],
            rotation: 0,
            half: [5, 5],
            way: 'main-street',
            height: 0,
          },
        ],
        houses: 1,
      }),
    )
    expect(overlapPlot.some((p) => p.severity === 'error' && p.message.includes('p-hit'))).toBe(true)

    // Clearly grade-separated viaduct (levels > 4 m) does NOT reject a plot underneath.
    const viaductPlot = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'high-viaduct',
            kind: 'rail',
            line: [
              [-60, 10],
              [60, 10],
            ],
            levels: [6, 6],
          },
        ],
        plots: [
          {
            id: 'p-under',
            at: [25, 10],
            rotation: 0,
            half: [5, 5],
            way: 'main-street',
            height: 0,
          },
        ],
        houses: 1,
      }),
    )
    expect(viaductPlot).toEqual([])

    // buildGeoScenery skips imported building on top of a surface railway while keeping clear ones.
    const scene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 0 },
      ways: [
        {
          id: 'w1',
          name: 'Bahnhofstrasse',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
        },
      ],
      open: [],
      railways: [
        {
          id: 'main-rail',
          kind: 'rail',
          gauge: 1435,
          line: [
            [-80, 10],
            [80, 10],
          ],
        },
      ],
      buildings: [
        {
          id: 'on-track',
          name: 'Track Shed',
          footprint: [
            [18, 5],
            [28, 5],
            [28, 15],
            [18, 15],
          ],
          floors: 2,
        },
        {
          id: 'south-house',
          name: 'South House',
          footprint: [
            [18, -14],
            [28, -14],
            [28, -5],
            [18, -5],
          ],
          floors: 2,
        },
      ],
    }
    const res = buildGeoScenery(scene, { size: 160 })
    expect(checkScenery(res.scenery).filter((p) => p.severity === 'error')).toEqual([])
    expect(res.stats.placedInScenery).toBe(2)
    expect(checkScenery(res.scenery)).toMatchObject([
      { severity: 'warning', code: 'free-crossing', id: 'bldg-on-track', other: 'main-rail' },
    ])
    const layout = res.scenery.layout as Drawn
    expect(layout.plots!.some((p) => p.id.includes('south-house'))).toBe(true)
    expect(layout.plots!.some((p) => p.id.includes('on-track') && p.free)).toBe(true)
  })

  test('#7 preserves vertical profile [0, 4, 0] on straight rail, rebases [110, 111, 112] via zOffset, and warns on clamping', () => {
    const humpScene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 50 },
      buildings: [],
      ways: [
        {
          id: 'w1',
          name: 'Main Road',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
        },
      ],
      open: [],
      railways: [
        {
          id: 'hump-rail',
          kind: 'rail',
          line: [
            [-40, 26],
            [0, 26],
            [40, 26],
          ],
          levels: [0, 4, 0],
        },
      ],
    }
    const humpRes = buildGeoScenery(humpScene, { size: 160 })
    expect(checkScenery(humpRes.scenery).filter((p) => p.severity === 'error')).toEqual([])
    const humpRail = (humpRes.scenery.layout as Drawn).rails![0]!
    expect(humpRail.levels).toEqual([0, 4, 0])

    const highScene: GeoScene = {
      ...humpScene,
      railways: [
        {
          id: 'high-rail',
          kind: 'rail',
          line: [
            [-40, 26],
            [0, 26],
            [40, 26],
          ],
          levels: [110, 111, 112],
        },
      ],
    }
    const highRes = buildGeoScenery(highScene, { size: 160 })
    expect(checkScenery(highRes.scenery).filter((p) => p.severity === 'error')).toEqual([])
    expect(highRes.origin.elevation).toBe(160)
    const highRail = (highRes.scenery.layout as Drawn).rails![0]!
    expect(highRail.levels).toEqual([0, 2]) // collinear [0, 1, 2] simplifies cleanly to [0, 2]

    const clampedScene: GeoScene = {
      ...humpScene,
      railways: [
        {
          id: 'steep-rail',
          kind: 'rail',
          line: [
            [-40, 26],
            [0, 26],
            [40, 26],
          ],
          levels: [0, 75, 0],
        },
      ],
    }
    const clampedRes = buildGeoScenery(clampedScene, { size: 160 })
    expect(checkScenery(clampedRes.scenery).filter((p) => p.severity === 'error')).toEqual([])
    expect(clampedRes.warnings.some((w) => w.includes('Clamped') && w.includes('steep-rail'))).toBe(true)
    expect((clampedRes.scenery.layout as Drawn).rails![0]!.levels).toEqual([0, 60, 0])
  })

  test('#8 graded tram rails sit visibly above the raised road surface (+0.06 m)', async () => {
    const scenery = drawnScenery({
      ways: [
        {
          name: 'Hill Road',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
          levels: [0, 0, 4],
        },
      ],
      rails: [
        {
          id: 'hill-tram',
          kind: 'tram',
          gauge: 1.0,
          electrified: false,
          line: [
            [0, 0],
            [60, 0],
          ],
          levels: [0, 3],
        },
      ],
    })
    expect(checkScenery(scenery)).toEqual([])
    const { grown } = await growScenery(scenery)
    const built = buildScenery(grown!, lib)
    const steel = allMeshes(built.group).find((m) => m.name === 'rail-steel')!
    const pos = steel.geometry.getAttribute('position') as THREE.BufferAttribute
    let maxY = -Infinity
    for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i))
    // Road at x = 60 sits at 3.00 + 0.06 = 3.06 m; tram rails must sit visibly above 3.06 m.
    expect(maxY).toBeGreaterThan(3.08)
    built.dispose()
  })

  test('#9 rejects rail IDs colliding with reserved outside IDs (bench-1) or generated plot IDs (main-r1)', () => {
    const badOutsideId = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'bench-1',
            line: [
              [-30, 25],
              [30, 25],
            ],
          },
        ],
      }),
    )
    expect(badOutsideId.some((p) => p.severity === 'error' && p.message.includes('bench-1'))).toBe(true)

    const badPlotId = checkScenery(
      drawnScenery({
        ways: [{ ...BASE_WAY, name: 'Main' }],
        rails: [
          {
            id: 'main-r1',
            line: [
              [-30, 25],
              [30, 25],
            ],
          },
        ],
      }),
    )
    expect(badPlotId.some((p) => p.severity === 'error' && p.message.includes('main-r1'))).toBe(true)

    // buildGeoScenery remaps reserved rail IDs safely.
    const res = buildGeoScenery(
      {
        origin: { lon: 6.958, lat: 50.941, elevation: 0 },
        buildings: [],
        ways: [
          {
            name: 'Main',
            is: 'street',
            wide: 6,
            line: [
              [-80, 0],
              [0, 0],
              [80, 0],
            ],
          },
        ],
        open: [],
        railways: [
          {
            id: 'bench-1',
            kind: 'rail',
            line: [
              [-40, 25],
              [40, 25],
            ],
          },
          {
            id: 'main-r1',
            kind: 'rail',
            line: [
              [-40, 32],
              [40, 32],
            ],
          },
        ],
      },
      { size: 160 },
    )
    expect(checkScenery(res.scenery).filter((p) => p.severity === 'error')).toEqual([])
    const railIds = (res.scenery.layout as Drawn).rails!.map((r) => r.id)
    expect(railIds).not.toContain('bench-1')
    expect(railIds).not.toContain('main-r1')
  })

  test('#10 rejects explicit trees on roads, rails, or duplicate coords, and keeps procedural trees off rails', async () => {
    const invalidTrees = checkScenery(
      drawnScenery({
        rails: [
          {
            id: 'north-rail',
            kind: 'rail',
            line: [
              [-60, 25],
              [60, 25],
            ],
          },
        ],
        trees: [
          { at: [20, 0] }, // on road carriageway
          { at: [20, 25] }, // on non-tram rail track
          { at: [-30, -25] }, // valid
          { at: [-30.2, -25] }, // duplicate within 0.5 m
        ],
      }),
    )
    const badPaths = invalidTrees.map((p) => p.path)
    expect(badPaths).toContainEqual(['layout', 'trees', 0, 'at'])
    expect(badPaths).toContainEqual(['layout', 'trees', 1, 'at'])
    expect(badPaths).toContainEqual(['layout', 'trees', 3, 'at'])
    expect(badPaths).not.toContainEqual(['layout', 'trees', 2, 'at'])

    // Procedural trees never spawn on non-tram rail corridors.
    const railLine: [number, number][] = [
      [-70, 25],
      [70, 25],
    ]
    const growth = await growScenery(
      drawnScenery(
        {
          rails: [{ id: 'proc-rail', kind: 'rail', gauge: 1.435, line: railLine }],
        },
        { trees: 120 },
      ),
    )
    expect(growth.grown!.trees.length).toBeGreaterThan(20)
    for (const tree of growth.grown!.trees) {
      expect(nearestOn(railLine, tree.at).far).toBeGreaterThanOrEqual(1.435 / 2 + 1.0)
    }
  })

  test('#11 cropping and water cleanup never invent procedural trees', async () => {
    const twoTreeScene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 0 },
      buildings: [],
      ways: [],
      open: [],
      treePoints: [
        { at: [15, 15], species: 'oak' },
        { at: [120, 120], species: 'birch' },
      ],
      trees: 2,
    }
    const cropped = cropGeoScene(twoTreeScene, { radius: 50 })
    expect(cropped.treePoints?.length).toBe(1)
    expect(cropped.trees).toBe(1)

    // Sole explicit tree submerged by procedural southern sea -> scenery.trees becomes 0 (not default 60).
    const submergedScene: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 0 },
      buildings: [],
      ways: [
        {
          id: 'w1',
          name: 'Coast Road',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
        },
      ],
      open: [],
      water: { sea: 'south' },
      treePoints: [{ at: [0, -70], species: 'oak' }],
      trees: 1,
    }
    const res = buildGeoScenery(submergedScene, { size: 160 })
    expect(checkScenery(res.scenery).filter((p) => p.severity === 'error')).toEqual([])
    expect(res.stats.placedTrees).toBe(0)
    expect(res.scenery.trees).toBe(0)
    const growth = await growScenery(res.scenery)
    expect(growth.grown!.trees.length).toBe(0)
  })

  test('#15 short rail wholly inside a candidate field excludes that field', async () => {
    // First grow without rails to locate a field's exact center.
    const base = await growScenery(drawnScenery({}, { trees: 0, outside: { fields: true } }))
    const fields = base.grown!.outside?.fields ?? []
    expect(fields.length).toBeGreaterThan(0)
    const target = fields[0]!
    const shortRail: RailTrack = {
      id: 'short-spur',
      kind: 'rail',
      line: [
        [target.at[0] - 2, target.at[1]],
        [target.at[0] + 2, target.at[1]],
      ],
    }
    const withRail = await growScenery(drawnScenery({ rails: [shortRail] }, { trees: 0, outside: { fields: true } }))
    for (const field of withRail.grown!.outside?.fields ?? []) {
      for (const p of shortRail.line) {
        expect(farFrom(field, p)).toBeGreaterThanOrEqual(1.435 / 2 + 1.5 - 0.01)
      }
    }
  })

  test('#16 mergeGeoScenes deduplicates coincident reversed railways while keeping parallel tracks', () => {
    const base: GeoScene = {
      origin: { lon: 6.958, lat: 50.941, elevation: 0 },
      buildings: [],
      ways: [],
      open: [],
      railways: [
        {
          id: 'base-track-1',
          kind: 'rail',
          line: [
            [-50, 20],
            [0, 20],
            [50, 20],
          ],
        },
      ],
    }
    const overlay: GeoScene = {
      origin: base.origin,
      buildings: [],
      ways: [],
      open: [],
      railways: [
        {
          id: 'ov-track-reversed',
          kind: 'rail',
          name: 'Main Line',
          gauge: 1435,
          electrified: true,
          overhead: false,
          line: [
            [50.5, 20.2],
            [0.2, 20.1],
            [-49.8, 19.9],
          ],
        },
        {
          id: 'ov-parallel',
          kind: 'rail',
          line: [
            [-50, 24],
            [0, 24],
            [50, 24],
          ],
        },
      ],
    }
    const merged = mergeGeoScenes(base, overlay)
    expect(merged.railways?.length).toBe(2)
    expect(merged.railways![0]!.id).toBe('base-track-1')
    expect(merged.railways![0]!.name).toBe('Main Line')
    expect(merged.railways![0]!.gauge).toBe(1435)
    expect(merged.railways![0]!.electrified).toBe(true)
    expect(merged.railways![0]!.overhead).toBe(false)
    expect(merged.railways![1]!.id).toBe('ov-parallel')
  })

  test('#18 scales tree height by species natural height (HABITS.poplar.height)', () => {
    const res = buildGeoScenery(
      {
        origin: { lon: 6.958, lat: 50.941, elevation: 0 },
        buildings: [],
        ways: [
          {
            name: 'Parkway',
            is: 'street',
            wide: 6,
            line: [
              [-80, 0],
              [0, 0],
              [80, 0],
            ],
          },
        ],
        open: [],
        treePoints: [
          { at: [-20, 15], species: 'Populus nigra', height: HABITS.poplar.height },
          { at: [20, 15], species: 'Populus', height: HABITS.poplar.height * 1.5 },
        ],
      },
      { size: 160 },
    )
    const trees = (res.scenery.layout as Drawn).trees!
    expect(trees.find((t) => t.at[0] === -20)).toEqual({ at: [-20, 15], size: 1, species: 'poplar' })
    expect(trees.find((t) => t.at[0] === 20)).toEqual({ at: [20, 15], size: 1.5, species: 'poplar' })
  })

  test('#19 third-rail electrification sets overhead=false and omits catenary/wire meshes', async () => {
    const origin = { lon: 6.958, lat: 50.941 }
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 901,
          tags: { railway: 'rail', electrified: 'rail', gauge: '1435', name: 'S-Bahn' },
          geometry: [
            { lon: origin.lon - 0.0005, lat: origin.lat + 0.0002 },
            { lon: origin.lon + 0.0005, lat: origin.lat + 0.0002 },
          ],
        },
        {
          type: 'way',
          id: 902,
          tags: { railway: 'rail', electrified: 'contact_line', gauge: '1435' },
          geometry: [
            { lon: origin.lon - 0.0005, lat: origin.lat + 0.0003 },
            { lon: origin.lon + 0.0005, lat: origin.lat + 0.0003 },
          ],
        },
      ],
    }
    const parsed = parseOverpass(data, { origin: { ...origin, elevation: 0 }, size: 180 })
    const thirdRail = parsed.railways!.find((r) => r.id === 'rail-901')!
    const catenaryRail = parsed.railways!.find((r) => r.id === 'rail-902')!
    expect(thirdRail.electrified).toBe(true)
    expect(thirdRail.overhead).toBe(false)
    expect(catenaryRail.electrified).toBe(true)
    expect(catenaryRail.overhead).toBe(true)

    const { grown } = await growScenery(
      drawnScenery({
        rails: [
          {
            id: 'third-rail-line',
            kind: 'rail',
            electrified: true,
            overhead: false,
            line: [
              [-50, 25],
              [50, 25],
            ],
          },
        ],
      }),
    )
    const built = buildScenery(grown!, lib)
    const names = new Set(
      allMeshes(built.group)
        .filter((m) => m.userData.kind === 'rail')
        .map((m) => m.name),
    )
    expect(names).toEqual(new Set(['rail-ballast', 'rail-sleepers', 'rail-steel']))
    built.dispose()
  })

  test('#20 normalizes layout.trees[].at and layout.rails[].line to mm consistently in drawn()', async () => {
    const scenery = drawnScenery({
      rails: [
        {
          id: 'mm-rail',
          kind: 'rail',
          line: [
            [-30.12345, 25.67891],
            [30.98764, 25.11119],
          ],
        },
      ],
      trees: [{ at: [-15.44449, -18.55556], species: 'oak' }],
    })
    expect(checkScenery(scenery)).toEqual([])
    const { grown } = await growScenery(scenery)
    expect(grown!.rails![0]!.line).toEqual([
      [-30.123, 25.679],
      [30.988, 25.111],
    ])
    expect(grown!.trees[0]!.at).toEqual([-15.444, -18.556])
    const frozen = freezeLayout(grown!)
    expect(frozen.rails![0]!.line).toEqual(grown!.rails![0]!.line)
    expect(frozen.trees![0]!.at).toEqual(grown!.trees[0]!.at)
  })
})
