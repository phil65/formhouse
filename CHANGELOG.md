# Changelog

All notable changes to **formhouse** are documented in this file.

## [Unreleased]

- Pieces can hold any other piece through options marked `means: 'piece'` (taking a name, a list, or weights rolled per spot in `put()`, and keeping unrolled weights from a look) and `put(..., { within: [width, depth, height] })` (auto-sizing `axis` options to fit or omitting oversized items with a warning). `shelf` and `wallshelf` gain `things` for what stands where no books are, and `plinth`'s `form` now accepts any fitting piece under its optional glass case, while all defaults stay identical.
- Jars, a jug, a globe, lanterns and table lamps fit on a shelf: `put(…, { within })` makes a piece with a single outer measure smaller as a whole, and boards have spots of different widths. `jars` have a `width` instead of `spacing`, the `globe` a `width` instead of `diameter`, the `jug` a `height`.
- A `vase` has one of five shapes, and a glaze of its own where no `accent` is set.

## [0.45.0] - 2027-01-02

- `trim` on a house, a room or an opening adds interior surrounds (lined reveals, architraves, a stepped head, and on raised windows a sill and apron) on every side facing an enclosed room, in any color or material; `"none"` turns it off for a room or opening, garage doors and skylights stay untouched, and houses without `trim` keep the exact same geometry.
- New `railing` piece for galleries, stairwells, terraces, balconies and stairs: runs straight, around one or two corners (`left`, `right`) or up a slope (`rise`), in six styles (`bars`, `glass`, `wood`, `turned`, `stone`, `stars`) with `wood`, `metal` and `infill` colours.
- `shelf`, `wallshelf` and `books` gain `covers: "accent"` to tint all book covers in varied shades around `accent`, keeping the default `"mixed"` colours unchanged.
- A build whose program breaks a thing after `thing(…)` made it is refused with the line. Before, `rebuild` could fail with a `TypeError`.
- What a room or a suite changes about a thing after `thing(…)` or `suite(…)` counts, as in builds. Before, it was ignored without a word. A change that is wrong is told with the line.
- Programs of pieces, rooms, suites and builds are refused when they give back or hand on lists with far too many entries or levels. A `group()` that fails leaves its parts and their names free.
- Patterns and pieces that were stored damaged no longer bring materials into a house that it refuses. A piece shows without such a pattern.
- A pattern drawn again keeps its `grain`, and its `relief` when only the colors change.
- Two patterns that differ only in `grain` or `relief` stay two in a house. `checkHouse` also looks at the picture of a relief.
- Terrain tiles and heights go on across the 180th meridian. So do map imports, and a request for a box across it asks for both halves. `overtureCliCommands` then has two commands for each type, `building` and `building-2`.
- CityGML files with impossible character codes can be read.
- A house `tree` with a `species` and a `surface` has that color in autumn, too.
- `FORMAT` lists the kinds of trees, and the guide `rooms` names all rooms that come along.

## [0.44.0] - 2027-01-02

- Kitchens with `fitted: true` can turn one or both corners, leave windows clear above a worktop or add a matching island with space to walk around it.
- `kitchenrun` fits either or both returns, a matching island, a window and tall appliances. Choose the fronts and worktop and where to cook and wash. The old corner now has sliding blind cupboards and mitred tops. Straight runs and islands keep their previous parts. Piece files can declare up to 18 options.
- Plant a bank of `grass` with four kinds of seed heads or a patch of `flowers` with wild flowers, lavender, stars or herbs.
- A `planter` takes grasses, herbs or flowers. Raised beds of `vegetables` grow five crops or a mix and can lie under snow.
- Water `lilies` float on notched pads. Clusters of `mushrooms` can have spots and caps that light the ground around them.
- Hang lit lanterns on a potted `sapling` or put a `bouquet` of roses or daisies in a vase.
- A house `tree` can name a scenery `species` such as `birch` or `stone-pine`. It grows at its natural size unless given `size` in metres.

## [0.43.0] - 2027-01-02

