import { describe, expect, test } from 'bun:test'
import {
  ADV_ROOF_TYPES,
  LOD2_SOURCES,
  analyzeRoofSurfaces,
  importLod2,
  lod2TileFor,
  mapAdvFunction,
  parseCityGml,
  parseCityJson,
  parseLod2,
  type CityJsonDocument,
  type P3,
} from '../src/geo/lod2.js'
import { mergeGeoScenes } from '../src/geo/compose.js'
import { parseOverpass } from '../src/geo/overpass.js'
import { dist, localToWgs84, normalizeAngle, polygonArea, utmToWgs84, wgs84ToUtm } from '../src/geo/project.js'
import { validateHouse } from '../src/house/validate.js'
import { checkScenery } from '../src/scenery/check.js'
import { growScenery } from '../src/scenery/grow.js'

// ---------------------------------------------------------------------------
// Helpers to construct realistic 3D CityGML polygons in EPSG:25832
// ---------------------------------------------------------------------------

function posList(pts: readonly P3[]): string {
  const closed = [...pts, pts[0]!]
  return closed.map(([x, y, z]) => `${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`).join(' ')
}

function gmlPolygon(pts: readonly P3[]): string {
  return `<gml:surfaceMember><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="3">${posList(pts)}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></gml:surfaceMember>`
}

function boundedSurface(
  kind: 'GroundSurface' | 'RoofSurface' | 'WallSurface',
  polys: readonly (readonly P3[])[],
): string {
  return `<bldg:boundedBy><bldg:${kind}><bldg:lod2MultiSurface><gml:MultiSurface>${polys.map(gmlPolygon).join('')}</gml:MultiSurface></bldg:lod2MultiSurface></bldg:${kind}></bldg:boundedBy>`
}

function boxWalls(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): P3[][] {
  return [
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ],
    [
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
    ],
    [
      [x0, y1, z0],
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
    ],
  ]
}

