import { describe, expect, test } from 'bun:test'
import { mergeGeoScenes, reprojectGeoScene } from '../src/geo/compose.js'
import {
  importOverture,
  OVERTURE_DEFAULT_RELEASE,
  OVERTURE_THEMES,
  overtureCliCommands,
  overtureDuckDbSql,
  parseOverture,
  type OvertureFeature,
  type OvertureFeatureCollection,
  type OvertureThemeBundle,
} from '../src/geo/overture.js'
import { localToWgs84 } from '../src/geo/project.js'
import type { GeoBbox, GeoOrigin, GeoTenant } from '../src/geo/types.js'
import type { P2 } from '../src/house/schema.js'
import { validateHouse } from '../src/house/validate.js'
import { checkScenery, growScenery } from '../src/scenery/index.js'

const ORIGIN: GeoOrigin = { lon: 11.5755, lat: 48.1372, elevation: 520 }

function rectRing(w: number, s: number, e: number, n: number): [number, number][][] {
  const pts: P2[] = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ]
  return [pts.map((p) => localToWgs84(p, ORIGIN))]
}

function lineCoords(pts: P2[]): [number, number][] {
  return pts.map((p) => localToWgs84(p, ORIGIN))
}

function makeNeighborhoodFeatures(): {
  buildings: OvertureFeature[]
  buildingParts: OvertureFeature[]
  segments: OvertureFeature[]
  landUse: OvertureFeature[]
  land: OvertureFeature[]
  water: OvertureFeature[]
} {
  const buildings: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'bldg-gable',
      geometry: { type: 'Polygon', coordinates: rectRing(-24, 9, -12, 19) },
      properties: {
        theme: 'buildings',
        type: 'building',
        names: { primary: 'Old Bakery' },
        subtype: 'residential',
        class: 'house',
        height: 11,
        roof_height: 3.5,
        roof_shape: 'gabled',
        roof_direction: 180, // slope faces south -> ridge runs east-west (0 deg CCW from east)
        roof_color: '#8b2500',
        facade_material: 'brick',
      },
    },
    {
      type: 'Feature',
      id: 'bldg-hip',
      geometry: { type: 'Polygon', coordinates: rectRing(-6, 9, 6, 19) },
      properties: {
        theme: 'buildings',
        type: 'building',
        names: { primary: 'Town Hall' },
        subtype: 'civic',
        num_floors: 3,
        roof_shape: 'hipped',
        roof_material: 'slate',
        facade_color: '#ece6da',
      },
    },
    {
      type: 'Feature',
      id: 'bldg-flat',
      geometry: { type: 'Polygon', coordinates: rectRing(12, 9, 24, 19) },
      properties: {
        theme: 'buildings',
        type: 'building',
        name: 'Corner Market',
        subtype: 'commercial',
        class: 'retail',
        height: 9.5,
        roof_shape: 'flat',
        facade_material: 'concrete',
      },
    },
    {
      type: 'Feature',
      id: 'bldg-mansard',
      geometry: { type: 'Polygon', coordinates: rectRing(-24, -19, -12, -9) },
      properties: {
        theme: 'buildings',
        type: 'building',
        names: { primary: 'Mansard Villa' },
        height: 12,
        roof_height: 3,
        roof_shape: 'mansard',
        roof_material: 'slate',
        facade_material: 'plaster',
        facade_color: 'cream',
      },
    },
    {
      type: 'Feature',
      id: 'bldg-skillion',
      geometry: { type: 'Polygon', coordinates: rectRing(12, -19, 24, -9) },
      properties: {
        theme: 'buildings',
        type: 'building',
        names: { primary: 'Atelier Shed' },
        height: 7,
        roof_height: 1.5,
        roof_shape: 'skillion',
        roof_direction: 90, // low side faces east -> fallAngle 90
        roof_material: 'metal',
        facade_material: 'wood',
      },
    },
    {
      type: 'Feature',
      id: 'bldg-multipart',
      geometry: { type: 'Polygon', coordinates: rectRing(30, 9, 48, 21) },
      properties: {
        theme: 'buildings',
        type: 'building',
        names: { primary: 'Grand Courtyard House' },
        has_parts: true,
        subtype: 'civic',
        facade_material: 'stone',
      },
    },
  ]

  const buildingParts: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'part-west-wing',
      geometry: { type: 'Polygon', coordinates: rectRing(30, 9, 39, 21) },
      properties: {
        theme: 'buildings',
        type: 'building_part',
        building_id: 'bldg-multipart',
        height: 14,
        roof_height: 3,
        num_floors: 3,
        roof_shape: 'gabled',
        roof_color: '#7c3428',
      },
    },
    {
      type: 'Feature',
      id: 'part-east-tower',
      geometry: { type: 'Polygon', coordinates: rectRing(39, 9, 48, 21) },
      properties: {
        theme: 'buildings',
        type: 'building_part',
        building_id: 'bldg-multipart',
        min_height: 0,
        height: 18,
        num_floors: 5,
        roof_shape: 'flat',
        roof_material: 'metal',
      },
    },
  ]

  const segments: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'seg-main-west',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [-160, 0],
          [0, 0],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'primary',
        names: { primary: 'High Street West' },
      },
    },
    {
      type: 'Feature',
      id: 'seg-main-east',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [0, 0],
          [28, 0],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'primary',
        names: { primary: 'High Street East' },
      },
    },
    {
      type: 'Feature',
      id: 'seg-main-far-east',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [28, 0],
          [160, 0],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'primary',
        names: { primary: 'East Approach' },
      },
    },
    {
      type: 'Feature',
      id: 'seg-north',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [0, 0],
          [0, 160],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'residential',
        names: { primary: 'Linden Lane' },
      },
    },
    {
      type: 'Feature',
      id: 'seg-service',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [28, 0],
          [28, 35],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'service',
        width: 4.2,
        name: 'Back Alley',
      },
    },
    {
      type: 'Feature',
      id: 'seg-tunnel-flag',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [-80, -30],
          [80, -30],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'primary',
        names: { primary: 'Subway Tunnel' },
        road_flags: [{ values: ['is_tunnel'] }],
      },
    },
    {
      type: 'Feature',
      id: 'seg-underground-level',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [-50, -40],
          [50, -40],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'road',
        class: 'secondary',
        names: { primary: 'Underpass' },
        level: -1,
      },
    },
    {
      type: 'Feature',
      id: 'seg-rail',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [-100, 60],
          [100, 60],
        ]),
      },
      properties: {
        theme: 'transportation',
        type: 'segment',
        subtype: 'rail',
        class: 'standard_gauge',
      },
    },
  ]

  const landUse: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'lu-plaza',
      geometry: { type: 'Polygon', coordinates: rectRing(-8, -8, 8, 8) },
      properties: {
        theme: 'base',
        type: 'land_use',
        subtype: 'pedestrian',
        class: 'plaza',
        names: { primary: 'Market Square' },
      },
    },
    {
      type: 'Feature',
      id: 'lu-park',
      geometry: { type: 'Polygon', coordinates: rectRing(-60, 28, -28, 56) },
      properties: {
        theme: 'base',
        type: 'land_use',
        subtype: 'park',
        class: 'park',
        names: { primary: 'Rose Park' },
      },
    },
  ]

  const land: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'land-wood',
      geometry: { type: 'Polygon', coordinates: rectRing(60, 35, 95, 70) },
      properties: {
        theme: 'base',
        type: 'land',
        subtype: 'forest',
        class: 'forest',
      },
    },
  ]

  const water: OvertureFeature[] = [
    {
      type: 'Feature',
      id: 'water-canal',
      geometry: {
        type: 'LineString',
        coordinates: lineCoords([
          [-120, -65],
          [120, -65],
        ]),
      },
      properties: {
        theme: 'base',
        type: 'water',
        subtype: 'canal',
        class: 'canal',
        names: { primary: 'Mill Canal' },
      },
    },
  ]

  return { buildings, buildingParts, segments, landUse, land, water }
}

