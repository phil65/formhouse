import { expect, test } from 'bun:test'
import { buildGeoScenery, guessStreets, parseOverpass, type GeoScene, type GeoWay } from '../src/geo/index.js'
import { rect } from '../src/house/clipping.js'
import { turned } from '../src/scenery/ways.js'
import { toShore } from '../src/scenery/water/crossings.js'
import type { Body } from '../src/scenery/water/body.js'
import type { Way } from '../src/scenery/schema.js'

const origin = { lon: 10, lat: 50, elevation: 0 }
const street: GeoWay = {
  name: 'Mill',
  is: 'street',
  wide: 3.2,
  line: [
    [-20, 0],
    [20, 0],
  ],
}
function scene(ways: GeoWay[], north = 7, south = 7): GeoScene {
  return {
    origin,
    open: [],
    ways,
    buildings: [
      { id: 'north', footprint: rect(-25, north, 25, north + 8) },
      { id: 'south', footprint: rect(-25, -south - 8, 25, -south) },
    ],
  }
}

test('map tags give both sides, a measured road, and materials even on a footpath', () => {
  const ways: Record<string, string>[] = [
    { sidewalk: 'left', surface: 'cobblestone', width: '5 m' },
    { sidewalk: 'separate', 'sidewalk:left:width': '150 cm', lanes: '1' },
    { 'sidewalk:both': 'yes', 'sidewalk:both:width': '2.2', 'sidewalk:right': 'no' },
    { 'sidewalk:right': 'separate' },
    { highway: 'footway', surface: 'paving_stones', sidewalk: 'yes' },
    { highway: 'steps', surface: 'concrete' },
    { highway: 'footway', footway: 'sidewalk' },
  ]
  const parsed = parseOverpass(
    {
      elements: ways.map((tags, i) => ({
        type: 'way' as const,
        id: i + 1,
        tags: { highway: 'residential', ...tags },
        geometry: [origin, { ...origin, lat: 50.001 }],
      })),
    },
    { origin },
  )
  expect(parsed.ways).toHaveLength(6)
  const [a, b, c, d, e, f] = parsed.ways
  expect(a).toMatchObject({ measured: true, wide: 5, surface: 'sett', walk: [true, 0] })
  expect(b).toMatchObject({ wide: 3.2, walk: [1.5, true] })
  expect(b?.measured).toBeUndefined()
  expect(c?.walk).toEqual([2.2, 0])
  expect(d?.walk).toEqual([undefined, true])
  expect(e?.surface).toBe('paving')
  expect(e?.walk).toBeUndefined()
  expect(f?.surface).toBeUndefined()
})

test('the width of a lane gives way to the houses, a measured width stays', () => {
  const input = scene([street, { ...street, measured: true, surface: 'gravel', walk: [0, 1] }])
  const copy = structuredClone(input)
  const result = guessStreets(input)
  expect(input).toEqual(copy)
  expect(result.ways[0]).toMatchObject({ guessed: true, wide: 5.5, walk: 'fronts', surface: 'asphalt' })
  expect(result.ways[1]).toEqual(input.ways[1]!)
  expect(guessStreets(result)).toEqual(result)
  expect(guessStreets(scene([street], 3.4)).ways[0]?.wide).toBe(4.8)
  expect(guessStreets(scene([{ ...street, wide: undefined }], 3.4)).ways[0]?.wide).toBe(4.8)
})