/** Build a realistic German Open LoD2 CityGML 2.0 sample in EPSG:25832 (Cologne area). */
function buildSampleCityGml(): string {
  // Base UTM Zone 32N coordinate in Cologne (approx 6.96E, 50.94N)
  const bx = 356_500
  const by = 5_645_200
  const zBase = 52.0

  // 1. Gable house (residential 31001_1000), ridge running East-West (x), pitch ~36.87 deg (rise 3m over 4m half-span)
  const g1x0 = bx - 30
  const g1y0 = by + 7
  const g1x1 = g1x0 + 12
  const g1y1 = g1y0 + 8
  const g1ym = (g1y0 + g1y1) / 2
  const g1Eaves = zBase + 6.4
  const g1Ridge = g1Eaves + 3.0 // tan(36.87 deg) = 3/4
  const gableBuilding = `
  <core:cityObjectMember>
    <bldg:Building gml:id="DENW123400001">
      <gml:name>Rheinstrasse 12</gml:name>
      <bldg:function>31001_1000</bldg:function>
      <bldg:roofType>3100</bldg:roofType>
      <bldg:measuredHeight uom="m">9.4</bldg:measuredHeight>
      <bldg:storeysAboveGround>2</bldg:storeysAboveGround>
      ${boundedSurface('GroundSurface', [
        [
          [g1x0, g1y0, zBase],
          [g1x0, g1y1, zBase],
          [g1x1, g1y1, zBase],
          [g1x1, g1y0, zBase],
        ],
      ])}
      ${boundedSurface('WallSurface', boxWalls(g1x0, g1y0, g1x1, g1y1, zBase, g1Eaves))}
      ${boundedSurface('RoofSurface', [
        [
          [g1x0, g1y0, g1Eaves],
          [g1x1, g1y0, g1Eaves],
          [g1x1, g1ym, g1Ridge],
          [g1x0, g1ym, g1Ridge],
        ],
        [
          [g1x1, g1y1, g1Eaves],
          [g1x0, g1y1, g1Eaves],
          [g1x0, g1ym, g1Ridge],
          [g1x1, g1ym, g1Ridge],
        ],
      ])}
    </bldg:Building>
  </core:cityObjectMember>`

  // 2. Hip roof building (commercial 31001_2000), 4 slopes at ~31 deg, slightly higher ground (zBase + 1.5)
  const h2z = zBase + 1.5
  const h2x0 = bx + 10
  const h2y0 = by + 7
  const h2x1 = h2x0 + 14
  const h2y1 = h2y0 + 10
  const h2Eaves = h2z + 6.5
  const h2Ridge = h2Eaves + 3.0 // rise 3m over 5m = 30.96 deg
  const h2rx0 = h2x0 + 5
  const h2rx1 = h2x1 - 5
  const h2ym = (h2y0 + h2y1) / 2
  const hipBuilding = `
  <core:cityObjectMember>
    <bldg:Building gml:id="DENW123400002">
      <gml:name>Marktplatz 4</gml:name>
      <bldg:function>31001_2000</bldg:function>
      <bldg:roofType>3200</bldg:roofType>
      <bldg:measuredHeight uom="m">9.5</bldg:measuredHeight>
      <bldg:storeysAboveGround>2</bldg:storeysAboveGround>
      ${boundedSurface('GroundSurface', [
        [
          [h2x0, h2y0, h2z],
          [h2x0, h2y1, h2z],
          [h2x1, h2y1, h2z],
          [h2x1, h2y0, h2z],
        ],
      ])}
      ${boundedSurface('WallSurface', boxWalls(h2x0, h2y0, h2x1, h2y1, h2z, h2Eaves))}
      ${boundedSurface('RoofSurface', [
        [
          [h2x0, h2y0, h2Eaves],
          [h2x1, h2y0, h2Eaves],
          [h2rx1, h2ym, h2Ridge],
          [h2rx0, h2ym, h2Ridge],
        ],
        [
          [h2x1, h2y1, h2Eaves],
          [h2x0, h2y1, h2Eaves],
          [h2rx0, h2ym, h2Ridge],
          [h2rx1, h2ym, h2Ridge],
        ],
        [
          [h2x0, h2y1, h2Eaves],
          [h2x0, h2y0, h2Eaves],
          [h2rx0, h2ym, h2Ridge],
        ],
        [
          [h2x1, h2y0, h2Eaves],
          [h2x1, h2y1, h2Eaves],
          [h2rx1, h2ym, h2Ridge],
        ],
      ])}
    </bldg:Building>
  </core:cityObjectMember>`

  // 3. Shed roof building (sloping down toward south, fallAngle = 0 deg, pitch ~18.43 deg: rise 2m over 6m)
  const s3x0 = bx + 30
  const s3y0 = by + 7
  const s3x1 = s3x0 + 10
  const s3y1 = s3y0 + 6
  const s3Low = zBase + 3.4
  const s3High = s3Low + 2.0
  const shedBuilding = `
  <core:cityObjectMember>
    <bldg:Building gml:id="DENW123400003">
      <gml:name>Werkstatt Nord</gml:name>
      <bldg:function>31001_2100</bldg:function>
      <bldg:roofType>2100</bldg:roofType>
      <bldg:measuredHeight uom="m">5.4</bldg:measuredHeight>
      <bldg:storeysAboveGround>1</bldg:storeysAboveGround>
      ${boundedSurface('GroundSurface', [
        [
          [s3x0, s3y0, zBase],
          [s3x0, s3y1, zBase],
          [s3x1, s3y1, zBase],
          [s3x1, s3y0, zBase],
        ],
      ])}
      ${boundedSurface('WallSurface', boxWalls(s3x0, s3y0, s3x1, s3y1, zBase, s3Low))}
      ${boundedSurface('RoofSurface', [
        [
          [s3x0, s3y0, s3Low],
          [s3x1, s3y0, s3Low],
          [s3x1, s3y1, s3High],
          [s3x0, s3y1, s3High],
        ],
      ])}
    </bldg:Building>
  </core:cityObjectMember>`

  // 4. Flat roof building (public / office) on the south side of the street
  const f4x0 = bx - 28
  const f4y0 = by - 16
  const f4x1 = f4x0 + 14
  const f4y1 = f4y0 + 9
  const f4Top = zBase + 9.4
  const flatBuilding = `
  <core:cityObjectMember>
    <bldg:Building gml:id="DENW123400004">
      <gml:name>Bürgerhaus</gml:name>
      <bldg:function>31001_3010</bldg:function>
      <bldg:roofType>1000</bldg:roofType>
      <bldg:measuredHeight uom="m">9.4</bldg:measuredHeight>
      <bldg:storeysAboveGround>3</bldg:storeysAboveGround>
      ${boundedSurface('GroundSurface', [
        [
          [f4x0, f4y0, zBase],
          [f4x0, f4y1, zBase],
          [f4x1, f4y1, zBase],
          [f4x1, f4y0, zBase],
        ],
      ])}
      ${boundedSurface('WallSurface', boxWalls(f4x0, f4y0, f4x1, f4y1, zBase, f4Top))}
      ${boundedSurface('RoofSurface', [
        [
          [f4x0, f4y0, f4Top],
          [f4x1, f4y0, f4Top],
          [f4x1, f4y1, f4Top],
          [f4x0, f4y1, f4Top],
        ],
      ])}
    </bldg:Building>
  </core:cityObjectMember>`

  // 5. Multi-part L-shaped church / hall with two bldg:BuildingPart children (parent has no own geometry)
  const l5x0 = bx + 10
  const l5y0 = by - 18
  // Main wing: 12 x 10 (gable E-W)
  const pAx0 = l5x0
  const pAy0 = l5y0
  const pAx1 = l5x0 + 12
  const pAy1 = l5y0 + 10
  const pAEaves = zBase + 6.4
  const pARidge = pAEaves + 3.5
  const pAym = (pAy0 + pAy1) / 2
  // Side wing: 8 x 6 attached on the east edge (flat roof extension)
  const pBx0 = pAx1
  const pBy0 = pAy0
  const pBx1 = pAx1 + 8
  const pBy1 = pAy0 + 6
  const pBTop = zBase + 4.2
  const multiPartBuilding = `
  <core:cityObjectMember>
    <bldg:Building gml:id="DENW123400005">
      <gml:name>St. Martin</gml:name>
      <bldg:function>31001_3041</bldg:function>
      <bldg:consistsOfBuildingPart>
        <bldg:BuildingPart gml:id="DENW123400005-A">
          <bldg:roofType>3100</bldg:roofType>
          <bldg:measuredHeight uom="m">9.9</bldg:measuredHeight>
          <bldg:storeysAboveGround>2</bldg:storeysAboveGround>
          ${boundedSurface('GroundSurface', [
            [
              [pAx0, pAy0, zBase],
              [pAx0, pAy1, zBase],
              [pAx1, pAy1, zBase],
              [pAx1, pAy0, zBase],
            ],
          ])}
          ${boundedSurface('RoofSurface', [
            [
              [pAx0, pAy0, pAEaves],
              [pAx1, pAy0, pAEaves],
              [pAx1, pAym, pARidge],
              [pAx0, pAym, pARidge],
            ],
            [
              [pAx1, pAy1, pAEaves],
              [pAx0, pAy1, pAEaves],
              [pAx0, pAym, pARidge],
              [pAx1, pAym, pARidge],
            ],
          ])}
        </bldg:BuildingPart>
      </bldg:consistsOfBuildingPart>
      <bldg:consistsOfBuildingPart>
        <bldg:BuildingPart gml:id="DENW123400005-B">
          <bldg:roofType>1000</bldg:roofType>
          <bldg:measuredHeight uom="m">4.2</bldg:measuredHeight>
          <bldg:storeysAboveGround>1</bldg:storeysAboveGround>
          ${boundedSurface('GroundSurface', [
            [
              [pBx0, pBy0, zBase],
              [pBx0, pBy1, zBase],
              [pBx1, pBy1, zBase],
              [pBx1, pBy0, zBase],
            ],
          ])}
          ${boundedSurface('RoofSurface', [
            [
              [pBx0, pBy0, pBTop],
              [pBx1, pBy0, pBTop],
              [pBx1, pBy1, pBTop],
              [pBx0, pBy1, pBTop],
            ],
          ])}
        </bldg:BuildingPart>
      </bldg:consistsOfBuildingPart>
    </bldg:Building>
  </core:cityObjectMember>`

  return `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0"
                xmlns:bldg="http://www.opengis.net/citygml/building/2.0"
                xmlns:gml="http://www.opengis.net/gml">
  <gml:boundedBy>
    <gml:Envelope srsName="urn:adv:crs:ETRS89_UTM32*DE_DHHN2016_NH" srsDimension="3">
      <gml:lowerCorner>${bx - 40} ${by - 30} ${zBase}</gml:lowerCorner>
      <gml:upperCorner>${bx + 40} ${by + 30} ${zBase + 15}</gml:upperCorner>
    </gml:Envelope>
  </gml:boundedBy>
  ${gableBuilding}
  ${hipBuilding}
  ${shedBuilding}
  ${flatBuilding}
  ${multiPartBuilding}
</core:CityModel>`
}

