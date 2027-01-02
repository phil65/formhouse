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
- `buildings` in input order, including outlines that did not become houses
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

Between reading and building, a host can add steps of its own from a `GeoScene` to a `GeoScene`.
`buildGeoScenery` and `importSingleHouse` both run the following steps before building.

`guessStoreys` fills in `floors` for ordinary houses where no source gives a height, eaves, storeys or building parts.
It takes the median of at least five measured street houses, or leaves the count open. A host can supply the count
with `{ usualStoreys: 4 }`. It applies to street houses and houses with a mapped address. Other courtyard buildings
get at most two storeys, one for footprints under 60 m². Huts under 20 m² that stand alone get one anywhere, and what is no house (a
station, a houseboat, toilets) stays open. Without mapped streets, all ordinary houses count as street
houses. Guesses carry `floorsGuessed: true` and give way to measurements in `mergeGeoScenes`.

`guessRoofs` makes roofs flat that no source names and that probably are (one storey, garages, wide commercial buildings,
all over 18 m wide, or every one where the named roofs of the place are mostly flat). A host that knows the place can
pass `{ usualRoof: 'flat' }`. Guessed roofs have `guessed: true`.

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

## From kerb to house front

`parseOverpass` reads the road surface and the `sidewalk` tags, including widths for either side. Read a pair
along the line, left first. On a `GeoWay`, `true` means there is a pavement of unknown width, `0` means none
and an open side is undecided. `measured` marks a width given by the source. A lane count alone measures
only the room for traffic.

`buildGeoScenery` joins compatible ways, exchanges the two sides when it reverses one and then looks at the
houses. `guessStreets(scene)` does that last step by itself on the lines you give it. It returns a new scene
with `guessed: true` on ways it changed. It can widen a single lane between distant fronts, carry a pavement
up to a row of houses, or pave a narrow lane from wall to wall without a kerb. It works on Overture ways too.
See [Streets](streets.md#the-import) for the distances and the order in which the tags count.

## Shops and schools

With buildings, `overpassQuery` also asks for shop nodes and for cafés, restaurants, bars, pubs, fast food,
pharmacies and banks. Each point inside a building goes into `GeoBuilding.tenants` with its `at` in scene metres,
its OSM `kind` and its `name` where given. A courtyard is outside. Where outlines overlap, the smallest one wins.
Overture place points with matching categories can supply tenants too. `mergeGeoScenes` keeps tenants from both
sources and moves their points with the outlines.

On the ground floor each tenant gets the nearest exposed street wall. The door to the flats stays where it was.
The shops stand in the order of their points along the wall. Each needs 2.4 m, so the ones farthest from the wall
may go without a front. Their points stay in the data. A sign shows the name as plain text, fitted to the shop.

A supermarket can occupy one such stretch or a whole building. A building tagged `shop=supermarket` now has
`use: 'supermarket'` and defaults to one storey when the map gives neither height nor storeys. Schools get rows
of classroom windows and a sheltered entrance. `openings: false` leaves out the fronts. Shells keep their own windows.

`restaurant`, `cafe`, `pub`, `bar` and `fast_food` each have a front, by the kind of a tenant or the `shop` or `use` of a whole building. Upper storeys stay as they are.

`hotel`, `hostel` and `guest_house` (`tourism` in OpenStreetMap, on a building or as a point in one) have a canopy and, as whole buildings, a sign down the wall. A `bank` has a cash machine. A `kiosk` takes 2.4 to 4 m with a counter to the
street; one inside a building gets no second stand outside, and a small building of its own (5 to 20 m²) is a hut of one storey.

**Signs.** A shop without a front of its own hangs out a sign with a solid icon for its kind (the tenant's `kind`, the building's `shop`): scissors, glasses, a book, always a lit green cross for a pharmacy. The 26 icons are from
[Maki](https://github.com/mapbox/maki) (CC0), turned into outlines by `bun scripts/shop-icons.ts`. A kind without an icon that fits has no sign.

**Grounds.** An area with `amenity=school`, `kindergarten`, `fire_station`, `hospital`, `college` or `university` (`land_use` in Overture) gives its use to the
buildings on it that say none. A chapel, a garage or a shop there stays what it says. One of them, large and near the street, gets the name as `signName`.
A fire station without a mapped height is one hall of 4.8 m.

**A new kind** is a file in `src/geo/fronts/` and a line in its `index.ts`. It gets a stretch of wall on one storey and gives back openings and parts; `shop: true` lets it be a tenant, too.

## Roofs without walls

`building=roof` and `carport` become a slab on posts that follows the mapped outline, with its holes. Only the feet of the posts take ground, so streets and walkers pass under it.
The posts keep out of neighbours and roads. A roof that is mapped in parts is built from those. When sources are merged, the one that knows it as a roof is believed.

With `amenity=fuel` on it, under it or around it, the roof is a petrol station: 4.95 m high unless the map says otherwise, with islands along the nearest street. The nearest shop on the site gets a shop front.

## Where the buildings stand

`buildGeoScenery` puts a finished house on a [free plot](layouts.md#free-plots) at its surveyed
position and rotation. A house need not face a street. A street through a house produces a warning with both ids.
Read the warnings even when `growScenery` succeeds. The paving stops at the wall and there is no passage through the house.

For each source look up `sourceId` in `result.buildings`. Its `id` is reserved before the importer sorts by distance.
A `placed` source has a plot of that id. An `absorbed` one belongs to the shell named by `hostId` and stands only if
its host stands. An `unplaced` one has a `reason` and a flag `converted`. On conversion failure `detail` explains
which limit was hit. A converted house outside the boundary, on a bridge or beyond `maxHouses` stays available
in `result.houses` without a `plot`. The nearest houses get the available changes, up to 300. The importer sets
`layout.houses` to zero so no ordinary houses fill in.

A measured `ground` takes precedence over the mean elevation along the outline. The importer shifts the origin
and heights together when necessary. If steep, inconsistent junctions force the streets flat, measured grounds
keep their relative heights within the format limits. The warning says when this happens.

A missing square goes beside a way, preferably clear of buildings. A surveyed plaza keeps its paving around
the houses. A generated lake, river or sea must leave them clear. When there is no room, the importer sets
`water: none` and warns. Surveyed canals still need simple banks, open places clear of water and valid bridges.
The height check applies to the actual crossing. Where paths end in water, the importer can leave out the
offending side paths if the other ways stay connected. It reports paths and canals lost to these conflicts.

### Measuring an import

Run `bun scripts/geo-eval.ts` for the 16 reference places or add `--slope` for rising ground. The first run
needs the Overpass responses or network access. The script reuses responses in `out/geo-eval/cache/`.
It counts a source when its outline touches the square and its house or host grew in place without a stand-in.
It also reports how many could be converted with ground inside the square and lists missing ids and reasons.
Only a complete flat run without errors can be recorded with `--record "Milestone"`.
See the [measurements](placing.md#measurements).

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
  while touching neighbors stay distinct. Only shell parts in contact with the ground occupy it. A courtyard
  or a gap under a projecting upper part stays open.