test('a narrow lane is one surface, a street keeps its kerbs, and without a pavement only far walls have grass before them', () => {
  const ways: GeoWay[] = [{ ...street, is: 'lane', walk: 0 }, { ...street, is: 'alley' }, street]
  const close = guessStreets(scene(ways, 4, 4))
  for (const w of close.ways.slice(0, 2)) expect(w).toMatchObject({ walk: 'fronts', kerb: 0 })
  expect(close.ways[2]?.kerb).toBeUndefined()
  const far = guessStreets(scene(ways, 4, 20))
  for (const w of far.ways.slice(0, 2)) expect(w).toMatchObject({ walk: ['fronts', 0], kerb: 0 })
  expect(far.ways[2]?.walk).toEqual(['fronts', 2])
  expect(far.ways[2]?.kerb).toBeUndefined()
  const town = guessStreets(
    scene(
      [
        { ...street, walk: 0 },
        { ...street, walk: [0, true] },
        { ...street, is: 'alley' },
      ],
      5.5,
      5.5,
    ),
  )
  expect(town.ways[0]).toMatchObject({ walk: 'fronts', kerb: 0 })
  expect(town.ways[1]?.walk).toBe('fronts')
  expect(town.ways[1]?.kerb).toBeUndefined()
  const suburb = guessStreets(
    scene(
      [
        { ...street, walk: 0 },
        { ...street, is: 'alley' },
      ],
      9,
      9,
    ),
  )
  expect(suburb.ways[0]?.walk).toBe(0)
  expect(suburb.ways[1]?.walk).toBeUndefined()
  for (const w of suburb.ways) expect(w.kerb).toBeUndefined()
  expect(guessStreets(town)).toEqual(town)
  const remote = guessStreets({ ...scene([street, { ...street, is: 'lane', walk: [true, undefined] }]), buildings: [] })
  expect(remote.ways[0]?.walk).toBeUndefined()
  expect(remote.ways[1]?.walk).toEqual([2, 0])
})

test('a pavement reaches shops that stand farther back, on their side only', () => {
  const bare = scene([street], 12, 12)
  expect(guessStreets(bare).ways[0]?.walk).toBe(2)
  const [north, south] = bare.buildings
  const at = (x: number) => ({ at: [x, 13] as [number, number], kind: 'bakery' })
  const shops = { ...bare, buildings: [{ ...north!, tenants: [at(-10), at(10)] }, south!] }
  expect(guessStreets(shops).ways[0]?.walk).toEqual(['fronts', 2])
  expect(guessStreets({ ...bare, buildings: [north!, { ...south!, shop: 'supermarket' }] }).ways[0]?.walk).toEqual([
    2,
    'fronts',
  ])
  const long = {
    ...street,
    line: [
      [-200, 0],
      [200, 0],
    ] as [number, number][],
  }
  expect(guessStreets({ ...shops, ways: [long] }).ways[0]?.walk).toBe(2)
  expect(guessStreets({ ...shops, ways: [{ ...street, walk: 0 }] }).ways[0]?.walk).toBe(0)
})

test('an open roof beside the road is no wall', () => {
  const beside = scene([street])
  const open = { ...beside, buildings: beside.buildings.map((b) => ({ ...b, use: 'fuel' })) }
  expect(guessStreets(beside).ways[0]?.walk).toBe('fronts')
  expect(guessStreets(open).ways[0]?.walk).toBeUndefined()
})

const road = (x: number, end: number, walk: GeoWay['walk'], surface?: string): GeoWay => ({
  ...street,
  line: [
    [x, 0],
    [end, 0],
  ],
  walk,
  surface,
  levels: [(x + 80) / 20, (end + 80) / 20],
})
function layout(ways: GeoWay[]) {
  const file = buildGeoScenery({ ...scene(ways), buildings: [] }, { size: 120 }).scenery
  return typeof file.layout === 'object' && 'ways' in file.layout ? file.layout.ways : []
}
test('joining from the far end and turning at the edge both respect left and right', () => {
  const first = road(0, -70, [true, 0])
  const other = road(0, 70, [0, 3], 'sett')
  const all = layout([first, other])
  expect(all).toHaveLength(1)
  const w = all[0]!
  expect(w.surface).toBe('sett')
  expect(w.walk).toEqual(w.line[0]![0] < 0 ? [0, 3] : [3, 0])
  expect(w.levels?.length).toBe(w.line.length)
  expect(turned(turned(other))).toEqual(other)
  expect(layout([road(0, 70, [2, 0])])[0]?.walk).toEqual([0, 2])
  expect(layout([first, road(0, 70, [1, 3])])).toHaveLength(2)
  expect(layout([road(-70, 0, 1, 'gravel'), road(0, 70, 1, 'sett')])).toHaveLength(2)
})

test('a short stretch without a pavement does not take it from the long one, nor a long one without give way', () => {
  expect(layout([road(-70, 50, true), road(50, 70, [0, true])])[0]?.walk).toBe(2)
  expect(layout([road(-70, 50, [0, true]), road(50, 70, true)])[0]?.walk).toEqual([0, 2])
  expect(layout([road(70, 50, [true, 0]), road(-70, 50, true)])[0]?.walk).toBe(2)
})