/** Build a realistic CityJSON 2.0 document with transform, Solid, MultiSurface, semantics, BuildingParts and 3D BAG attrs. */
function buildSampleCityJson(): CityJsonDocument {
  // Quantized integer coordinates with scale 0.001 m and translate at UTM Zone 32N (356500, 5645200, 50)
  const scale: [number, number, number] = [0.001, 0.001, 0.001]
  const translate: [number, number, number] = [356_500, 5_645_200, 50]
  const verts: [number, number, number][] = []
  const addV = (x: number, y: number, z: number): number => {
    verts.push([Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)])
    return verts.length - 1
  }

  // Building 1 (Solid, N-S gable ridge: slopes face East & West, pitch ~38.66 deg: rise 4m over 5m)
  // Placed at x=[-25..-15], y=[8..20], zGround=2.0, zEaves=8.4, zRidge=12.4
  const b1 = {
    sw0: addV(-25, 8, 2),
    se0: addV(-15, 8, 2),
    ne0: addV(-15, 20, 2),
    nw0: addV(-25, 20, 2),
    sw1: addV(-25, 8, 8.4),
    se1: addV(-15, 8, 8.4),
    ne1: addV(-15, 20, 8.4),
    nw1: addV(-25, 20, 8.4),
    rs: addV(-20, 8, 12.4),
    rn: addV(-20, 20, 12.4),
  }

  // Building 2 (Multi-part: Building with 2 BuildingPart children, MultiSurface + 3D BAG attributes)
  // Part A: x=[5..17], y=[8..16], flat roof zGround=2.0, zTop=11.0
  const pA = {
    sw0: addV(5, 8, 2),
    se0: addV(17, 8, 2),
    ne0: addV(17, 16, 2),
    nw0: addV(5, 16, 2),
    sw1: addV(5, 8, 11),
    se1: addV(17, 8, 11),
    ne1: addV(17, 16, 11),
    nw1: addV(5, 16, 11),
  }
  // Part B: x=[17..23], y=[8..14], shed roof sloping east zGround=2.0, zLow=5.5, zHigh=7.5
  const pB = {
    sw0: addV(17, 8, 2),
    se0: addV(23, 8, 2),
    ne0: addV(23, 14, 2),
    nw0: addV(17, 14, 2),
    sw1: addV(17, 8, 7.5),
    se1: addV(23, 8, 5.5),
    ne1: addV(23, 14, 5.5),
    nw1: addV(17, 14, 7.5),
  }

  return {
    type: 'CityJSON',
    version: '2.0',
    transform: { scale, translate },
    metadata: {
      referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/25832',
    },
    vertices: verts,
    CityObjects: {
      'cj-gable-1': {
        type: 'Building',
        attributes: {
          name: 'Alte Mühle',
          function: '31001_1000',
          roofType: '3100',
          storeysAboveGround: 2,
          measuredHeight: 10.4,
        },
        geometry: [
          {
            type: 'Solid',
            lod: '2.2',
            boundaries: [
              [
                [[b1.sw0, b1.nw0, b1.ne0, b1.se0]], // GroundSurface (0)
                [[b1.sw0, b1.se0, b1.se1, b1.rs, b1.sw1]], // Wall south (1)
                [[b1.se0, b1.ne0, b1.ne1, b1.se1]], // Wall east (1)
                [[b1.ne0, b1.nw0, b1.nw1, b1.rn, b1.ne1]], // Wall north (1)
                [[b1.nw0, b1.sw0, b1.sw1, b1.nw1]], // Wall west (1)
                [[b1.se1, b1.ne1, b1.rn, b1.rs]], // Roof east slope (2)
                [[b1.nw1, b1.sw1, b1.rs, b1.rn]], // Roof west slope (2)
              ],
            ],
            semantics: {
              surfaces: [{ type: 'GroundSurface' }, { type: 'WallSurface' }, { type: 'RoofSurface' }],
              values: [[0, 1, 1, 1, 1, 2, 2]],
            },
          },
        ],
      },
      'cj-bag-parent': {
        type: 'Building',
        attributes: {
          identificatie: 'NL.IMBAG.Pand.0363100012165432',
          function: '31001_2000',
          b3_h_maaiveld: 52.0,
          b3_h_dak_min: 55.5,
          b3_h_dak_max: 61.0,
        },
        children: ['cj-bag-part-a', 'cj-bag-part-b'],
      },
      'cj-bag-part-a': {
        type: 'BuildingPart',
        parents: ['cj-bag-parent'],
        attributes: {
          b3_dak_type: 'horizontal',
          b3_h_maaiveld: 52.0,
          b3_h_dak_min: 61.0,
          b3_h_dak_max: 61.0,
          storeysAboveGround: 3,
        },
        geometry: [
          {
            type: 'MultiSurface',
            lod: '2.2',
            boundaries: [
              [[pA.sw0, pA.nw0, pA.ne0, pA.se0]], // GroundSurface
              [[pA.sw1, pA.se1, pA.ne1, pA.nw1]], // RoofSurface
            ],
            semantics: {
              surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }],
              values: [0, 1],
            },
          },
        ],
      },
      'cj-bag-part-b': {
        type: 'BuildingPart',
        parents: ['cj-bag-parent'],
        attributes: {
          b3_dak_type: 'single sloped',
          b3_h_maaiveld: 52.0,
          b3_h_dak_min: 55.5,
          b3_h_dak_max: 57.5,
          storeysAboveGround: 1,
        },
        geometry: [
          {
            type: 'MultiSurface',
            lod: '2.2',
            boundaries: [
              [[pB.sw0, pB.nw0, pB.ne0, pB.se0]], // GroundSurface
              [[pB.sw1, pB.se1, pB.ne1, pB.nw1]], // RoofSurface
            ],
            semantics: {
              surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }],
              values: [0, 1],
            },
          },
        ],
      },
    },
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AdV roof & function mappings', () => {
  test('maps standard AdV roofType codes', () => {
    expect(ADV_ROOF_TYPES['1000']).toBe('flat')
    expect(ADV_ROOF_TYPES['2100']).toBe('shed')
    expect(ADV_ROOF_TYPES['2200']).toBe('shed')
    expect(ADV_ROOF_TYPES['3100']).toBe('gable')
    expect(ADV_ROOF_TYPES['3200']).toBe('hip')
    expect(ADV_ROOF_TYPES['3300']).toBe('hip')
    expect(ADV_ROOF_TYPES['3400']).toBe('mansard')
    expect(ADV_ROOF_TYPES['3500']).toBe('hip')
    expect(ADV_ROOF_TYPES['3700']).toBe('barrel')
    expect(ADV_ROOF_TYPES['3900']).toBe('barrel')
    // "Mischform" and "Sonstiges" name no kind of roof.
    expect(ADV_ROOF_TYPES['5000']).toBeUndefined()
    expect(ADV_ROOF_TYPES['9999']).toBeUndefined()
  })

  test('maps ALKIS bldg:function codes to readable uses', () => {
    expect(mapAdvFunction('31001_1000')).toBe('residential')
    expect(mapAdvFunction('31001_2000')).toBe('commercial')
    expect(mapAdvFunction('31001_3041')).toBe('church')
    expect(mapAdvFunction('31001_2463')).toBe('garage')
    expect(mapAdvFunction('31001_3021')).toBe('school')
  })
})

