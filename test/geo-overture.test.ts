import { describe, expect, test } from 'bun:test'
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
import type { GeoBbox, GeoOrigin } from '../src/geo/types.js'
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

    // Full import + validation + growth.
    const result = importOverture(fc, { origin: ORIGIN, size: 300 })
    expect(result.houses).toHaveLength(6)
    expect(result.stats.placedInScenery).toBeGreaterThanOrEqual(4)

    for (const imported of result.houses) {
      expect(validateHouse(imported.house), `house ${imported.id}`).toEqual([])
    }

    const multiHouse = result.houses.find((h) => h.sourceId === 'bldg-multipart')!
    expect(multiHouse.house.roofs).toHaveLength(2)

    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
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
    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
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
    expect(Object.keys(cmds)).toEqual(['building', 'building_part', 'segment', 'land_use', 'water'])
    expect(cmds.building).toBe(
      'overturemaps download --bbox=11.572,48.135,11.579,48.14 -f geojson --type=building -o building.geojson',
    )
    expect(cmds.segment).toContain('--type=segment')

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
})
