# Real-world 3D geo importers (`formhouse/geo`)

`formhouse/geo` converts real-world geographic building, roof, road, open-space, water and elevation data into
validated formhouse `House` and `Scenery` objects.

Everything in `formhouse/geo` is **pure data and query builders**: it makes no network calls, reads no files,
has no extra dependencies, and loads without `three.js` in Node, Bun, browsers and workers.

## The three importers

| Source | Parse & import | Pure query / tile helpers |
| --- | --- | --- |
| **German Open LoD2** (CityGML 1.0/2.0 & CityJSON 1.x/2.0) | `parseLod2`, `parseCityGml`, `parseCityJson`, `importLod2` | `LOD2_SOURCES`, `lod2TileFor([lon, lat], state?)`, `analyzeRoofSurfaces` |
| **Overture Maps** (GeoJSON `buildings`, `transportation`, `base`) | `parseOverture`, `importOverture` | `overtureDuckDbSql(bbox, options?)`, `overtureCliCommands(bbox, options?)` |
| **OpenStreetMap Overpass** (`out geom` or `out body` + multipolygons) | `parseOverpass`, `importOverpass` | `overpassQuery(bbox, options?)`, `overpassRequest(bbox, options?)` |

Every `import*` function returns a `GeoImportResult`:

- `scenery`: a `Scenery` ready for `checkScenery` and `growScenery`
- `houses`: standalone `ImportedHouse[]` (each `house` passes `validateHouse`)
- `origin`: `{ lon, lat, elevation }` used for the local metre tangent plane (`[east, north]`)
- `warnings` and `stats`

## Building an import wizard

### 1. OpenStreetMap neighborhood (no account needed)

```ts
import { bboxFromCenter, importOverpass, overpassRequest } from 'formhouse/geo'
import { growScenery } from 'formhouse/scenery'

const bbox = bboxFromCenter([10.1788, 49.3768], 300)
const req = overpassRequest(bbox)
const data = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body }).then((r) => r.json())

const { scenery, houses, stats, warnings } = importOverpass(data)
const { grown } = await growScenery(scenery)
```

### 2. Combine OSM streets & metadata with German Open LoD2 measured roofs

```ts
import { buildGeoScenery, cropGeoScene, mergeGeoScenes, parseLod2, parseOverpass } from 'formhouse/geo'

const osm = parseOverpass(overpassJson)
const lod2 = parseLod2(cityGmlXml)
// Keeps OSM streets, plazas, water, trees, names and colors while taking measured 3D roofs from LoD2.
const combined = cropGeoScene(mergeGeoScenes(osm, lod2), { radius: 170 })
const { scenery, houses } = buildGeoScenery(combined)
```

### 3. Single-house picker ("Import my house")

Parse once to display footprints in a 2D map picker, then convert only the building the user clicked (still checking
real neighbors for shared party walls and orienting the front toward the nearest street):

```ts
import { importSingleHouse, parseOverpass } from 'formhouse/geo'

const scene = parseOverpass(overpassJson)
// User picks `buildingId` from `scene.buildings`
const imported = importSingleHouse(scene, buildingId, { openings: true })
// `imported.house` is ready for editing or `growRooms()`
```

### 4. Terrain elevations via AWS Mapzen Terrarium tiles

```ts
import { bboxFromCenter, importOverpass, terrariumSampler, terrariumTilesFor } from 'formhouse/geo'

const center: [number, number] = [10.1788, 49.3768]
const bbox = bboxFromCenter(center, 340)
const specs = terrariumTilesFor(bbox, { zoom: 14 })
// Fetch each spec.request.url and decode the PNG to RGBA pixels in the host
const { elevationAt } = terrariumSampler(decodedTiles, { lon: center[0], lat: center[1] })

const result = importOverpass(overpassJson, {
  origin: { lon: center[0], lat: center[1] },
  elevationAt,
})
```

## Notes & limits

- **Coordinates**: Local plans are `[east, north]` in metres centered at `origin` (`wgs84ToLocal`, `localToWgs84`,
  `utmToWgs84`, `wgs84ToUtm`). Houses stay in their own axis-aligned local frame (`inPlot: true`) so `growScenery`
  places every building at its exact imported coordinates.
- **Public transport & POIs**: `GeoScene` includes normalized points of interest (`pois`: bus and tram stops, railway
  stations, fountains, benches, mailboxes, hydrants, newsstands) and surface rail tracks (`railways`). `buildGeoScenery`
  snaps roadside stops and street furniture beside the nearest road into `layout.things` (explicit 3D pieces rendered by
  `growScenery`), reserves a `station` landmark site when a `train_station` POI fits on free land, and reports counts in
  `stats` (`pois`, `placedThings`, `railways`).
- **Large tiles**: By default `buildGeoScenery` skips buildings lying outside the scenery square (`size / 2 + 15 m`) so
  dropping a 1 × 1 km German LoD2 tile stays fast. Pass `includeOutsideHouses: true` if you want all buildings in
  `houses`.
- **Shells**: Multi-part buildings whose geometry exceeds what the storey-and-roof `House` format can hold — parts
  higher than the 60 m storey/eaves ceiling, roofs steeper than the 75° pitch limit by more than 2 m, or three or more
  vertically stacked tiers without storey counts (`shouldBeShell` / `shellReason`) — are built as roomless **shells**:
  valid `House` objects whose `custom` object carries extruded part outlines, roof shapes (`flat`, `gable`, `hip`,
  `pyramidal`, `shed`, `barrel`, `dome`, `onion`, `cone`, `mansard`), and repeated facade openings matched to the
  building's use. Separate map buildings lying mostly inside a shell's outline are folded into its parts automatically,
  while touching neighbors stay distinct. Placing, clearance, slope terraces, and walking use the shell's ground
  footprint and envelope through the same `plotClearance` path as regular houses.