describe('3D roof plane analyzer', () => {
  test('classifies flat, shed, gable, hip, and mansard roofs purely from 3D polygons', () => {
    // Flat
    const flat = analyzeRoofSurfaces(
      [
        [
          [0, 0, 6],
          [10, 0, 6],
          [10, 8, 6],
          [0, 8, 6],
        ],
      ],
      0,
    )!
    expect(flat.roof.type).toBe('flat')
    expect(flat.roof.pitch).toBe(0)
    expect(flat.roof.eaves).toBe(6)

    // Shed sloping down toward East (+x -> fallAngle = 90)
    const shed = analyzeRoofSurfaces(
      [
        [
          [0, 0, 8],
          [6, 0, 6],
          [6, 10, 6],
          [0, 10, 8],
        ],
      ],
      0,
    )!
    expect(shed.roof.type).toBe('shed')
    expect(shed.roof.fallAngle).toBeCloseTo(90, 0)
    expect(shed.roof.pitch).toBeCloseTo(18.43, 0)

    // Gable with North-South ridge (ridgeAngle ~ 90 deg, pitch 45 deg)
    const gable = analyzeRoofSurfaces(
      [
        [
          [0, 0, 6],
          [4, 0, 10],
          [4, 12, 10],
          [0, 12, 6],
        ],
        [
          [8, 0, 6],
          [8, 12, 6],
          [4, 12, 10],
          [4, 0, 10],
        ],
      ],
      0,
    )!
    expect(gable.roof.type).toBe('gable')
    expect(Math.abs(gable.roof.ridgeAngle!)).toBeCloseTo(90, 0)
    expect(gable.roof.pitch).toBeCloseTo(45, 0)

    // Mansard: steep lower skirt (~68.2 deg, dx=1m, dz=2.5m) + flatter upper cap (~21.8 deg, dx=3m, dz=1.2m)
    const mansard = analyzeRoofSurfaces(
      [
        // Steep south & north skirts (68.2 deg)
        [
          [0, 0, 6],
          [12, 0, 6],
          [11, 1, 8.5],
          [1, 1, 8.5],
        ],
        [
          [12, 8, 6],
          [0, 8, 6],
          [1, 7, 8.5],
          [11, 7, 8.5],
        ],
        // Steep west & east skirts (68.2 deg)
        [
          [0, 8, 6],
          [0, 0, 6],
          [1, 1, 8.5],
          [1, 7, 8.5],
        ],
        [
          [12, 0, 6],
          [12, 8, 6],
          [11, 7, 8.5],
          [11, 1, 8.5],
        ],
        // Flatter upper south & north slopes (21.8 deg: rise 1.2m over 3m)
        [
          [1, 1, 8.5],
          [11, 1, 8.5],
          [10, 4, 9.7],
          [2, 4, 9.7],
        ],
        [
          [11, 7, 8.5],
          [1, 7, 8.5],
          [2, 4, 9.7],
          [10, 4, 9.7],
        ],
      ],
      0,
    )!
    expect(mansard.roof.type).toBe('mansard')
    expect(mansard.roof.eaves).toBeCloseTo(6, 1)
    expect(mansard.roof.steep!).toBeGreaterThan(60)
    expect(mansard.roof.pitch!).toBeLessThan(35)
    expect(mansard.roof.kink!).toBeCloseTo(2.5, 1)
  })

  test('ignores a low 1-storey annex when computing main roof eaves', () => {
    // 10x10 m gable house (eaves 8 m, ridge 12 m) with an attached 4x4 m flat annex at 3 m
    const withAnnex = analyzeRoofSurfaces(
      [
        // Main gable south slope (eaves 8 m, ridge 12 m)
        [
          [0, 0, 8],
          [10, 0, 8],
          [10, 5, 12],
          [0, 5, 12],
        ],
        // Main gable north slope (eaves 8 m, ridge 12 m)
        [
          [10, 10, 8],
          [0, 10, 8],
          [0, 5, 12],
          [10, 5, 12],
        ],
        // Low 1-storey 4x4 m flat annex roof at 3 m
        [
          [10, 0, 3],
          [14, 0, 3],
          [14, 4, 3],
          [10, 4, 3],
        ],
      ],
      0,
    )!
    expect(withAnnex.roof.type).toBe('gable')
    expect(withAnnex.roof.eaves).toBeCloseTo(8, 1)
    expect(withAnnex.roof.top).toBeCloseTo(12, 1)
    expect(withAnnex.eavesZ).toBeCloseTo(8, 1)

    // Subdivided coplanar shed slope (6 -> 9 -> 12 m) must keep true lower eaves (6 m), not mid-split 9 m.
    const splitShed = analyzeRoofSurfaces(
      [
        [
          [0, 0, 6],
          [10, 0, 6],
          [10, 5, 9],
          [0, 5, 9],
        ],
        [
          [0, 5, 9],
          [10, 5, 9],
          [10, 10, 12],
          [0, 10, 12],
        ],
      ],
      0,
    )!
    expect(splitShed.roof.type).toBe('shed')
    expect(splitShed.roof.eaves).toBeCloseTo(6, 1)
    expect(splitShed.roof.top).toBeCloseTo(12, 1)
  })
})

