import { describe, expect, test } from 'bun:test'
import { area, checkHouse, validateHouse } from '../src/index.js'
import { buildGeoHouse, type GeoBuilding, type GeoWay } from '../src/geo/index.js'
import type { Opening, P2, Rect, Wall } from '../src/house/schema.js'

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