describe('Overture Maps importer', () => {
  test('parses mixed FeatureCollection with buildings, building_parts, roads, land_use, forest, and canal', async () => {
    const parts = makeNeighborhoodFeatures()
    const fc: OvertureFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        ...parts.buildings,
        ...parts.buildingParts,
        ...parts.segments,
        ...parts.landUse,
        ...parts.land,
        ...parts.water,
      ],
    }

    const scene = parseOverture(fc, { origin: ORIGIN })

    expect(scene.buildings).toHaveLength(6)

    const gable = scene.buildings.find((b) => b.id === 'bldg-gable')!
    expect(gable.name).toBe('Old Bakery')
    expect(gable.height).toBe(11)
    expect(gable.eaves).toBe(7.5)
    expect(gable.roof?.type).toBe('gable')
    expect(gable.roof?.eaves).toBe(7.5)
    expect(gable.roof?.top).toBe(11)
    expect(gable.roof?.ridgeAngle).toBe(-90)
    expect(gable.roof?.surface).toBe('#8b2500')
    expect(gable.wallSurface).toBe('brick')

    const hip = scene.buildings.find((b) => b.id === 'bldg-hip')!
    expect(hip.floors).toBe(3)
    expect(hip.roof?.type).toBe('hip')
    expect(hip.roofSurface).toBe('slate')
    expect(hip.wallSurface).toBe('plaster:#ece6da')

    const flat = scene.buildings.find((b) => b.id === 'bldg-flat')!
    expect(flat.name).toBe('Corner Market')
    expect(flat.roof?.type).toBe('flat')
    expect(flat.use).toBe('retail')

    const mansard = scene.buildings.find((b) => b.id === 'bldg-mansard')!
    expect(mansard.roof?.type).toBe('mansard')
    expect(mansard.eaves).toBe(9)
    expect(mansard.wallSurface).toBe('plaster:#f5eedc')

    const skillion = scene.buildings.find((b) => b.id === 'bldg-skillion')!
    expect(skillion.roof?.type).toBe('shed')
    expect(skillion.roof?.fallAngle).toBe(90)
    expect(skillion.eaves).toBe(5.5)

    const multi = scene.buildings.find((b) => b.id === 'bldg-multipart')!
    expect(multi.parts).toHaveLength(2)
    expect(multi.height).toBe(18)
    expect(multi.floors).toBe(5)
    expect(multi.parts![0]!.roof?.type).toBe('gable')
    expect(multi.parts![0]!.roof?.eaves).toBe(11)
    expect(multi.parts![1]!.roof?.type).toBe('flat')

    // Roads: tunnel, underground level=-1, and rail should all be filtered out.
    expect(scene.ways).toHaveLength(5)
    expect(scene.ways.map((w) => w.name)).toEqual([
      'High Street West',
      'High Street East',
      'East Approach',
      'Linden Lane',
      'Back Alley',
    ])
    expect(scene.ways[0]).toMatchObject({ is: 'street', wide: 9 })
    expect(scene.ways[3]).toMatchObject({ is: 'lane', wide: 5.5 })
    expect(scene.ways[4]).toMatchObject({ is: 'alley', wide: 4.2 })

    // Open spaces & woodland tree count.
    expect(scene.open).toHaveLength(2)
    expect(scene.open[0]).toMatchObject({ name: 'Market Square', is: 'square' })
    expect(scene.open[1]).toMatchObject({ name: 'Rose Park', is: 'green' })
    expect(scene.trees).toBeGreaterThan(5)

    // Linear canal.
    expect(scene.canals).toHaveLength(1)
    expect(scene.canals![0]).toMatchObject({ name: 'Mill Canal', wide: 8 })

    // Surface rail segment is emitted into scene.railways rather than scene.ways.
    expect(scene.railways).toHaveLength(1)
    expect(scene.railways![0]).toMatchObject({ id: 'seg-rail', kind: 'rail' })

    // Full import + validation + growth.
    const result = importOverture(fc, { origin: ORIGIN, size: 300 })
    expect(result.houses).toHaveLength(6)
    expect(result.stats.placedInScenery).toBeGreaterThanOrEqual(4)

    for (const imported of result.houses) {
      expect(validateHouse(imported.house), `house ${imported.id}`).toEqual([])
    }

    const multiHouse = result.houses.find((h) => h.sourceId === 'bldg-multipart')!
    expect(multiHouse.house.roofs).toHaveLength(2)

    const crossing = { severity: 'warning', code: 'free-crossing', id: 'bldg-bldg-hip', other: 'linden-lane' }
    expect(checkScenery(result.scenery)).toMatchObject([crossing])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toMatchObject([crossing])
    expect(growth.grown?.houses.some((h) => h.id === crossing.id)).toBe(true)
    expect(growth.grown?.houses.length).toBeGreaterThanOrEqual(4)
  })

  test('accepts structured OvertureThemeBundle with mixed FeatureCollections and arrays', async () => {
    const parts = makeNeighborhoodFeatures()
    const bundle: OvertureThemeBundle = {
      buildings: { type: 'FeatureCollection', features: parts.buildings },
      buildingParts: parts.buildingParts,
      segments: { type: 'FeatureCollection', features: parts.segments },
      landUse: parts.landUse,
      land: { type: 'FeatureCollection', features: parts.land },
      water: parts.water,
    }

    const result = importOverture(bundle, { origin: ORIGIN, size: 300 })
    expect(result.houses).toHaveLength(6)
    expect(result.stats.importedWays).toBeGreaterThanOrEqual(3)
    expect(result.stats.canals).toBe(1)
    for (const h of result.houses) expect(validateHouse(h.house)).toEqual([])
    const crossing = { severity: 'warning', code: 'free-crossing', id: 'bldg-bldg-hip', other: 'linden-lane' }
    expect(checkScenery(result.scenery)).toMatchObject([crossing])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toMatchObject([crossing])
    expect(growth.grown?.houses.some((h) => h.id === crossing.id)).toBe(true)
    expect(growth.grown?.houses.length).toBeGreaterThanOrEqual(4)
  })

  test('links building_part via spatial centroid containment and promotes orphan parts', () => {
    const features: OvertureFeature[] = [
      {
        type: 'Feature',
        id: 'parent-no-ref',
        geometry: { type: 'Polygon', coordinates: rectRing(-10, -10, 10, 10) },
        properties: { theme: 'buildings', type: 'building', height: 10 },
      },
      {
        type: 'Feature',
        id: 'part-inside',
        geometry: { type: 'Polygon', coordinates: rectRing(-4, -4, 4, 4) },
        properties: {
          theme: 'buildings',
          type: 'building_part',
          min_height: 10,
          height: 16,
          roof_shape: 'hipped',
        },
      },
      {
        type: 'Feature',
        id: 'part-orphan',
        geometry: { type: 'Polygon', coordinates: rectRing(30, 0, 40, 10) },
        properties: {
          theme: 'buildings',
          type: 'building_part',
          building_id: 'missing-parent-id',
          names: { primary: 'Orphan Annex' },
          height: 8,
          roof_shape: 'gabled',
        },
      },
    ]

    const scene = parseOverture(features, { origin: ORIGIN })
    expect(scene.buildings).toHaveLength(2)

    const parent = scene.buildings.find((b) => b.id === 'parent-no-ref')!
    expect(parent.parts).toHaveLength(1)
    expect(parent.parts![0]!.minHeight).toBe(10)
    expect(parent.parts![0]!.height).toBe(16)

    const orphan = scene.buildings.find((b) => b.id === 'part-orphan')!
    expect(orphan.name).toBe('Orphan Annex')
    expect(orphan.height).toBe(8)
    expect(orphan.roof?.type).toBe('gable')
  })

  test('maps roof_orientation across/along, roof_direction bearings, and road classes', () => {
    const features: OvertureFeature[] = [
      // 16m east-west x 8m north-south: long axis is 0 deg (east-west).
      {
        type: 'Feature',
        id: 'b-across',
        geometry: { type: 'Polygon', coordinates: rectRing(-8, -4, 8, 4) },
        properties: {
          theme: 'buildings',
          type: 'building',
          height: 9,
          roof_shape: 'gabled',
          roof_orientation: 'across',
        },
      },
      {
        type: 'Feature',
        id: 'b-along',
        geometry: { type: 'Polygon', coordinates: rectRing(14, -4, 30, 4) },
        properties: {
          theme: 'buildings',
          type: 'building',
          height: 9,
          roof_shape: 'gabled',
          roof_orientation: 'along',
        },
      },
      // Skillion bearings: N=0 -> fall 180, E=90 -> fall 90, S=180 -> fall 0, W=270 -> fall 270.
      {
        type: 'Feature',
        id: 'b-shed-n',
        geometry: { type: 'Polygon', coordinates: rectRing(-20, 10, -12, 18) },
        properties: { theme: 'buildings', type: 'building', height: 6, roof_shape: 'skillion', roof_direction: 0 },
      },
      {
        type: 'Feature',
        id: 'b-shed-s',
        geometry: { type: 'Polygon', coordinates: rectRing(-8, 10, 0, 18) },
        properties: { theme: 'buildings', type: 'building', height: 6, roof_shape: 'skillion', roof_direction: 180 },
      },
      {
        type: 'Feature',
        id: 'b-shed-w',
        geometry: { type: 'Polygon', coordinates: rectRing(4, 10, 12, 18) },
        properties: { theme: 'buildings', type: 'building', height: 6, roof_shape: 'skillion', roof_direction: 270 },
      },
      {
        type: 'Feature',
        id: 'w-foot',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-10, -20],
            [10, -20],
          ]),
        },
        properties: { theme: 'transportation', type: 'segment', subtype: 'road', class: 'footway' },
      },
      {
        type: 'Feature',
        id: 'w-steps',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [10, -20],
            [18, -20],
          ]),
        },
        properties: { theme: 'transportation', type: 'segment', subtype: 'road', class: 'steps' },
      },
      {
        type: 'Feature',
        id: 'w-underground-str',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-10, -25],
            [10, -25],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'road',
          class: 'residential',
          road_flags: ['is_underground'],
        },
      },
    ]

    const scene = parseOverture(features, { origin: ORIGIN })
    const across = scene.buildings.find((b) => b.id === 'b-across')!
    const along = scene.buildings.find((b) => b.id === 'b-along')!
    expect(Math.abs(across.roof!.ridgeAngle!)).toBe(90)
    expect(along.roof!.ridgeAngle).toBe(0)

    expect(scene.buildings.find((b) => b.id === 'b-shed-n')!.roof!.fallAngle).toBe(180)
    expect(scene.buildings.find((b) => b.id === 'b-shed-s')!.roof!.fallAngle).toBe(0)
    expect(scene.buildings.find((b) => b.id === 'b-shed-w')!.roof!.fallAngle).toBe(270)

    expect(scene.ways).toHaveLength(2)
    expect(scene.ways[0]).toMatchObject({ is: 'footpath', wide: 2 })
    expect(scene.ways[1]).toMatchObject({ is: 'stairs', wide: 2 })
  })

  test('maps areal water (river, lake, ocean) to GeoScene.water and auto-computes origin', async () => {
    const fc: OvertureFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'b-lake-house',
          geometry: { type: 'Polygon', coordinates: rectRing(-15, 8, -3, 18) },
          properties: { theme: 'buildings', type: 'building', height: 8, roof_shape: 'gabled' },
        },
        {
          type: 'Feature',
          id: 'w-main',
          geometry: {
            type: 'LineString',
            coordinates: lineCoords([
              [-140, 0],
              [0, 0],
              [140, 0],
            ]),
          },
          properties: {
            theme: 'transportation',
            type: 'segment',
            subtype: 'road',
            class: 'secondary',
            name: 'Shore Road',
          },
        },
        {
          type: 'Feature',
          id: 'water-lake',
          geometry: { type: 'Polygon', coordinates: rectRing(40, 40, 110, 100) },
          properties: {
            theme: 'base',
            type: 'water',
            subtype: 'lake',
            class: 'lake',
            names: { primary: 'Mirror Lake' },
          },
        },
        {
          type: 'Feature',
          id: 'water-sea',
          geometry: { type: 'Polygon', coordinates: rectRing(-160, -160, 160, -90) },
          properties: { theme: 'base', type: 'water', subtype: 'ocean', class: 'ocean' },
        },
      ],
    }

    // Auto-compute origin without explicit origin or bbox.
    const autoScene = parseOverture(fc)
    expect(autoScene.origin.lon).toBeCloseTo(ORIGIN.lon, 3)
    expect(autoScene.origin.lat).toBeCloseTo(ORIGIN.lat, 3)
    expect(autoScene.water).toEqual({ lake: 'Mirror Lake', sea: 'south' })

    // Bbox center fallback origin.
    const bbox: GeoBbox = [11.57, 48.13, 11.58, 48.14]
    const bboxScene = parseOverture([], { bbox })
    expect(bboxScene.origin.lon).toBeCloseTo(11.575, 6)
    expect(bboxScene.origin.lat).toBeCloseTo(48.135, 6)
    expect(bboxScene.origin.elevation).toBe(0)

    // Validate scenery with areal water (lake + sea).
    const res = importOverture(fc, { origin: ORIGIN, size: 340 })
    for (const h of res.houses) expect(validateHouse(h.house)).toEqual([])
    expect(checkScenery(res.scenery)).toEqual([])
    const growth = await growScenery(res.scenery)
    expect(growth.problems).toEqual([])
    expect(growth.grown?.water?.waters.length).toBeGreaterThanOrEqual(1)
  })

  test('generates DuckDB SQL and overturemaps CLI commands without network calls', () => {
    const bbox: GeoBbox = [11.572, 48.135, 11.579, 48.14]

    expect(OVERTURE_DEFAULT_RELEASE).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/)
    expect(OVERTURE_THEMES.map((t) => t.type)).toContain('building')
    expect(OVERTURE_THEMES.map((t) => t.type)).toContain('building_part')
    expect(OVERTURE_THEMES.map((t) => t.type)).toContain('segment')

    const sql = overtureDuckDbSql(bbox)
    expect(sql).toContain(
      `s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=buildings/type=building/*`,
    )
    expect(sql).toContain(
      `s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=buildings/type=building_part/*`,
    )
    expect(sql).toContain(
      `s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=transportation/type=segment/*`,
    )
    expect(sql).toContain(`s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=base/type=land_use/*`)
    expect(sql).toContain(`s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=base/type=water/*`)
    expect(sql).toContain(`s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=places/type=place/*`)
    expect(sql).toContain('names, taxonomy, basic_category, geometry')
    expect(sql).not.toContain('categories')
    expect(sql).toContain('bbox.xmin <= 11.579 AND bbox.xmax >= 11.572')
    expect(sql).toContain('bbox.ymin <= 48.14 AND bbox.ymax >= 48.135')
    expect(sql).toContain("DRIVER 'GeoJSON'")

    const customSql = overtureDuckDbSql(bbox, {
      release: '2026-11-18.0',
      types: ['building', 'segment'],
      outputDir: 'out/munich',
    })
    expect(customSql).toContain('release/2026-11-18.0/theme=buildings/type=building/*')
    expect(customSql).toContain("TO 'out/munich/building.geojson'")
    expect(customSql).not.toContain('type=water')

    const cmds = overtureCliCommands(bbox)
    expect(Object.keys(cmds)).toEqual(['building', 'building_part', 'segment', 'land_use', 'water', 'place'])
    expect(cmds.building).toBe(
      'overturemaps download --bbox=11.572,48.135,11.579,48.14 -f geojson --type=building -o building.geojson',
    )
    expect(cmds.segment).toContain('--type=segment')
    expect(cmds.place).toBe(
      'overturemaps download --bbox=11.572,48.135,11.579,48.14 -f geojson --type=place -o place.geojson',
    )

    const customCmds = overtureCliCommands(bbox, {
      release: '2026-11-18.0',
      format: 'geoparquet',
      outputDir: 'data',
      types: ['building'],
    })
    expect(customCmds).toEqual({
      building:
        'overturemaps download --bbox=11.572,48.135,11.579,48.14 -f geoparquet --type=building --release=2026-11-18.0 -o data/building.parquet',
    })

    // Spaces and shell metacharacters in outputDir are safely single-quoted.
    const quoted = overtureCliCommands(bbox, { types: ['building'], outputDir: "My Maps/$(touch pwn)'s" })
    expect(quoted.building).toContain("-o 'My Maps/$(touch pwn)'\\''s/building.geojson'")
  })

  test('links MultiPolygon building_parts to the matching wing and aligns ridge bearing', () => {
    const fc: OvertureFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'mp-parent',
          geometry: {
            type: 'MultiPolygon',
            coordinates: [rectRing(-40, 10, -28, 20), rectRing(20, 10, 32, 20)],
          },
          properties: {
            theme: 'buildings',
            type: 'building',
            height: 9,
            roof_shape: 'gabled',
            roof_direction: 0, // N-S ridge bearing -> 90 deg CCW from east
          },
        },
        {
          type: 'Feature',
          id: 'mp-part-east',
          geometry: { type: 'Polygon', coordinates: rectRing(22, 12, 30, 18) },
          properties: {
            theme: 'buildings',
            type: 'building_part',
            building_id: 'mp-parent',
            height: 14,
            roof_shape: 'flat',
          },
        },
      ],
    }

    const scene = parseOverture(fc, { origin: ORIGIN })
    expect(scene.buildings).toHaveLength(2)
    const westWing = scene.buildings.find((b) => b.id === 'mp-parent-1')!
    const eastWing = scene.buildings.find((b) => b.id === 'mp-parent-2')!
    expect(westWing.roof?.ridgeAngle).toBe(90)
    expect(westWing.parts).toBeUndefined()
    expect(eastWing.parts).toHaveLength(1)
    expect(eastWing.parts![0]!.height).toBe(14)
  })

  test('parses Overture places into GeoPoi in mixed FeatureCollection and OvertureThemeBundle', () => {
    const places: OvertureFeature[] = [
      {
        type: 'Feature',
        id: 'poi-bus',
        geometry: { type: 'Point', coordinates: localToWgs84([12, 4], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Marienplatz Bus' },
          categories: { primary: 'bus_stop' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-train',
        geometry: { type: 'Point', coordinates: localToWgs84([-25, 18], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Central Station' },
          categories: { primary: 'train_station' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-tram',
        geometry: { type: 'Point', coordinates: localToWgs84([5, -14], ORIGIN) },
        properties: {
          type: 'place',
          names: { primary: 'Sendlinger Tor' },
          categories: { primary: 'tram_stop' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-subway',
        geometry: { type: 'Point', coordinates: localToWgs84([-10, -8], ORIGIN) },
        properties: {
          names: { primary: 'U-Bahn Marienplatz' },
          categories: { primary: 'subway_station' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-cafe',
        geometry: { type: 'Point', coordinates: localToWgs84([20, 15], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Roastery Cafe' },
          categories: { primary: 'coffee_shop', alternate: ['cafe'] },
        },
      },
      {
        type: 'Feature',
        id: 'poi-ferry',
        geometry: { type: 'Point', coordinates: localToWgs84([40, -30], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Harbor Pier' },
          categories: { primary: 'ferry_terminal' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-multi',
        geometry: {
          type: 'MultiPoint',
          coordinates: [localToWgs84([1, 2], ORIGIN), localToWgs84([3, 4], ORIGIN)],
        },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Town Fountain' },
          categories: { primary: 'fountain' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-urban-alt',
        geometry: { type: 'Point', coordinates: localToWgs84([-15, 6], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Corner Kiosk' },
          categories: { primary: 'retail', alternate: ['kiosk'] },
        },
      },
      {
        type: 'Feature',
        id: 'poi-mailbox',
        geometry: { type: 'Point', coordinates: localToWgs84([-6, 3], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          categories: { primary: 'post_box' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-landmark',
        geometry: { type: 'Point', coordinates: localToWgs84([0, 22], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Victory Column' },
          categories: { primary: 'monument' },
        },
      },
      {
        type: 'Feature',
        id: 'poi-ignored',
        geometry: { type: 'Point', coordinates: localToWgs84([8, 8], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Dental Clinic' },
          categories: { primary: 'dentist' },
        },
      },
    ]

    const mixedScene = parseOverture({ type: 'FeatureCollection', features: places }, { origin: ORIGIN })
    expect(mixedScene.pois).toHaveLength(11)
    expect(mixedScene.pois!.find((p) => p.id === 'poi-bus')).toEqual({
      id: 'poi-bus',
      kind: 'bus_stop',
      at: [12, 4],
      name: 'Marienplatz Bus',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-train')).toEqual({
      id: 'poi-train',
      kind: 'train_station',
      at: [-25, 18],
      name: 'Central Station',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-tram')).toMatchObject({
      kind: 'tram_stop',
      at: [5, -14],
      name: 'Sendlinger Tor',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-subway')).toMatchObject({
      kind: 'subway_entrance',
      at: [-10, -8],
      name: 'U-Bahn Marienplatz',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-cafe')).toMatchObject({
      kind: 'cafe',
      at: [20, 15],
      name: 'Roastery Cafe',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-ferry')).toMatchObject({
      kind: 'ferry_terminal',
      name: 'Harbor Pier',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-multi-1')).toMatchObject({ kind: 'fountain', at: [1, 2] })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-multi-2')).toMatchObject({ kind: 'fountain', at: [3, 4] })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-urban-alt')).toMatchObject({ kind: 'newsstand' })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-mailbox')).toEqual({
      id: 'poi-mailbox',
      kind: 'mailbox',
      at: [-6, 3],
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-landmark')).toMatchObject({
      kind: 'landmark',
      name: 'Victory Column',
    })
    expect(mixedScene.pois!.find((p) => p.id === 'poi-ignored')).toBeUndefined()

    const bundle: OvertureThemeBundle = {
      places: { type: 'FeatureCollection', features: places.slice(0, 5) },
    }
    const bundleScene = parseOverture(bundle, { origin: ORIGIN })
    expect(bundleScene.pois).toHaveLength(5)
    expect(bundleScene.pois!.map((p) => p.kind)).toEqual([
      'bus_stop',
      'train_station',
      'tram_stop',
      'subway_entrance',
      'cafe',
    ])
  })

  test('parses surface rail segments into GeoRailway and filters underground rail tunnels', () => {
    const segments: OvertureFeature[] = [
      {
        type: 'Feature',
        id: 'rail-tram',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-60, 0],
            [60, 0],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'tram',
          names: { primary: 'Tram Line 19' },
        },
      },
      {
        type: 'Feature',
        id: 'rail-main',
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            lineCoords([
              [-80, 40],
              [80, 40],
            ]),
            lineCoords([
              [-80, 44],
              [80, 44],
            ]),
          ],
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'standard_gauge',
          names: { primary: 'Main Line' },
        },
      },
      {
        type: 'Feature',
        id: 'rail-light',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-40, -20],
            [40, -20],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'light_rail',
        },
      },
      {
        type: 'Feature',
        id: 'rail-subway-tunnel',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-70, -10],
            [70, -10],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'subway',
          names: { primary: 'U3 Tunnel' },
          rail_flags: [{ values: ['is_tunnel'] }],
        },
      },
      {
        type: 'Feature',
        id: 'rail-subway-level',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [-50, -30],
            [50, -30],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'subway',
          level: -2,
        },
      },
      {
        type: 'Feature',
        id: 'rail-monorail',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords([
            [10, -50],
            [10, 50],
          ]),
        },
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'monorail',
          names: { primary: 'Sky Loop' },
        },
      },
    ]

    const scene = parseOverture({ segments }, { origin: ORIGIN })
    expect(scene.ways).toHaveLength(0)
    expect(scene.railways).toHaveLength(5)
    expect(scene.railways!.map((r) => ({ id: r.id, kind: r.kind, name: r.name }))).toEqual([
      { id: 'rail-tram', kind: 'tram', name: 'Tram Line 19' },
      { id: 'rail-main-1', kind: 'rail', name: 'Main Line' },
      { id: 'rail-main-2', kind: 'rail', name: 'Main Line' },
      { id: 'rail-light', kind: 'light_rail', name: undefined },
      { id: 'rail-monorail', kind: 'monorail', name: 'Sky Loop' },
    ])
    expect(scene.railways![0]!.line).toEqual([
      [-60, 0],
      [60, 0],
    ])
  })

  test('supports place type in OVERTURE_THEMES, overtureDuckDbSql, and overtureCliCommands', () => {
    const bbox: GeoBbox = [11.572, 48.135, 11.579, 48.14]
    expect(OVERTURE_THEMES).toContainEqual({ theme: 'places', type: 'place' })

    const sql = overtureDuckDbSql(bbox, { types: ['building', 'segment', 'place'], outputDir: 'out/transit' })
    expect(sql).toContain('theme=buildings/type=building/*')
    expect(sql).toContain('theme=transportation/type=segment/*')
    expect(sql).toContain("AND subtype IN ('road', 'rail')")
    expect(sql).toContain('rail_flags')
    expect(sql).toContain(`s3://overturemaps-us-west-2/release/${OVERTURE_DEFAULT_RELEASE}/theme=places/type=place/*`)
    expect(sql).toContain('names, taxonomy, basic_category, geometry')
    expect(sql).not.toContain('categories')
    expect(sql).toContain("TO 'out/transit/place.geojson'")

    const cmds = overtureCliCommands(bbox, { types: ['building', 'segment', 'place'], outputDir: 'out/transit' })
    expect(Object.keys(cmds)).toEqual(['building', 'segment', 'place'])
    expect(cmds.place).toBe(
      'overturemaps download --bbox=11.572,48.135,11.579,48.14 -f geojson --type=place -o out/transit/place.geojson',
    )
  })

  test('parses 2026-09+ Places taxonomy, basic_category, JSON-stringified taxonomy, and legacy categories', () => {
    const features: OvertureFeature[] = [
      {
        type: 'Feature',
        id: 'tax-primary-untyped',
        geometry: { type: 'Point', coordinates: localToWgs84([4, 6], ORIGIN) },
        properties: {
          names: { primary: 'North Bus Stop' },
          taxonomy: { primary: 'bus_stop', hierarchy: ['travel_and_transportation', 'bus_stop'] },
        },
      },
      {
        type: 'Feature',
        id: 'tax-alternates',
        geometry: { type: 'Point', coordinates: localToWgs84([8, 6], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Station Kiosk' },
          taxonomy: { primary: 'convenience_store', alternates: ['kiosk'] },
        },
      },
      {
        type: 'Feature',
        id: 'tax-hierarchy-specific',
        geometry: { type: 'Point', coordinates: localToWgs84([12, 6], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Tram Platform' },
          taxonomy: { primary: 'regional_tram_platform', hierarchy: ['public_transit_stop', 'tram_stop'] },
        },
      },
      {
        type: 'Feature',
        id: 'tax-json-string',
        geometry: { type: 'Point', coordinates: localToWgs84([16, 6], ORIGIN) },
        properties: {
          names: { primary: 'East Rail Hub' },
          taxonomy: JSON.stringify({
            primary: 'local_hub',
            alternates: ['commuter_rail_station'],
            hierarchy: ['transportation', 'train_station'],
          }),
        },
      },
      {
        type: 'Feature',
        id: 'basic-category-only',
        geometry: { type: 'Point', coordinates: localToWgs84([20, 6], ORIGIN) },
        properties: {
          names: { primary: 'Plaza Fountain' },
          basic_category: 'fountain',
        },
      },
      {
        type: 'Feature',
        id: 'basic-category-fallback',
        geometry: { type: 'Point', coordinates: localToWgs84([24, 6], ORIGIN) },
        properties: {
          theme: 'places',
          type: 'place',
          names: { primary: 'Artisan Espresso' },
          taxonomy: { primary: 'specialty_roaster', hierarchy: ['food_and_drink', 'specialty_roaster'] },
          basic_category: 'coffee_shop',
        },
      },
      {
        type: 'Feature',
        id: 'legacy-categories-json',
        geometry: { type: 'Point', coordinates: localToWgs84([28, 6], ORIGIN) },
        properties: {
          names: { primary: 'Old Pier' },
          categories: JSON.stringify({ primary: 'ferry_terminal' }),
        },
      },
    ]

    const scene = parseOverture({ type: 'FeatureCollection', features }, { origin: ORIGIN })
    expect(scene.pois).toHaveLength(7)
    expect(scene.pois!.map((p) => ({ id: p.id, kind: p.kind }))).toEqual([
      { id: 'tax-primary-untyped', kind: 'bus_stop' },
      { id: 'tax-alternates', kind: 'newsstand' },
      { id: 'tax-hierarchy-specific', kind: 'tram_stop' },
      { id: 'tax-json-string', kind: 'train_station' },
      { id: 'basic-category-only', kind: 'fountain' },
      { id: 'basic-category-fallback', kind: 'cafe' },
      { id: 'legacy-categories-json', kind: 'ferry_terminal' },
    ])
  })

  test('falls back unknown rail classes to rail, merges multi-interval tunnels/levels, and excludes is_covered', () => {
    const segLine = (y: number) => ({
      type: 'LineString' as const,
      coordinates: lineCoords([
        [-50, y],
        [50, y],
      ]),
    })

    const segments: OvertureFeature[] = [
      {
        type: 'Feature',
        id: 'rail-unknown-class',
        geometry: segLine(10),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'unknown',
          names: { primary: 'Branch Line' },
        },
      },
      {
        type: 'Feature',
        id: 'rail-unrecognized-class',
        geometry: segLine(15),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'preserved_steam',
        },
      },
      {
        type: 'Feature',
        id: 'rail-missing-class',
        geometry: segLine(20),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
        },
      },
      {
        type: 'Feature',
        id: 'rail-covered-flag',
        geometry: segLine(25),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'standard_gauge',
          rail_flags: [{ values: ['is_covered'] }],
        },
      },
      {
        type: 'Feature',
        id: 'rail-covered-prop',
        geometry: segLine(30),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'light_rail',
          is_covered: true,
        },
      },
      {
        type: 'Feature',
        id: 'rail-multi-tunnel-excluded',
        geometry: segLine(35),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'standard_gauge',
          rail_flags: [
            { values: ['is_tunnel'], between: [0, 0.35] },
            { values: ['is_covered'], between: [0.35, 0.75] },
          ],
        },
      },
      {
        type: 'Feature',
        id: 'rail-overlap-under-half-kept',
        geometry: segLine(40),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'tram',
          rail_flags: [
            { values: ['is_tunnel'], between: [0, 0.3] },
            { values: ['is_covered'], between: [0.1, 0.35] },
          ],
        },
      },
      {
        type: 'Feature',
        id: 'rail-exact-half-excluded',
        geometry: segLine(45),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'standard_gauge',
          rail_flags: JSON.stringify([{ values: ['is_tunnel'], between: [0.2, 0.7] }]),
        },
      },
      {
        type: 'Feature',
        id: 'rail-level-rules-merged-excluded',
        geometry: segLine(50),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'subway',
          level_rules: [
            { value: -1, between: [0, 0.35] },
            { value: -2, between: [0.35, 0.75] },
          ],
        },
      },
      {
        type: 'Feature',
        id: 'rail-level-rules-overlap-kept',
        geometry: segLine(55),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'rail',
          class: 'light_rail',
          level_rules: [
            { value: -1, between: [0, 0.3] },
            { value: -1, between: [0.1, 0.35] },
          ],
        },
      },
      {
        type: 'Feature',
        id: 'road-covered-excluded',
        geometry: segLine(-10),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'road',
          class: 'residential',
          road_flags: ['is_covered'],
        },
      },
      {
        type: 'Feature',
        id: 'road-multi-tunnel-excluded',
        geometry: segLine(-15),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'road',
          class: 'primary',
          road_flags: [
            { values: ['is_tunnel'], between: [0, 0.25] },
            { values: ['is_tunnel'], between: [0.6, 0.9] },
          ],
        },
      },
      {
        type: 'Feature',
        id: 'road-surface-kept',
        geometry: segLine(-20),
        properties: {
          theme: 'transportation',
          type: 'segment',
          subtype: 'road',
          class: 'residential',
          names: { primary: 'Open Street' },
          road_flags: [{ values: ['is_covered'], between: [0.1, 0.35] }],
        },
      },
    ]

    const scene = parseOverture({ type: 'FeatureCollection', features: segments }, { origin: ORIGIN })
    expect(scene.railways!.map((r) => ({ id: r.id, kind: r.kind }))).toEqual([
      { id: 'rail-unknown-class', kind: 'rail' },
      { id: 'rail-unrecognized-class', kind: 'rail' },
      { id: 'rail-missing-class', kind: 'rail' },
      { id: 'rail-overlap-under-half-kept', kind: 'tram' },
      { id: 'rail-level-rules-overlap-kept', kind: 'light_rail' },
    ])
    expect(scene.ways.map((w) => w.id)).toEqual(['road-surface-kept'])
  })
})

