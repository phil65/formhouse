import { describe, expect, test } from 'bun:test'
import {
  area,
  checkHouse,
  houseBounds,
  houseDigest,
  houseTopology,
  objectSize,
  pointInPolygon,
  validateHouse,
} from '../src/index.js'
import {
  buildGeoHouse,
  buildGeoScenery,
  importSingleHouse,
  parseOverpass,
  shellReason,
  shouldBeShell,
  type GeoBuilding,
  type GeoScene,
  type GeoWay,
} from '../src/geo/index.js'
import { absorbContainedBuildings } from '../src/geo/shell.js'
import { expanded } from '../src/house/expand.js'
import type { Opening, P2, Rect, Wall } from '../src/house/schema.js'
import { misfit, wallless, wallsOf } from '../src/scenery/fit.js'
import { checkScenery, growScenery, sceneryDigest, sceneryTopology } from '../src/scenery/index.js'
import { houseGroundFootprint, houseWorldEnvelope } from '../src/scenery/layouts/plots.js'

function rectPoly(w: number, s: number, e: number, n: number): P2[] {
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]
}

function pointInRect([x, y]: P2, [w, s, e, n]: Rect): boolean {
  return x > w + 0.05 && x < e - 0.05 && y > s + 0.05 && y < n - 0.05
}

function allOpenings(walls: readonly Wall[]): Opening[] {
  return walls.flatMap((w) => w.openings)
}

function wallLength(w: Wall): number {
  const dx = w.to[0] - w.from[0]
  const dy = w.to[1] - w.from[1]
  return Math.sqrt(dx * dx + dy * dy)
}

describe('Stage 1: multi-part building geometry (building.parts)', () => {
  test('church with taller bell tower generates upper tower floors with distinct wallSurface and validates cleanly', () => {
    const naveFootprint = rectPoly(0, 0, 22, 12)
    const towerFootprint = rectPoly(0, 3, 6, 9)
    const building: GeoBuilding = {
      id: 'st-martin-church',
      name: 'St. Martin',
      use: 'church',
      footprint: naveFootprint,
      eaves: 9,
      height: 13.5,
      wallSurface: 'stone:#d8cfc0',
      roof: { type: 'gable', eaves: 9, top: 13.5, surface: 'slate' },
      parts: [
        {
          footprint: rectPoly(6, 0, 22, 12),
          minHeight: 0,
          height: 13.5,
          roof: { type: 'gable', eaves: 9, top: 13.5, surface: 'slate' },
          wallSurface: 'stone:#d8cfc0',
        },
        {
          footprint: towerFootprint,
          minHeight: 0,
          height: 28,
          roof: { type: 'hip', eaves: 21, top: 28, surface: 'slate:#3b4248' },
          wallSurface: 'stone:#b8afa0',
        },
      ],
    }

    const street: GeoWay = {
      name: 'Kirchplatz',
      is: 'street',
      wide: 7,
      line: [
        [-20, -6],
        [40, -6],
      ],
    }

    const imp = buildGeoHouse(building, {
      index: 0,
      allFootprints: [naveFootprint],
      ways: [street],
      options: {},
    })!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])

    // Base nave has ~3 floors (up to ~9 m); bell tower adds upper floors up to ~21 m.
    expect(imp.house.floors.length).toBeGreaterThanOrEqual(6)

    const groundArea = area(imp.house.floors[0]!.rooms[0]!.outline)
    const topFloor = imp.house.floors.at(-1)!
    const topArea = area(topFloor.rooms[0]!.outline)

    // Upper tower floor must follow ONLY the 6x6 m (36 m²) tower footprint, not the full 22x12 m (264 m²) nave.
    expect(groundArea).toBeCloseTo(264, 0)
    expect(topArea).toBeCloseTo(36, 0)
    expect(topFloor.walls.every((w) => w.surface === 'stone:#b8afa0')).toBe(true)

    // Both nave and tower roofs exist with distinct eaves.
    expect(imp.house.roofs).toHaveLength(2)
    const roofEaves = imp.house.roofs.map((r) => r.eaves).sort((a, b) => a - b)
    expect(roofEaves[0]).toBeCloseTo(9, 1)
    expect(roofEaves[1]).toBeCloseTo(21, 1)

    // Church upper tower windows are narrow single-pane lancets.
    const towerWindows = allOpenings(topFloor.walls).filter((o) => o.type === 'window')
    expect(towerWindows.length).toBeGreaterThan(0)
    for (const win of towerWindows) {
      expect(win.panes).toBe(1)
      expect(win.width).toBeGreaterThanOrEqual(0.85)
      expect(win.width).toBeLessThanOrEqual(1.0)
    }
  })

  test('stepped apartment block with recessed penthouse setback generates upper penthouse floor and roof', () => {
    const baseFootprint = rectPoly(0, 0, 20, 14)
    const penthouseFootprint = rectPoly(3, 3, 17, 11)
    const building: GeoBuilding = {
      id: 'penthouse-block',
      name: 'Parkview Residences',
      use: 'apartments',
      footprint: baseFootprint,
      floors: 4,
      height: 12.6,
      roof: { type: 'flat', surface: 'gravel' },
      wallSurface: 'plaster:#e8e2d5',
      parts: [
        {
          footprint: penthouseFootprint,
          minHeight: 12.6,
          height: 16.0,
          floors: 1,
          roof: { type: 'flat', surface: 'metal:#4a5056' },
          wallSurface: 'plaster:#ffffff',
        },
      ],
    }

    const imp = buildGeoHouse(building, {
      index: 0,
      allFootprints: [baseFootprint],
      ways: [
        {
          name: 'Parkallee',
          is: 'street',
          wide: 8,
          line: [
            [-20, -6],
            [40, -6],
          ],
        },
      ],
      options: {},
    })!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.floors).toHaveLength(5)

    const groundArea = area(imp.house.floors[0]!.rooms[0]!.outline)
    const penthouseFloor = imp.house.floors[4]!
    const penthouseArea = area(penthouseFloor.rooms[0]!.outline)

    expect(groundArea).toBeCloseTo(280, 0)
    expect(penthouseArea).toBeCloseTo(112, 0)
    expect(penthouseFloor.walls.every((w) => w.surface === 'plaster:#ffffff')).toBe(true)

    // Both main roof and penthouse roof are emitted.
    expect(imp.house.roofs).toHaveLength(2)
    expect(imp.house.roofs.some((r) => r.eaves >= 15.5)).toBe(true)
  })

  test('twin disjoint towers both appear on upper floors, while degenerate parts fall back cleanly', () => {
    const baseFootprint = rectPoly(0, 0, 24, 14)
    const cathedral: GeoBuilding = {
      id: 'twin-tower-cathedral',
      use: 'cathedral',
      footprint: baseFootprint,
      eaves: 9,
      roof: { type: 'gable', eaves: 9, top: 14 },
      parts: [
        {
          footprint: rectPoly(0, 0, 5, 5),
          height: 24,
          roof: { type: 'hip', eaves: 19, top: 24 },
          wallSurface: 'stone:#c5baa8',
        },
        {
          footprint: rectPoly(0, 9, 5, 14),
          height: 24,
          roof: { type: 'hip', eaves: 19, top: 24 },
          wallSurface: 'stone:#c5baa8',
        },
        {
          // Self-intersecting bowtie part: must be safely ignored for walls so validation stays clean.
          footprint: [
            [8, 2],
            [18, 12],
            [18, 2],
            [8, 12],
          ],
          height: 22,
          roof: { type: 'flat' },
        },
      ],
    }

    const imp = buildGeoHouse(cathedral, {
      index: 0,
      allFootprints: [baseFootprint],
      ways: [],
      options: {},
    })!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    const topFloor = imp.house.floors.at(-1)!
    // Both disjoint towers must be present as 2 rooms on the top floor.
    expect(topFloor.rooms).toHaveLength(2)
    for (const room of topFloor.rooms) {
      expect(area(room.outline)).toBeCloseTo(25, 0)
    }
  })
})