- **For hosts**: a house material may name a pattern (`from`) instead of a picture, so its `image` can be missing. Fill the house first (`fillProps`), or write the drawings into it with `freezeHouse`. Older releases refuse houses with such a material and parts with a number as `glow`.
- `glow` on a part takes a number from 0.1 to 3 and then [lights what is around it](docs/props.md#lamps-and-fires) in the dark. All lamps and the `firepit` that come along do. Before, they only shone themselves.
- `metal` options take `brass`, `copper`, `chrome`, `gold` and `iron`.
- The shade of the `pendant` in the catalog is round. Its outline had five corners.
- When a view has more lamps than it can show, the strong ones come first.
- New seats include `cordchair`, `recliner` with a footstool, `bistro`, `barstool`, `lounger` with an adjustable back and `cinema` with seats that tip up individually.
- Gardens gain a `pergola` with lights and climbing flowers up to a whole roof of wisteria, a `hottub` and a `firepit` with three rims.
- The `chair` back can be curved around the seat or padded. The `firewood` rack can stand bare, capped or roofed, with optional snow. Both keep their previous defaults.
- [Piece colors](docs/props.md#one-material-for-many-pieces) in options and looks can name house materials. Wood also takes kinds such as `walnut`. Change one piece with `restyle(id, { material: "walnut" })`.
- Twelve new pieces include a kitchen dresser, a hall stand with coats, a grand piano with two lifting covers, a
  telescope, a globe, a grandfather clock, a chest, a dressing table, an easel, a console table, a chess set and a pool
  or snooker table. Curtains now reach from a short valance to a four-metre drop.
- Parts that an edit writes into a house are kept to a tenth of a millimetre, as those from files are. A large house gets up to 15 % smaller.
- House materials can name a [pattern program](docs/programs.md#patterns) with options and a seed. Wood, gravel, tiles and wallpaper come along. The first three include relief. `freezeHouse` draws them into the house, the gallery shows them, and a picture of your own can have `relief` too.
- New lights include `chandelier`, `candlehoop`, `sputnik`, `starmobile`, `garland`, `sconce`, `picturelight`, `walllantern`, `lantern` and `bollard`. A `pendant` can have a wire cage.
- A `winerack` holds bottles in square or diagonal bins. A `barrel` can lie on its side or in a cradle. A `pantry` puts rows of `jars` on its shelves.
- New pieces: `wingchair`, `cornershower`, `baseunit` (kitchen cupboards with drawers), `letterbox` on a post, and a `hatchback` as a `kind` of `car`.
- More options, with the defaults as before: shelves with any amount of books and a plant (`full`, `plant`), a lower shelf with magazines under the
  coffee table (`shelf`), painted `fronts` on the wardrobe, a medallion on the rug, an `oval` mirror, an `upright` plant, `notes` on the fridge,
  `hotplates`, a `round` washbowl, `bubbles` in the bath, a six-sided street lantern (`hexagonal`) and a `compact` swing.
- Piece options and workshop controls can say which one sets the color, material or era with `means`. The gallery marks these controls.
- `restyleObject` and the agent's `restyle` change one object using the options of the piece its look chose.

## [0.42.0] - 2027-01-02

- The [gallery](https://phil65.github.io/formhouse/gallery.html) shows all pieces, suites, rooms, house styles and older types in 3D, with a control for every option, their code and the JSON for a house.
- [Geographic imports](docs/geo.md) estimate missing storey counts from street houses in the scene and keep courtyard
  buildings low. Use `usualStoreys` to set the local count or `guessStoreys` to run the step on its own.
- Pavements stop at obstacles even on a returning street. Hairpins keep their width, recessed fronts follow
  the hill and kerbstones stay on raised walks. Street imports keep measured pavement widths on narrow lanes.
  A street that goes on beyond the loaded houses gets its pavement up to the walls, too.
- [Streets](docs/streets.md) take `walk`, `kerb` and `surface`. Pavements can reach the house fronts, follow
  rounded corners and fill small gaps. `Grown.paving` and `pavingAt` give the same surfaces to drawing and walking.
  [Geographic imports](docs/geo.md) read OSM pavement and surface tags and use the houses to fill in missing
  widths and pavements. `guessStreets` runs that step on its own.
- [`formhouse/geo`](docs/geo.md#shops-and-schools) now reads shops inside buildings from Overpass and Overture points, keeps them as `GeoBuilding.tenants` and gives them named street fronts. Supermarkets and schools have fronts of their own.
- Hotels, hostels and guest houses are read from the map (`tourism`), and they, kiosks and banks have fronts of their own. A kiosk inside a house no longer stands in front of it a second time.
- Shops from the map hang out signs with solid icons for 26 kinds, such as scissors, glasses and a lit green cross.
- Restaurants, cafés, pubs, bars and fast food have fronts one can tell apart, as shops in a building and as buildings of their own.
- Fire stations have red gates for their engines. Grounds of schools, kindergartens, fire stations, hospitals, colleges and universities say what the plain buildings on them are for, and the main one carries the name.
- Roofs without walls (`building=roof`, carports) stand on posts and one can walk under them: they were houses with walls and windows. Over a petrol station they have a band with the name, islands and pumps.

## [0.41.0] - 2027-01-02

- Programs now run through madmanscript. In `formhouse/program`, replace `generatorOf(text, { globals: names, … })` with
  `generatorOf(text, { during: names, … })` and pass `functions` in place of `globals` to `make`. Functions given to
  `generatorOf` itself are also available while reading constants. Generators now have `globals()` and `together()`.
  The entry exports the types `Functions` and `GeneratorOptions`. The base `CodeError` type no longer declares `twice`,
  and `fail(message)` returns an `Error`. The new `trusted` option skips the regular expression guard for verified texts.
- In `formhouse/agent`, the callback of `runProgram` returns ordinary functions that take their arguments one by one.
  Pass plain data such as arrays in the third argument as `{ data: { rooms } }`.

## [0.40.0] - 2027-01-01

- [`formhouse/geo`](docs/geo.md) no longer makes a gable of every roof the map doesn't name: one-storey buildings, garages and wide commercial buildings get a flat one, and all do where the named roofs are mostly flat or with `usualRoof: 'flat'`. `guessRoofs` is that step by itself, and `roof.guessed` says which ones are guesses. Flat roofs without a surface are gravel instead of tiles.
- **Fixed**, [`formhouse/geo`](docs/geo.md): German LoD2 roof codes from 3400 on were read wrongly. Mixed roofs (5000) became barrel vaults, now their measured surfaces decide; mansard, tent, dome and vault are what they say.
- **Fixed**, [`formhouse/geo`](docs/geo.md): no roof rises above its measured top (one sloping bay could make a building twice as high), and vaults are as high as measured.
- The page of real places loads the measured roofs of North Rhine-Westphalia by itself, on a click.

- Free plots keep edits together, leave entrances clear and clip light openings at the roof. Geographic imports avoid reserved building ids and keep surveyed roads when a beach has no room for its sea.

- Geographic imports keep buildings at their surveyed positions on free plots. The evaluation lists conversion and boundary losses for each place.

- Free houses under several roofs use the same lightweight windows and doors in the street view as houses under one roof.

- Free houses keep trees, fields and street furniture clear of their ground. The demo frames the full height of towers and roofs.

- Free houses stand on masonry. Land, paving, roads, stairs and quays end at their outlines, and a walk keeps clear of them.

- A drawn plot with `free: true` takes the ground of its finished house and needs no street. Crossings and deep overlaps between free houses give warnings.

- `GeoImportResult.buildings` says where each source building went, including those absorbed into a shell and the reason for each omission. Placement problems carry codes and the ids of the things involved.

- **Breaking:** `width`, `depth` and `height` of the pieces are their outer size in metres. Eight options that meant something else have another name: `shelterWidth` and `shelterDepth` (`busstop`), `topHeight` (`coffeetable`), `eavesHeight` (`gazebo`), `clearWidth` (`goal`), `rimHeight` (`hoop`), `baseHeight` (`plinth`), `bodyHeight` (`vase`). Some defaults and ranges changed with it, so that the pieces look as before, and round tables and rugs are oval when their width and depth differ.
- [`resizeObject(house, id, { width: 2.4 })`](docs/props.md) makes a thing another size in the way that suits it: a piece with a program runs it again and gets more seats or boards, built-in types are drawn anew, everything else is stretched. Options say with `axis: 'width' | 'depth' | 'height'` which outer measure they are, also in `param()` of the workshop.
- A `text` has solid letters as deep as its `size` says, in any surface and with shadows, without a font file. With depth 0 it is painted, as all were before. `\n` breaks the line.
- **Fixed**, [`formhouse/geo`](docs/geo.md): with real relief, buildings without a `ground` of their own stand on the land instead of in pits, a house on a slope is checked by its outline and not by the rectangle around it (Cologne has its cathedral), rails keep their height above the land, and a warning says how many buildings were not placed, which and why.
- **Fixed**: in places on a slope, the kerb in front of a house with another height than its street stays at the height of the street.
- [`formhouse/geo`](docs/geo.md): buildings that a house with storeys can't show (cathedrals, castles, tall towers mapped in parts) are drawn from the parts the map has, with their real outlines, heights and roofs, as a house without rooms. Buildings inside such a shell become part of it.

## [0.39.0] - 2027-01-01

- Real-world 3D neighborhood fidelity in [`formhouse/geo`](docs/geo.md), `formhouse/scenery`, and `formhouse/three`:
  - **Multi-part buildings & semantic facades** (`src/geo/house.ts`): `building.parts` now generate stepped upper floors and walls (towers, penthouses, adjoining wings) with roof-clearance-aware openings, multi-front corner facades, use-specific openings (commercial shopfronts, garages, churches, schools/offices, industrial clerestories), and exact orthogonal L/T/U/courtyard roof decomposition.
  - **3D rail tracks & explicit OSM street trees**: drawn layouts gain `layout.rails` (`RailTrack[]`) and `layout.trees` (`PlacedTree[]`), rendered in Three.js with raised ballast/sleepers/rails/overhead catenary masts (`rail`) or flush street-running rails (`tram`), and populated from Overpass `natural=tree` nodes (`GeoScene.treePoints`) and `GeoRailway` tracks.
  - **Drawn-layout & geo hardening**: `open[0]` may lie anywhere inside the ground (anchoring its elevation from incident graded ways and its well/tree inside `paving`), `through` ways reaching the ground edge anchor their connected component when entering the ground interior, flat `inPlot` houses validate full wall/room/roof envelopes with exact segment-to-segment road/rail and polygon plaza/canal/site clearance (while graded plots keep rectangular terrace clearance), and `buildGeoScenery` canonicalizes nearby junctions, rotates closed loops, preserves hillcrest grades at millimetre precision, searches free grid land for synthetic squares away from buildings/canals/rails, recovers when procedural water severs edge roads, and suppresses rural farm fields in urban imports.

- Public transport, POIs, and merge diagnostics in [`formhouse/geo`](docs/geo.md) and drawn layouts: `GeoScene` now captures transit stops, railway stations, fountains, street furniture (`GeoPoi`) and surface rail tracks (`GeoRailway`) from Overpass and Overture Maps (including Overture's 2026-09+ Places `taxonomy`/`basic_category` schema); drawn layouts gain `layout.things` (`PlacedThing[]`) for validated coordinate-placed outside pieces (`busstop`, `fountain`, `bench`, `mailbox`, `hydrant`, `newsstand`) snapped beside roads and rendered in 3D by `growScenery` (with `train_station` POIs reserving a `station` landmark site when space allows); `busstop` gains `shelter` and `mode` (`bus`/`tram`/`rail`) options and custom sign labels; and `diffGeoScenes` / `mergeGeoScenes` report structured building discrepancies (footprint splits, area, roof shape, and height conflicts).

- New [`formhouse/geo`](docs/geo.md) entry with three pure real-world 3D geographic importers and query/tile builders (no network or extra dependencies): German Open LoD2 (`importLod2`, `parseCityGml`, `parseCityJson`, `lod2TileFor`, `LOD2_SOURCES`), Overture Maps (`importOverture`, `overtureDuckDbSql`, `overtureCliCommands`), and OpenStreetMap Overpass (`importOverpass`, `overpassQuery`, `overpassRequest`), plus multi-source merging (`mergeGeoScenes`), single-house extraction (`importSingleHouse`), tile cropping (`cropGeoScene`), and AWS Terrarium DEM elevation sampling (`terrariumTilesFor`, `terrariumSampler`).

- **Compact text representations** ([docs/representations.md](docs/representations.md)): shared spatial topology extraction (`houseTopology` in `formhouse`, `sceneryTopology` in `formhouse/scenery`) plus four zero-dependency, deterministic formats for AI agents, decision models, humans, and declarative renderers like `contexter`: compact semantic digests (`houseDigest`, `sceneryDigest`), escaped Mermaid flowcharts (`houseMermaid` for circulation and electrical/utility systems, `sceneryMermaid` for street backbones), GitHub-Flavored Markdown architectural briefs (`houseMarkdown`, `sceneryMarkdown`), and true North-up 2D JSON Canvas 1.0 layouts (`houseCanvas`, `houseCanvasData`, `sceneryCanvas`, `sceneryCanvasData`).
- **Furniture suites** (`suites/*.suite.ts`, types in `formhouse/suite`): five stock groups (`seating`, `dining`, `sleeping`, `desk`, `reading`) authored on the uniform program contract (`meta`, `options`, `default(where, dice, set)` declaring `minSize`, `idealSize` and strict `drop` order) and placed through the shared room-furnishing engine (`src/props/furnish.ts`). Available via `placeSuite`, `suiteInfo`, `checkSuite`, `suiteOptions`, `STANDARD_SUITES`, `suite()` inside room programs, and `addSuite`/`suiteInfo` in agent `run` and `*.house.ts` programs; emits ordinary `HouseObject`s with no house-format change. The stock `living`, `dining`, `bedroom` and `study` rooms take their main group from these suites. **Rooms furnished by them look different**: the same seed gives another arrangement than in 0.38, also in houses that are saved. Their things keep their names, so changes by hand still hold, and a study may have a lamp on its desk.
- **Fixed**, films: what changes about a thing at the same time goes its own way, each at its own pace. A lamp whose color changed while it slowly went on was nearly as bright as in the end, and jumped back to dark once the color was done. What is half faded, and glass, is as see-through while it changes as before and after, and a lamp that changes takes the place of one light only.
- **Ground**: steep slopes show earth and rock that suit the kind of ground, snow slides off them, a meadow keeps its grass longer and breaks open in patches, and the ground is dark where water wets it. Flat ground looks as before.
- **Water** in a place gets darker and bluer with its depth, red going first, and mirrors more of the sky the flatter one looks at it. Ice and canals look as before.
- **Trees** of a species: branches spread evenly instead of in a visible spiral, so they look different from before. Close to the camera, and in gardens, trunks have bark that runs around them without a seam. A host with `Materials` of its own can give `bark()`; without it the wood is painted as before.
- **Fixed**, `formhouse/geo`: LoD2 buildings and the directions of their roofs lie where OSM and Overture have them (they were up to 5 m off, as UTM's north isn't true north), parts that adjoin within a wall are no longer lost, and the EPSG codes 5649, 5650, 5554 and 5556 are known as UTM.
- **Fixed**: a drawn way with both ends in the sea stops at each shore, with a jetty at both (`broad-jetty`, `broad-jetty-2`).
- **Fixed**, films: looks shorter than a quarter of a second, and what hangs on a door, are ready before the film plays. From summer to winter the lawn and the leaves fade instead of changing at the end, it stays light halfway, and at night the stars stay.
- `cutAll(parts, cuts)` in all programs takes the same hole out of several parts at once: each part gets the cuts that go through it, a row made with `repeat` or `mirror` becomes one part for each copy, and only a cut that meets none of them is an error. In the workshop it is `cutAll(names, cuts)`.

## [0.38.0] - 2026-12-31

- **Breaking:** `mark()` and `back(m)` in a program replace `tryRoom` and `tryPlan` (`tryRoom` and `tryPlan` are removed): they save and restore the house and all program state (changes, hints, patterns, films, views), so a program can try any edits (`growPlan`, `split`, `add`, `set` …) and keep nothing when it goes back; works in `*.house.ts`, too. Where rooms come from files, `furnish(ids?)` furnishes the named rooms (or all of them) mid-program so `house.objects`, `house.text(id)`, `problems(id)`, `freeFloor(id)` and `emptySpot(id)` read the furnished result.
- The steps inside `growPlan` as functions of their own (`formhouse/scenery`, agent programs and `*.house.ts`, types in `formhouse/home`): [`planRooms`, `planLayout`, `checkLayout`, `scorePlan` and `drawPlan`](docs/house.md#the-steps-by-themselves) give the rooms, one empty layout per seed in metres and compass sides, layout validation and refresh after editing walls, named taste scores with resolved doors, and a house drawn from any room assignment and optional explicit inner `doors`, returning usability issues as warnings.
- **[Builds](docs/builds.md)**: several things that one program makes, such as a stadium or a market, keep the program and its options in the house (`builds`, `sources`). `rebuild(house, id, { options })` makes them again with something else set, and what was changed by hand stays. In the programs of an agent: `build(id, { code, at, options })`, `set(id, { options })`, `build(id)` to read the program, and the guide `builds`. Nothing runs when a house is opened: its things are ordinary things.
- Files of pieces (`*.prop.ts`) gain `group(name, { parts, mirror, about, rotate, toward, at })` to move, turn or mirror sub-assemblies (including nested groups, right-angle joints and upright `put`s), and `box(parts)` to measure a part's real edges and size (also letting workshop recipes that use `box()` convert to parametric `.prop.ts` files).
- All programs (`*.prop.ts`, workshop, `run`, `*.house.ts`) gain `arcPoints({ center, radius, from, to, steps })` for 2D circular/elliptical outline corners and `offset(points, by)` for sharp-cornered outward/inward outline offsets; `arc()` is now available in `*.prop.ts` files as well, and `arcPoints` and `offset` in the programs of builds. A file that has a function or a constant of its own by the name of one of these helpers keeps that one.
- The parts of the pieces `seesaw` and `carousel` (and of `byobu` in the Japanese example) have new names, such as `board beam` for `beam`; they look the same. A change by hand to one of these parts has to name the new one.
- A `cut` on a part can now use `repeat` and `mirror` just like a `Part` (except with `keep: true`); expanded copies count towards the 60-cut and 6,000-face limits of the part.
- [`growRooms({ seed: 2, bedrooms: 3 })`](docs/house.md#rooms-in-a-house-that-is-there) in programs divides the empty house at hand into rooms, with doors and stairs, by its size, its windows and its front door. Everything that is there stays (room programs may still supply their own floor and wall surfaces when furnished). `growPlan` draws a new house instead.
- Every room in `house.rooms` / `house.get(id)` now carries `size`, `windows` (exterior window/glassdoor compass sides) and `through` (rooms one has to walk through from the hall or landing), also exported as [`roomWindows(house, room)` and `roomThrough(house, room)`](docs/quantities.md#how-free-a-room-is). `problems()` includes `growPlan` and room-program warnings, and `problems(roomId)` checks the room's furniture too.
- [From finished 3D models to pieces](docs/from-models.md) takes more kinds apart: open shades and pots, bars that lean, molded shells, stools and chairs in one skin; and it sees the grooves, seams and joints in a face, which stay in place when the piece gets wider. It judges by whether one would offer a piece to somebody who furnishes a room, no longer by how much it is the same.
- A flat bar (a `tube` with `thick: [width, height]`) takes the room it is drawn in. It counted as thick in every direction as it is wide: a wide one was "below the floor", and stood in the way of what fits beside it. The horseshoe on the smith's `workbench` lies on it now, not 9 mm above.
- Programs of an agent have `arc({center, radius, from, to, z})`: `path` and `bend` of a part of a circle, for a `tube` or a `repeat`.
- **Fixed**: the ends of a `tube` with `bend` are cut square to the way it begins and ends. They followed the first short piece of the bend, 3° off: a wide one, such as a stand around the corner of a stadium, left a wedge open where it met the next.
- The guides say where the last copy of a `repeat` with `angle` stands, how a pattern lies on a bent part, and how many pictures one program can take.
- **Fixed**, houses that were saved and could not be read again: after taking options, a seed or a look away from a thing that a room file brings, and after removing a pattern with the name of a color that an underlay shows (that is refused now).
- **Fixed**, edits: "back to the original" in another window can still be undone after an edit in this one; a new thing under the id of a removed one stays where it is put; nothing can be plugged into a socket that a furnished room without things doesn't have; the cables of a build go along when it is made again elsewhere.
- **Fixed**, ways: `findWay` no longer goes through a shelf on its last step to a point, and `move()` tells when a thing hits the lower curve of a round passage with a low sill.
- **Fixed**, films: a door the camera comes to within the first second is open from the start, one that the film itself keeps shut is told, and the camera follows what turns or grows along with something else.
- **Fixed**, [pieces from finished 3D models](docs/from-models.md): colors at the corners of a model count, a round and a square post of the same size are told apart, and an empty answer of the decision model is an error.
- **Fixed**, places: `garden-suburb` and a city park with a landmark no longer break on some seeds, the grand canal of `canals` goes around the market square, fields and yards of a city stay out of the river, and `fachwerk` stays within small plots.
- **Fixed**, builds: what was changed by hand stays when a thing got another file or other parts, `changes: null` stays cleared, and one that would make a thing whose id is taken says so.
- **Fixed**, pieces and rooms: a look that breaks a piece is refused as the piece itself would be, a room goes on to its next arrangement when a piece of the first one is missing, and `arc()` refuses fields it doesn't know.
- **Fixed**, what is drawn: tubes keep their thickness at sharp corners, and palms, mirrored models and `turned` profiles written from the top down are no longer inside out.
- **Fixed**, what `validateHouse` lets through: films that `film()` would refuse in any house (`null` for a shot, more than 24 shots), and `sections` of a cut that go down again, which took away something else than was written.
- **Fixed**: a `.glb` without a gap behind its last point, which glTF permits, is shown and no longer a box.
- What is plugged into a socket that its room no longer makes is a warning at that thing. Nothing was said before.
- **Fixed**, on the graphics card: films give back the bulbs they have built themselves, and a picture that fails while shadows are drawn no longer leaves the stage at one pixel.
- **Fixed**: a growth that ends after a later one, or after `clear()`, no longer puts its pieces into the `SceneryMemory`.
- `formhouse/home`, `formhouse/room`, `formhouse/view` and `formhouse/three` have the types and globals that were missing, and more names of rooms and furniture have a German one.
- **Fixed**: a change that the program of a build makes to a piece, such as a chair without its cushion, no longer comes back after it was taken away by hand. The format has `null` for that: `changes: { pad: null }` within the changes of a thing.

## [0.37.0] - 2026-12-30

- **Breaking:** `Stage.onDiscard` is a method: `const stop = stage.onDiscard(listener)`. Several can listen, and a `Projector` stops listening when it is disposed of; before, it took the place of the host's own callback.
- **Breaking:** whoever takes down what `buildHouse`, `buildStructure` or `buildObject` made calls the new `disposeBuilt(group)` of `formhouse/three`. Freeing only the shapes leaves the pictures of the lawn on the graphics card: these no longer go with the shape by themselves.
- The writing on signs belongs to the `MaterialLibrary` and goes with it. Own `Materials` need `lettering()` for it; without that a sign stays blank.
- Standalone `formhouse/program` no longer imports `src/house/`, dropping the house schema and furniture catalog from the `program` entry (from ~745 KB / 26 source modules to ~26 KB / 10 source modules).
- Quicker with the same results: the checks of an edited house (`faultsAfter`), saving and undo in `HouseStore`, the changes to a generated house, and the checks of a prop or room file, which is compiled once.
- `findWay`, `shutRooms`, and room walkability checks (`Ways`) are quicker; the ways found are the same, point for point.
- Faster floor-plan checks (`growPlan`) and outside placement (`Site`, gardens and river crossing checks). Signposts in a place now share the place seed instead of rolling one per street, so their arm lean matches across streets of the same place.
- Films prepare the sky's light once instead of at every step and skip unchanged pieces and non-lamp pieces each frame; interior `shoot({ at })` keeps the fixed light count of `Stage`, high-DPI `shoot` and `sheet` no longer allocate an oversized buffer on restore, and `RoomNames` and `HouseView` reuse cached room anchors and container size instead of recomputing them each frame.
- **Breaking**, for hosts that draw a film themselves (`formhouse/view`): `stillsOf(rehearsal)`, `DARK` and `isDark(pixels)` are exported, and `Sheet.dark` now holds `Still` objects (`name`, `shot`, `time`) instead of a list of names.
- `readFilm` reports every broken shot and `things` entry at once, one line each by its real number, instead of stopping at the first one.
- Places take fewer draw calls and build faster: flat and raised ways merge by material instead of emitting one to three meshes per way, instanced bulbs and baubles combine across houses by shape and material, and ground patch cover prunes distant terraces instead of testing every paved box at every vertex.
- For an agent: [`tryPlan(wishes)`](docs/house.md#a-floor-plan-from-wishes) in a program looks at a floor plan and leaves the house as it is: the size of each room, the sides its windows look to, and the rooms one has to walk through to get there. So a program tries seeds and keeps the plan it wants. In a `*.house.ts`, too.
- A door between a room and a balcony, or a place without a room, opens into the room, in the plan as in 3D: in 3D it could swing out over the balcony. A glass door of one pane swings on the plan, too.
- What stands on something (`stands`) is as high as that for the checks of doors, drawers and lids, and for whoever looks for a free place: they took it for standing on the floor, so a box on a table was in the way of a drawer below it and not of a cupboard door beside it.
- Walks: a room shaped like an L or a U lets one through all of its doors, also upstairs and out of a flat on the ground floor. In a building around a flat one no longer walks along the walls of the flat from outside, nor through a door into the solid part beside it.
- A `gable` or `hip` roof with `pitch: 0` is one level roof: it was built two or four times in the same place and flickered.
- `moveWall` of two walls that lie opposite takes both edges of the roof and of `building.rect` along.
- `turn` also counts for a place `under` or `above` something, and at any wall a thing that is turned stays before it, where it reached into it. A place `outside` at a wall says that there is none in a garden without a house, where it ended with a TypeError.
- The way up spiral stairs begins and ends as far from the pole as it goes, without a jump at the first and last step.
- `move()`: what passes the free end of a wall meets the wall, not its door. What stands on a pile is taken off with all of it, for `move()`, films and lids.
- A tube or a path with `bend` whose points nearly lie on each other is drawn, where it ended with an error.
- A landmark in a village and the plots of a drawn layout may have any id: one without a number at its end broke the whole place as soon as there was a border around its garden.
- Signposts, lamps and trees keep off all of a site that is kept free, also off its corners.
- Upstairs over a shop with a small porch, the doors lead from the landing again, not from the room that lies over the front door. A larger room before the stairs is a hall: nobody got through it.
- A drawn way with `levels` that is above the plain where it comes to water is refused, with the stretch that has to be at 0: its bridge or jetty lay metres below it. At a beach a jetty begins as high as such a way. One that turned back right at the shore broke the ground.
- **Fixed**: a broken or harmful `.glb` is refused before it is read: one of 1 kB could ask for any amount of memory, and one in a larger buffer was read beyond its end.
- **Fixed**: a thing with an `outlet`, or with a `circuit` that a later op adds, gets the `place` an edit asks for. It was left at `[0, 0]`, or where it was. One on a floor that only a later op adds is refused, with the reason.
- **Fixed**: the `id` of a `Problem` is that of its thing, also when an option or a value of it is called `id`; that around a flat is `building`.
- **Fixed**: a house can't have what its own file couldn't hold: `NaN` and `Infinity` in `options` are refused. `packHouse` refuses pictures that are not data instead of writing a file nobody can open.
- A film that is played or put on a sheet while a storey is cut open shows a porch or a pergola whole, and keeps it when one goes to another storey.
- `SceneryBuilder` makes the streets anew when a drawn layout gets another `frontage`, and lets go of the grass when it is stopped while trees grow.
- In a place, things outside made of boxes have the copies of `repeat` and their bevels, and a colored yard no longer flickers with the paving on it. They stand on a raised terrace, not in it, and what is behind canework is seen.
- Where a storey is cut open, the bulbs and baubles of a tree above the cut are gone with its top.
- `setFiles` lets go of a 3D model whose file was taken away before, also when nothing asks for it any more, and notices what a host has written into the files it made the view with. More than 60 different signs in a town no longer take each other's lettering from the card.
- `capture({ alone: true, focus })` of a room or an unknown id says that only objects can be shown alone, where it ended in a `TypeError`. A cable that was just selected can be hit before the next picture is drawn, and `PiecePictures.dispose()` gives its graphics card back at once.
- For an agent whose rooms come from files: [`tryRoom(id, {from, seed})`](docs/quantities.md#how-free-a-room-is) in a program furnishes a room only to look at it, and says what stands where, how free it is and what is wrong. So a program can try ten seeds and set the best one. Setting one seed after the other never did that: only the last one is furnished, which is told now.
- A room whose file goes by the name of the room is furnished anew when that changes. A file that is never read to its end stops an agent's program at its time limit also where the house names it already.
- **[From finished 3D models to pieces](docs/from-models.md)**, a tool of this repository: `scripts/from-glb.ts all` makes a `*.prop.ts` of each `.glb` in a folder, without an agent. It takes the model apart, asks a decision model that sees what its parts are, writes drawers that slide, doors that swing and options that were tried at both ends, and says which pieces somebody has to look at again. For those there are `measure`, `look` and `compare`.
- [`freeFloor(house, room)` and `emptySpot(house, room)`](docs/quantities.md#how-free-a-room-is) say how much of a room's floor is free and how wide its emptiest spot is. The floor is without the opening of stairs from below and without a wall that ends in the room, and what hangs from the ceiling or on a wall takes none of it. Both take the filled house, and refuse a room whose file failed.
- **[Built before one's eyes](README.md#built-before-ones-eyes)**: `buildOrder(house)`, `partOrder(object)` and `growthOrder(grown)` (`formhouse/scenery`) give the order in which a house, a piece or a place would be built, as plain data with a share from 0 to 1 for each thing. `showBuilt(built, order, share)` in `formhouse/three` shows what is there by a share, and `buildInParts` builds a piece part by part for it, the same picture as built in one. Of a place the houses built `apart` come one by one. `boundsOf` and `stage.hidden` leave out a mesh that is hidden by itself.
- [`growCorridors(wishes)`](docs/house.md#a-large-building-from-wishes) from `formhouse/scenery`, a trial: it plans one storey of a school as a town is planned: the corridors first (a bar, an `L`, a `T`, a `U` or a comb), then classrooms in rows on both sides, a gym across the end of a corridor, toilets on both sides of every wing. It is an ordinary house whose rooms name their programs; the gym and the toilets have none yet and stay empty. The wishes will change when a second storey and a second kind of building come. `bun scripts/corridors.ts` puts ten seeds on a sheet.
- **Things say what they are**, and the checks follow from that, so nobody keeps a list of accepted warnings ([README](README.md#what-is-wrong-and-where)). `solid: false` on an object is what takes no room, such as a beam under the roof, a cable or flat stairs that only open a ceiling: nothing is checked against it, doors open, ways lead and the camera of a film goes through it, and of it only that it is in a room or on the plot. Nobody climbs it: stairs that take no room open the floor above and are no way up, so a storey with no other stairs is told that none lead to it. Things with the same `group` are one building, whose parts may touch and stand in each other. `as` gives a `custom` piece the rules of placing of its catalog type, too: a plant of one's own stands in a hedge as a `bush` does, a wreath of one's own hangs on a door at the height of the catalog's and swings with it. With another `type` or another file in `from` a thing no longer says `as` and `solid`. An agent reads about them in `guide("meant")`, which the notes after a change name. A warning about two things that are in each other names the second one in `other`, also as a `Problem` of `checkHouse`.
- Rooms that furnish themselves: a lamp in one can be plugged into any socket, also one of another such room, or hang on a circuit. `applyOps` took that and the next `fillProps` dropped it. A lamp of the house itself can be plugged in in such a room, too, and the saved house opens. What somebody wrote under the id of a thing the room makes stays there; an edit deleted it or was refused.
- `editWithProps` places things beside those of a furnished room as they are before the edit, also with two such rooms side by side or more than 24 in a house: it could go back and forth without an end. `fillProps` with `before` furnishes a room anew after all that decides about it: things up to 2 m around it, the roof and the rooms above.
- The file of a room: an empty arrangement no longer beats one with furniture, and what is wrong with its `look` is told. `stockItem` knows `roomGrid` and `roomAreas`, and says when a look is no object.
- In programs of an agent a film that was only kept in a first try is no longer reported as kept, `shot` must be a whole number, `way: false` is none, and a `param` refuses ends and steps that are no numbers.
- Files that make data can't hide the names the host calls them with (`__roll`, `__asked`): that is an error with its line. A build that is stopped before it begins does nothing, and when two overlap, `SceneryBuilder` keeps the houses of the one that was begun last.

## [0.36.0] - 2026-12-30

- **New style `boathouse`**: a [fishing village](examples/boathouse.scenery.yaml) as in Norway, of red boards with white trim: cabins on decks, boat houses with a gate and a boat on skids, stores with a hoist, and racks with fish that dries. "A fishing village in snow with red boat houses" gets it from `placeFrom`.
- For hosts of [finished 3D models](docs/models.md#the-host): `fillModels(house, files)` is `fillProps` without waiting, for a house that names models only. `ModelError.kind` and `model` of a `Problem` say what is wrong as data, for a model that is hardly in metres with the scales that would fit. `disposeModel` is exported.
- `setFiles` leaves names it was never given what they were: photos that are addresses were a framed cross after the first call.
- An agent that names a broken room file in a house with pieces from files hears what is wrong with it, not that its program names other props each time.
- The bath of a family with one opens onto the hall or the landing: in every eighth house children had to go through a dressing room or a bedroom to it.
- **[A landmark in a village](docs/scenery.md#landmarks)**: `landmark: lighthouse` finds a site beside a way, a lighthouse at the shore, a castle on high ground, a windmill beyond the houses, a chapel near the square. Its id is `green`. A village without one is what it was.
- **[A home or a room from a sentence](docs/weights.md#a-home-and-a-room)**: `homeFrom(sentence, decide)` gives the wishes for `growPlan` and a look, `roomFrom` one of the standard rooms with its options and a look. `scripts/look.ts --as home` and `--as room` try it.
- `placeFrom` keeps the landmark of a sentence in villages, on a main street and in cities, where a block becomes its park. It has one only where the sentence names or clearly calls for it.
- A landmark in a city park gets a site of the size it needs where the plots there are too small: a windmill anywhere, a pagoda among town houses. A plain house stood there before.
- `freezeScenery` keeps a landmark in a city where it is, also when `changes` named another style for it.
- **[Finished 3D models](docs/models.md)**, a trial: a thing with `from: "sofa.glb"` is drawn as the file has it, with its pictures. It stands on the floor in its real size, and the checks take it for a box. `turn` says where its front is, `scale` is for files that aren't in metres; one that is hardly in metres is told, with the factor. `filesOf` names such files with the kind `model`, the host reads their bytes, and `setFiles` takes them as it takes pictures. What is measured otherwise than it is drawn (strips of triangles, skeletons, instances) is refused with what to do. meshopt and WebP work by themselves, for Draco and KTX2 the host hands in the decoder (`modelDecoders`).

## [0.35.0] - 2026-12-30

- [`placeFrom(sentence, decide)`](docs/weights.md#who-fills-them-a-sentence-and-whoever-asks-a-model) in `formhouse/scenery`: a scenery and its look from a sentence, in a page, a worker or on a server. `decide` asks a decision model and is the caller's, for instance `client.decide` of acp-web. An answer that is missing leaves a gap that the style fills, and `missing` names it.
- `scripts/look.ts` is a thin caller of it. A village by the sea gets as many houses as there is room for, and a town of canals no lake, where it ended with an error before.
- **[Medinas](docs/layouts.md#the-medina)**, a trial: `layout: medina` puts the houses down first, wall to wall, and the lanes are what is left between them. A few streets lead from the gates to the square, narrow lanes branch off, and many end at a few front doors. [An example](examples/medina.scenery.yaml).
- [What things weigh](docs/quantities.md#what-things-weigh): `massOf(object)` gives kilograms, whether they are stated, worked out from the parts or a guess, and the middle of gravity. `quantities` has them for each kind of piece and for all, with what is guessed and what is missing. `mass` says it for a thing or in the `meta` of a `*.prop.ts`, and `material` what a part is made of where its surface doesn't (`"oak"` below a color); `DENSITY` has the table.
- The floor inside a hollow `body` (a tub, a bowl, a vase) is lit from above: it faced down and was dark.

## [0.34.0] - 2026-12-30

- `freezeScenery` keeps the `seed` of a house without its inside, and `changes` may have one beside such a `house`: it is that of the rooms to come.
- **Homes that differ**: [insides](docs/scenery.md#what-a-home-has) have a large kitchen to eat in, a dining room or a table beside the sofa, a bath of one's own, a pantry, a study at the door or a guest room downstairs, by the size of the house and its seed. Baths have 4 to 9 m², large houses are divided into flats, and `suburb` plans another home for nearly every seed.
- New standard room [`closet`](docs/rooms.md#standard-rooms): storeroom, pantry, utility room, dressing room or a toilet for guests. `scripts/plans.ts` puts the floor plans of a style into numbers and on a sheet.

## [0.33.0] - 2026-12-30

- **`near` has a say in which storey a room comes to**: `near: [['bedroom', 'bath-2']]` brings both to one storey where there is space, before only a study, a sitting room or a store did that. A pair that stays on two storeys says so, and no longer to try another seed. Without `near` the plans are the same.
- [`quantities(house)`](docs/quantities.md): what a house needs, worked out when asked. Square metres of floors, walls, ceilings and roofs by surface, metres of skirting board, openings by size and pieces by kind with how many, for the house and for each room. In programs of an agent `quantities()`.
- [`product`](docs/quantities.md#products) says which product of a shop a thing is, at the thing or in the `meta` of a `*.prop.ts`: `brand`, `name`, `mpn`, `gtin` (its check digit has to be right) and `url`. `quantities` counts by it.
- `roomArea` takes the floor off once where the openings of two stairs lie over each other.
- **The programs of pieces, rooms and styles that come along start in a fifth of the time**, some 5 to 10% of a furnished house. Files of a host's own, and changed copies of ours, run as guarded as before.
- **Places are drawn with fewer triangles**: round things in them, from a flower to a barrel, have only as many corners as one can see from four metres away. A festival has 0.7 million triangles instead of 1.8, a village with a stand of flowers 332,000 instead of 434,000. A house by itself, and what is built `apart`, stays exact.
- **Places take a quarter less memory** for the same triangles: directions of their points are kept in whole numbers, and plain colors without the place in a texture.
- **Only the blocks of a place that are in the picture are drawn**, with as many draw calls as before: from the street a city has 746,000 triangles instead of 1.1 million, a village on a hill 646,000 instead of 1.1 million. The merged meshes are `BatchedMesh`es of three.js now, with their points where they were.
- **Furnishing takes less work**, most in large buildings (a 16-storey tower about a quarter less): rooms of one kind read their program once, and finding a place looks at the cheapest spots first, and only at the floor and the parts of things around it. Checks, meshes of timber houses and flat ground are quicker, too. What comes out is the same.

## [0.32.0] - 2026-12-30

- [Alpine villages](docs/scenery.md#alpine-villages) in flower and snow, with chalet homes, farmhouses, shops, a chapel with an onion dome and three new pieces for the village.
- [Cycladic villages](examples/island.scenery.yaml) and [fishing harbours](examples/island-harbour.scenery.yaml) with the `island` style, `domechurch` landmark, island windmill, café table, oil jar and drying nets. A layout’s own church, gate or tower can be left out with `none`.
- [Playgrounds, courts and a carousel](docs/scenery.md#landmarks) with ten new pieces, from a duck on a spring to a ring of galloping horses. A city park can take a landmark on its green.
- **[The program of a house](docs/house.md#a-program)**: `tiny-home.house.ts` builds one house with the functions an agent has (`growPlan`, `addRoom`, `split`, `add`, `set` …) and `export const options`, from which a host makes sliders. `growHouse` takes its name in `from`, with `options`, `seed`, `look` and `changes` as for a style. `houseProgramOptions` reads what it has to set, `formhouse/home` has its types. [Two examples](examples/programs).
- `shell({ size: [6, 4], roof: "shed" })` in programs: an empty house of a size with a door and a roof, for huts and garages.

## [0.31.0] - 2026-12-30

- Programs on a house may take 30 s instead of 4, enough to try some hundred places and check each. `timeout` of `createTools` sets another limit. Those of a piece keep 4 s, as they run again with every slider.
- **Changes of a furnished house take half the time**: they no longer copy the parts of all its pieces, and what is known of their sizes is kept.
- [`landmark`](docs/scenery.md#landmarks): a lighthouse at the quay, a castle on the hilltop, a palm house on the green. One word puts a building of any style on the site that a layout keeps, and `changes` by the id of the site sets the rest. `scripts/look.ts` chooses one, too.
- `scripts/look.ts` also sets what only the chosen style has (`condition: abandoned`, `kind: bungalow`), and knows a main street and unpaved ones.
- A layout without `houses` has as many as fit when its style needs broad plots, without a warning about houses nobody asked for.
- [Frontier towns](docs/scenery.md#shops-and-cafes) with painted false fronts, boardwalks and swinging saloon doors. Choose kept, weathered or abandoned. New pieces include a hitching rail, horse trough and freight wagon.
- `ground: { unpaved: true }` makes streets and squares of earth in every kind of place.
- [Corner shops](docs/scenery.md#shops-and-cafes) in `suburb` and stalls under the caps of `toadstool`, with rooms for the trade when the house is opened.

## [0.30.0] - 2026-12-30

- [Shop fronts](docs/scenery.md#shops-and-cafes) that match the trade behind them in nine more styles, from a market counter in `timber` to a row of shops under the towers of `downtown`.
- **Programs without a screen**: `createTools(store)` on a server says what a program changed and returned, and no longer that a person sees it now, or that no picture could be taken.
- `split` takes the nearest size that fits, up to 40 cm beside, when the new wall would end in a window or a door, and says so. Before, the whole program was lost for it.
- `createTools(store, view, { foreign: true })` for programs that come from anybody: a regular expression that could take forever is refused, as in files of pieces and styles.
- `guides().programs` describes the programs of `run` by itself, for a host that lets its own agent write them: what they can read and change, and which guides there are.
- `new HouseStore(house)` in the place of `new HouseStore({ original: house })` is told so instead of a raw `TypeError`.
- [Town layouts](docs/layouts.md#the-kinds) reserve planted sites for landmarks. Hill towns settle the gate and summit, canal towns favour the quays, gardens meet at bends and drawings can use `frontage: row` for continuous shopfronts.
- [Shops and trades](docs/rooms.md#standard-rooms) give seven kinds of shop their own fittings and add a barber, laundry, pharmacy, tailor and back rooms for baking, cooking and stock, with seventeen new pieces.
- A look can say **how often each** is there: `"era": { "rustic": 8, "classic": 2 }` in the place of a list, in `values` and in `kinds`. Rolled once per house, as a list is.
- `scripts/look.ts` makes **a place of a sentence**: style, layout, climate, shops, colors and furniture, by a decision model, as files to change and commit. [Ten of them](examples/places), and [how it works](docs/weights.md).
- **Shops, cafés and taverns that are what their signs say.** [`uses`](docs/scenery.md#shops-and-cafes) in a scenery and `use` for one house, a way or a block: the place decides what a building is for, the style makes its front, and `growInsides` the café with its kitchen, the bakery with its bakehouse, and a door of their own for those who live above. `brownstone` hears it first; [a style of your own](docs/scenery.md#styles-that-hear-the-use) can, too. New field `use` of a room. Without `uses` all stays as it was.
- [Bath and kitchen](docs/props.md#bath-and-kitchen) use replaceable pieces with the same room ids. A custom piece can give its catalog type in `as` for power, names, seated views and where things stand. Existing catalog objects keep their shapes.
- [`roomAreas`](docs/rooms.md#areas-of-a-hall) gives cafés and taverns separate places for service, small tables and shared meals. Galleries mix six print subjects and four sculpture forms.
- Two thin pieces in the same spot on a wall, such as two prints, count as overlapping, so a room no longer hangs one inside the other.
- [Fitted furniture](docs/props.md#fitted-furniture) adds cube shelves, storage walls, wardrobes, kitchen runs and twelve pieces for the home. Try `fitted` in kitchens and `bunk` in children’s rooms. [Two examples](examples/fitted) share one look.
- Rooms can furnish a classroom, office, hotel room or dormitory, gym and gallery or museum with eleven new pieces. Room programs can use `roomGrid` to spread groups across a floor, as cafés and taverns now do from 50 m².
- A scenery can name a [climate](docs/scenery.md#climates) or choose its own mix of sixteen tree species, shrubs, avenues and orchards. Trees grow branches from the seed and cherry trees blossom in spring.
- [`growPlan(wishes)`](docs/house.md#a-floor-plan-from-wishes) draws an editable home from room sizes, neighbours, light and the street side. Agents can start a house with it in one step.
- Six [landmark styles](docs/scenery.md#landmarks) for single buildings or individual plots in a town. Choose a lighthouse, windmill, castle, station, greenhouse or pagoda. Outdoor parts above the ground floor can now span its walls without a placement warning.

## [0.29.0] - 2026-12-30

- **Things stand on boards**: a part with `rest: true` is a place to put things on, a thing says in `stands` what it is on: `"desk"` for its top, `"shelf/middle"` for the part with this name. How high it is follows from there, so it stays on its board when the shelf is
  moved, turned, stretched or built anew. `place: {on: "shelf/middle"}` puts it there, dragging finds the board under the pointer, and programs read `stands` and `rests`. The pieces that come along have it on their tops, seats and boards; what one puts on a sofa or a chair from
  a file lies on its seat now, not on its back.
- **Changed**: what is put on something has `stands` in the place of `lift`; `lift` stays for what hangs. A house with both on one thing is refused. Older houses open as they are, and get `stands` where it is clear what a thing is on, once that is moved or changed. An older formhouse refuses a house that has
  `stands` or `rest`. For hosts: `topOf(house, object)` takes the house now, and with `liftOf(house, object)` one asks for the height in the place of `object.lift`; `Spot` of a drag has `stands`.
- Standard furniture now has supported backs, draped bedding, shelves spaced to fit books and extra legs on long tables. Floor and table lamps take `shadeShape` (cone, drum or bell). Outside, market stalls have striped awnings and cars have separate tyres and visible windscreens.
- **Five rooms for a town** furnish themselves with ten new pieces and the furniture of a home. Choose `cafe`, `tavern`, `shop` with its goods, `workshop` with its trade or `library`. Room programs can keep a way to a seat or behind a counter with `access`.
- **`machiya`** grows Japanese town houses, shops, inns and storehouses, with thatched farmhouses on the outskirts. [The post town](examples/post-town.scenery.yaml) pairs them with [a look and thirteen pieces](examples/japanese) for rooms furnished down to the floor cushions.
- **`layout: garden-suburb`** grows tree-lined crescents and closes around a common with shops, swings and footpaths between back gardens. Try it with `style: suburb`. Drawings can have footpaths too.
- **`layout: hill-town`** climbs from a fortified gate to a church square, with terraced house rows and walkable stairs between bends. Drawings can give heights along each way.
- **What a file is, in the same words on every level**: pieces, rooms, styles, layouts and looks say in `meta` what they are (`about`), what they can be used as (`roles`) and where they fit (`tags`). `STOCK` lists all that comes along, `stockItem` reads the same from a file of your own, and `findInStock(STOCK, { role: 'seat', tags: ['midcentury'] })` has the best first. It is for choosing files when something is written; nothing is drawn by it.
- **`layout: canals`** grows a city on canal belts or long islands with stone quays, arched bridges, barges and narrow rows of Harbour houses. Draw and keep canals with the streets. Old towns pave more corners and show empty outer lanes as paths.
- **`layout: old-town`** grows a market town with a church, winding lanes and blocks filled by walking distance. Draw your own streets or keep them with `freezeLayout`. Finding a course for a river takes a fifth of the time.
- **A storey in one step**: `addStorey({ stairs: 'hall' })` in programs of an agent, and as a function that gives the ops: outer walls as those of the storey below, windows above windows, the roof goes up with its chimney, skylights and dormers, and stairs stand where one gets up, past them and still through every door. What it makes is one room to `split`. A garage with a roof of its own is left out; `over` names the rooms for a part of the house.
- **A corner of a room**: `split('bedroom', { side: 'south-west', size: [2.2, 1.7] })` makes a room of it with two walls that meet, for a small bath beside the bed.
- **Fixed**: `findWay` took a wall made of one board with a gate cut into it for closed, so nobody came from the garden into some yards. An upright outline is known by its corners and `holes` now, also in the check whether two things are in each other's way.
- **Rooms in one step**: `addRoom({ beside: 'kitchen', side: 'east', size: [4, 3] })`, `split('living', { side: 'north', size: 3 })` and `join('kitchen', 'study')` in programs of an agent, with walls that meet, a door where nothing stands, and a roof. What doesn't fit
  changes nothing and says which size would. Their guide is `rooms`, with `moveWall`. For hosts: `addRoom`, `splitRoom` and `joinRooms` give the ops, as `moveWall` does.
- A room that furnishes itself has its things in the same program also when it is the first one of the house. `moveWall(id, -0.5, {to: "living"})` goes into the living room. A new "Bathroom" is told as new, not as a change of the `bath` that is called so.
- **`moveWall(id, metres, {to, only})`** in programs of an agent, and as a function that gives the ops for it: a wall moves with all that hangs on it. The walls that meet it get longer or shorter, the rooms on both sides follow, and so do a roof whose edge lies on it, a terrace that ends at it,
  cables in it and what stands with its back to it. `only: "living"` moves the part along that room and puts a step in between. When something is in the way nothing changes, and the answer says what it is and how far it goes: `garage-door in garage-south would have no room any more; at most 0.5 m that
  way`. What stayed is told: outer walls of other storeys, stairs.
- **A room from a point**: `add("room", {name: "Kitchen", at: [8, 2]}, floor)` takes the outline its walls make. When they don't close it is refused and says where.
- **Walls and rooms that are added meet**: a new wall that stops up to 25 cm short of the next one goes up to its middle, and a new outline along the faces of its walls goes along their middles, else one saw the ground in the doorways. The answer says so; `applyOps` has it as `joined`. What is there already
  stays as it is.
- The helper builds a new house shell first, then the rooms, the garden last, if nothing speaks against it.
- `growScenery(…, { only: 'layout' })` gives ways, plots, water and ground without a house, and `used`, the plots that would get one; `measureLayout`
  says what a street plan is like: crossings, loops, dead ends, how crooked, how much of it is lined with houses, how far one walks. `bun
  scripts/layouts.ts` prints that for many seeds and compares it with an earlier run.
- **Fixed**: in about one of twenty homes grown from a style nobody got into some rooms upstairs: their doors were behind the stairs, or missing where a wall was short. Doors are where one gets to from the last step now. `growHouse` checks it, for
  styles of your own, too, and tells `nobody gets into "bedroom"` with the reason. All other homes have the same rooms and doors as before.
- **`findWay(house, from, to)`**: the way somebody walks from one place to another, from the garden to a bed upstairs: around the furniture, through doors, over stairs. As plain data, points with storey and height, and which door comes after how many metres. If there is none it says why: `rack is in the way from Hall (hall) to Study (study): leave 60 cm to walk`.
- **Doors that cross**: `checkProp`, and the answer to an agent that builds a piece, tell when two doors or drawers of a piece go through each other when both are open, and with which `turn` they don't. The standard wardrobe did it itself when it was 1.8 m or wider: its inner doors turn 85 degrees now.
- **Fixed**: an outline with a `round` wider than half of its narrowest place turned inside out there; its edge goes in to the middle at most now.
- **Fixed**: in the view of a storey a frame of beams, or a front, that is one piece over all storeys stood around it up to the gable. What is made of parts and stands at an outer wall is cut at the height of the walls now, with closed ends.
  Trees and what stands in the garden stay whole; from outside, in films and for the light through the windows nothing changes.
- What of a piece is in the air is told with the nearest part that stands: `knob (4 mm in front of drawer 1)`.
- **One sees what an agent changed, also when no single view shows it all**: on several floors, or inside and in the garden, the view stays where something was changed, else it goes where most was, and the agent hears what is elsewhere. For what was removed it goes to the room it was
  in. A new color on the same floor moves it only if one doesn't see the place, and the time of day or the season not at all. For hosts: `ViewControl.reveal(id, top)`, optional; `HouseView` has it.
- **The building is checked, too**: `checkHouse`, and the answer after a change of an agent, tell when no way leads into the house or into a room, no stairs lead to a storey, a side of a room has neither a wall nor another room, two rooms lie on each other, or walls nearly meet or are
  nearly in line. After a change only what is new since then. Sides without a wall between two rooms are ways; attics, shafts, sheds, balconies and shells that nobody has furnished are left alone. For hosts: `WARNING_KINDS` has `plan` for it, and `way` for the next one.
- **An agent hears what one doesn't get to any more**: "rack is in the way in bedroom: one can't get to bed any more". One line for each room a program has changed, and only for what could be reached before.
- **An agent hears what went with a thing it removed**: `removed east, with window-2 and door-1`, and of a floor its rooms and things.
- **Stairs with treads below 16 cm are a warning** that says how long a run they need. Ladders are left alone, stairs around a pole have a limit of their own.
- After a program that only removed things, what that did to others is told now: a picture that hangs in the air because its wall is gone.
- **Fixed**: a program that ran while another window saved the same house wrote over it. `HouseStore.commit(house, label, merge, from)` takes the house it was made from, and throws when that is another one by now. Tools do so.
- The prompt says what an open wish is ("make it cosy"): the agent's to design, with what is there kept. A clear one gets exactly that. And it no longer promises a way back to the original house, which not every host has.
- **`cut` for all shapes with an inside, in any direction**: boxes with `round` or `top`, cylinders, cones, spheres, turned ones, outlines, bodies and hulls can be cut, by each other, askew and over each other: a bowl in a worktop, slots
  in a vase, a round niche beside a square one. With `keep: true` only what lies in the shape stays, what both have in common. What takes nothing away, or everything, is still an error that says why. An older formhouse refuses a house that has it.
- **`hull`**: a part around `points`, with flat faces between them: crystals, rocks, ramps, the hood over a stove. An older formhouse refuses a house that has one.
- **`bevel`** in the place of `round`, on a box or an outline: edges that are cut off flat.
- **Arches and round windows**: `arch` on a window, door, glass door or passage is the height of its rounded top (half the width = half a circle, less = a flat arch, more = a pointed one), `round` the radius of its corners, up to a round
  window. The wall, frame, panes, leaf and shutters follow. An older formhouse refuses a house that has one.
- **Roofs that are steep at the eaves and flatter above, and round ones**: `mansard` (on all sides), `gambrel` (with gables) and `barrel`. `pitch` is that of the upper part (0 = flat on top), `steep` and `kink` the pitch and the height
  of the lower one. Rooms right under them, skylights and solar panels follow. The part `roof` has the same as `form`. An older formhouse refuses a house that has one.
- **A look may choose among several pieces for a kind**: `kinds: { chair: ["shell.prop.ts", "spindle.prop.ts"] }` is rolled once per house, as lists in `values` are, so all chairs of a house match. And a kind may name another piece or room that comes along,
  by its name: `{ armchair: "sofa" }`; it is one step, never a chain. For hosts: a value of `look.kinds` may be a list now, and `filesOf` names the file this house has rolled.
- **`examples/midcentury/`**: a look with ten pieces of its own: sofa, armchair, chair, table, bed, floor lamp, coffee table, dresser, nightstand and wardrobe.
- **A tube can stand flat**: `foot: true` cuts every end that comes down at 30 degrees or more level, at the height where its path ends. A slanted leg ends its path at 0 and stands on the floor, without a height worked out by hand. An older formhouse refuses a house that has it.
- **[docs/parts.md](docs/parts.md)** has all shapes and fields of a part in one place, made from the types, the checks and the guides. The guide on shapes tells of bent shells (`sheet` with `thick`) and wedges.
- `filesOf`, `readFiles`, `fillProps`, `settleRooms`, `freezeHouse` and `checkRoom` refuse a house that is not whole with the field that is missing (`house: scene must be an object, got nothing`) instead of a raw `TypeError`.
- **Fixed**: when a roof faded out in a film, the flat ceiling under it still cast its shadow and the room stayed dark ([#70](https://github.com/phil65/formhouse/issues/70)). The ceiling goes with the roof now, or with its room when only that is moved.
- **Fixed**: snow depended on the pictures drawn before ([#71](https://github.com/phil65/formhouse/issues/71)). A second has the same flakes in every run and in any order. `Stage.snow(seconds, now)` goes by `now` alone; `Snowfall.at(seconds, around)` replaces `step` and `follow`.
- [docs/architecture.md](docs/architecture.md): how houses, films, people and a stage go together.

## [0.28.0] - 2026-12-29

- **Grass has blades in villages and cities, too**: around who walks through a place, on its hills, on a heath and in the grass between the dunes of a beach. They leave out ways, the square, pavements, houses, terraces, beds, fields and
  the water, and there are none in winter or in a desert. In a village grass grows over the edges of ways and of the square; a city has kerbs. It comes with `buildScenery` and `SceneryBuilder`, nothing in a file says it.
  Around 1 ms a picture (1920 x 1080, a laptop's own graphics) for a camera near the ground, nothing from above.
- `SceneryBuilder.build` also rejects when `signal` stops it in its very last step.
- **Fixed**: blades stood in the joint between two paved areas that touch, and close to walls they came through.
- `Materials.blades` gets a third argument for places, `land`: how high the ground is. `Field.heights` may be missing.

## [0.27.0] - 2026-12-29

What agents made of parts by hand up to now, as one part each. All are in `Part` of the house file, with their fields in the types.

- **Copies**: `repeat` on any part, in a row (`{count: 8, step: [0.1, 0, 0]}`, or `to`: the place of the last one), around an axis (`{count: 12, around: "y", center: [0, 0, 0.4]}`, with `step` a winding stair, with `upright` the gondolas of a Ferris wheel) or
  along a line (`{every: 1.5, path, closed, bend}`). A list makes rows of rows.
- **`wheel`** with tyre, rim, hub and `spokes`, **`ring`** (a rod or a band, `from` and `to` for an arch), **`roof`** (gable, hip, tent, shed; `thick`: open below), a **half `sphere`**, also `hollow` (domes, hoods, bowls), and **`sheet`**: cloth over two or more
  `lines`, with `sag` and `folds` (awnings, curtains, hammocks). Wheels and rings turn around the shortest side of their size, so none needs `rotate`.
- **`tube`**: `bend` rounds its corners by a radius, `profile` gives it any cross-section (cornices, frames, the whole stand of a stadium with its steps), `widths` one width for every point (necks, legs of animals).
- **`turn(names, {about, toward})`** in programs of the workshop and of `write_furniture`: what is built upright leans as a whole, so that its top points somewhere; or by degrees, with `rotate`.
- **Dice that fall the same**: `Math.random()` in such a program gives the same numbers every time it runs. A piece with something random in it changed with every slider that was moved.
- `expanded(part)` gives the plain parts a part stands for. What the unusual ones can do has a guide of its own, with examples: `guide("shapes")` in programs, `SHAPES_GUIDE`. The system prompt is about 1600 characters longer.
- **Agents draw patterns for the library**: with `patterns` that can `add` (`MyPatterns`), `createTools` has two more tools. `write_pattern({ name, svg, size, roughness })` keeps a wallpaper, tiles or a fabric in the person's own patterns, without the house and without a
  bench, and answers with a picture of three times three tiles when the host gives `pictures`. The same name replaces it; one the agent has not drawn only with `replace: true`. `read_pattern` gives the rules, or the SVG of one. Both are in `patternTools`, too.
- **Fixed**: `write_furniture` replaced a piece it had written before also when somebody had changed it meanwhile. Now that takes `replace: true`, too.
- The size of a pattern that makes no sense (`[0.4, -1]`) is an error; it was left out without a word.
- The note "not centred" of a piece says why its size is larger than what one sees: it counts from the middle on both sides.

## [0.26.0] - 2026-12-29

- **Grass has blades**: who stands or walks in a garden, and the camera of a film, sees blades around them, in the color and light of the lawn below. They stand where the surface is `grass`, not on ways, not in the house, not in winter.
  From afar there is nothing to draw. Ways and areas in the lawn have an edge that grass grows over, instead of a line. Both come with `buildStructure`; the grounds of sceneries stay as they were.
- `Materials` has two more methods that may be missing, `blades` and `creeping`: without them grass is as flat as before.

## [0.25.3] - 2026-12-29

- **`part()` of an agent takes a color as `glow`**: `glow: "#ff7ad9"` is `surface: "#ff7ad9", glow: true`. It was refused, and agents write it often. The file knows only `true`, as before.

## [0.25.2] - 2026-12-29

- **Fixed**: a round drive of many pieces looked like stairs, and foundations showed above the lawn (since 0.25.0). Its pieces were taken for lying on each other because their boxes overlap, and
  each was put farther behind than the next. What counts is now the outline, and nothing is put farther behind than six layers.
- psychoscript 0.22.

## [0.25.1] - 2026-12-29

- **Agents write own furniture as programs**: with `furniture`, `createTools` has two more tools. `write_furniture({ name, code })` builds a piece with options (`param`) and keeps it, without the house and without a bench, so several agents can each write
  their own while another one furnishes. The same name replaces it; a piece the agent has not written only with `replace: true`. `read_furniture` gives the rules, or the program of a piece. Both are in `cabinetTools`, too, for an agent without a house.
- **`render_furniture`**: pictures of own pieces on one sheet, from several sides, side by side or with other options. The host gives `pictures` for it: `const sheets = new PiecePictures()` of `formhouse/view`, `pictures: (shots) => sheets.sheet(shots)`.
- **Options of own pieces in a program**: `add("my-shelf", { options: { Width: 1.2 } })` and `set(id, { options: { Boards: 5 } })`, for pieces that programs made. `null` is as it was made, what is not named stays. `house.get(id).controls` and
  `house.text("furniture")` say which there are and what they can be.

## [0.25.0] - 2026-12-29

- **Large houses are edited quicker**: with 800 things of their own a new area on the ground took a second and takes 0.02 to 0.17, a wall, a door or a roof 0.9 and takes 0.16. The warnings are the same.
- **Large buildings**: a part, its place, the points of a `path` or an `outline`, a `thick` and the `size` of a thing may be up to 400 m, not 50 (a `thick` 5, a `size` 100). So a size in centimetres is no error any more: a thing that gets longer than
  50 m is told once, "stand is 80 m long: sizes are in metres". Light, haze and the end of the ground go by the plot and by what is longer than 30 m around it, the camera sees and gets as far as that needs, and the picture of a house has large things
  beside it in it. Pictures of a stadium beside a small plot were nothing but sky. `Stage.sight` says how far a camera has to see.
- **Areas on the ground that lie on each other don't flicker from far away**: the later one of the list is on top at any distance, also with an `elevation` of its own that differs by less than 2 cm. Each used to lie 4 mm higher than the one before
  it, wherever that was; now only where they overlap. `Materials` may have `under()` for it, as `MaterialLibrary` does: a host without it sees what it saw.
- **Patterns one sees through**: what the SVG of a pattern leaves empty is a hole, where it used to be black: nets, fences, grids. It is cut out, from both sides and in its shadow, and from far away a net gets fainter instead of vanishing. Photos
  with transparency, too. A pattern that covers its tile looks as before.
- **Pictures from any place**: `look({ at: [x, y, z], focus: "sofa" })` in a program, or `focus: [x, y, z]`, with `at` as in a film: metres above the ground, or a room or a thing for eye level there. It sees the house as it is, with ceilings and light
  as for somebody who walks there; with `view: "upper"` that floor open, with `lines: true` the cables in the walls. Beside the picture stands how high the floor is there, and why nothing is to be seen (in a wall, inside of a thing, below the
  ground). `ViewTarget` has `at` and `look` for it: whoever takes pictures with `Stage` has it, a view of one's own has to know them.
- **Fixed**: `eyes` of a chair that stands high on something were on the ground beneath it, in pictures and in films. On a terrace, too.
- **How heavy a house is to draw**: `Stage.weights` and `HouseView.weights()` give the meshes and triangles of the house and of each thing, counted in what is built already; `weightOf(group)` in `formhouse/build` counts anything. With a view
  that has `weights()` the agent hears it once when a thing is as heavy as a whole furnished house, or a house heavier than a city, with what weighs most and what to write instead.
- **Limits are in the instructions**: 4 s for a program, 400 m for sizes and places of parts, and what of a thing is slow to draw. The prompt is as long as it was.
- **Furniture that opens**: a part may have a `joint`, a hinge `{ "name": "left door", "at": [-0.5, -0.3, 0], "turn": -100 }` or a slide `{ "name": "drawer", "by": [0, -0.35, 0] }`, and `open: true` or `open: ["left door"]` at the
  thing says what stands open in the house. `switched` and `switchOps` open and shut it with a tap, `leafOf(built, id, name)` and `leavesIn(object)` move it in a scene. In a scenery everything stays shut and in one piece. See
  [docs/props.md](docs/props.md#doors-drawers-lids).
- **Wardrobe, dresser, stove and fridge open**, those of the catalog and the standard pieces `wardrobe` and `dresser`: `door 1` from the left, `drawer 1.2` (first row, second column), `door` and `freezer`. They have an inside: clothes on a rail,
  shelves, drawers, an oven with a rack. Shut they look as before, but each door is a mesh or two of its own.
- **They open in films**: `{what: "wardrobe", to: {open: 1}}`, or one door with `{what: "wardrobe/door 1", to: {open: 1}}`.
- **What stands in the way of a door**: a new kind of warning, `opens`: "door bedroom-door opens 28° only, then meets Wardrobe (wardrobe): move that 0.35 m to the west, or set its hinge to "left"". A door of a room is told below 50°, where one
  doesn't get past it any more. Rooms with `from` leave the doors room, also those of the furniture in them, so some are arranged differently. Doors, drawers and lids of furniture are told below 70° or 60 % of their way, for each thing in
  their way once: "Wardrobe (wardrobe) doesn't open far enough: left door 53°, right door 53° only, then Bed (bed) is in the way: move that 0.1 m to the south". `opensTo(house, id, name)` says how far a door opens and what it meets, `leafOf(built, id).reach(house)` the same as a share for `open`.
- **Cuts in parts**: `cut` on a box takes shapes out of it: `cut: [{ shape: 'box', size: [0.5, 0.4, 0.1], at: [0, 0, 0.83] }]` is the hole for a sink in a worktop. `box`, `cylinder` and `outline`, in the frame of the piece, several in one
  part, also over each other and over the edge. A cut that takes nothing or everything away, or that can't be made exactly, is an error that says what to write instead. Files of pieces, the workshop, `mirror` and `size` know it. For what
  is in the way the part is still a whole box. Agents have a guide `cuts`, with a panelled door and an open cupboard; `CUTS_GUIDE` is the same for hosts.
- **A city ends little by little**: beyond its last ways stand low houses, sheds with yards and car parks, further out ever fewer of them between gardens and fields; the ways go on through it. `city: { outskirts: 60 }` says how many metres
  wide that is, 110 without a word, and `0` is open land as before. A city in an existing file gets it, too; its plots and houses stay where they are, those at its edge are lower. They are data in `grown.city.outskirts`. See
  [docs/scenery.md](docs/scenery.md#the-edge-of-a-city).
- **Lit windows in the evening**, in villages and cities: `materials.darkness = darkness(sun)`, a number from 0 to 1 that may change with every picture, for nothing is built again. The same place has light in the same windows. A host that
  does nothing sees what it saw, unless it gives its `MaterialLibrary` a house in the evening. `darkness` is new in `formhouse`. See [docs/scenery.md](docs/scenery.md#windows-in-the-evening). `Materials` may have `windows()` for them, as `MaterialLibrary`
  does: with others windows are built as before, and stay dark.
- **Cheaper facades**: a window of a house in a scenery is one face with its frame and panes drawn on it, what lies wholly against a wall is left out, and level ground needs few triangles for ways and pavements. A full `downtown` was 810,000
  triangles and is 630,000, all beyond its last ways included.
- **Leafy trees and autumn**: `trees: { count: 60, kind: leafy, season: autumn }` in the place of a number. `leafy` gives round trees, the old linden and firs crowns of leaves that one can look at from close by; `autumn` colors them, simple
  ones too. No tree moves with it, and without a word all trees are what they were. `Materials` may have `leaves()` for them, as `MaterialLibrary` does: a host without it draws simple trees. See
  [docs/scenery.md](docs/scenery.md#trees).
- **Hills, mountains or mesas on the horizon of a place**: `ground: { horizon: mountains }`. Three ranges far beyond the edge, with gaps for ways, rivers and the sea. Their haze is the sky that shines through, so they suit every light. Left
  out, a place is what it was. A host's camera should see some 700 m far. See [docs/scenery.md](docs/scenery.md#the-ground). `Materials` may have `far(surface)` for them, as `MaterialLibrary` does.
- **Fixed**: some cities by the sea could not be grown (`undefined is not an object`), for the length of one of their ways.

## [0.24.0] - 2026-12-29

- **Films have names**: `film(shots, {name: "Tour of the garden"})`. `onFilms` gets it as `FilmTry.name`: the same name again is another try of that film, another name another film.

## [0.23.0] - 2026-12-29

- **More time for a place on a busy computer**: `timeout` of `growScenery` and `growHouse` is 60 s by default instead of 15 s, and what stands around the houses has a third of it, no longer always 5 s. One house may take 10 s instead of 3 s.
- **Three styles for a big city**: `downtown` (towers of glass, stepped ones with a crown, blocks of offices and flats, over shops and lobbies), `brownstone` (rows of town houses with steps, bay windows and
  cornices, tenements with fire escapes) and `warehouse` (brick lofts, depots with loading docks, factories). They go together as districts. See [docs/scenery.md](docs/scenery.md#options-of-a-style).
- **Streets of a city** have traffic lights, cars, hydrants, mailboxes, bus stops and newsstands: `outside: { signals: false, cars: 20, pavements: false }` says it otherwise, `changes` by their ids such as
  `5th-avenue-car-3`. A city in an existing file
  gets them, too; in a village nothing changes.
- **Six standard pieces for a street**: `car` (six kinds), `trafficlight`, `hydrant`, `mailbox`, `busstop`, `newsstand`.
- A house whose first storey is raised (`elevation`) is drawn as cheaply as others in a scenery. Window panes lie a little further before their frames there, so they don't flicker from far away.
- **The workshop's agent says more of a piece than its name**: `piece({ name, lift, power, outdoor, note })` in a `build` program. Watts and note stand in the thing on the bench, whether it belongs outside comes to
  `onOutdoor` of `designTool`. A program that says only this makes no pictures. `Piece` has `power`, `note` and `outdoor`; `placeInSight` puts one with `outdoor: true` outside, and `isOutdoor(piece)` and `thingOf(piece)`
  (its fields without `patterns` and `outdoor`) are for hosts. `pieceOf` leaves the note out, for it is about that one thing.
- **A thing of the catalog keeps its watts in the workshop**: they were guessed from its name there.

## [0.22.0] - 2026-12-29

- **Fixed**: the ball and spike of a bent hat in the style `crooked` stand on its tip, also where it bends back or forward.
- **A city**: `city: { avenues: [Park Avenue, 5th Avenue, 3rd Avenue], streets: 4 }` in the place of `village` is a grid of straight ways with asphalt, lanes, pavements and crossings, and blocks of
  houses that stand wall to wall. The block in the middle is the square. It goes with every ground, hills, water and all that is around the houses. See [docs/scenery.md](docs/scenery.md#a-city).
- **Districts**: `changes` may name a whole way or a block, `mill-lane: { from: harbour }`, with `from`, `options`, `look`, `seed`, `garden`, `wishes`, or `none`. Its plots are as large as its style wants them. A
  block with `none` is a park. See [docs/scenery.md](docs/scenery.md#districts).
- **A style hears `plot.central`**: 1 in the middle of the place, 0 at its edge, in villages as well.
- `grown.city` has blocks, crossings and bounds as plain data; `groundSurfaces(ground, city)` has the surfaces of its ways and pavements. The piece `bridge` may be up to 14 m wide.
- **Changed for hosts in TypeScript**: `village` of a `Scenery` is optional now, for there may be `city` instead.
- **The agent can select things for the person**: `select(ids)` in a `run` program, once the program went through. For that a view has the new optional
  `select(ids)` of `ViewControl`; without it the function says that there is nothing to select in. `selected()` stays the id of one thing: null when there are several.
- **A home to begin with: the style `suburb`**, for a house by itself and for a scenery: detached, semi-detached, terraced or a bungalow (`kind`), with `area`, `storeys`, `roofs`, `garage`, `solar`
  and the four names of a look. It plans the floors from the `wishes`: hall, stairs, living room to the garden, bedrooms and baths as many as wished. See [docs/house.md](docs/house.md#a-home-to-begin-with).
- **A style may hear the wishes**: `export const hears = ['wishes']`, and it gets them as the fourth argument. `plot.alone` says that somebody wants this one house and no village.
- **A style may refuse what can't be**: `return { refuse: 'a bungalow has one storey: leave out storeys', at: 'options.storeys' }`. That is an error at the field, not at the style; in a scenery a warning, and a plain house stands there.
- **`inGerman(house)`** in `formhouse/de`: German names for a house from a style, down to the furniture.
- Houses of a scenery that bring their inside are drawn without their inner walls as long as nobody goes in: about half the triangles.

## [0.21.0] - 2026-12-29

- **Water in a scenery**: `water: sea`, `river` or `lake`, or `water: { sea: south, river: Mill Brook, lake: true }`. A sea lies on one side and goes on to the horizon, a river winds past the
  square with a bridge for each way that crosses it, a lake lies between two ways and is frozen on snow. Ways that lead to the sea end in a jetty; there are rowing boats
  (`outside: { boats: false }` for none). A look can say it in its `values`, a style with `export const water = 'sea'`. See [docs/scenery.md](docs/scenery.md#water).
- **Changed: a `beach` has a sea, and so have the styles `coast` and `harbour`**, also in an existing file. Its side has no plots, so houses may stand elsewhere, and there is
  room for fewer. `water: none` gives the place back as it was. Places on other ground stay what they were.
- `grown.water` has it as plain data: level, outline, the line of a river with its widths, bridges and jetties. **`depthAt(grown, [x, y])`** is how deep it is; `standAt` stands on
  bridges, jetties and ice, and `heightAt` is the bed. Each water is a mesh of its own named by its id, which a host may replace with waves.
- `apart` of `buildScenery` also takes things outside, such as `rowboat-1`: a group that a host can move.
- A style hears `water` as a side in `plot.edges`.
- **`growHouse` also gives `style`**: what the style did wrong with its line, as `growScenery` has it, for an editor of styles.
- **A style `tents`**: round pavilions, yurts, marquees, ridge tents and tipis, with fires, crates and lanterns between them. `houses`, `walls`, `roof`, `wood`, `accent`, `flags`, `camp`.
- **Houses without walls** in a style, such as tents: a storey with a room is enough, and its outline is where the house is. The piece around such a
  room no longer gets the warning that it stands in there.
- A style may say what is around its houses: `export const outside = { gardens: 'open', lamps: false }`.
- **A style `festival`**: a stage, a big top, food trucks, a bar, a wheel, toilets and a gate around the square, along the ways camps with small tents, gazebos and vans. `houses`, `colors`, `walls`, `roof`, `wood`, `accent`, `strings`, `lively`.
- **Four standard pieces for a camp**: `tent`, `campchair`, `gazebo`, `campervan`.
- **Three more standard pieces**: `bridge`, `jetty`, `rowboat`; and a surface `water`.
- **Four more styles for a scenery or a house from a few lines**: `toadstool` (gnomes in toadstools, pumpkins, tree stumps and acorns), `crooked` (a fairy-tale town that
  leans, with bent roofs and turrets), `adobe` (clay in the desert: flat roofs to live on, domes, sails, wind towers) and `log` (the north: round logs, turf roofs,
  galleries, storehouses on posts, a tall hall). All take `walls`, `roof`, `wood` and `accent` of a look. See [docs/scenery.md](docs/scenery.md#options-of-a-style).
- A room with slanting walls is furnished at its longer straight walls, no longer in its middle where nothing has a wall behind it: a round room gets its bed and its sofa.

## [0.20.0] - 2026-12-29

- **`formhouse/program`** for a host with kinds of programs of its own (options and one function that gives plain data): `generatorOf` runs such a
  file as pieces, rooms and styles are run, `optionsIn`, `optionFaults`, `valuesOf` and `schemaOf` are for its options, `chance` for its dice,
  `CodeError` has the line of what failed. See [docs/programs.md](docs/programs.md#kinds-of-your-own).

## [0.19.0] - 2026-12-29

- **A house from a few lines**: `growHouse({ from: 'timber', seed: 7 }, { styleOf, read })` in `formhouse/scenery` gives a whole `House` with rooms, stairs, doors and
  furniture, of a style that comes along or a `.style.ts`. A house file may have these lines in the place of floors and walls: `from`, `seed`, `options`, `look`, `wishes`,
  `changes`, `name`, `plot`, `inside`. What is made is plain data: written in the place of the lines it is frozen. `checkStyledHouse`, `isStyledHouse` and
  `STYLED_HOUSE_SCHEMA` are for such files, and `checkHouse` says what to do with one. See [docs/house.md](docs/house.md).
- **Wishes for the rooms**: `wishes: { bedrooms: 4, baths: 2, rooms: ['study'], kitchen: 'back' }`, for a house by itself and in `changes` of a plot of a village
  (`growInsides`). What a house has no place for is told, with what there is and why.
- A house of a scenery with four rooms or more has a bath, and one with a very small room behind its front door lives in a larger one. Some insides are divided differently than before.
- Who looks into a storey no longer sees dormers, gables and beams of the storeys above hanging in the air.
- **Villages are lived in**: a scenery has a fountain or a well with benches on its square, market stalls, street lamps, signposts, an avenue, gardens with a
  hedge, a fence or a wall and a path to the door, and fields, as it suits its ground. No way and no house moves for it. **An existing file gets it
  too**: `outside: none` leaves it all away, `outside: { square: well, lamps: false, avenue: palm }` says one by one, a look can say it in its `values`.
  `changes` take the id of a thing (`bench-1: none`), and `garden` for a plot. See [docs/scenery.md](docs/scenery.md#around-the-houses).
- `grown.outside` has it as plain data. Lamps have a point for a light, `light: [east, north, up]`; there are no lights in what is built.
  `groundSurfaces` has a fifth surface, `path`, and a tree of an avenue the id of its `way`.
- **Five more standard pieces**: `fountain`, `well`, `stall`, `streetlamp`, `signpost`.

## [0.18.0] - 2026-12-28

- **Houses of a scenery have an inside**: `growInsides(scenery, grown, { ids: ['square-3'], read })` in `formhouse/scenery` gives the same place with inner walls,
  doors, stairs and furnished rooms in the houses on these plots, for all styles, in the look of the scenery. Build them with `apart`. Outside nothing
  moves, and growing a village does no more than before. See [docs/scenery.md](docs/scenery.md#inside-the-houses).
- `changes` of a plot reach what is inside: `living.sofa`, `kitchen-door`, `stairs`. `freezeScenery` keeps the insides of the houses that have one.
- **Two more rooms that furnish themselves**: `kitchen` and `bath`.
- What stands inside a house no longer counts for how much a house of a scenery may hold.
- A room in a style that names what furnishes it is no warning any more: it is furnished once somebody goes in.
- Something outside, such as a dormer built as a piece, is no longer said to be in an inner wall.

## [0.17.0] - 2026-12-28

- **The check for any camera's way**: `checkWay(house, samples, { doors, away })` tells of a camera that somebody else moves what `checkFilm` tells of a
  film's: through a wall, a window, a ceiling, a roof, the ground or a thing, too fast, turning too quickly, a jerk. It takes the seconds, places and looks
  of the camera, how far doors are open and what is lifted off or hidden, all as plain data. See "On a stage of your own" in the README.
- **New kind of `Remark`: `door`**, the camera goes through a door that is shut or less than a quarter open, or a garage door that
  hangs lower than the camera; it is one of those `inTheWay` says yes to.
  Only `checkWay` tells it: in a film doors open for the camera.
  What hangs on a door, a wreath, is in the way on one nobody moves, and told with the door when that is shut.
- **One way to open any door**: `leafOf(structure, id)?.open(share)`, from 0 (shut) to 1. Glass doors that slide and garage doors have a leaf of their own
  now, too, and `kind` says how it moves: `turns`, `slides` or `lifts`. **Changed**: `open` was the angle of a hinged door, to be set by the host.
  A pane and a garage door move from where they hang, so the door's group may be put elsewhere by a host.
- In films a glass door slides without steps and a garage door goes up, instead of fading from shut to open; no door is built again for it.
- **Changed**: a garage door that is open is the door itself, with its panels, up under the ceiling; it was a plain board, a little shorter.

## [0.16.0] - 2026-12-28

- **Kinds of ground for a scenery**: `ground: { kind: beach }`, or `heath`, `desert`, `snow`, and `meadow` as before. A kind sets the ground
  with a second surface in patches, what ways and square are made of, and what grows there: pines, palms, bare trees, firs with snow, shrubs. In
  `snow` the roofs have it, too. `ground.color` is a color of one's own. No house and no way moves with it. See [docs/scenery.md](docs/scenery.md#the-ground).
- **A style can propose its ground**: `export const ground = 'beach'`. **`coast` does**, so its villages lie on sand now; `ground: { kind: meadow }` gives the
  lawn back. A look may name one as `ground`.
- `trees` has no fixed default any more: without it there are as many as suit the ground, 60 on a meadow. `Tree.kind` has new words, and
  `grown.ground` has the `kind`. `groundSurfaces(grown.ground)` and `GROUND_KINDS` are exported.
- **`standAt(grown, [x, y])`** in `formhouse/scenery` says how high one stands in a place: on the square, on a way or on the ground.
- `heightAt` takes the whole place: beyond the edge other grounds than a meadow have low hills.
- New surface `sand`, also bare earth in a brown tint. `Materials` may have `fading(surface)`, for a surface that runs out softly.

## [0.15.0] - 2026-12-28

What a host with a stage of its own needs to show a house or a village there: see "On a stage of your own" in the README.

- **The leaf of a door is an object of its own**: `leafOf(structure, id)` in `formhouse/three` gives it with the angle at which it is wide open.
  It stands at its hinge, so `object.rotation.y = open * share` opens it, `0` is shut. For doors with a hinge, a glass door with one pane
  among them. The picture is as before, but the group of such a door now has a group in it (`userData.leaf`) beside its meshes.
- Doors in films turn on that hinge without steps, and are not built again for each of them.
- **Houses of a scenery can be built apart**: `buildScenery(grown, materials, { apart: ['square-1'] })`, also for `SceneryBuilder.build`, builds
  the houses on these plots like single ones, with their rooms and with ids on all parts, and gives them in `apart`. The rest is merged as before.
- A house of a scenery that isn't built as a plain shell keeps a room or a wall called `ground`.
- **A library without reflections of its own**: `new MaterialLibrary(house, files, { reflections: false })` leaves out the sky and the room that
  glass, metal and gloss mirror, for a scene with its own `environment`.
- `standFor(house, id, before)` says where somebody stands at a door, in front of a thing, in a room or on a path: the point, the floor, the
  height and what they look at. `frontOf` and `middleIn` are exported, too, and `roomBox` from `formhouse/three`.
- `formhouse/package.json` can be imported.
- `coast` calls all its houses "Coast House", without the id of the plot: `describeScenery` counts them in one entry, as for the other styles.

## [0.14.0] - 2026-12-28

- **Rooms furnish themselves**: `from: 'living'` on a room is enough. Its things fit its doors, windows and size, go around what stands there already, and
  leave the ways between doors and furniture free. `living`, `bedroom`, `dining`, `study` and `children` come along (`STANDARD_ROOMS`, `standardRooms()`,
  `standardRoom(name)`); `*.room.ts` is a file of one's own, with types in `formhouse/room`. `options`, `seed`, `look` and `changes` work as for a piece. `fillProps`,
  `checkHouse`, `editWithProps` and `freezeHouse` know them; `readFiles` has the new kind `room`. See [docs/rooms.md](docs/rooms.md).
- An op on a thing of such a room (`living.sofa`) is kept in the `changes` of the room. `settleRooms(house, files)` writes its things down as those of the house.
- `checkRoom(text, …)` and `roomOptions(text)` are for editors of such files.
- **New words for places**: `opposite`, `around` (the next free seat at a table), `beneath` (a rug), `within` a part of the room, `clear` space before or around it, `aside`,
  `turn`, `distance` from the wall with `against`, and a list of places, of which the first one counts where it stands well.
- Beside a piece of parts that has its back to a wall, another one has its back to that wall, too.
- `packHouse` also refuses a house with rooms that name a file: `freezeHouse` puts their things in.

## [0.13.0] - 2026-12-28

- **18 standard pieces come along**, from sofa and bed to desk, lamp and plant: `from: 'sofa'` needs no file any more. A look's `kinds` or a file of
  the host under that name takes the place of one. Their options share names and defaults (`wood`, `fabric`, `soft`, `accent`, `metal`, `era`), so a
  room fits together and follows a look. `STANDARD_PIECES`, `standardPieces()` and `standardPiece(name)` list them with their options and texts, to
  copy one as a start; a text is only loaded when a house names the piece.
- `examples/gnome` is a look with six pieces of its own: it turns any house that only names kinds into one for gnomes.
- `docs/props.md` says when something is an option and when a file of its own.
- **A look colors the villages of all four styles**: `walls`, `roof`, `wood` and `accent` may be any color in `fachwerk`, `timber`,
  `coast` and `harbour`, on plaster, bricks, tiles and wood with their grain. The words of before go on working, and without a
  look every village is as it was. New options for it: `roof` and `accent` in `fachwerk`, `timber` and `harbour`, `wood` in `timber`
  and `coast`, `tiles` in `coast`.
- **An option can take one of some texts or a color**: `anyOf: [{ enum: ['mixed', 'white'] }, { format: 'color' }]`. Hosts that make
  controls from the schema have to know this form: `walls`, `beams` and `shutters` have it now.
- **An option can hear another name of a look**: `look: 'wood'` beside `beams`. Its own name is the stronger one.
- `lookOptions(schema, look)` says what a look sets in a style, for controls to show where the scenery says nothing.

## [0.12.0] - 2026-12-28

- **Looks**: a scenery, a plot, a house, a room and a thing can have a `look`, or name a JSON file with one: `values` such as
  `wood` or `accent`, which every style and piece takes when it has an option of that name, and `kinds`, which file stands for a kind
  of thing (`from: 'armchair'`). An inner one is laid over the outer one, name by name; a list is rolled once per house. `readFiles`
  has the new kind `look`.
- **Changes by hand** (`changes`) to what a program has made: on the plots of a scenery, on things in the house of a style, and on
  the parts of a piece. `none` takes something away; `seed`, `options`, `from`, `look`, plain fields and `changes` inside make it
  different, and nothing else moves. One whose thing is gone does nothing and says so.
- **In a scenery `changes` takes the place of `plots`, and `none` that of `empty`.** The error says what to write.
- **`freezeHouse(house, files)` takes the place of `embedProps`**, and `freezeScenery(scenery, grown)` is new: what was made instead of
  what makes it. A place with frozen houses is exactly the same. A house made by hand can stand on a plot, too.
- `growScenery` takes `read`, for looks and for pieces that the houses of a style name; grown houses have all their parts in them.
- `checkProp` takes `look` and `changes`, and `propText` gives them back. A fault about a change has `change`, the names that lead there.
  `fillProps` also gives warnings: changes that do nothing, and what is wrong in the file of a look.

## [0.11.0] - 2026-12-28

- **The plan in the prompt is shorter**: things say their size only where it is not the usual one of their type, three or
  more of a type in one room or outside share a line, more than ten are only counted, with their ids and where they
  are. Doors and windows say where they are, and cables are counted. The plan says how to get the rest: `house.text(id)`,
  which has everything as before (`describeHouse`, too).
- **The plan of a large house says less of each thing**: over 12,000 characters the things are ids by type, room by room,
  with their name where the id doesn't say it, and the first line says how a program finds where they are. Over 25,000
  what is outside and the cables are mostly counted. Rooms, walls, doors and windows stay as they are, and so do smaller houses.
- **Guides on demand**: cables and pipes, drawing patterns, rebuilding from a floor plan, pictures to draw over, carrying
  things and films have a line each in the prompt, with the call for a simple wish where there is one. The agent reads
  the rest with `guide(name)` in a program; `guide()` lists them, and some errors name the guide with the rules. `film()`,
  `move()` and `underlay()` return theirs as before.
- `skills()` gives these guides as data, in the form of Agent Skills (`name`, `description`, `body`), for hosts that hand
  them to their agent.
- **Pieces in files have a new form** (`docs/props.md`): `export const options` as in styles, and
  `export default function (where, dice, set)` that gives back `{ name?, lift?, parts }`. `part()` checks a shape at once, and what is
  made but not given back is a warning with its line. `dice` makes two chairs of one file differ a little. The files of before, with
  `param()`, no longer run: the error says what to write. Recipes with steps in a house and the workshop go on as they were.
- **In a house `values` beside `from` is called `options`**, and `seed` is new: a number or a text; without one it is the id.
- **`put()`**: small things on a piece from other files, up to three on each other. `fillProps` and `checkProp` take `read` for those files,
  and `puts` names them.
- `propOptions(text)` reads the options of a piece as a JSON Schema without making it. `checkProp` takes `options`, `seed` and `high`.
- `formhouse/piece` has the types for such a file, and tells an editor what `part` and `put` are.
- A copy of such a piece keeps its text, options and seed (`recipe.file`), so its sliders go on working. `propText` gives back
  `{ text, options, seed, files }`; a piece whose programs can't be a file becomes one with its parts as they are, and `fixed` says why.
- In what `fillProps` and `checkProp` find, `value` is now `option`, and every fault has a `severity`.
- A wrong option of a scenery is told as `the style "coast" takes … for shutters, got …`.

## [0.10.0] - 2026-12-28

- **Films are kept with the house**: `house.films` holds them as they were written for `film()`, with an id and a
  name, so each is read anew against the house as it is. `keepFilm`, `dropFilm`, `renameFilm`, `findKept` change the
  list; `tryKept` reads and checks one, `newlyInTheWay` says what a change of the house put in its way; `inTheWay`
  tells remarks about walls and things from those about pace. A `FilmTry` comes with `written` when it can be kept
  (not one that follows a thing on its way or shows things as they were before its program).
- The agent keeps a film with `film(shots, {keep: "name"})`, plays one again with `film(id)` (which returns its shots
  to change) and forgets it with `film(id, null)`; `house.films` and the house's text list them. After a change it is
  told when a kept film has something in its way, in houses of up to 150 things: looking a film over takes seconds in a
  large one.
- `stage.path`, a `CameraPath`: the way of a film's camera drawn into the house, green, amber where it is fast or
  turns quickly, red where something is in the way, with a dot at every key and the camera where it is at a second.

## [0.9.1] - 2026-12-28

(0.9.0 never got to npm.)

- **A scenery that changes is there again at once, and the page never stands still.** `new SceneryBuilder(materials)` builds one
  version of a place after the other: `await builder.build(grown, { signal })` only builds houses that are new and puts the others
  where they stand now, stops between its short steps for whatever the page has to do, and comes back with the textures painted.
  The place before stays as it is until you dispose of it. What is drawn is exactly what `buildScenery` makes.
- `growScenery` takes a `memory` (`new SceneryMemory()`): a style that is a program then only runs for plots whose facts, seed or
  options are new. With or without it, growing lets the page have its turn between two houses, and `signal` stops `fachwerk`, too.

## [0.8.1] - 2026-12-28

- Fixed: looking at a cellar shows the cellar only. Before, everything that stands in the garden (trees, a pool, hedges)
  and roofs over no room hung in the air above it, though the ground and the terraces were left out. The helper is not
  told of those things there either, and a picture of a storey is framed by the storeys it shows, so that a small cellar
  under a large house fills it.

## [0.8.0] - 2026-12-28

- **A style has options**, so that one serves many villages: a style that is a program exports `options`, a small part of JSON
  Schema (numbers with both ends, choices, colors, switches, each with a default), and gets them as its third argument;
  a scenery sets them with `options: { floors: 3 }`. What is wrong there is an error at that field.
- `styleOptions` gives the options of a style as one JSON Schema, without growing anything, and `SCENERY_SCHEMA` has the
  fields that all sceneries share, with their ranges and defaults: for sliders. The types for authors are `OptionsOf`,
  `StyleOption` and `StyleOptions`.
- `fachwerk`, `timber`, `coast` and `harbour` have four options each, such as storeys, walls and roofs. Without them every
  village is as it was.

## [0.7.1] - 2026-12-28

- The helper's prompt is about 500 characters shorter (600 with `documents`), with the same content: the example piece in
  it is written as a program writes it (keys without quotes) and has 10 parts instead of 13, the plan no longer begins with
  the house's name and the units, which stand further up, and two notes of the catalog are shorter. `describeHouse` and
  `house.text()` are as before.

## [0.7.0] - 2026-12-28

- **A setting is called a scenery now**, everywhere, and the old names are gone: the entry is `formhouse/scenery`, the
  functions are `checkScenery`, `growScenery`, `describeScenery` and `buildScenery`, the type is `Scenery`, messages speak
  of "a scenery", and the design is in `docs/scenery.md`. A style that is a program takes its types from
  `formhouse/scenery`. The file itself has the same fields as before.

## [0.6.3] - 2026-12-28

- The package no longer puts `<link rel="modulepreload">` for its own chunks into the page (since 0.5.0, from Bun's code
  splitting): in an app that bundles formhouse they pointed to files that aren't there, and a bundle for Node had the folder
  it was built in written into it.

## [0.6.2] - 2026-12-28

- The prompt says in fewer words that warnings are only hints: with a host's own names in it, the sentence of 0.6.1 took it
  past the length Codex cuts at.

## [0.6.1] - 2026-12-28

- Plants in a garden may grow into each other: no more warnings about the bushes of a hedge, a bush in a flowerbed or at the
  foot of a tree. Two of a kind in the very same spot still are one.
- Stairs in two flights: one that begins on a landing (`lift`) is as high as what is left, and one that ends on a landing is
  right when the next begins there. Before, each was told to be as high as the storey.
- In the opening the stairs go up through, the ceiling is that of the room above, or the roof: a lamp that hangs down
  through it or a tall plant in it no longer reaches "above the ceiling".
- The agent is told that warnings are no list to clear.

## [0.6.0] - 2026-12-28

- **A piece can be in a file of its own**: `{ type: "custom", from: "armchair.prop.ts", values: { width: 0.9 } }` names a small program
  with the functions of the workshop, in JavaScript or TypeScript. `fillProps(house, files)` runs each once for each set of values and gives
  the house with their parts in it, for plans, views and films; `checkHouse(house, { props: of })` checks it. What is missing or broken is an error at the thing that names
  it, with the line in its file, and a box of 0.5 m in the picture. Pieces that are in the house stay as they are.
- `filesOf` lists those files with the kind `prop`: **a host that reads only pictures has to look at `kind`**.
- `checkProp` runs one such file for an editor, `embedProps` puts copies into a house, `propText` makes a file from a piece in a house.
  `editWithProps` is `applyOps` for houses with props; `checkHouse` and `applyOps` have an option `props`. A `FilledHouse` is refused
  wherever a house is changed, kept, packed or checked.
- Agents place such pieces, change their values and read their controls (`prop("armchair.prop.ts")` in `run`), when the host has
  the option `props` in `createTools` and `systemPrompt`.
- A program of the workshop may be TypeScript.

## [0.5.0] - 2026-12-28

- **A style can be a program**: `export default function house(plot, dice)` in TypeScript or JavaScript makes one `House` for each plot
  of a setting. It runs in a sandbox, hears what lies on each side of its plot and how the hill goes on there, and says how large its
  plots are. A house that fails, has errors, holds too much or is larger than its plot becomes a plain one; `styleLines` says why, with the line.
- `growSetting` is async now and gives `{ grown, problems, style }`; errors of a setting are in `problems` and no longer thrown.
  `styleOf` finds the text of a style. `checkSetting` takes the names of styles the host has.
- `STYLES` and `styleText`: `timber`, `coast` and `harbour` come along as such programs, to use, read, copy and change.
- `checkHouse` warns about a piece whose `size` presses its parts out of shape, and leaves out where things stand with
  `placement: false`.
- `buildSetting` takes about half as long for places with many parts, with the same picture.
- The package is built by Bun (`bun build --dts`): one file per entry in `dist/` plus shared chunks, types per source file as
  before. Import only what `exports` names; the single files under `dist/house/` and the like are gone.

## [0.4.0] - 2026-12-28

- A village from a small file: `formhouse/setting` grows a square, ways, hills, trees and up to 100 half-timbered houses from a
  seed and a few numbers (`checkSetting`, `growSetting`, `houseOf`, `plotAt`, `heightAt`, `describeSetting`), and `buildSetting`
  in `formhouse/three` draws it from outside in some 20 meshes. A trial: the same file may look different in a later release.

## [0.3.2] - 2026-12-28

- A piece made of parts is in the way only where one of its parts is: no more warnings about an arc lamp over a table, curtains
  that frame their window, lights along a facade or a canopy over the door. Nor about the lamp at its outlet, what stands under
  stairs, and what stands on a terrace over a flat roof. Three large houses have 211 warnings instead of 818. A free spot is still
  looked for by the whole size of things.
- More than 8 warnings are told to the agent by their kind, what matters most first: how many, about what, and one in full. Before
  it got the first 8 and the number of the rest. `problems({kind: "door"})` lists those of one kind.
- `checkHouse` says the `kind` of each warning, `applyOps` has them as data in `wrong`, and `warningLines` makes the lines for an
  agent. `WARNING_KINDS` are the kinds in their order.

## [0.3.1] - 2026-12-27

- After an edit of walls, floors, roofs or stairs the warnings also name the windows, doors, skylights and furniture nobody
  touched that it spoils: a new wall that ends in a window, a roof let down over the front door, a bed over the new stairs.
  What was wrong before is not told again.
- A floor that is raised or lowered by its `elevation` takes the roofs over it and the stairs along, as with its `height`.
- Beside a thicker wall in the same line, furniture, pictures, sockets and cables stand at the thinner wall itself, not as far
  off as the thick one reaches.
- No more wrong warnings: about the next flight of stairs above the one from below, about what stands in the garden under the
  balcony of a flat upstairs, and about a ceiling over a roof terrace.
- A flat is on its old storey again when a floor that was added below it is removed.
- A `position` beside `place.against` that is no point throws an `EditError` that says so.
- The names of people stay as they are between two rooms ("Door between Anna's room and hall"), and a dining table from the
  list no longer goes into a dressing room.
- Node 24 or newer is needed, as `engines` says now: the programs of an agent never ran in Node 22, which has no `Float16Array`.
- The programs of an agent run on a page that comes neither by https nor from localhost (`http://192.168.…`), sliders of designed
  pieces, too.
- `check("chair", place)` is about a new chair, also when a thing has the id "chair"; `check({id: "chair"}, place)` is about that one.
- The agent hears when there are more warnings than it gets, and `problems()` in its next program has all of them. It also hears
  that a pattern was taken away which things still have, and of pictures in the workshop that were left out.
- The first use of an attached photo is no "unknown material" any more. `store.filled(house)`: a house as `commit` would keep it.
- A film is shown also when its program left the house as it was, or the store brought photos into it. Its report says of a
  thing with `way` that it goes its way, not "0 pieces".
- `set` and `remove` take an empty list of ids. `draw` is no error when only its picture fails.
- Walls tell a program their middle, roofs and what is on them their middle and ends.
- `setParam` sets nothing a control can't be, and says what it can be (a number past the end was the end before). A choice with
  more than 12 options always offers its own value.
- `differences` and `newsFor` tell that the house has another name, became a flat, or a house again.
- `systemPrompt` and `describeHouse` work for a flat without walls.
- Walls close where one goes on thinner in the same line and at sharp corners: there was a slit from the floor to the roof.
  Beside the frames of windows and glass doors there is no gap any more either, nor over an inner wall that meets a higher
  outer one at a slight bend.
- Windows and doors of a cellar are seen in the base of the house, and the garden no longer goes through rooms that are half
  in the ground: not the sides of a high terrace, and not the lawn in the cellar of a flat upstairs.
- A look at an outer wall or window that is mostly under the ground shows its floor, not the lawn over it.
- `show({mode: "free"})` and `"dollhouse"` lead out of the plan again.
- `HouseView` does nothing any more once it is disposed, and a view, `onMoves` or `onFilms` that fails no longer makes a
  change of the agent look undone.
- `HouseView` lets go of a way when its thing is taken out of the house, and a camera on its way arrives in the right place
  when the view changes its size. `Cameras.refit` during a flight goes on to where that leads.
- On the plan the name of an L-shaped room stands in it, not in the room it goes around.

## [0.3.0] - 2026-12-27

- `HouseView` has all ways of looking: `show({ mode })` with `dollhouse` (at a slant into the rooms, `turn` by a quarter), `plan`
  (from above, with the names and sizes of the rooms) and `walk` (at eye level, through doors and up stairs, with keys, mouse
  or finger). `mode`, `setMode`, `onMode`, `leave`, `focus`; `placing`, `aim`, `drop` and `onDrop` set a figure down where the walk begins.
  Before, `mode: 'plan'` was one look from above; now it stays until `mode: 'free'`.
- `from` also takes the corners: `north-east`, `south-east`, `south-west`, `north-west`.
- For viewers of their own on a `Stage`: `Cameras`, `Pace` and `RoomNames` in `formhouse/view`. `standIn(house, floor, room)` says
  where to stand to see a room.
- `capture({})` and `sees()` right after `show` are about what was asked for, not about where the camera still is on its way there.
  `show` with another `mode` is there at once, without a flight, and calls `onView` once.
- The canvas of a `HouseView` can have the focus and takes keys only then. A slow machine draws coarser while the picture moves.

## [0.2.2] - 2026-12-27

- A cable whose socket is moved is laid again from end to end, if it still runs as it was laid by itself. What is measured, or
  was drawn otherwise, keeps its way, and only the piece to the socket changes, as before.
- `next_to` for what hangs (sockets, pictures): where there is no wall beside the thing, or a door, it goes to the nearest
  free spot on a wall of the room, on the side that was asked for if there is one.
- Pictures of one thing alone are always in daylight, whatever time it is in the house.
- The agent's list of changes tells a cable's way in metres and how many parts of a piece are others, instead of the
  beginnings of two long lists.
- `power(id)` in the agent's programs is only about one circuit or one room (`powerText(house, id)`).
- The agent's picture after new walls or roofs shows these from outside, not the whole house from the front, and a changed zone or
  roof is looked at, too. A room can be looked at from outside (`{focus: room, view: "outside"}`).
- Every designed piece of a program gets its own picture, not only the first (four pictures at most; the rest is named).
- Roofs have `west`, `east`, `south`, `north`, `x` and `y` in the agent's programs, and `house.text(id)` of a roof, of what is on
  it and of a zone is a short text instead of JSON.
- After work on three or more cables and sockets on a floor the picture shows them, not the whole floor.
- `checkHouse` warns when `scene.time` and `scene.sun` contradict each other: an "evening" at an hour when it is still day looks
  like one in the 3D view, but a film goes by the hour and shows it in daylight.
- `checkFilm` has a remark `light`: a house with evening or night light whose film has a sun that stands high from beginning to
  end. The film guide says what the light of a film goes by, and when it is evening.
- What is placed `on` a kitchen stands on the worktop beside the sink, not on the wall cupboards at 2.10 m; on a bed, a chair, a
  garden table or a toilet that is higher than usual it lies on the mattress or the seat instead of hovering over it. What has
  a height in a house from before keeps it.
- Own pieces with `smooth` boards or curved tubes count as large as they are: the curve reaches further than its points. One that
  has a `size` of its own now fills just that, it was up to a quarter larger. Checks may name a piece that stood in a wall unnoticed.
- The tubes of own pieces show their outside with wood, metal and patterns, not the inside of their far wall.
- A lamp, a fire or a tv that went through the workshop, or is a part of a designed piece, can be switched on and off.
- A shelf, a dresser or a tiled stove with a size in centimetres gets larger books, drawers and tiles instead of millions of them.
- The round table stands on its feet, a lampshade and a striped parasol have an inside, a fireplace that is off has no flames, and
  the skating tracks of a long pond stay on its ice.
- A pattern made to hold up the check (`url(` and 99,000 spaces, a width of 99,000 digits) is looked at in milliseconds. It took
  seconds to minutes, at every change of the house.
- `svgProblem` reads an address as a browser does: it finds `\75rl(`, `&#117;rl(`, `@\69mport`, `image-set()`, a `url(` without an
  end and `<s:script>`, too. New patterns and the SVG files a house names are refused with them; a house that has such a pattern
  opens as before, and `checkHouse` warns.
- `surfaceWarnings` and `checkHouse` also look at the building around a flat and at the `accent` of the parts of a piece, and say
  what to write instead of a color with a tint (`tomato:#ff0000`). `filesOf` names the house as the user of a photo that only its
  building shows.
- Colors in a notation that isn't drawn (`oklch(...)`, `hwb(...)`, `color(...)` …) are a warning instead of silently grey. A hue in
  `deg`, decimals in `rgb` and shares without `%` in `hsl` are drawn.
- A pattern or photo called like a CSS color ("lavender", "linen") shows on furniture as it does on walls. (`Materials` has an
  optional `isPhoto(surface)` for this.)
- `checkHouse` tells what is damaged in the recipe of a designed piece, and `adjusted` goes by the parts of its `base` that are
  some instead of throwing. Lists nested more than 500 deep in a recipe are an error: no store could hold them.
- Where one flight of stairs lies above the other, somebody who walks through the house gets past the first upper floor, up and down.
- A cable to another room, to a lamp or to another floor goes around the door or window above its socket, no longer through it.
- A cable that begins right beside a corner that juts into the room takes the short way, not the one around the whole room.
- Rooms that aren't convex have their name and area in them on the floor plan, and `move(id, [{at: "hall"}])` ends in the hall.
- The opening of spiral stairs is whole at every size and turn: with some a piece was missing.
- `sunAt` takes months in fractions: summer time comes and goes between March and April and between October and November, and the
  sun of a film in which months go by doesn't jump.
- `film()`: the blends at both ends of a shot share its seconds when they are longer together; they ended in a cut.
- What a designed piece takes isn't guessed from "iron" as a material any more, nor a wallbox from a phone's "Ladestation" or a
  kettle from a kettlebell.
- A control character in a name doesn't make the floor plan unreadable for XML readers any more.

## [0.2.1] - 2026-12-27

- `elementColor` and `recolorElement` also know a stroke in the `style` of an element (`style="stroke:#f00"`) and one of a
  group around it. They and `svgColors` read a paint as a browser does: the style wins over the attribute.
- `differences` and `newsFor` tell what changed on walls, roofs and floors themselves (the color of a facade, the lights of a
  roof, the height of a storey), not only what is in or on them. A changed zone no longer counts as a changed scene, too.
- The programs of a piece can't hold up the page with a regular expression any more: one that could take too long is refused,
  before the program runs or right before a long text, and whoever writes it reads why. `RegExp` itself isn't there: an
  expression stands between slashes, and none names what a group has found (`\1`). All programs of a piece together have
  8 seconds, and after one without an end the others don't run. (`runProgram(code, globals, { foreign: true })` for programs
  of your own.)
- `projector.lend` (pictures of a film for a video) gives the view its sharpness back on screens with a higher pixel ratio, and
  goes on when a surface has loaded or the graphics card was reset meanwhile.
- After each change of a piece the agent also reads which end of a slider makes its programs run without an end.

## [0.2.0] - 2026-12-27

- A house can name files: `materials.logo = { image: "../brand/logo.svg", size: [1.2, 0.4] }`. `filesOf(house)` lists them
  with what shows them, `readFiles(house, read)` takes what is in them from the host, `fileProblems(house, files)` says
  what is missing or can't be used, and `view.setFiles(files)` shows them, again when one has changed. What is missing is
  a framed cross. With the option `files` the agent can name them, too. Hosts that hand in no files see no difference.
- `house.underlays`: floor plans, site plans or aerial pictures that lie to scale under a floor or on the plot, to draw
  over. Two points of the picture and where they are on the plan say how it lies (`fitUnderlay`). The agent lays them, too,
  and `underlay: true` or `false` in `show` and `capture` has them in the picture or not. `formhouse` 0.1.0 refuses a house
  that has some; all houses from before open as they did.
- A piece that is copied to another house or to the workshop takes along a picture that is named by any relative path,
  not only by one in `photos/`.
- `checkHouse(house, { files })` says what is wrong as data: `{ message, severity, id, path, field }`, the path as in the JSON.
  `validateHouse`, `placementWarnings`, `surfaceWarnings` and `fileProblems` are the same sentences as before.
- `houseSchema()`: the format as a JSON Schema with what every field means, and `FORMAT`: its commented types as text.
- `guides()` in `formhouse/agent`: what the prompt says about the format, edits, places, the catalog, parts, surfaces and floor
  plans, text by text, for hosts with tools of their own.
- `packHouse` and `unpackHouse`: a house in one file (`.haus`), its pictures in it.
- `view.onPick`: what was clicked or tapped.
- `formhouse/three` also has `placeObject`, `boundsOf`, `resolve` and `poseOf`, for renderers without a page; `stairsToNowhere` is exported.
- SVGs as Inkscape, Illustrator and Figma write them: a DOCTYPE without definitions of its own is fine, and without a `viewBox`
  it follows from `width` and `height`.
- A thing called "ground" or "building" is no longer mixed up with the terrain or the block around a flat: not when it is
  looked at, not in films.
- A floor without walls and rooms no longer makes three.js complain.

## [0.1.0] - 2026-12-27

First version.

- `formhouse`: the house format with its checks, edits with undo, places in words, stairs, roofs, floor plans as SVG,
  colors and patterns, cables and circuits, ways through the house.
- Films of a house: camera moves from key to key and what changes meanwhile, with a check of both. An agent designs them
  with `film()`, `HouseView` and `Projector` show them without changing the house.
- `formhouse/agent`: the tools, the sandboxed programs and the prompts of an agent that changes a house, a piece of
  furniture or a pattern.
- `formhouse/three`: houses as three.js objects. `formhouse/view`: `HouseView`, and `Stage` for viewers that do more.
- `formhouse/de`: the texts in German. `formhouse/example`: a small house.