test('past the limit the longer stretch decides, even when it runs backwards', () => {
  const ways = [road(-70, 10, [1, 2], 'sett'), road(70, 10, [3, 4], 'earth')]
  for (let i = 0; i < 79; i++)
    ways.push({
      ...street,
      name: 'Elsewhere ' + i,
      line: [
        [500, i],
        [600, i],
      ],
    })
  const all = layout(ways)
  expect(all).toHaveLength(1)
  expect(all[0]?.surface).toBe('sett')
  expect(all[0]?.walk).toEqual(all[0]!.line[0]![0] < 0 ? [1, 2] : [2, 1])
})

test('a way turned to the shore has its pavement on the same bank', () => {
  const way: Way = {
    id: 'jetty',
    name: 'Jetty',
    is: 'lane',
    through: true,
    wide: 4,
    line: [
      [-20, 0],
      [20, 0],
    ],
    walk: [2, 0],
  }
  const sea: Body = {
    water: { id: 'sea', kind: 'sea', outline: [] },
    bank: 1,
    clear: 1,
    cut: () => 0,
    into: ([x]) => -x - 16,
  }
  const cut = toShore(way, sea, [0, 0], true)
  expect(cut.way.walk).toEqual([0, 2])
  expect(cut.way.line[0]).toEqual([20, 0])
  expect(way.walk).toEqual([2, 0])
})

test('only an actual pavement calls for a raised kerb, and a measured side survives a narrow lane', () => {
  const lane = { ...street, is: 'lane' as const }
  expect(guessStreets(scene([{ ...lane, walk: [0, undefined] }], 4, 25)).ways[0]).toMatchObject({
    walk: ['fronts', 0],
    kerb: 0,
  })
  expect(guessStreets(scene([{ ...lane, walk: [1.25, 0] }], 4, 4)).ways[0]?.walk).toEqual([1.25, 'fronts'])
  expect(guessStreets(scene([{ ...lane, walk: 1.75 }], 4, 4)).ways[0]?.walk).toBe(1.75)
})

test('the import measures a distant footprint once, including on a way of many segments', () => {
  let visits = 0
  const far = new Proxy(rect(90, 80, 100, 100), {
    get(target, key, receiver) {
      if (key === Symbol.iterator) visits++
      return Reflect.get(target, key, receiver)
    },
  })
  const input = scene([
    {
      ...street,
      line: [
        [-20, 0],
        [0, 0],
        [20, 0],
      ],
    },
  ])
  input.buildings.push({ id: 'far', footprint: far })
  expect(guessStreets(input).ways[0]?.walk).toBe('fronts')
  expect(visits).toBeLessThanOrEqual(1)
})

test('a through way just touching the shore margin keeps its direction and its inland end', () => {
  const way: Way = {
    name: street.name,
    line: street.line,
    is: 'lane',
    wide: 4,
    id: 'mill',
    through: true,
    until: 'market',
    walk: [1, 3],
    levels: [0, 2],
  }
  const sea: Body = {
    water: { id: 'sea', kind: 'sea', outline: [] },
    bank: 1,
    clear: 1,
    cut: () => 0,
    into: ([x]) => -x - 28.5,
  }
  const { way: kept, jetties } = toShore(way, sea, [0, 0], true)
  expect(jetties).toEqual([])
  expect(kept).toMatchObject({ through: true, until: 'market', walk: [1, 3] })
  expect(kept.line.at(-1)).toEqual([20, 0])
  expect(kept.levels?.length).toBe(kept.line.length)
})

test('a street that goes on beyond the loaded houses is judged where there are some, a park opposite them counts', () => {
  const long: GeoWay = {
    ...street,
    line: [
      [-20, 0],
      [300, 0],
    ],
  }
  expect(guessStreets(scene([long])).ways[0]?.walk).toBe('fronts')
  const park = { ...scene([long]), buildings: [{ id: 'north', footprint: rect(-25, 7, 300, 15) }] }
  expect(guessStreets(park).ways[0]?.walk).toEqual(['fronts', 2])
  const oneHouse = { ...park, buildings: [...park.buildings, { id: 'south', footprint: rect(0, -15, 10, -7) }] }
  expect(guessStreets(oneHouse).ways[0]?.walk).toEqual(['fronts', 2])
})