describe('Stage 1: multi-front corner buildings', () => {
  test('corner commercial building fronting two perpendicular streets gets shopfront glazing on BOTH street walls', () => {
    // 14 m wide (east-west) x 10 m deep (north-south) corner building.
    const footprint = rectPoly(0, 0, 14, 10)
    const southStreet: GeoWay = {
      name: 'Hauptstrasse',
      is: 'street',
      wide: 8,
      line: [
        [-40, -6],
        [40, -6],
      ],
    }
    const eastStreet: GeoWay = {
      name: 'Seitenstrasse',
      is: 'street',
      wide: 7,
      line: [
        [20, -40],
        [20, 40],
      ],
    }

    const imp = buildGeoHouse(
      {
        id: 'corner-bakery',
        name: 'Eckbäckerei',
        use: 'bakery',
        footprint,
        floors: 3,
        height: 10.5,
        roof: { type: 'flat' },
      },
      {
        index: 0,
        allFootprints: [footprint],
        ways: [southStreet, eastStreet],
        options: {},
      },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])

    const groundWalls = imp.house.floors[0]!.walls
    // Shopfront display windows have low sill (0.35 m) and wide 2-3 panes.
    const shopfrontWalls = groundWalls.filter((w) =>
      w.openings.some((o) => o.type === 'window' && o.sill <= 0.4 && o.width >= 1.5),
    )
    expect(shopfrontWalls).toHaveLength(2)

    // Non-street back/side walls should NOT have low shopfront sills.
    const nonShopfrontWalls = groundWalls.filter((w) => !w.openings.some((o) => o.type === 'window' && o.sill <= 0.4))
    expect(nonShopfrontWalls).toHaveLength(2)
    for (const wall of nonShopfrontWalls) {
      const wins = wall.openings.filter((o) => o.type === 'window')
      expect(wins.length).toBeGreaterThan(0)
      for (const win of wins) {
        expect(win.sill).toBeGreaterThanOrEqual(0.75)
      }
    }

    // Exactly ONE primary glassdoor entrance, placed on the longer wall (14 m) since both streets are 6 m away.
    const doors = allOpenings(groundWalls).filter((o) => o.type === 'glassdoor' || o.type === 'door')
    expect(doors).toHaveLength(1)
    expect(doors[0]!.type).toBe('glassdoor')
    expect(doors[0]!.width).toBeGreaterThanOrEqual(1.4)
    expect(doors[0]!.width).toBeLessThanOrEqual(1.6)

    const doorWall = groundWalls.find((w) => w.openings.some((o) => o.type === 'glassdoor'))!
    expect(wallLength(doorWall)).toBeCloseTo(14, 1)

    // Upper floors switch to residential window rhythm (normal sill, no glassdoors).
    const upperOpenings = allOpenings(imp.house.floors[1]!.walls)
    expect(upperOpenings.some((o) => o.type === 'glassdoor' || o.type === 'door')).toBe(false)
    for (const win of upperOpenings) {
      expect(win.sill).toBeGreaterThanOrEqual(0.75)
      expect(win.width).toBeLessThanOrEqual(1.35)
    }
  })

  test('corner building puts primary entrance on the closer street wall when distances differ', () => {
    const footprint = rectPoly(0, 0, 14, 10)
    const farSouthStreet: GeoWay = {
      name: 'Far Avenue',
      is: 'street',
      wide: 8,
      line: [
        [-40, -14],
        [40, -14],
      ],
    }
    const closeEastStreet: GeoWay = {
      name: 'Close Lane',
      is: 'street',
      wide: 6,
      line: [
        [18, -40],
        [18, 40],
      ],
    }

    const imp = buildGeoHouse(
      {
        id: 'corner-cafe',
        use: 'cafe',
        footprint,
        floors: 2,
        roof: { type: 'flat' },
      },
      {
        index: 0,
        allFootprints: [footprint],
        ways: [farSouthStreet, closeEastStreet],
        options: {},
      },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    const groundWalls = imp.house.floors[0]!.walls
    // Both streets are within 22 m so both street walls get shopfront glazing.
    const shopfrontWalls = groundWalls.filter((w) => w.openings.some((o) => o.type === 'window' && o.sill <= 0.4))
    expect(shopfrontWalls).toHaveLength(2)

    // Closer street faces the 10 m east wall (4 m away vs 14 m away), so the 10 m wall gets the entrance.
    const doorWall = groundWalls.find((w) => w.openings.some((o) => o.type === 'glassdoor'))!
    expect(wallLength(doorWall)).toBeCloseTo(10, 1)
  })
})