test('Overture places keep their positions and join the tenants of a second source', () => {
  const scene = parseOverture(
    {
      buildings: [{ type: 'Feature', id: 'house', geometry: { type: 'Polygon', coordinates: rectRing(0, 0, 15, 12) } }],
      places: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: localToWgs84([5, 6], ORIGIN) },
          properties: { taxonomy: { primary: 'coffee_shop' }, names: { primary: 'Bean' } },
        },
      ],
    },
    { origin: ORIGIN },
  )
  const cafe = { at: [5, 6] as P2, kind: 'cafe', name: 'Bean' }
  expect(scene.buildings[0]?.tenants).toEqual([cafe])
  const shifted = reprojectGeoScene(scene, { ...ORIGIN, lon: ORIGIN.lon + 0.001 })
  expect(shifted.buildings[0]?.tenants?.[0]?.at).not.toEqual(cafe.at)
  const base = {
    ...scene,
    buildings: scene.buildings.map((b) => ({ ...b, tenants: [{ kind: 'bank', at: [10, 5] as P2 }] })),
  }
  const merged = mergeGeoScenes(base, shifted)
  expect(merged.buildings[0]?.tenants).toEqual([...base.buildings[0]!.tenants, cafe])
  expect(mergeGeoScenes(merged, shifted).buildings[0]?.tenants).toHaveLength(2)
})

test('tenant matches keep the first source regardless of which outline wins', () => {
  const scene = (tenants: GeoTenant[]) => ({
    origin: ORIGIN,
    ways: [],
    open: [],
    buildings: [
      {
        id: 'house',
        footprint: [
          [0, 0],
          [20, 0],
          [20, 14],
          [0, 14],
        ] as P2[],
        tenants,
      },
    ],
  })
  const first = scene([
    { kind: 'cafe', name: 'Cafe Anna', at: [2, 2] },
    { kind: 'bakery', at: [7, 3] },
  ])
  const second = scene([
    { kind: 'coffee', name: ' CAFE   ANNA ', at: [15, 7] },
    { kind: 'bakery', at: [9, 3] },
    { kind: 'bakery', at: [16, 3] },
    { kind: 'florist', at: [7, 4] },
    { kind: 'cafe', name: 'Cafe Marie', at: [3, 2] },
  ])
  for (const preferGeometry of ['base', 'overlay'] as const) {
    const merged = mergeGeoScenes(first, second, { preferGeometry })
    expect(merged.buildings[0]!.tenants).toEqual([
      ...first.buildings[0]!.tenants,
      ...second.buildings[0]!.tenants.slice(2),
    ])
  }
})