describe('German Open Data LoD2 tile helpers', () => {
  test('catalog contains 10 German states with EPSG and portal metadata', () => {
    const keys = Object.keys(LOD2_SOURCES)
    expect(keys.length).toBe(10)
    expect(LOD2_SOURCES.nrw.epsg).toBe(25832)
    expect(LOD2_SOURCES.berlin.epsg).toBe(25833)
    expect(LOD2_SOURCES.bayern.epsg).toBe(25832)
  })

  test('computes NRW tile filename and direct OpenGeodata request for Cologne', () => {
    // Cologne North (approx UTM 32N 356xxx, 5648xxx)
    const info = lod2TileFor([6.958, 50.968])
    expect(info.state).toBe('nrw')
    expect(info.epsg).toBe(25832)
    expect(info.utmZone).toBe(32)
    expect(info.tile1km).toEqual({ eastingKm: 356, northingKm: 5648 })
    expect(info.tileName).toBe('LoD2_32_356_5648_1_NW.gml')
    expect(info.request).toEqual({
      method: 'GET',
      url: 'https://www.opengeodata.nrw.de/produkte/geobasis/3dg/lod2_gml/lod2_gml/LoD2_32_356_5648_1_NW.gml',
    })
  })

  test('computes Berlin (UTM 33) and Munich/Bayern (2 km tile) correctly', () => {
    const berlin = lod2TileFor([13.405, 52.52])
    expect(berlin.state).toBe('berlin')
    expect(berlin.epsg).toBe(25833)
    expect(berlin.utmZone).toBe(33)
    expect(berlin.tile1km.eastingKm).toBe(391)
    expect(berlin.tile1km.northingKm).toBe(5820)
    expect(berlin.tileName).toBe('lod2_33391_5820_1_be.gml')

    const munich = lod2TileFor([11.576, 48.137])
    expect(munich.state).toBe('bayern')
    expect(munich.epsg).toBe(25832)
    expect(munich.tile2km.eastingKm % 2).toBe(0)
    expect(munich.tile2km.northingKm % 2).toBe(0)
    expect(munich.tileName).toMatch(/^lod2_32\d{3}_\d{4}_2_by\.gml$/)
    expect(munich.request?.method).toBe('GET')
  })
})