describe('Stage 1: semantic architectural facades by building.use', () => {
  const frontRoad: GeoWay = {
    name: 'Teststrasse',
    is: 'street',
    wide: 6,
    line: [
      [-40, -6],
      [40, -6],
    ],
  }

  test('garage emits a real garage opening and skips windows on short side walls', () => {
    const footprint = rectPoly(0, 0, 5.6, 4.0)
    const imp = buildGeoHouse(
      {
        id: 'single-garage',
        use: 'garage',
        footprint,
        floors: 1,
        height: 2.9,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    const groundWalls = imp.house.floors[0]!.walls
    const openings = allOpenings(groundWalls)
    const garageDoors = openings.filter((o) => o.type === 'garage')

    expect(garageDoors).toHaveLength(1)
    expect(garageDoors[0]!.width).toBeGreaterThanOrEqual(2.5)
    expect(garageDoors[0]!.width).toBeLessThanOrEqual(2.8)
    expect(garageDoors[0]!.height).toBeCloseTo(2.1, 1)
    expect(garageDoors[0]!.sill).toBe(0)

    // Short 4 m side walls have zero windows; front garage wall has no fake residential windows.
    const shortSideWalls = groundWalls.filter((w) => wallLength(w) < 4.5)
    expect(shortSideWalls).toHaveLength(2)
    for (const side of shortSideWalls) {
      expect(side.openings).toHaveLength(0)
    }
    const frontWall = groundWalls.find((w) => w.openings.some((o) => o.type === 'garage'))!
    expect(frontWall.openings.every((o) => o.type === 'garage')).toBe(true)
  })

  test('church emits tall narrow lancet windows and a grand centered portal door', () => {
    const footprint = rectPoly(0, 0, 16, 10)
    const imp = buildGeoHouse(
      {
        id: 'village-chapel',
        use: 'chapel',
        footprint,
        floors: 1,
        eaves: 4.8,
        height: 8.5,
        roof: { type: 'gable', eaves: 4.8, top: 8.5 },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    const openings = allOpenings(imp.house.floors[0]!.walls)
    const doors = openings.filter((o) => o.type === 'door')
    const windows = openings.filter((o) => o.type === 'window')

    expect(doors).toHaveLength(1)
    expect(doors[0]!.width).toBeGreaterThanOrEqual(1.5)
    expect(doors[0]!.width).toBeLessThanOrEqual(1.7)
    expect(doors[0]!.sill).toBe(0)

    expect(windows.length).toBeGreaterThanOrEqual(4)
    for (const win of windows) {
      expect(win.width).toBeGreaterThanOrEqual(0.85)
      expect(win.width).toBeLessThanOrEqual(1.0)
      expect(win.panes).toBe(1)
      expect(win.height).toBeGreaterThan(win.width * 2)
    }
  })

  test('school / office emits rhythmic wide multi-pane windows and a wide glassdoor entrance', () => {
    const footprint = rectPoly(0, 0, 18, 12)
    const imp = buildGeoHouse(
      {
        id: 'primary-school',
        use: 'school',
        footprint,
        floors: 3,
        height: 11,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    const groundOpenings = allOpenings(imp.house.floors[0]!.walls)
    const glassDoors = groundOpenings.filter((o) => o.type === 'glassdoor')
    const windows = groundOpenings.filter((o) => o.type === 'window')

    expect(glassDoors).toHaveLength(1)
    expect(glassDoors[0]!.width).toBeGreaterThanOrEqual(1.5)
    expect(windows.length).toBeGreaterThan(4)
    for (const win of windows) {
      expect(win.width).toBeGreaterThanOrEqual(1.5)
      expect(win.width).toBeLessThanOrEqual(1.8)
      expect(win.panes).toBeGreaterThanOrEqual(2)
      expect(win.panes).toBeLessThanOrEqual(3)
    }
  })

  test('industrial warehouse emits high clerestory windows and a loading garage door', () => {
    const footprint = rectPoly(0, 0, 20, 14)
    const imp = buildGeoHouse(
      {
        id: 'logistics-warehouse',
        use: 'warehouse',
        footprint,
        floors: 1,
        height: 4.8,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    const openings = allOpenings(imp.house.floors[0]!.walls)
    const loadingDoors = openings.filter((o) => o.type === 'garage')
    const windows = openings.filter((o) => o.type === 'window')

    expect(loadingDoors).toHaveLength(1)
    expect(loadingDoors[0]!.sill).toBe(0)
    expect(loadingDoors[0]!.width).toBeGreaterThanOrEqual(2.5)

    expect(windows.length).toBeGreaterThan(4)
    for (const win of windows) {
      expect(win.sill).toBeGreaterThanOrEqual(1.85)
      expect(win.panes).toBeGreaterThanOrEqual(2)
      expect(win.panes).toBeLessThanOrEqual(3)
    }
  })

  test('multi-storey residential apartment aligns paired windows vertically across storeys', () => {
    const footprint = rectPoly(0, 0, 14, 10)
    const imp = buildGeoHouse(
      {
        id: 'stadt-haus',
        use: 'apartments',
        footprint,
        floors: 4,
        height: 14,
        roof: { type: 'gable' },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.floors).toHaveLength(4)

    const groundFront = imp.house.floors[0]!.walls.find((w) => w.openings.some((o) => o.type === 'door'))!
    const door = groundFront.openings.find((o) => o.type === 'door')!
    expect(door.sill).toBe(0)
    expect(door.width).toBeGreaterThanOrEqual(0.85)
    expect(door.width).toBeLessThanOrEqual(1.15)

    // Compare bay centers on ground floor vs floor 1..3 for the same wall index -> exact vertical alignment.
    const frontIdx = imp.house.floors[0]!.walls.indexOf(groundFront)
    const groundBays = groundFront.openings.map((o) => o.at)
    for (let f = 1; f < 4; f++) {
      const upperWall = imp.house.floors[f]!.walls[frontIdx]!
      expect(upperWall.openings.map((o) => o.at)).toEqual(groundBays)
      for (const win of upperWall.openings) {
        expect(win.type).toBe('window')
        expect(win.width).toBeGreaterThanOrEqual(1.2)
        expect(win.width).toBeLessThanOrEqual(1.35)
        expect(win.panes).toBe(2)
      }
    }
  })
})

describe('Stage 1: non-rectangular roof decomposition (roofRectsFor)', () => {
  test('U-shaped building footprint decomposes into 3 wing roofs without bridging the open courtyard', () => {
    // 16 x 12 m U-shape opening north: west wing [0..4, 0..12], bottom bar [4..12, 0..4], east wing [12..16, 0..12].
    const uFootprint: P2[] = [
      [0, 0],
      [16, 0],
      [16, 12],
      [12, 12],
      [12, 4],
      [4, 4],
      [4, 12],
      [0, 12],
    ]

    const imp = buildGeoHouse(
      {
        id: 'u-palace',
        footprint: uFootprint,
        floors: 3,
        frontAngle: 0,
        roof: { type: 'gable' },
      },
      { index: 0, allFootprints: [uFootprint], ways: [], options: {} },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.roofs).toHaveLength(3)

    // Courtyard center in local coords: original center is [8, 6], courtyard is [4..12, 4..12] -> local [0, 2].
    const courtyardCenter: P2 = [0, 2]
    for (const roof of imp.house.roofs) {
      expect(pointInRect(courtyardCenter, roof.rect)).toBe(false)
    }

    // Total roof area should closely match the 128 m² U-shaped footprint (not the 192 m² bounding box).
    const totalRoofArea = imp.house.roofs.reduce((sum, r) => sum + (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), 0)
    expect(totalRoofArea).toBeCloseTo(128, 0)
  })

  test('U-shaped building rotated 90° (opening east) also decomposes into 3 wing roofs', () => {
    // 12 x 16 m U-shape opening east: south wing [0..12, 0..4], west spine [0..4, 4..12], north wing [0..12, 12..16].
    const uEast: P2[] = [
      [0, 0],
      [12, 0],
      [12, 4],
      [4, 4],
      [4, 12],
      [12, 12],
      [12, 16],
      [0, 16],
    ]

    const imp = buildGeoHouse(
      {
        id: 'u-east',
        footprint: uEast,
        floors: 2,
        frontAngle: 0,
        roof: { type: 'hip' },
      },
      { index: 0, allFootprints: [uEast], ways: [], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.roofs).toHaveLength(3)
    const totalRoofArea = imp.house.roofs.reduce((sum, r) => sum + (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), 0)
    expect(totalRoofArea).toBeCloseTo(128, 0)
  })

  test('courtyard building with narrow entry passage decomposes into 4 wing roofs leaving central court open', () => {
    // 20 x 20 m outer square with 10 x 10 m inner courtyard [5..15, 5..15] opened via south passage [9..11, 0..5].
    const courtyard: P2[] = [
      [0, 0],
      [9, 0],
      [9, 5],
      [5, 5],
      [5, 15],
      [15, 15],
      [15, 5],
      [11, 5],
      [11, 0],
      [20, 0],
      [20, 20],
      [0, 20],
    ]

    const imp = buildGeoHouse(
      {
        id: 'hof-block',
        footprint: courtyard,
        floors: 4,
        frontAngle: 0,
        roof: { type: 'gable' },
      },
      { index: 0, allFootprints: [courtyard], ways: [], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.roofs).toHaveLength(4)

    // Central courtyard at [0, 0] in local coords must remain uncovered.
    for (const roof of imp.house.roofs) {
      expect(pointInRect([0, 0], roof.rect)).toBe(false)
    }
  })

  test('T-shaped building decomposes into 2 clean wing roofs', () => {
    const tFootprint: P2[] = [
      [5, 0],
      [11, 0],
      [11, 8],
      [16, 8],
      [16, 12],
      [0, 12],
      [0, 8],
      [5, 8],
    ]

    const imp = buildGeoHouse(
      {
        id: 't-hall',
        footprint: tFootprint,
        floors: 2,
        frontAngle: 0,
        roof: { type: 'gable' },
      },
      { index: 0, allFootprints: [tFootprint], ways: [], options: {} },
    )!

    expect(validateHouse(imp.house)).toEqual([])
    expect(imp.house.roofs).toHaveLength(2)
    const totalRoofArea = imp.house.roofs.reduce((sum, r) => sum + (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), 0)
    expect(totalRoofArea).toBeCloseTo(112, 0)
  })
})

describe('Stage 1 cross-review regressions', () => {
  test('#1: 12 m parent with single 6 m podium + 6-12 m setback penthouse steps back cleanly with zero checkHouse warnings', () => {
    const podium = rectPoly(0, 0, 20, 14)
    const penthouse = rectPoly(4, 3, 16, 11)
    const street: GeoWay = {
      name: 'Podiumstrasse',
      is: 'street',
      wide: 8,
      line: [
        [-20, -6],
        [40, -6],
      ],
    }

    const withPodium = buildGeoHouse(
      {
        id: 'podium-penthouse',
        use: 'apartments',
        footprint: podium,
        height: 12,
        roof: { type: 'flat' },
        parts: [
          { footprint: podium, minHeight: 0, height: 6, roof: { type: 'flat' } },
          { footprint: penthouse, minHeight: 6, height: 12, roof: { type: 'flat' }, wallSurface: 'plaster:#ffffff' },
        ],
      },
      { index: 0, allFootprints: [podium], ways: [street], options: {} },
    )!

    expect(withPodium).toBeDefined()
    expect(validateHouse(withPodium.house)).toEqual([])
    expect(checkHouse(withPodium.house)).toEqual([])

    // Base podium has 2 full-width floors (280 m²); upper floors step back to ONLY the 96 m² penthouse.
    expect(withPodium.house.floors).toHaveLength(4)
    expect(area(withPodium.house.floors[0]!.rooms[0]!.outline)).toBeCloseTo(280, 0)
    expect(area(withPodium.house.floors[1]!.rooms[0]!.outline)).toBeCloseTo(280, 0)
    expect(area(withPodium.house.floors[2]!.rooms[0]!.outline)).toBeCloseTo(96, 0)
    expect(area(withPodium.house.floors[3]!.rooms[0]!.outline)).toBeCloseTo(96, 0)
    expect(withPodium.house.roofs).toHaveLength(2)

    // Same setback behavior when only the elevated 6-12 m part is supplied without an explicit ground podium part.
    const elevatedOnly = buildGeoHouse(
      {
        id: 'elevated-only-penthouse',
        use: 'apartments',
        footprint: podium,
        height: 12,
        roof: { type: 'flat' },
        parts: [{ footprint: penthouse, minHeight: 6, height: 12, roof: { type: 'flat' } }],
      },
      { index: 0, allFootprints: [podium], ways: [street], options: {} },
    )!

    expect(validateHouse(elevatedOnly.house)).toEqual([])
    expect(checkHouse(elevatedOnly.house)).toEqual([])
    expect(elevatedOnly.house.floors).toHaveLength(4)
    expect(area(elevatedOnly.house.floors[2]!.rooms[0]!.outline)).toBeCloseTo(96, 0)
    expect(area(elevatedOnly.house.floors[3]!.rooms[0]!.outline)).toBeCloseTo(96, 0)
    expect(elevatedOnly.house.roofs).toHaveLength(2)
  })

  test('#2: three adjoining wings (6/9/12 m) keep all wing walls without duplicate party walls or orphan roofs', () => {
    const parent = rectPoly(0, 0, 24, 10)
    const street: GeoWay = {
      name: 'Wingstrasse',
      is: 'street',
      wide: 8,
      line: [
        [-20, -6],
        [40, -6],
      ],
    }

    const imp = buildGeoHouse(
      {
        id: 'three-wings-6-9-12',
        use: 'apartments',
        footprint: parent,
        height: 12,
        roof: { type: 'flat' },
        parts: [
          { footprint: rectPoly(0, 0, 8, 10), minHeight: 0, height: 6, roof: { type: 'flat' } },
          { footprint: rectPoly(8, 0, 16, 10), minHeight: 0, height: 9, roof: { type: 'flat' } },
          { footprint: rectPoly(16, 0, 24, 10), minHeight: 0, height: 12, roof: { type: 'flat' } },
        ],
      },
      { index: 0, allFootprints: [parent], ways: [street], options: {} },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    // Base (0-6 m): 2 floors of full 240 m²; middle upper floor (6-9 m): 2 wings (80 m² each); top (9-12 m): 1 wing (80 m²).
    expect(imp.house.floors).toHaveLength(4)
    expect(area(imp.house.floors[0]!.rooms[0]!.outline)).toBeCloseTo(240, 0)
    expect(imp.house.floors[2]!.rooms).toHaveLength(2)
    for (const room of imp.house.floors[2]!.rooms) {
      expect(area(room.outline)).toBeCloseTo(80, 0)
    }
    expect(imp.house.floors[3]!.rooms).toHaveLength(1)
    expect(area(imp.house.floors[3]!.rooms[0]!.outline)).toBeCloseTo(80, 0)

    // Shared party wall at local x = 4 (world x = 16) on floor-2 appears ONCE, marked non-exterior, with ZERO openings.
    const partyWalls = imp.house.floors[2]!.walls.filter(
      (w) => Math.abs(w.from[0] - 4) < 0.05 && Math.abs(w.to[0] - 4) < 0.05,
    )
    expect(partyWalls).toHaveLength(1)
    expect(partyWalls[0]!.exterior).toBe(false)
    expect(partyWalls[0]!.openings).toHaveLength(0)

    // All three accepted wings get their distinct roofs (6, 9, 12 m).
    expect(imp.house.roofs.map((r) => r.eaves).sort((a, b) => a - b)).toEqual([6, 9, 12])

    // Interior-overlapping rejected upper part must NOT emit an orphan roof, while exposed base stays covered.
    const withConflict = buildGeoHouse(
      {
        id: 'overlapping-wings-conflict',
        use: 'apartments',
        footprint: rectPoly(0, 0, 20, 10),
        height: 12,
        roof: { type: 'flat' },
        parts: [
          { footprint: rectPoly(0, 0, 12, 10), minHeight: 0, height: 12, roof: { type: 'flat' } },
          { footprint: rectPoly(4, 0, 16, 10), minHeight: 0, height: 9, roof: { type: 'flat' } },
          { footprint: rectPoly(16, 0, 20, 10), minHeight: 0, height: 6, roof: { type: 'flat' } },
        ],
      },
      { index: 0, allFootprints: [rectPoly(0, 0, 20, 10)], ways: [street], options: {} },
    )!

    expect(validateHouse(withConflict.house)).toEqual([])
    expect(checkHouse(withConflict.house)).toEqual([])
    // The conflicting 9 m part was never accepted onto any floor, so no 9 m roof may be emitted.
    expect(withConflict.house.roofs.some((r) => Math.abs(r.eaves - 9) < 0.1)).toBe(false)
    // Exposed base (at 6 m) + dominant 12 m wing are both covered.
    expect(withConflict.house.roofs.some((r) => Math.abs(r.eaves - 6) < 0.2)).toBe(true)
    expect(withConflict.house.roofs.some((r) => Math.abs(r.eaves - 12) < 0.2)).toBe(true)
  })

  test('#3: stepped 6/8/12 m wings align floor heights and clamp openings so checkHouse has zero roof-collision warnings', () => {
    const parent = rectPoly(0, 0, 24, 10)
    const street: GeoWay = {
      name: 'Stepstrasse',
      is: 'street',
      wide: 8,
      line: [
        [-20, -6],
        [40, -6],
      ],
    }

    const imp = buildGeoHouse(
      {
        id: 'stepped-6-8-12',
        use: 'apartments',
        footprint: parent,
        height: 12,
        roof: { type: 'flat' },
        parts: [
          { footprint: rectPoly(0, 0, 8, 10), minHeight: 0, height: 6, roof: { type: 'flat' } },
          { footprint: rectPoly(8, 0, 16, 10), minHeight: 0, height: 8, roof: { type: 'flat' } },
          { footprint: rectPoly(16, 0, 24, 10), minHeight: 0, height: 12, roof: { type: 'flat' } },
        ],
      },
      { index: 0, allFootprints: [parent], ways: [street], options: {} },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    // Upper floor for the 6->8 m band has 1.75 m wall height and openings strictly <= 1.60 m.
    const bandFloor = imp.house.floors[2]!
    expect(bandFloor.height).toBeCloseTo(1.75, 2)
    expect(bandFloor.rooms).toHaveLength(2)
    const bandOpenings = allOpenings(bandFloor.walls)
    expect(bandOpenings.length).toBeGreaterThan(0)
    for (const o of bandOpenings) {
      expect(o.sill + o.height).toBeLessThanOrEqual(1.6 + 1e-6)
    }
  })

  test('#12: 80x20 m main body with 2x40 m perpendicular narrow wing keeps the narrow wing roofed', () => {
    const narrowWingPoly: P2[] = [
      [0, 0],
      [80, 0],
      [80, 20],
      [41, 20],
      [41, 60],
      [39, 60],
      [39, 20],
      [0, 20],
    ]

    const imp = buildGeoHouse(
      {
        id: 'narrow-wing-hall',
        footprint: narrowWingPoly,
        floors: 2,
        frontAngle: 0,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [narrowWingPoly], ways: [], options: {} },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    expect(imp.house.roofs).toHaveLength(2)
    const totalRoofArea = imp.house.roofs.reduce((sum, r) => sum + (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), 0)
    expect(totalRoofArea).toBeCloseTo(1680, 0)

    // The far tip of the narrow 2x40 m wing must be covered by a dedicated roof rect.
    const hasWingRoof = imp.house.roofs.some(({ rect: [w, s, e, n] }) => e - w <= 2.5 && n - s >= 39)
    expect(hasWingRoof).toBe(true)
    for (const pt of imp.house.floors[0]!.rooms[0]!.outline) {
      const minDist = Math.min(
        ...imp.house.roofs.map(({ rect: [w, s, e, n] }) => {
          const dx = pt[0] < w ? w - pt[0] : pt[0] > e ? pt[0] - e : 0
          const dy = pt[1] < s ? s - pt[1] : pt[1] > n ? pt[1] - n : 0
          return Math.sqrt(dx * dx + dy * dy)
        }),
      )
      expect(minDist).toBeLessThanOrEqual(0.1)
    }
  })

  test('#13: wider overhanging upper part is fully enclosed by ImportedHouse.half and scene.plot', () => {
    const parent = rectPoly(0, 0, 20, 12)
    const wideUpper = rectPoly(-2.5, 0, 22.5, 12)

    const imp = buildGeoHouse(
      {
        id: 'overhanging-upper',
        use: 'office',
        footprint: parent,
        height: 6,
        roof: { type: 'flat' },
        parts: [{ footprint: wideUpper, minHeight: 6, height: 10, roof: { type: 'flat' } }],
      },
      { index: 0, allFootprints: [parent], ways: [], options: {} },
    )!

    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    // Full 25 m span must be reflected in half[0] = 12.5 m (not parent's 10 m).
    expect(imp.half[0]).toBeCloseTo(12.5, 1)
    expect(imp.half[1]).toBeCloseTo(6, 1)

    const [pw, ps, pe, pn] = imp.house.scene.plot
    for (const floor of imp.house.floors) {
      for (const wall of floor.walls) {
        for (const [x, y] of [wall.from, wall.to]) {
          expect(Math.abs(x)).toBeLessThanOrEqual(imp.half[0] + 0.01)
          expect(Math.abs(y)).toBeLessThanOrEqual(imp.half[1] + 0.01)
          expect(x).toBeGreaterThan(pw)
          expect(x).toBeLessThan(pe)
          expect(y).toBeGreaterThan(ps)
          expect(y).toBeLessThan(pn)
        }
      }
    }
  })

  test('#14: explicit frontAngle keeps primary entrance on south wall even with a road to the east', () => {
    const footprint = rectPoly(0, 0, 14, 10)
    const eastRoad: GeoWay = {
      name: 'Oststrasse',
      is: 'street',
      wide: 8,
      line: [
        [18, -30],
        [18, 30],
      ],
    }

    const res = buildGeoHouse(
      {
        id: 'explicit-front-res',
        use: 'apartments',
        footprint,
        floors: 2,
        frontAngle: 0,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [footprint], ways: [eastRoad], options: {} },
    )!

    expect(validateHouse(res.house)).toEqual([])
    expect(checkHouse(res.house)).toEqual([])
    expect(res.rotation).toBe(0)
    const resDoorWall = res.house.floors[0]!.walls.find((w) => w.openings.some((o) => o.type === 'door'))!
    expect(resDoorWall).toBeDefined()
    // South wall sits at y = -5 (length 14 m), NOT the east wall at x = +7 (length 10 m).
    expect(resDoorWall.from[1]).toBeCloseTo(-5, 1)
    expect(resDoorWall.to[1]).toBeCloseTo(-5, 1)

    // Commercial building with explicit frontAngle: 0 keeps primary glassdoor on south AND keeps east road shopfront.
    const com = buildGeoHouse(
      {
        id: 'explicit-front-shop',
        use: 'bakery',
        footprint,
        floors: 2,
        frontAngle: 0,
        roof: { type: 'flat' },
      },
      { index: 0, allFootprints: [footprint], ways: [eastRoad], options: {} },
    )!

    expect(validateHouse(com.house)).toEqual([])
    expect(checkHouse(com.house)).toEqual([])
    const comGround = com.house.floors[0]!.walls
    const comDoorWall = comGround.find((w) => w.openings.some((o) => o.type === 'glassdoor'))!
    expect(comDoorWall.from[1]).toBeCloseTo(-5, 1)
    expect(comDoorWall.to[1]).toBeCloseTo(-5, 1)
    // Secondary street-facing east wall at x = +7 still receives shopfront display windows (sill <= 0.4).
    const eastWall = comGround.find((w) => Math.abs(w.from[0] - 7) < 0.05 && Math.abs(w.to[0] - 7) < 0.05)!
    expect(eastWall.openings.some((o) => o.type === 'window' && o.sill <= 0.4)).toBe(true)
  })

  test('#17: classifyBuildingUse avoids substring collisions for public, barn, stable, farm_auxiliary, and place_of_worship', () => {
    const footprint = rectPoly(0, 0, 14, 10)
    const frontRoad: GeoWay = {
      name: 'Marktstrasse',
      is: 'street',
      wide: 7,
      line: [
        [-30, -6],
        [30, -6],
      ],
    }

    // "public" and "public_building" must map to civic (wide windows with normal sill >= 0.5, NOT shopfronts).
    for (const use of ['public', 'public_building']) {
      const imp = buildGeoHouse(
        { id: `use-${use}`, use, footprint, floors: 2, height: 7.2, roof: { type: 'flat' } },
        { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
      )!
      expect(validateHouse(imp.house)).toEqual([])
      expect(checkHouse(imp.house)).toEqual([])
      const groundOpenings = allOpenings(imp.house.floors[0]!.walls)
      expect(groundOpenings.some((o) => o.type === 'glassdoor')).toBe(true)
      const wins = groundOpenings.filter((o) => o.type === 'window')
      expect(wins.length).toBeGreaterThan(0)
      for (const w of wins) {
        expect(w.sill).toBeGreaterThanOrEqual(0.5)
        expect(w.width).toBeGreaterThanOrEqual(1.5)
      }
    }

    // "barn", "stable", and "farm_auxiliary" must map to garage/outbuilding (garage door, NO commercial shopfront).
    for (const use of ['barn', 'stable', 'farm_auxiliary']) {
      const imp = buildGeoHouse(
        { id: `use-${use}`, use, footprint: rectPoly(0, 0, 8, 5), floors: 1, height: 3.4, roof: { type: 'gable' } },
        { index: 0, allFootprints: [rectPoly(0, 0, 8, 5)], ways: [frontRoad], options: {} },
      )!
      expect(validateHouse(imp.house)).toEqual([])
      expect(checkHouse(imp.house)).toEqual([])
      const groundOpenings = allOpenings(imp.house.floors[0]!.walls)
      expect(groundOpenings.some((o) => o.type === 'garage')).toBe(true)
      expect(groundOpenings.some((o) => o.type === 'window' && o.sill <= 0.4)).toBe(false)
    }

    // "place_of_worship" must map to church (narrow single-pane arched lancets + arched portal door).
    const worship = buildGeoHouse(
      {
        id: 'use-place-of-worship',
        use: 'place_of_worship',
        footprint,
        floors: 1,
        eaves: 4.8,
        height: 8.5,
        roof: { type: 'gable', eaves: 4.8, top: 8.5 },
      },
      { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
    )!
    expect(validateHouse(worship.house)).toEqual([])
    expect(checkHouse(worship.house)).toEqual([])
    const worshipOpenings = allOpenings(worship.house.floors[0]!.walls)
    const portal = worshipOpenings.find((o) => o.type === 'door')!
    expect(portal).toBeDefined()
    expect(portal.arch).toBeGreaterThan(0)
    const lancets = worshipOpenings.filter((o) => o.type === 'window')
    expect(lancets.length).toBeGreaterThanOrEqual(4)
    for (const win of lancets) {
      expect(win.panes).toBe(1)
      expect(win.width).toBeLessThanOrEqual(1.0)
      expect(win.arch).toBeGreaterThan(0)
    }

    // Whole words "pub" and "bar" still map to commercial shopfronts.
    for (const use of ['pub', 'bar']) {
      const imp = buildGeoHouse(
        { id: `use-${use}`, use, footprint, floors: 2, height: 7.2, roof: { type: 'flat' } },
        { index: 0, allFootprints: [footprint], ways: [frontRoad], options: {} },
      )!
      expect(validateHouse(imp.house)).toEqual([])
      expect(checkHouse(imp.house)).toEqual([])
      const groundOpenings = allOpenings(imp.house.floors[0]!.walls)
      expect(groundOpenings.some((o) => o.type === 'glassdoor')).toBe(true)
      expect(groundOpenings.some((o) => o.type === 'window' && o.sill <= 0.4)).toBe(true)
    }
  })
})

describe('Stage 3: shell buildings for non-storeyed multi-part structures', () => {
  const street: GeoWay = {
    name: 'Cathedral Way',
    is: 'street',
    wide: 8,
    line: [
      [-60, -25],
      [60, -25],
    ],
  }

  test('shellReason decides from format limits, not tags or part count', () => {
    // No parts: never a shell even if tagged cathedral or tall.
    expect(
      shouldBeShell({
        id: 'plain-cathedral',
        use: 'cathedral',
        footprint: rectPoly(-10, -10, 10, 10),
        height: 80,
      }),
    ).toBe(false)

    // Many dormer parts on a 4-floor hotel: stays a house.
    expect(
      shouldBeShell({
        id: 'four-floor-hotel',
        use: 'hotel',
        floors: 4,
        height: 22,
        footprint: rectPoly(-20, -15, 20, 15),
        parts: [
          { footprint: rectPoly(-20, -15, 20, 15), minHeight: 0, height: 15, floors: 4, roof: { type: 'flat' } },
          {
            footprint: rectPoly(-18, -12, 18, 12),
            minHeight: 15,
            height: 20,
            floors: 5,
            roof: { type: 'shed', eaves: 16, top: 20 },
          },
          {
            footprint: rectPoly(-4, -2, 4, 2),
            minHeight: 19,
            height: 22,
            floors: 6,
            roof: { type: 'gable', eaves: 20, top: 22 },
          },
        ],
      }),
    ).toBe(false)

    // Small slightly steep bay (< 2 m loss at 75°) on a 3-floor house: stays a house.
    expect(
      shouldBeShell({
        id: 'three-floor-house',
        floors: 3,
        height: 18,
        footprint: rectPoly(0, 0, 14, 14),
        parts: [
          { footprint: rectPoly(0, 0, 14, 14), minHeight: 0, height: 18, roof: { type: 'gable', eaves: 13, top: 18 } },
          { footprint: rectPoly(0, 0, 2.6, 4), minHeight: 0, height: 18, roof: { type: 'hip', eaves: 13, top: 18 } },
        ],
      }),
    ).toBe(false)

    // 1. Part exceeding 60 m height / 58 m eaves limit -> shell.
    expect(
      shellReason({
        id: 'tall-tower',
        footprint: rectPoly(-10, -10, 10, 10),
        parts: [
          { footprint: rectPoly(-10, -10, 10, 10), minHeight: 0, height: 40, roof: { type: 'flat' } },
          {
            footprint: rectPoly(-5, -5, 5, 5),
            minHeight: 40,
            height: 85,
            roof: { type: 'hip', shape: 'pyramidal', eaves: 60, top: 85 },
          },
        ],
      }),
    ).toBe('exceeds storey height limit')

    // 2. Spire steeper than 75° losing > 2 m -> shell.
    expect(
      shellReason({
        id: 'steep-spire',
        footprint: rectPoly(-8, -8, 8, 8),
        parts: [
          { footprint: rectPoly(-8, -8, 8, 8), minHeight: 0, height: 20, roof: { type: 'flat' } },
          {
            footprint: rectPoly(-3, -3, 3, 3),
            minHeight: 20,
            height: 42,
            roof: { type: 'hip', shape: 'pyramidal', eaves: 22, top: 42 },
          },
        ],
      }),
    ).toBe('roof steeper than 75°')

    // 3. Three stacked non-storey tiers without building.floors -> shell.
    expect(
      shellReason({
        id: 'domed-hall',
        footprint: rectPoly(-15, -15, 15, 15),
        parts: [
          { footprint: rectPoly(-15, -15, 15, 15), minHeight: 0, height: 18, roof: { type: 'flat' } },
          {
            footprint: rectPoly(-8, -8, 8, 8),
            minHeight: 18,
            height: 30,
            roof: { type: 'barrel', shape: 'dome', eaves: 22, top: 30 },
          },
          {
            footprint: rectPoly(-2, -2, 2, 2),
            minHeight: 30,
            height: 38,
            roof: { type: 'barrel', shape: 'onion', eaves: 34, top: 38 },
          },
        ],
      }),
    ).toBe('stacked non-storey parts')
  })

  test('shell roofs cover flat, gable, hip/pyramidal, shed, barrel, dome, onion, cone and flat-under-upper-part', () => {
    const building: GeoBuilding = {
      id: 'all-roofs-shell',
      name: 'All Roofs Monument',
      use: 'church',
      footprint: rectPoly(-25, -15, 25, 15),
      height: 75,
      parts: [
        // Supporting part whose roof has no explicit height -> becomes flat under the spire.
        {
          footprint: rectPoly(-24, -14, -12, -2),
          minHeight: 0,
          height: 30,
          roof: { type: 'hip', shape: 'pyramidal' },
          wallSurface: 'stone',
        },
        {
          footprint: rectPoly(-22, -12, -14, -4),
          minHeight: 30,
          height: 75,
          roof: { type: 'hip', shape: 'pyramidal', eaves: 45, top: 75 },
          wallSurface: 'stone',
          roofSurface: 'stone:#555555',
        },
        // Gable (masonry gable + roof between them).
        {
          footprint: rectPoly(-12, -12, 4, 2),
          minHeight: 0,
          height: 24,
          roof: { type: 'gable', eaves: 16, top: 24 },
          wallSurface: 'stone',
          roofSurface: 'metal',
        },
        // Shed.
        {
          footprint: rectPoly(-12, 2, 4, 12),
          minHeight: 0,
          height: 14,
          roof: { type: 'shed', eaves: 10, top: 14, fallAngle: 180 },
          wallSurface: 'stone',
          roofSurface: 'metal',
        },
        // Elongated hip.
        {
          footprint: rectPoly(4, -12, 16, -4),
          minHeight: 0,
          height: 18,
          roof: { type: 'hip', eaves: 12, top: 18 },
          wallSurface: 'stone',
          roofSurface: 'rooftiles',
        },
        // Dome.
        {
          footprint: rectPoly(4, -2, 14, 8),
          minHeight: 0,
          height: 26,
          roof: { type: 'barrel', shape: 'dome', eaves: 18, top: 26 },
          wallSurface: 'stone',
          roofSurface: 'metal:#689a78',
        },
        // Onion.
        {
          footprint: rectPoly(16, -12, 22, -6),
          minHeight: 0,
          height: 32,
          roof: { type: 'barrel', shape: 'onion', eaves: 24, top: 32 },
          wallSurface: 'stone',
          roofSurface: 'gold',
        },
        // Cone.
        {
          footprint: rectPoly(16, -4, 22, 2),
          minHeight: 0,
          height: 34,
          roof: { type: 'hip', shape: 'cone', eaves: 22, top: 34 },
          wallSurface: 'stone',
          roofSurface: 'green',
        },
        // Barrel / round.
        {
          footprint: rectPoly(16, 4, 24, 12),
          minHeight: 0,
          height: 18,
          roof: { type: 'barrel', shape: 'round', eaves: 14, top: 18 },
          wallSurface: 'stone',
          roofSurface: 'metal',
        },
      ],
    }

    const imp = buildGeoHouse(building, { index: 0, allFootprints: [building.footprint], ways: [street], options: {} })!
    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])
    expect(imp.house.floors[0]!.rooms).toEqual([])
    expect(imp.house.floors[0]!.walls).toEqual([])
    expect(imp.house.roofs).toEqual([])
    expect(imp.house.objects).toHaveLength(1)

    const shellObj = imp.house.objects[0]!
    expect(objectSize(shellObj)[2]).toBeCloseTo(75, 1)
    const parts = shellObj.parts!
    expect(parts.some((p) => p.shape === 'sphere' && p.half === true)).toBe(true)
    expect(parts.some((p) => p.shape === 'turned')).toBe(true)
    expect(parts.some((p) => p.shape === 'cone')).toBe(true)
    expect(parts.some((p) => p.shape === 'roof' && p.form === 'barrel')).toBe(true)
    // Supporting base (0..30) became flat, so its extruded outline is 30 m tall.
    expect(parts.some((p) => p.shape === 'outline' && p.flat === true && p.thick === 30)).toBe(true)
    // Church archetype produces pointed arch outline windows with repeat.
    const churchWins = parts.filter((p) => p.shape === 'outline' && !p.flat)
    expect(churchWins.length).toBeGreaterThan(0)
    expect(churchWins.some((p) => p.repeat !== undefined)).toBe(true)
  })

  test('non-convex L-shaped shell roof does not bridge its concave notch, and non-church archetype uses plain repeated windows', () => {
    const lRing: P2[] = [
      [-12, -12],
      [12, -12],
      [12, 0],
      [0, 0],
      [0, 12],
      [-12, 12],
    ]
    const building: GeoBuilding = {
      id: 'l-palace',
      name: 'L Palace',
      use: 'civic',
      footprint: lRing,
      height: 68,
      parts: [
        {
          footprint: lRing,
          minHeight: 0,
          height: 22,
          roof: { type: 'gable', eaves: 16, top: 22 },
          wallSurface: 'stone',
        },
        {
          footprint: rectPoly(-10, -10, -4, -4),
          minHeight: 22,
          height: 68,
          roof: { type: 'hip', shape: 'pyramidal', eaves: 44, top: 68 },
          wallSurface: 'stone',
        },
      ],
    }

    const imp = buildGeoHouse(building, { index: 0, allFootprints: [lRing], ways: [street], options: {} })!
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    // Civic archetype uses plain box windows (not pointed church outlines) with repeat.
    const parts = imp.house.objects[0]!.parts!
    const boxWins = parts.filter((p) => p.shape === 'box')
    expect(boxWins.length).toBeGreaterThan(0)
    expect(boxWins.some((p) => p.repeat !== undefined)).toBe(true)
    expect(parts.some((p) => p.shape === 'outline' && !p.flat)).toBe(false)

    // No roof hull may cover the concave notch center [6, 6] in world space.
    const rad = (imp.rotation * Math.PI) / 180
    const [c, s] = [Math.cos(rad), Math.sin(rad)]
    const toWorld = ([x, y]: P2): P2 => [imp.at[0] + x * c - y * s, imp.at[1] + x * s + y * c]
    const hulls = parts.filter((p) => p.shape === 'hull' && p.points)
    for (const h of hulls) {
      const worldPts = h.points!.map(([x, y]): P2 => toWorld([x, y]))
      const xs = worldPts.map((pt) => pt[0])
      const ys = worldPts.map((pt) => pt[1])
      const coversNotch =
        Math.min(...xs) < 5.5 && Math.max(...xs) > 6.5 && Math.min(...ys) < 5.5 && Math.max(...ys) > 6.5
      expect(coversNotch).toBe(false)
    }
  })

  test('shell openings skip occluded faces where an adjacent part covers the wall', () => {
    const building: GeoBuilding = {
      id: 'occluded-shell',
      footprint: rectPoly(-12, -6, 12, 6),
      height: 70,
      parts: [
        { footprint: rectPoly(-12, -6, 0, 6), minHeight: 0, height: 24, roof: { type: 'flat' } },
        { footprint: rectPoly(0, -6, 12, 6), minHeight: 0, height: 70, roof: { type: 'flat' } },
      ],
    }
    const imp = buildGeoHouse(building, { index: 0, allFootprints: [building.footprint], ways: [], options: {} })!
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])

    // Every expanded window below z = 24 must NOT sit on the shared interior boundary x = 0.
    const winParts = imp.house.objects[0]!.parts!.filter((p) => p.shape === 'box').flatMap(expanded)
    const onSharedLow = winParts.filter((p) => Math.abs(p.at?.[0] ?? 99) < 0.25 && (p.at?.[2] ?? 99) < 23.5)
    expect(onSharedLow).toHaveLength(0)
  })

  test('limits: 260-corner outline and 320 m spire simplify cleanly with zero validation faults', () => {
    const circle260: P2[] = Array.from({ length: 260 }, (_, i) => {
      const a = (i / 260) * Math.PI * 2
      return [Math.cos(a) * 14, Math.sin(a) * 14] as P2
    })
    const building: GeoBuilding = {
      id: 'huge-spire',
      name: 'Giant Tower',
      footprint: circle260,
      height: 320,
      parts: [
        { footprint: circle260, minHeight: 0, height: 120, roof: { type: 'flat' } },
        {
          footprint: circle260.map(([x, y]): P2 => [x * 0.5, y * 0.5]),
          minHeight: 120,
          height: 320,
          roof: { type: 'hip', shape: 'pyramidal', eaves: 180, top: 320 },
        },
      ],
    }
    const imp = buildGeoHouse(building, { index: 0, allFootprints: [circle260], ways: [], options: {} })!
    expect(imp).toBeDefined()
    expect(validateHouse(imp.house)).toEqual([])
    expect(checkHouse(imp.house)).toEqual([])
    expect(objectSize(imp.house.objects[0]!)[2]).toBeCloseTo(320, 1)
    for (const part of imp.house.objects[0]!.parts!) {
      if (part.outline) expect(part.outline.length).toBeLessThanOrEqual(200)
      if (part.points) expect(part.points.length).toBeLessThanOrEqual(200)
    }
  })

  test('buildings inside a shell are absorbed without unplaced warning, while touching neighbors stay apart', async () => {
    const cathedral: GeoBuilding = {
      id: 'cathedral',
      name: 'Main Cathedral',
      use: 'cathedral',
      footprint: rectPoly(-20, -10, 20, 10),
      height: 110,
      parts: [
        {
          footprint: rectPoly(-20, -10, 20, 10),
          minHeight: 0,
          height: 35,
          roof: { type: 'gable', eaves: 24, top: 35 },
        },
      ],
    }
    // Contained inside cathedral -> absorbed into its parts.
    const northTower: GeoBuilding = {
      id: 'north-tower',
      name: 'North Tower',
      footprint: rectPoly(-18, 2, -10, 9),
      height: 110,
      parts: [
        { footprint: rectPoly(-18, 2, -10, 9), minHeight: 0, height: 60, roof: { type: 'flat' } },
        {
          footprint: rectPoly(-17, 3, -11, 8),
          minHeight: 60,
          height: 110,
          roof: { type: 'hip', shape: 'pyramidal', eaves: 70, top: 110 },
        },
      ],
    }
    // Touching cathedral's east edge (x = 20) -> must stay a separate house.
    const annex: GeoBuilding = {
      id: 'east-annex',
      name: 'East Annex',
      footprint: rectPoly(20, -6, 30, 6),
      height: 9,
      floors: 3,
      roof: { type: 'flat' },
    }
    const scene: GeoScene = {
      origin: { lon: 7, lat: 51, elevation: 0 },
      buildings: [cathedral, northTower, annex],
      open: [],
      ways: [
        {
          name: 'Domplatz',
          is: 'street',
          wide: 6,
          line: [
            [-90, -16],
            [90, -16],
          ],
        },
      ],
    }

    // Single-house import also absorbs the contained North Tower.
    const single = importSingleHouse(scene, 'cathedral')!
    expect(single).toBeDefined()
    expect(validateHouse(single.house)).toEqual([])
    expect(checkHouse(single.house)).toEqual([])
    expect(objectSize(single.house.objects[0]!)[2]).toBeCloseTo(110, 1)

    // Full scenery import: North Tower absorbed (not named in unplaced warning); East Annex stays separate.
    const res = buildGeoScenery(scene, { size: 180 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.houses.map((h) => h.sourceId).sort()).toEqual(['cathedral', 'east-annex'])
    expect(res.warnings.join(' ')).not.toContain('North Tower')
    const builtCathedral = res.houses.find((h) => h.sourceId === 'cathedral')!
    expect(builtCathedral.plot).toBeDefined()
    expect(objectSize(builtCathedral.house.objects[0]!)[2]).toBeCloseTo(110, 1)

    // Downstream consumers on roomless shell: growScenery, topology, digest.
    const { grown, problems, style } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(style).toEqual([])
    expect(grown).toBeDefined()
    expect(grown!.houses.length).toBeGreaterThanOrEqual(2)

    const hTopo = houseTopology(builtCathedral.house)
    expect(hTopo.footprint[0]).toBeGreaterThan(35)
    expect(hTopo.footprint[1]).toBeGreaterThan(15)
    expect(houseDigest(builtCathedral.house)).toContain('Main Cathedral')

    const sTopo = sceneryTopology(grown!)
    expect(sTopo.houses).toBe(grown!.houses.length)
    expect(sceneryDigest(grown!)).toContain('Main Cathedral')
  })

  test('graded slope placing: L-shaped shell uses ground footprint & envelope to clear corner street and populate grown.regions', async () => {
    const lFootprint: P2[] = [
      [-20, -10],
      [20, -10],
      [20, 4],
      [-2, 4],
      [-2, 18],
      [-20, 18],
    ]
    const shellBuilding: GeoBuilding = {
      id: 'hill-cathedral',
      name: 'Hill Cathedral',
      use: 'church',
      footprint: lFootprint,
      height: 72,
      parts: [
        { footprint: lFootprint, minHeight: 0, height: 24, roof: { type: 'flat' } },
        {
          footprint: rectPoly(-18, -8, -8, 2),
          minHeight: 24,
          height: 72,
          roof: { type: 'hip', shape: 'pyramidal', eaves: 45, top: 72 },
        },
      ],
    }
    const scene: GeoScene = {
      origin: { lon: 7, lat: 51, elevation: 0 },
      buildings: [shellBuilding],
      open: [],
      ways: [
        {
          name: 'Slope Street',
          is: 'street',
          wide: 6,
          line: [
            [-95, -16],
            [95, -16],
          ],
          levels: [2, 8],
        },
        {
          // Passes through the empty NE notch [10, 12] of the L-shaped plot's bounding rectangle
          // without touching the L-shaped shell itself, and connects to Slope Street outside the building.
          name: 'Corner Lane',
          is: 'lane',
          wide: 4,
          line: [
            [28, -16],
            [28, 12],
            [6, 12],
          ],
          levels: [6.0, 6.4, 6.0],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 180, elevationAt: (e, n) => 5 + e * 0.03 + n * 0.02 })
    expect(checkScenery(res.scenery)).toEqual([])
    const built = res.houses.find((h) => h.sourceId === 'hill-cathedral')!
    expect(built.plot).toBeDefined()

    const plot = built.plot!
    const change = res.scenery.changes![plot.id]!
    expect(typeof change).toBe('object')
    const placedHouse = (change as { house: typeof built.house }).house
    const env = houseWorldEnvelope(plot, placedHouse)
    expect(env.insidePlot).toBe(true)
    expect(env.polys.length).toBeGreaterThanOrEqual(2)
    const groundFp = houseGroundFootprint(plot, placedHouse)
    expect(groundFp.length).toBeGreaterThanOrEqual(1)
    // Concave corner [10, 12] is outside the ground footprint.
    expect(groundFp.some((poly) => pointInPolygon([10, 12], poly))).toBe(false)

    const { grown, problems, style } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(style).toEqual([])
    const region = grown!.regions!.find((r) => r.id === plot.id)!
    expect(region.pieces.length).toBeGreaterThanOrEqual(1)
    expect(region.pieces.some((poly) => pointInPolygon([10, 12], poly))).toBe(false)
  })

  test('review #1: unusable, stray, far, and self-crossing parts are ignored before shellReason and fallback stays regular', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const base: GeoBuilding = { id: 'a', footprint: fp, floors: 4, height: 12, roof: { type: 'flat' } }
    const ctxOf = (b: GeoBuilding) => ({
      index: 0,
      allFootprints: [b.footprint],
      ways: [],
      options: { openings: false },
    })

    // Tiny stray, degenerate collinear, self-crossing, and far-away parts never trigger a shell.
    for (const part of [
      { footprint: rectPoly(0, 0, 0.4, 0.4), height: 88 },
      {
        footprint: [
          [0, 0],
          [1, 1],
          [2, 2],
        ] as P2[],
        height: 80,
      },
      {
        footprint: [
          [-8, -8],
          [8, 8],
          [-8, 8],
          [6, -8],
        ] as P2[],
        height: 80,
      },
      { footprint: rectPoly(500, 500, 502, 502), height: 88 },
    ]) {
      const b: GeoBuilding = { ...base, parts: [part] }
      expect(shellReason(b)).toBeUndefined()
    }
    const crossingBuilt = buildGeoHouse(
      {
        ...base,
        parts: [
          {
            footprint: [
              [-8, -8],
              [8, 8],
              [-8, 8],
              [6, -8],
            ],
            height: 80,
          },
        ],
      },
      ctxOf(base),
    )!
    expect(crossingBuilt.house.objects).toHaveLength(0)
    expect(crossingBuilt.house.floors.length).toBe(4)
    expect(validateHouse(crossingBuilt.house)).toEqual([])
  })

  test('review #2: missing heights inherit parent/floors with storeyHeight, small annexes keep parent body, minHeight-only drops', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const small = rectPoly(-2, -2, 2, 2)
    const opts = { storeyHeight: 4, openings: false }
    const ctxOf = (b: GeoBuilding) => ({ index: 0, allFootprints: [b.footprint], ways: [], options: opts })

    // Heightless full-area part inherits 80 m parent; floors-only respects storeyHeight = 4 (20 * 4 = 80).
    for (const b of [
      {
        id: 'missing',
        footprint: fp,
        height: 80,
        floors: 20,
        roof: { type: 'flat' as const },
        parts: [{ footprint: fp }],
      },
      {
        id: 'floors',
        footprint: fp,
        height: 80,
        roof: { type: 'flat' as const },
        parts: [{ footprint: fp, floors: 20 }],
      },
      {
        id: 'annex',
        footprint: fp,
        height: 80,
        roof: { type: 'flat' as const },
        parts: [{ footprint: small, height: 5 }],
      },
    ]) {
      const built = buildGeoHouse(b, ctxOf(b))!
      expect(validateHouse(built.house)).toEqual([])
      expect(objectSize(built.house.objects[0]!)[2]).toBeCloseTo(80, 1)
    }

    // Small untagged ground part on 65 m parent never inherits 65 m; minHeight-only above parent is dropped.
    const minOnly: GeoBuilding = {
      id: 'min-only',
      footprint: fp,
      height: 12,
      roof: { type: 'flat' },
      parts: [
        { footprint: fp, height: 40 },
        { footprint: small, minHeight: 62 },
      ],
    }
    expect(shellReason(minOnly, opts)).toBeUndefined()
    const palasSpike: GeoBuilding = {
      id: 'palas-like',
      footprint: fp,
      height: 65,
      parts: [
        { footprint: fp, height: 40, roof: { type: 'flat' } },
        { footprint: rectPoly(0, 0, 1, 0.8) },
        { footprint: small, minHeight: 40, height: 65, roof: { type: 'hip', shape: 'cone', eaves: 53, top: 65 } },
      ],
    }
    const builtPalas = buildGeoHouse(palasSpike, ctxOf(palasSpike))!
    const tinyPart = builtPalas.house.objects[0]!.parts!.find(
      (p) => p.shape === 'outline' && p.outline!.length === 4 && (p.thick as number) <= 6.5,
    )
    expect(tinyPart).toBeDefined()
    expect(tinyPart!.thick).toBeLessThanOrEqual(6)
  })

  test('review #4: nothing floats — off-centre tower flattens heightless pyramid base and per-part support holds with annex', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const off = rectPoly(-8, -8, -4, -4)
    const smallSpire: GeoBuilding = {
      id: 'spire',
      footprint: fp,
      height: 80,
      parts: [
        { footprint: fp, height: 30, roof: { type: 'hip', shape: 'pyramidal' } },
        { footprint: off, minHeight: 30, height: 80 },
      ],
    }
    const built = buildGeoHouse(smallSpire, { index: 0, allFootprints: [fp], ways: [], options: { openings: false } })!
    const basePart = built.house.objects[0]!.parts!.find((p) => p.shape === 'outline' && p.at?.[2] === 0)!
    expect(basePart.thick).toBe(30)

    const raised: GeoBuilding = {
      id: 'raised',
      footprint: fp,
      height: 80,
      parts: [{ footprint: off, minHeight: 20, height: 80 }],
    }
    const annex: GeoBuilding = { id: 'annex', footprint: rectPoly(4, 4, 8, 8), height: 6 }
    const scene: GeoScene = {
      origin: { lon: 7, lat: 51, elevation: 0 },
      buildings: [raised, annex],
      open: [],
      ways: [
        {
          name: 'Road',
          is: 'street',
          wide: 6,
          line: [
            [-90, -15],
            [90, -15],
          ],
        },
      ],
    }
    const single = importSingleHouse(scene, 'raised', { openings: false })!
    expect(single.house.objects[0]!.parts!.some((p) => p.at?.[2] === 0 && p.thick === 20)).toBe(true)
  })

  test('review #5: strict majority absorption, deterministic owner, ground rebasing, courtyard holes, and stats.absorbedBuildings', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const host: GeoBuilding = {
      id: 'host',
      footprint: fp,
      ground: 2,
      height: 80,
      parts: [{ footprint: rectPoly(-2, -2, 2, 2), height: 80 }],
    }
    const cand = (x: number): GeoBuilding => ({
      id: `c-${x}`,
      footprint: rectPoly(x, 0, x + 10, 5),
      ground: 9,
      height: 12,
      roof: { type: 'flat' },
    })

    // 51% absorbs; 50% tie and 49% do not.
    expect(absorbContainedBuildings([host, cand(4.9)]).absorbed.has(1)).toBe(true)
    expect(absorbContainedBuildings([host, cand(5.0)]).absorbed.size).toBe(0)
    expect(absorbContainedBuildings([host, cand(5.1)]).absorbed.size).toBe(0)

    // Rebased minHeight (9 - 2 = 7) and stats add up (sourceBuildings = importedHouses + skippedBuildings + absorbedBuildings).
    const inner: GeoBuilding = {
      id: 'inner',
      footprint: rectPoly(3, -3, 9, 3),
      ground: 9,
      height: 12,
      roof: { type: 'flat' },
    }
    const res = buildGeoScenery(
      {
        origin: { lon: 7, lat: 51, elevation: 0 },
        buildings: [inner, host],
        open: [],
        ways: [
          {
            name: 'Road',
            is: 'street',
            wide: 6,
            line: [
              [-90, -15],
              [90, -15],
            ],
          },
        ],
      },
      { openings: false },
    )
    expect(res.buildings[0]).toMatchObject({ sourceId: 'inner', status: 'absorbed', hostId: res.buildings[1]!.id })
    expect(res.stats.absorbedBuildings).toBe(1)
    expect(res.stats.importedHouses + res.stats.skippedBuildings + res.stats.absorbedBuildings).toBe(
      res.stats.sourceBuildings,
    )
    const rebased = res.houses[0]!.house.objects[0]!.parts!.find((p) => p.at?.[2] === 7 && p.thick === 12)
    expect(rebased).toBeDefined()

    // Courtyard building inside a multipolygon inner ring stays separate.
    const ring = (w: number, s: number, e: number, n: number) =>
      [
        [w, s],
        [e, s],
        [e, n],
        [w, n],
        [w, s],
      ].map(([x, y]) => ({ lon: 7 + x! / 70000, lat: 51 + y! / 111000 }))
    const mpScene = parseOverpass(
      {
        elements: [
          {
            type: 'relation',
            id: 10,
            tags: { type: 'multipolygon', building: 'yes', name: 'Hall', height: '80' },
            members: [
              { type: 'way', ref: 1, role: 'outer', geometry: ring(-20, -20, 20, 20) },
              { type: 'way', ref: 2, role: 'inner', geometry: ring(-8, -8, 8, 8) },
            ],
          },
          { type: 'way', id: 3, tags: { building: 'yes', height: '8', name: 'Kiosk' }, geometry: ring(-3, -3, 3, 3) },
          { type: 'way', id: 4, tags: { 'building:part': 'yes', height: '80' }, geometry: ring(-20, -20, 20, -8) },
        ],
      },
      { origin: { lon: 7, lat: 51, elevation: 0 } },
    )
    expect(mpScene.buildings.find((b) => b.name === 'Hall')?.holes?.length).toBe(1)
    expect(absorbContainedBuildings(mpScene.buildings).absorbed.size).toBe(0)
  })

  test('review #6: shellReason excludes pitched tops with eaves <= 58 m, uses ridgeAngle run, and ignores nested non-stacked parts', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    // Eaves 51 m, ridge 63 m -> stays a regular house.
    expect(
      shellReason({
        id: 'tallroof',
        footprint: fp,
        height: 63,
        eaves: 51,
        floors: 16,
        roof: { type: 'gable', eaves: 51, top: 63 },
        parts: [{ footprint: fp, height: 63, floors: 16, roof: { type: 'gable', eaves: 51, top: 63 } }],
      }),
    ).toBeUndefined()

    // Ridge runs N-S (90°) across 20x2 m strip -> run is 10 m, pitch ~39° -> stays a regular house.
    expect(
      shellReason({
        id: 'across',
        footprint: rectPoly(-10, -1, 10, 1),
        height: 20,
        parts: [
          {
            footprint: rectPoly(-10, -1, 10, 1),
            height: 20,
            roof: { type: 'gable', ridgeAngle: 90, eaves: 12, top: 20 },
          },
        ],
      }),
    ).toBeUndefined()

    // Nested overlapping intervals (0..16, 3..12, 6..9) are NOT stacked tiers.
    expect(
      shellReason({
        id: 'nested',
        footprint: fp,
        height: 16,
        parts: [
          { footprint: fp, height: 16 },
          { footprint: rectPoly(-6, -6, 6, 6), minHeight: 3, height: 12 },
          { footprint: rectPoly(-2, -2, 2, 2), minHeight: 6, height: 9 },
        ],
      }),
    ).toBeUndefined()

    // Floors-only part exceeding 58 m triggers shellReason.
    expect(
      shellReason({ id: 'levels', footprint: fp, parts: [{ footprint: fp, floors: 25, roof: { type: 'flat' } }] }),
    ).toBe('exceeds storey height limit')
  })

  test('review #8: garden with custom bench is not treated as a shell by houseBounds, wallsOf, or wallless', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const built = buildGeoHouse(
      { id: 's', footprint: fp, height: 80, parts: [{ footprint: fp, height: 80 }] },
      { index: 0, allFootprints: [fp], ways: [], options: { openings: false } },
    )!
    expect(wallless(built.house)).toBeUndefined()
    expect(houseBounds(built.house)).toEqual([-10, -10, 10, 10])

    const garden = structuredClone(built.house)
    garden.objects = [
      {
        id: 'bench',
        type: 'custom',
        name: 'Bench',
        position: [5, 5],
        rotation: 0,
        parts: [{ shape: 'box', size: [2, 1, 1], surface: 'wood' }],
      },
    ]
    expect(houseBounds(garden)).toEqual([0, 0, 0, 0])
    expect(wallless(garden)).toBeDefined()
    expect(wallsOf(garden)[0]).toBe(Infinity)
  })

  test('review #9: shell geometry handles L-shaped domes, triangle ridges, long slanted walls, local clamping, 400 m height, and 260-corner circles', () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const ctxOf = (b: GeoBuilding, openings = false) => ({
      index: 0,
      allFootprints: [b.footprint],
      ways: [],
      options: { openings },
    })

    // L-shaped dome falls back to hull pieces instead of a single bounding sphere.
    const lRing: P2[] = [
      [-10, -10],
      [10, -10],
      [10, -4],
      [-4, -4],
      [-4, 10],
      [-10, 10],
    ]
    const lDome = buildGeoHouse(
      {
        id: 'ldome',
        footprint: fp,
        height: 80,
        parts: [{ footprint: lRing, height: 80, roof: { type: 'barrel', shape: 'dome', eaves: 70 } }],
      },
      ctxOf({ id: 'ldome', footprint: fp }),
    )!
    expect(lDome.house.objects[0]!.parts!.some((p) => p.shape === 'sphere')).toBe(false)

    // Triangle gable ridge ends on the triangle outline (x <= 0 at y = 0).
    const tri: P2[] = [
      [-10, -10],
      [10, -10],
      [-10, 10],
    ]
    const triGable = buildGeoHouse(
      {
        id: 'tri',
        footprint: fp,
        height: 80,
        parts: [{ footprint: tri, height: 80, roof: { type: 'gable', eaves: 70, ridgeAngle: 0 } }],
      },
      ctxOf({ id: 'tri', footprint: fp }),
    )!
    const roofHull = triGable.house.objects[0]!.parts!.find((p) => p.shape === 'hull')!
    for (const [x, y, z] of roofHull.points!) {
      if (z === 80) expect(x + y).toBeLessThanOrEqual(0.05)
    }

    // Long 160 m slanted wall windows stay within 2 cm of the wall line.
    const longWall: P2[] = [
      [-80, -20],
      [80, 0.6],
      [80, 10],
      [-80, -10.6],
    ]
    const slanted = buildGeoHouse(
      {
        id: 'slanted',
        footprint: rectPoly(-80, -20, 80, 20),
        height: 80,
        parts: [
          { footprint: longWall, height: 12 },
          { footprint: rectPoly(-2, -2, 2, 2), height: 80 },
        ],
      },
      ctxOf({ id: 'slanted', footprint: rectPoly(-80, -20, 80, 20) }, true),
    )!
    const winPart = slanted.house.objects[0]!.parts!.find((p) => p.shape === 'box')!
    const lastWin = expanded(winPart).at(-1)!.at!
    const slope = 20.6 / 160
    const gap = Math.abs(lastWin[1] + 20 - (lastWin[0] + 80) * slope) / Math.sqrt(1 + slope * slope)
    expect(gap).toBeLessThan(0.02)

    // Coordinates far from origin are localized before clamping; 400 m height & 260-corner circle work in importSingleHouse.
    const circle260: P2[] = Array.from({ length: 260 }, (_, i) => [
      500 + Math.cos((2 * Math.PI * i) / 260) * 14,
      Math.sin((2 * Math.PI * i) / 260) * 14,
    ])
    const tallRound: GeoBuilding = {
      id: 'round-400',
      footprint: circle260,
      height: 400,
      parts: [{ footprint: circle260, height: 400, roof: { type: 'hip', eaves: 180 } }],
    }
    const single = importSingleHouse(
      { origin: { lon: 7, lat: 51, elevation: 0 }, buildings: [tallRound], open: [], ways: [] },
      'round-400',
      { openings: false },
    )!
    expect(single).toBeDefined()
    expect(validateHouse(single.house)).toEqual([])
    expect(objectSize(single.house.objects[0]!)[2]).toBeCloseTo(400, 1)
    expect(single.at[0]).toBeCloseTo(500, 1)
  })

  test('review #10: structural part budget caps huge shells below misfit limit so growScenery keeps the shell', async () => {
    const fp = rectPoly(-10, -10, 10, 10)
    const many: GeoBuilding = {
      id: 'many',
      footprint: fp,
      height: 80,
      parts: Array.from({ length: 1501 }, (_, i) => ({
        footprint: rectPoly(
          -10 + (i % 40) * 0.5,
          -10 + Math.floor(i / 40) * 0.5,
          -9.5 + (i % 40) * 0.5,
          -9.5 + Math.floor(i / 40) * 0.5,
        ),
        height: 80,
      })),
    }
    const res = buildGeoScenery(
      {
        origin: { lon: 7, lat: 51, elevation: 0 },
        buildings: [many],
        open: [],
        ways: [
          {
            name: 'Road',
            is: 'street',
            wide: 6,
            line: [
              [-90, -15],
              [90, -15],
            ],
          },
        ],
      },
      { openings: false },
    )
    expect(res.stats.placedInScenery).toBe(1)
    const built = res.houses[0]!
    expect(validateHouse(built.house)).toEqual([])
    expect(built.house.objects[0]!.parts!.length).toBeLessThanOrEqual(1400)
    const placed = Object.values(res.scenery.changes!)[0]!
    expect(typeof placed === 'object' && placed.house).toBeTruthy()
    expect(
      misfit((placed as { house: typeof built.house }).house, { wide: 20, deep: 20 } as Parameters<typeof misfit>[1]),
    ).toBeUndefined()
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.houses[0]?.house.objects[0]?.id).toBe('shell')
  })

  test('review2 #1: DEM-sampled grounds do not rebase absorbed shell parts while source-provided grounds do', () => {
    const fp = rectPoly(-30, -15, 30, 15)
    const towerFp = rectPoly(-28, -10, -18, 10)
    const base: GeoBuilding = {
      id: 'dom',
      footprint: fp,
      height: 157,
      parts: [
        { footprint: fp, height: 45, roof: { type: 'flat' } },
        { footprint: rectPoly(18, -10, 28, 10), height: 157, roof: { type: 'flat' } },
      ],
    }
    const northTower: GeoBuilding = {
      id: 'north',
      footprint: towerFp,
      height: 157,
      roof: { type: 'flat' },
    }
    // No source `ground` on either building; sloped elevationAt differs by ~2.3 m between centroid and west tower.
    const res = buildGeoScenery(
      {
        origin: { lon: 7, lat: 51, elevation: 0 },
        buildings: [base, northTower],
        open: [],
        ways: [
          {
            name: 'Domplatz',
            is: 'street',
            wide: 6,
            line: [
              [-90, -24],
              [90, -24],
            ],
          },
        ],
      },
      { openings: false, elevationAt: (e) => 10 - e * 0.1 },
    )
    expect(res.stats.absorbedBuildings).toBe(1)
    expect(objectSize(res.houses[0]!.house.objects[0]!)[2]).toBeCloseTo(157, 1)
  })

  test('review2 #2: gable roof with ridge cut inside polygon bounds still emits masonry gable wall and roof cover', () => {
    // Slightly skewed trapezoid (like Palas) where the ridge intersects the sloped end walls inside [a0, a1].
    const skewed: P2[] = [
      [-14, 6],
      [-10, -14],
      [12, -14],
      [8, 10],
    ]
    const b: GeoBuilding = {
      id: 'palas-gable',
      footprint: skewed,
      height: 65,
      wallSurface: 'stone:#ddd',
      roofSurface: 'slate:#222',
      parts: [{ footprint: skewed, height: 65, roof: { type: 'gable', eaves: 53, top: 65 } }],
    }
    const built = buildGeoHouse(b, { index: 0, allFootprints: [skewed], ways: [], options: { openings: false } })!
    const hulls = built.house.objects[0]!.parts!.filter((p) => p.shape === 'hull')
    expect(hulls.some((h) => h.surface === 'stone:#ddd')).toBe(true)
    expect(hulls.some((h) => h.surface === 'slate:#222')).toBe(true)
    expect(validateHouse(built.house)).toEqual([])
  })

  test('review2 #3: cantilevered bay leaning on a grounded wall keeps its minHeight while a detached part gets support', () => {
    const mainFp = rectPoly(-10, -6, 10, 6)
    const bayFp = rectPoly(-3, -9, 3, -6) // shares y = -6 edge with mainFp (0..46)
    const detachedFp = rectPoly(14, -2, 18, 2) // 4 m away from mainFp, floating at 15..23
    const b: GeoBuilding = {
      id: 'palas-bay',
      footprint: rectPoly(-10, -9, 18, 6),
      height: 65,
      parts: [
        { footprint: mainFp, height: 65, roof: { type: 'flat' } },
        { footprint: bayFp, minHeight: 15, height: 23, roof: { type: 'flat' } },
        { footprint: detachedFp, minHeight: 15, height: 23, roof: { type: 'flat' } },
      ],
    }
    const built = buildGeoHouse(b, { index: 0, allFootprints: [b.footprint], ways: [], options: { openings: false } })!
    const outlines = built.house.objects[0]!.parts!.filter((p) => p.shape === 'outline')
    // Bay (area 18 m²) stays cantilevered at z = 15 with height 8 m.
    const bay = outlines.find((p) => p.at?.[2] === 15 && p.thick === 8)
    expect(bay).toBeDefined()
    // Detached floating part (area 16 m²) is extended down to z = 0 (thick = 23 m).
    const groundedDetached = outlines.find((p) => p.at?.[2] === 0 && p.thick === 23)
    expect(groundedDetached).toBeDefined()
  })
})