for (const origin of [
  { lon: 10.1788, lat: 49.3768 },
  { lon: 6.9598, lat: 50.9212 },
]) {
  test(`LoD2 and OSM share true east and north at ${origin.lon}° E`, () => {
    for (const [x, y] of [
      [150, 0],
      [0, 170],
      [160, 160],
    ] as const) {
      const corners = [
        [x, y],
        [x + 8, y],
        [x + 8, y + 8],
        [x, y + 8],
      ] as const
      const geometry = corners.map(([east, north]) => {
        const [lon, lat] = localToWgs84([east, north], origin)
        return { lon, lat }
      })
      const way = {
        type: 'way' as const,
        id: 1,
        tags: { building: 'yes', name: 'Workshop' },
        geometry: [...geometry, geometry[0]!],
      }
      const osm = parseOverpass({ elements: [way] }, { origin })
      const ground = geometry.map(({ lon, lat }): P3 => {
        const { easting, northing } = wgs84ToUtm([lon, lat], 32)
        return [easting, northing, 0]
      })
      const roof = ground.map(([e, n], i): P3 => [e, n, i < 2 ? 5 : 8])
      const xml = `<CityModel><bldg:Building gml:id="shed">
        ${boundedSurface('GroundSurface', [ground])}
        ${boundedSurface('RoofSurface', [roof])}
      </bldg:Building></CityModel>`
      const surface = {
        type: 'MultiSurface',
        lod: '2',
        boundaries: [[[0, 1, 2, 3]], [[4, 5, 6, 7]]],
        semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }], values: [0, 1] },
      }
      const json: CityJsonDocument = {
        type: 'CityJSON',
        version: '2.0',
        vertices: [...ground, ...roof],
        CityObjects: { shed: { type: 'Building', geometry: [surface] } },
      }
      for (const data of [xml, json]) {
        const lod2 = parseLod2(data, { origin, utmZone: 32 })
        const shed = lod2.buildings[0]!
        for (const point of osm.buildings[0]!.footprint) {
          expect(Math.min(...shed.footprint.map((p) => dist(p, point)))).toBeLessThan(0.003)
        }
        expect(normalizeAngle(shed.roof!.fallAngle!)).toBeCloseTo(0, 1)
        const merged = mergeGeoScenes(osm, lod2)
        expect(merged.buildings).toHaveLength(1)
        expect(merged.buildings[0]!.name).toBe('Workshop')
      }
    }
  })
}

describe('CityGML 2.0 EPSG:25832 import', () => {
  const xml = buildSampleCityGml()

  test('parses all buildings, roof geometries, multi-part L-shape, and auto-centers origin', () => {
    const scene = parseCityGml(xml)
    expect(scene.buildings.length).toBe(5)
    // Auto-centered origin near Cologne (6.96E, 50.94N) with elevation at minimum ground z (52.0m)
    expect(scene.origin.lon).toBeGreaterThan(6.9)
    expect(scene.origin.lon).toBeLessThan(7.05)
    expect(scene.origin.lat).toBeGreaterThan(50.9)
    expect(scene.origin.lat).toBeLessThan(51.0)
    expect(scene.origin.elevation).toBe(52)

    const byId = new Map(scene.buildings.map((b) => [b.id, b]))

    const gable = byId.get('DENW123400001')!
    expect(gable.name).toBe('Rheinstrasse 12')
    expect(gable.use).toBe('residential')
    expect(gable.ground).toBe(0)
    expect(gable.roof?.type).toBe('gable')
    expect(gable.roof?.pitch).toBeCloseTo(36.87, 0)
    // At Cologne, grid east points about 1.58° north of true east.
    expect(gable.roof?.ridgeAngle).toBeCloseTo(1.58, 1)

    const hip = byId.get('DENW123400002')!
    expect(hip.use).toBe('commercial')
    expect(hip.ground).toBe(1.5)
    expect(hip.roof?.type).toBe('hip')
    expect(hip.roof?.pitch).toBeCloseTo(30.96, 0)

    const shed = byId.get('DENW123400003')!
    expect(shed.roof?.type).toBe('shed')
    expect(shed.roof?.fallAngle).toBeCloseTo(1.58, 1) // Low side faces grid south
    expect(shed.roof?.pitch).toBeCloseTo(18.43, 0)

    const flat = byId.get('DENW123400004')!
    expect(flat.roof?.type).toBe('flat')
    expect(flat.roof?.pitch).toBe(0)

    const lShape = byId.get('DENW123400005')!
    expect(lShape.use).toBe('church')
    expect(lShape.parts?.length).toBe(2)
    expect(lShape.footprint.length).toBe(6) // Clean L-shaped union of the two parts
    expect(lShape.parts?.[0]?.roof?.type).toBe('gable')
    expect(lShape.parts?.[1]?.roof?.type).toBe('flat')
  })

  test('produces 100% valid Houses and a checkScenery/growScenery-clean Scenery with combined streets', async () => {
    const [lon, lat] = utmToWgs84(356_500, 5_645_200, 32)
    const result = importLod2(xml, {
      size: 200,
      origin: { lon, lat },
      defaultRoofSurface: 'slate',
      defaultWallSurface: 'plaster:#f0eadc',
      ways: [
        {
          name: 'Rheinstrasse',
          is: 'street',
          wide: 7,
          line: [
            [-104, 0],
            [0, 0],
            [104, 0],
          ],
        },
      ],
    })

    expect(result.houses.length).toBe(5)
    expect(result.stats.placedInScenery).toBe(5)

    // Every standalone house must pass validateHouse with zero errors!
    for (const item of result.houses) {
      expect(validateHouse(item.house)).toEqual([])
    }

    // L-shaped multi-part house should emit 2 distinct roofs
    const lHouse = result.houses.find((h) => h.sourceId === 'DENW123400005')!
    expect(lHouse.house.roofs.length).toBe(2)
    expect(lHouse.house.roofs.map((r) => r.type).sort()).toEqual(['flat', 'gable'])

    // Scenery must pass checkScenery with zero errors and grow cleanly
    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
    expect(growth.style).toEqual([])
    expect(growth.grown?.houses.length).toBe(result.stats.placedInScenery)
  })

  test('keeps the wing meeting the middle of a wall after millimetre rounding', () => {
    const part = (id: string, x: number, y: number, right: number, top: number) =>
      `<bldg:consistsOfBuildingPart><bldg:BuildingPart gml:id="${id}">
        ${boundedSurface('GroundSurface', [
          [
            [x, y, 0],
            [right, y, 0],
            [right, top, 0],
            [x, top, 0],
          ],
        ])}
      </bldg:BuildingPart></bldg:consistsOfBuildingPart>`
    const building = `<CityModel><bldg:Building gml:id="house">
      ${part('main', 356669.091, 5642931.399, 356680.961, 5642942.745)}
      ${part('wing', 356680.961, 5642935.464, 356687.764, 5642938.464)}
    </bldg:Building></CityModel>`
    const scene = parseCityGml(building, { origin: { lon: 6.9598, lat: 50.9212 }, utmZone: 32 })
    expect(polygonArea(scene.buildings[0]!.footprint)).toBeCloseTo(155.1, 0)
  })

  test('joins corners a millimetre apart across a rounding boundary', () => {
    const ground = boundedSurface('GroundSurface', [
      [
        [0, 0, 0],
        [8.009, 0, 0],
        [8.009, 8, 0],
        [0, 8, 0],
      ],
      [
        [8.01, 0, 0],
        [12, 0, 0],
        [12, 8, 0],
        [8.01, 8, 0],
      ],
    ])
    const scene = parseCityGml(`<CityModel><bldg:Building>${ground}</bldg:Building></CityModel>`)
    expect(polygonArea(scene.buildings[0]!.footprint)).toBeCloseTo(96)
  })

  test('uses southern UTM northings for a southern origin', () => {
    const origin = { lon: 15, lat: -32 }
    const { easting: x, northing: y } = wgs84ToUtm([origin.lon, origin.lat], 33)
    const ground = boundedSurface('GroundSurface', [
      [
        [x, y, 0],
        [x + 8, y, 0],
        [x, y + 8, 0],
      ],
    ])
    const scene = parseCityGml(`<CityModel><bldg:Building>${ground}</bldg:Building></CityModel>`, {
      origin,
      utmZone: 33,
    })
    expect(dist(scene.buildings[0]!.footprint[0]!, [0, 0])).toBeLessThan(0.003)
  })

  test('supports unprefixed CityGML 1.0 with gml:pos, EPSG:25833, and 8-digit German UTM eastings', () => {
    const xml1 = `<?xml version="1.0"?>
    <CityModel>
      <boundedBy><Envelope srsName="EPSG:25833"><lowerCorner>391500 5820100 34</lowerCorner></Envelope></boundedBy>
      <cityObjectMember>
        <Building id="DEBE_001">
          <name>Berliner Altbau</name>
          <function>31001_1000</function>
          <roofType>4000</roofType>
          <storeysAboveGround>3</storeysAboveGround>
          <boundedBy>
            <GroundSurface>
              <Polygon><exterior><LinearRing>
                <pos>391500 5820100 34</pos>
                <pos>391500 5820108 34</pos>
                <pos>391512 5820108 34</pos>
                <pos>391512 5820100 34</pos>
                <pos>391500 5820100 34</pos>
              </LinearRing></exterior></Polygon>
            </GroundSurface>
          </boundedBy>
          <boundedBy>
            <RoofSurface>
              <Polygon><exterior><LinearRing>
                <pos>391500 5820100 43</pos><pos>391512 5820100 43</pos><pos>391511 5820101 45.4</pos><pos>391501 5820101 45.4</pos><pos>391500 5820100 43</pos>
              </LinearRing></exterior></Polygon>
              <Polygon><exterior><LinearRing>
                <pos>391512 5820108 43</pos><pos>391500 5820108 43</pos><pos>391501 5820107 45.4</pos><pos>391511 5820107 45.4</pos><pos>391512 5820108 43</pos>
              </LinearRing></exterior></Polygon>
              <Polygon><exterior><LinearRing>
                <pos>391501 5820101 45.4</pos><pos>391511 5820101 45.4</pos><pos>391510 5820104 46.6</pos><pos>391502 5820104 46.6</pos><pos>391501 5820101 45.4</pos>
              </LinearRing></exterior></Polygon>
              <Polygon><exterior><LinearRing>
                <pos>391511 5820107 45.4</pos><pos>391501 5820107 45.4</pos><pos>391502 5820104 46.6</pos><pos>391510 5820104 46.6</pos><pos>391511 5820107 45.4</pos>
              </LinearRing></exterior></Polygon>
            </RoofSurface>
          </boundedBy>
        </Building>
      </cityObjectMember>
    </CityModel>`
    const prefixed = xml1.replace('EPSG:25833', 'EPSG:5650').replaceAll(/3915\d\d/g, '33$&')
    const origin = { lon: 13.4, lat: 52.52 }
    expect(parseCityGml(prefixed, { origin }).buildings[0]!.footprint).toEqual(
      parseCityGml(xml1, { origin }).buildings[0]!.footprint,
    )
    const res = importLod2(xml1)
    expect(res.origin.lon).toBeGreaterThan(13.3)
    expect(res.origin.lat).toBeGreaterThan(52.4)
    expect(res.origin.elevation).toBe(34)
    expect(res.houses.length).toBe(1)
    expect(res.houses[0]!.house.roofs[0]?.type).toBe('mansard')
    expect(validateHouse(res.houses[0]!.house)).toEqual([])
    expect(checkScenery(res.scenery)).toEqual([])
  })
})

describe('CityJSON 2.0 import (transform, Solid, MultiSurface, BuildingParts, 3D BAG)', () => {
  const doc = buildSampleCityJson()

  test('parses CityJSON object and JSON string via parseCityJson / parseLod2', () => {
    const sceneFromObj = parseCityJson(doc)
    const sceneFromStr = parseLod2(JSON.stringify(doc))
    expect(sceneFromObj.buildings.length).toBe(2)
    expect(sceneFromStr.buildings.length).toBe(2)
    expect(sceneFromObj.origin.elevation).toBe(52)

    const gable = sceneFromObj.buildings.find((b) => b.id === 'cj-gable-1')!
    expect(gable.name).toBe('Alte Mühle')
    expect(gable.roof?.type).toBe('gable')
    expect(gable.roof?.ridgeAngle).toBeCloseTo(-88.42, 1) // Ridge along grid north
    expect(gable.roof?.pitch).toBeCloseTo(38.66, 0)

    const bag = sceneFromObj.buildings.find((b) => b.id === 'cj-bag-parent')!
    expect(bag.parts?.length).toBe(2)
    expect(bag.footprint.length).toBe(6) // L-shaped union of parts A and B
    expect(bag.parts?.[0]?.roof?.type).toBe('flat')
    expect(bag.parts?.[1]?.roof?.type).toBe('shed')
    expect(bag.parts?.[1]?.roof?.fallAngle).toBeCloseTo(91.58, 1) // Slopes down toward grid east
  })

  test('imports CityJSON into validated Houses and growable Scenery', async () => {
    const [lon, lat] = utmToWgs84(356_500, 5_645_200, 32)
    const result = importLod2(doc, {
      size: 200,
      origin: { lon, lat },
      ways: [
        {
          name: 'Mühlenweg',
          is: 'street',
          wide: 6,
          line: [
            [-104, 0],
            [0, 0],
            [104, 0],
          ],
        },
      ],
    })

    expect(result.houses.length).toBe(2)
    expect(result.stats.placedInScenery).toBe(2)
    for (const item of result.houses) {
      expect(validateHouse(item.house)).toEqual([])
    }
    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
    expect(growth.style).toEqual([])
    expect(growth.grown?.houses.length).toBe(result.stats.placedInScenery)
  })

  test('review #3: elevated LoD2 BuildingPart roof eaves and top are measured from building ground, not part ground', () => {
    const vertices: [number, number, number][] = []
    const geom = (z: number, top1: number, top2: number, fp: [number, number][]) => {
      const poly = (vs: [number, number, number][]) => [vs.map((v) => vertices.push(v) - 1)]
      return [
        {
          type: 'MultiSurface' as const,
          lod: '2.2',
          boundaries: [poly(fp.map(([x, y]) => [x, y, z])), poly(fp.map(([x, y], i) => [x, y, i < 2 ? top1 : top2]))],
          semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }], values: [0, 1] },
        },
      ]
    }
    const cityDoc: CityJsonDocument = {
      type: 'CityJSON',
      version: '2.0',
      vertices,
      CityObjects: {
        house: { type: 'Building', children: ['base', 'tower'] },
        base: {
          type: 'BuildingPart',
          parents: ['house'],
          geometry: geom(0, 20, 20, [
            [-10, -10],
            [10, -10],
            [10, 10],
            [-10, 10],
          ]),
        },
        tower: {
          type: 'BuildingPart',
          parents: ['house'],
          geometry: geom(20, 65, 70, [
            [-8, -8],
            [8, -8],
            [8, 8],
            [-8, 8],
          ]),
        },
      },
    }
    const b = parseCityJson(cityDoc).buildings[0]!
    const tower = b.parts!.find((p) => (p.minHeight ?? 0) === 20)!
    expect(tower.height).toBe(70)
    expect(tower.roof?.eaves).toBe(65)
    expect(tower.roof?.top).toBe(70)
  })
})

test('a CityGML address fallback does not become a school sign', () => {
  const xml = buildSampleCityGml()
    .replace(
      '<gml:name>Rheinstrasse 12</gml:name>',
      '<ThoroughfareName>Rheinstrasse</ThoroughfareName><ThoroughfareNumber>12</ThoroughfareNumber>',
    )
    .replace('31001_1000', '31001_3021')
  const school = parseCityGml(xml).buildings.find((b) => b.use === 'school')!
  expect(school.name).toBe('Rheinstrasse 12')
  expect(school.signName).toBe(false)
})

test('parseCityGml leaves out-of-range numeric XML entities literal instead of throwing RangeError', () => {
  const xml = buildSampleCityGml().replace(
    '<gml:name>Rheinstrasse 12</gml:name>',
    '<gml:name>Haus &#x110000; &#99999999; &#x41;</gml:name>',
  )
  const building = parseCityGml(xml).buildings.find((b) => b.name?.includes('Haus'))!
  expect(building.name).toBe('Haus &#x110000; &#99999999; A')
})
