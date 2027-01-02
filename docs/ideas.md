# Ideas

Not decided and not promised. An idea that gets built moves to the README or to a design of its own in this folder.

Designs after a look at another engine (things that open, ambient occlusion, cuts, trees and more): [forgeax.md](forgeax.md).

Proposals after a look at Pascal Editor (checks of the building, blocked ways, moving walls): [pascal.md](pascal.md).

How houses, films, people and a stage go together: [architecture.md](architecture.md).

Other ways to generate places, rooms and trees (simulated settlers, rewrite rules, optimization): [generators.md](generators.md).
How places, houses, rooms and furniture fit together, and what comes next there: [levels.md](levels.md).
Papers, and what could be taken from each: [reading.md](reading.md).

## What comes first

The order of 2026-12-31, the most useful first. Small faults are [issues](https://github.com/phil65/formhouse/issues) and don't stand here.

1. **[Ambient occlusion](forgeax.md#2-ambient-occlusion)**: things stop floating, in every picture. The design is there, what it costs is not measured.
2. **[Dormers](pascal.md#9-shapes-and-roofs)**: the largest gain for how a house looks from outside.

Two more stood here and are built: groups of furniture as [suites](rooms.md#furniture-suites), and [lit windows in the evening](scenery.md#windows-in-the-evening) in a whole place.

## Real-world neighborhoods, commercial archetypes and brands (2026-12-31)

With `formhouse/geo` importing real buildings, streets, transit stops, rail tracks and street trees from OSM, Overture
Maps and German Open LoD2, the next step is making imported neighborhoods recognizable down to individual shops,
interiors and terrain without writing brand-specific geometry code.

### Archetypes + data-driven brands + lazy interiors

Instead of hardcoded per-brand algorithms (e.g. a `lidlAlgo()`), compose three layers that fit `formhouse`'s existing
primitives:

1. **~15–25 parametric building-type archetypes** (`supermarket`, `bakery`, `cafe`, `pharmacy`, `kiosk`, `petrol_station`,
   `school`, `church`, `apartment_block`, `warehouse`, etc.) built as standard `rooms/*.room.ts`, `suites/*.suite.ts`
   (e.g. checkout row, gondola aisles, refrigerated wall) and facade/entrance templates.
2. **Brands as pure data (`Look` palette + fascia sign text)** rather than code: a supermarket archetype turns into
   Lidl (`#0050aa` / `#fff000` / `#e60a14` + `LIDL`), REWE (`#cc071e` / `#ffffff` + `REWE`), or ALDI via options/look
   values. Offline demos can ship a tiny archetype/regional palette table (or show the OSM `name` on a clean fascia),
   while an agent in `housewizard` can pick the archetype + brand palette directly from OSM tags and street-level
   imagery (Panoramax / Mapillary) or orthophotos (e.g. NRW DOP20).
3. **Lazy interiors (`growInsides` on demand):** At neighborhood scale render only the exterior shell, shopfront
   glazing and brand sign (plus an optional shallow behind-glass hint). Only generate full walkable shelves, checkouts
   and backrooms inside the building's real polygon when the user opens or enters it.

### Data-model bridges to keep in mind

- **Mixed-use ground-floor tenants on `GeoBuilding`:** In OSM, shops are often point nodes inside an apartment
  building's footprint (`shop=supermarket`, `brand=Lidl`, `name=Lidl` alongside `shop=bakery`). Attaching contained
  commercial POI nodes to their host `GeoBuilding` (e.g. `tenants?: { name?: string; brand?: string; kind: string; at: P2 }[]`)
  unlocks mixed-use ground floors for both deterministic fascia signs and agent wizards.
- **Drawn scenery limits to relax for real neighborhoods:**
  - Make `square` around `[0, 0]` optional in `Drawn` and allow real cul-de-sacs / disconnected side paths.
  - Support polygon-aware plots / party-wall tolerance for dense curved or wedge-shaped European corner blocks.
  - Add real terrain heightfields (optional DEM grid on `Scenery.ground` / `Grown.ground`) and arbitrary areal water
    polygons (riverbanks, ponds, harbors) alongside uniform `canals`.
  - Add explicit barriers (`barrier=fence/wall/hedge`), richer land-cover surfaces (parking lots, courtyards,
    cobblestone, sidewalks/curbs), and an optional low-detail background ring beyond the 400 m core.

### Where the import loses buildings (2026-12-31)

Measured on the 16 places of the geo eval (#218): 513 of 1287 buildings are placed. 9 fail in the conversion to a
`House`; nearly all others fail at one of three rules for a plot, one after the other: the footprint is inside the
corridor of a way, square, canal or rail (381, a way by 0.6 m in the median, and its width is a guess from the class of
the road), the plot has no road or square in reach (208), its box overlaps the box of a placed plot (162). Only 44
buildings have a real conflict in the source. So a surveyed building should not be moved, shrunk or dropped by a check:
the guessed thing gives way, or the conflict is told. The reasons should come out of `buildGeoScenery` as data.

### Decision models in the import (2026-12-31)

Which of two overlapping plots stays is no question for a model: nearly none of those conflicts is real. A model fits
where the source says too little. Only 18 % of the buildings in the eval's places have `roof:shape`, 3 % a roof color,
4 % a wall color, and the import fills in `fachwerk`, plaster and terracotta everywhere. As with `placeFrom`, the host
would hand in `decide`, asked once before the import; without it nothing changes, and `src/geo` asks no network.

- **What is usual in the place**, once: the place and a count of its tags as the state, weights for wall, roof surface
  and roof type as the answer. Not tried.
- **What a building is for** (#216): `name=Bäckerei Müller, shop=yes` to one of the archetypes, a `choice` per
  building or shop. Not tried.
- **The roof of each building from an aerial picture**: works for "flat or sloped" once one asks for what is visible,
  see [below](#flat-or-sloped-seen-from-above-2027-01-01). The first try (2026-12-31, seven kinds of
  roof, surroundings darkened) was worse than "gable" for all.
- **A verdict for the eval**: the import from above beside the aerial picture, a `score` for how well they match. The
  eval counts recall and reports no error while 60 % of the buildings are missing. Not tried; after the roofs, try it
  on a few pairs with a known answer first.

### Flat or sloped, seen from above (2027-01-01)

Built: a step takes a `GeoScene` and returns one ([geo](geo.md)): `mergeGeoScenes` for what is measured, `guessRoofs` for
what nobody says. Between them fits a third, **not built**, for places without free LoD2:

```ts
scene = await roofsSeen(scene, { decide, picture })
```

- `decide` is the one of `placeFrom`, with a picture in the state. Whose model answers (OpenRouter, a bridge, acp-web's
  local one) is the host's choice. Without `decide` there is no step.
- `picture` is the host's too: the step gives the request of the aerial picture (as `overpassRequest` does) and the
  outline in pixels, the host fetches it, draws the outline and returns it.
- It asks only for roofs no source names, and a missing, refused or unsure answer leaves the roof to the guess.

Measured on 399 buildings in Cologne with the truth from LoD2 (how well flat and sloped are told apart, 0.5 is guessing,
1 perfect): with the building outlined and the statement "A straight line runs across the roof from one end to the other
and divides it into two halves", `google/gemini-decision-2` has 0.83, `liquid/d1.3` 0.80, `typesafe/jev` 0.74. Which way
the ridge runs and mixed roofs (about 30 % of the buildings) are not tried.

## Things that are meant to be that way (2026-12-28)

A house that someone built with care still has warnings, and they are about things that are meant to be that way. The warnings are help for the agent, not a list for the person to clear. There is no list of accepted ones on a thing: such a list
says nothing about the thing, and the next change brings the warning back under another name. Instead the house says what a thing is, and the checks follow from that. Built are `solid: false`, `as` and `group` ([README](../README.md#what-is-wrong-and-where),
`src/house/meant.ts`, for the agent `guide("meant")`).

**Not built: an opening in a floor** as a field of its own instead of the trick with flat stairs, for a void, a gallery, a shaft. `stairOpenings` then is one source of openings among two.

Open:

- A staircase of one's own opens no floor above it. The opening comes from the `stairs` of the catalog, and with it what the
  builders cut and what the areas leave out: until an opening is a field of its own, flat `stairs` with `solid: false` do that.
  Nobody climbs them, but on the floor above ways still lead across the opening (`terrain.ts`, `ways.ts`, the walk of a
  viewer): there only stairs that are high enough are in the way, flat ones were not before either. And the plan draws their
  steps.
- Where a staircase of one's own begins: at its front, as the stairs of the catalog do, and at its size. Which way a winding
  one turns it can't say (`turn` is for the stairs of the catalog), so it is told only where one would step onto it over the
  opening either way. Beside the opening it is told nothing, as a thing that is no staircase: `as` adds no note. No route
  leads up it: only the check of the building takes it for a way up, by its height or its name.
- What is built a few centimetres into a wall on purpose: `solid: false` says too much of a shelf in a niche.
- `as` reaches the rules in `place.ts`. Doors that meet a chair of one's own (`swing.ts`) and the things ways lead to (`ways.ts`)
  go by `type` still, and how a type stands (hung, from the ceiling, flat) is not taken: `lift` counts another way there, and a
  piece of one's own that hung by its `as` would get notes it has not today. Only a wreath of one's own hangs on a door as a
  wreath does, and swings with it in a film and on the stage. Put on a wall outside by words, a piece of one's own hangs as
  high as its type; inside its height is its own `lift`, and a film that takes a wall away leaves it there (`hungOn`).
- A piece in a file says `as`, not yet `solid`.
- Whether a host shows them to the person, and whether a check should tell of furniture that says it takes no room.

## The helper's guides on demand, as skills (2026-12-28)

Built (`src/agent/guides.ts`, and in the README under the tools of an agent): the prompt has the plan of the house in short, and what only rare wishes need is a guide that the helper reads with `guide(name)`. That took the prompt of the example house from 26,649 to
22,399 characters, and that of one with 450 more things from 57,091 to 16,942 for the plan alone.

Open:

- **Skill folders, written by hosts.** The way to the agent is the host's. ACP v2 has no way to hand an agent skills: an
  agent lists its own, and a client can only name one of those. An agent with tools of its own (Claude Code, Codex,
  Gemini) finds skill folders in the folder it works in: a host could write `<name>/SKILL.md` there from `skills()`. That
  works only where the agent keeps its own tools, at least the ones that read. `systemPrompt` would then need an option
  that leaves the lines out. Until then `guide(name)` works for every agent alike.
- **Measuring.** A lookup costs one more tool call, and a helper that doesn't look a thing up guesses. A fixed set of
  wishes, run before and after, would show both.
- Where Codex really cuts a prompt has not been measured; if it cuts at the end, the plan is what goes, the garden first.

## A film that is not the house's: what a stage needs from here (2026-12-28)

`film()` is the film *of a house*: its targets are the house's ids, its checks are walls, ceilings and roofs, its things
are furniture, and doors open for its camera. It stays that. It is not the place for people: figures come from
another library, which knows nothing of houses, and they need what this film has not, targets that move, a time that
follows what somebody does, a timeline of their own.

A host with a stage of its own (three.js code an agent writes, with its own shots, animals and characters) keeps its
own camera when houses and sceneries come onto that stage. From here it takes the world and what the world knows, not the film:

- **The world**: a house or a scenery as a three.js group, as a view builds it.
- **Where things are, by name**: the point and the box of a door, a room or a piece (`extentOf`), the height of the
  ground, where one sits and how high, the ways through a house or a place. A camera needs them to look at something,
  a figure to walk and to sit.
- **The check for any camera's way**: `checkWay` takes a way as samples (a time, where the eye is, where it looks), with
  what is open or away meanwhile, and tells what `checkFilm` tells of a film's way, and shut doors. The host tells its
  agent after a write, as it does for a film file.
- **The way drawn**: `CameraPath` takes a rehearsal only. Open: the same opening, samples and remarks.

The price is two languages for cameras, the film's keys here and the stage's shots there; two hosts with two aims can
carry that.

**A stage shows a single house since 2026-12-28** (a host with `formhouse/three` in its page: the host fills the house, plain data crosses into the page, the page builds). So the check for a camera's way has a user. What that
first host missed is there since (`leafOf`, `standFor`, a library without reflections, houses of a scenery built
`apart`, how far a door turns before it meets something: see the README). Still open:

- **A way for somebody from one place to another**: built 2026-12-30 (`findWay`). Open: a way through a whole place, from one house to the next, along its streets; and the time it takes to find one, 0.1 s in a
  home and 0.5 s in a house of ten storeys, which is fine for planning a scene and not for each picture.
- **Tents nobody gets into**: gates and arches in one board are known since 2026-12-30 (`src/house/filled.ts` cuts an outline at its corners). The tents of `tents` and `festival` are another matter: a whole cone or cylinder stands around a room without walls, and the entrance is only painted
  on, so nothing in the data says where one goes in. Of `tents` 6 of 24 can't be reached. The style would have to leave the entrance open, or name it.
- **A door onto the stairwell**: in the example house `child-door` opens where the floor upstairs has its opening for the stairs, so nobody gets into the child's room. `findWay` tells it, `checkHouse` doesn't: the rooms are joined by
  that door. The check could ask for a square to stand on behind each door. The house needs another place for the door or the stairs.
- **The check for a way through a place**: `checkWay` knows one house. A camera in a village needs the houses where they stand
  and the ground; houses built `apart` are the ones it may go into.
- **Words for a camera that is no film's**: `remarkText` tells a wall with "a key on either side of it" and "fade it out
  before". A host with shots of its own has to say it in its words, or these texts take the host's.
- **What moves besides doors**: a host says what is away by ids and seconds (`away`). A roof that is lifted only a little, or a
  wall that is moved aside, is all or nothing there.

And for a scenery on a stage, which is next there:

- **Evening and winter in a place**: a single house has `time` and `season`, so its windows glow and its roof has snow. A
  scenery has snow as a kind of ground only, and no evening: a stage can't light the windows of a village.
- **A place that stays the same over releases**: `freezeScenery` writes whole houses into the scenery, some 15,000
  characters each, more than a host lets a file that is read while one types have. Open: the grown place as a file of
  its own that is not grown again.

## More for the insides of a scenery (2026-12-28)

`growInsides` divides and furnishes a house ([scenery.md](scenery.md#inside-the-houses)). What comes after that:

- **A hall with something in it**: a room `hall` with coats, a bench and a mirror; shelves for the storeroom, chests for the attic.
- **What the style knows of its rooms**: floors and walls by the kind of room; a hint such as `inside: { stairs: 'back' }` where the common way isn't good enough. Wishes
  for the rooms are [built](house.md#wishes-for-the-rooms), but the style doesn't hear them: it makes the house no larger.
- **Towers and wings**: spiral stairs up a tower, a wing divided as well.
- **Fewer things for a camera that only looks in at the door**: the rooms behind it, not the whole house.

## More for the ground of a scenery (2026-12-28)

`ground.kind` sets surfaces, ways and trees ([scenery.md](scenery.md#the-ground)). What comes after that, roughly in this order:

- **More at the water** than [there is](scenery.md#water): quay walls with moored boats, canals in a town, a second river, stepping stones, a ford, a mill at the river, reeds and
  water lilies, houses on stilts, falls where a river comes down a hill. All water of a place is on one level today, so nothing falls.
- **More around the houses** than [there is](scenery.md#around-the-houses): things put elsewhere by hand, or one more of them; what
  stands in a garden (a shed, beehives, washing on a line, a stack of wood); a cart or a trough on the square; another avenue for each way.
- **Ways that suit the place**: planks over sand, ruts in a heath, tracks in snow.
- **What houses hear**: a style can't know that it stands in snow or sand. As a field of `plot` it could leave out flowers or shut its
  parasols; today only what the catalog knows of winter changes.
- **A meadow with patches and hills at its horizon** like the others have: it was left as it is so that existing places look the same.
- **Falling snow**, tracks, icicles; a sky that goes with the kind is the host's.

## A place grown on several cores (2026-12-29)

The houses of a place are made one after the other (`madeBy` in `src/scenery/grow.ts`), but none knows of another: each
comes from its plot, a seed of that plot's own (`seedAt`), and its options. So they could be made in any order, in
workers, and the place would stay the same.

Processor time, one run on a laptop busy with other work, so only rough:

| 60 houses | `fachwerk`, built in | `timber`, a program |
| --- | --- | --- |
| Make the houses | 0.7 s | 5.3 s |
| Build the meshes, `buildScenery` | 3.0 s | 21.0 s |
| of these, what there is without any house | 1.3 s | 1.3 s |
| Everything else: style, layout, ground, things outside | 1.3 s | 2.1 s |

- **Making the houses in workers alone is not worth it**: for `timber` at most 1.2 times as fast.
- **With their meshes it is**: 88 % of the time for `timber` belongs to single houses, about 4 times as fast with 8
  workers at best; for `fachwerk` 47 %, less than twice as fast.
- **No single slow place**: in the profile the most any one function takes itself is 4 %.

What it takes: a pool of workers, each with the sandbox and the style read once (0.6 to 1 s of processor time, so nothing
for a small village); a house's mesh as plain arrays by the name of its material, handed over without a copy. Materials,
their painted textures and the merge into a few meshes (`joined`) stay where they are.

Before that, for a city: build only the houses one sees and the others when one comes near. It rests on the same fact,
and needs no workers.

## A look of blocks (2026-12-29)

A village as in Minecraft: houses, trees and people of cubes with large pixels on them. Waits; nothing of it is built or tried.

It stays a look: a house is still walls, doors and roofs as data. Blocks somebody takes away one by one would be a format of
their own and are not meant here. The name is `blocks`, and all textures are drawn by ourselves: none from the game.

- **Houses**: a style as a program, `styles/blocks.style.ts`, with everything on a grid of 1 m; windows and doors fill whole blocks. The roof goes up in
  steps, which `roofs` can't do: boxes of a `custom` piece instead. To find out: whether the house still counts as covered then (rain, attic, warnings).
- **Surfaces**: patterns as SVG, 16 by 16 squares for each metre (planks, stone, bricks, grass, leaves). They are drawn with 1024 pixels and smoothed from
  close by, which should still look sharp; else such a pattern needs `NearestFilter`.
- **Trees**: a trunk and a crown of cubes, as one more way trees may look ([scenery.md](scenery.md#trees)).
- **Ground**: hills in steps of 1 m instead of smooth ones, with ways, plots and water that go along with them. The largest part, and work on `ground.ts`
  and what builds from it, not a program beside it.
- **Pieces**: a look with bed, table, chest and lamp of blocks, as `examples/gnome/` is one.
- **People** come from [formfolk](https://github.com/phil65/formfolk), which has people of blocks already (`examples/figures/blocks.figure.ts`,
  [picture](https://github.com/phil65/formfolk/blob/main/docs/pictures/figures-blocks.png)). To get closer: the same proportions for all, a cube as head, arms and legs of one
  piece, pixels instead of plain colors. Whether its figures can have textures has not been looked at.

Order: a flat village first, with the style, the surfaces and the trees. Ground in steps only if that looks good.

## Helpers that several programs share (2026-12-29)

An agent that builds something large writes functions (`stand(length, rows)`, `goal(at)`) and had to send them again with every program. A store of helpers that stays for a conversation was **decided against** (owner, 2026-12-30): what belongs together is one program that stays in the
house, a [build](builds.md). Files of pieces have the common helpers (`group`, `box`, `arc`, `offset`). Open: [builds that share functions through a file](builds.md#later).

## Things that are one building (2026-12-29)

The stands, the roof and the pylons of a stadium touch and stand in each other. Things say that they belong together with a common `group` ([README](../README.md#what-is-wrong-and-where)), and what one program has made is a [build](builds.md) that moves as one.

Open: that things with a common `group` can be moved, hidden and counted as one. A program finds them with `house.objects.filter((o) => o.group === "stadium")`, but no edit, view or tool takes a
group in the place of an id, and `quantities` counts each part by itself. A door of one part that opens against another part is still told (`swing.ts`).

## One tool for the library, as programs (2026-12-29)

Own furniture and patterns have five tools: `read_furniture`, `write_furniture`, `render_furniture`, `read_pattern`, `write_pattern`. They follow the same rules (the same name
replaces, what somebody else wrote or changed only with `replace: true`) and differ in what they carry: a program, or an SVG with a size. The idea: one tool
`library({ label, code })` in their place, a program as `run` takes it. `save_furniture` stays, it works on the house.

```js
for (const [name, color] of [["Red", "#a33"], ["Blue", "#357"]])
  pattern(`Stripes ${name}`, {svg: tile(color), size: [0.2]})

furniture("Chair", () => {
  const h = param("Height", 0.45)
  part("Seat", {shape: "box", size: [0.4, 0.4, 0.03], at: [0, 0, h], surface: "my-stripes-red"})
})
look(["Chair", "Stripes Red"])
```

What it is good for: sets and variants (one drawing in five colors, chairs that share their measures), and a pattern together with the piece that wears it. `pattern()` would be
the same as in `run`, and there is less to describe. Several things in one call are no great gain by themselves: agents make several calls at once already.
One tool with a `kind` field and all fields of both is no way: half of them never apply, and some providers take no `oneOf`.

What to mind:

- **A piece stands alone.** It is kept as its source and runs again with every slider, so its function can't use variables from outside. The sandbox gives the source of
  a function (`String(fn)`, tried with psychoscript 0.22). Each piece runs by itself at once, so that a missing variable is an error there and then. What several share is handed over:
  `furniture(name, fn, { seat: 0.45 })`, and kept with the source.
- **Each thing counts by itself**: four chairs are kept and the fifth is reported. A mistake in the syntax still stops all of them.
- **Time**: 4 s for the program, and 4 s for each piece after it, with its options tried at both ends.
- **Large pieces one per call**: Opus wrote 6,000 to 8,000 characters for one, and nothing is seen before the call ends. The guide has to say so.
- The line of a host that says what is being made goes by the tool's `name` now (housewizard); here it would be the `label`.

Not decided: whether it is worth it, and whether the workshop's `build` should take the same `furniture()`.

## Names a model already knows (2027-01-02)

A name that a model knows by heart is a tiny key to something large: nobody explains the catalogue in a prompt, and the thing never passes through the model. CSS colors work like that already. **Not built**:

```js
pattern("cross", {icon: "maki:pharmacy", color: "#0a7d3c", size: [0.6, 0.6]})
pattern("seat", {photo: "polyhaven:brown_leather"}) // the catalogue knows the real size
```

Asked by heart, without tools (Claude Opus 5.6, GPT 6.3 Astra, Gemini 4 Neon; everyday things, one round):

| Catalogue | Names that exist | What for |
| --- | --- | --- |
| Iconify: Maki, Lucide, Material Design Icons | 60 of 60, all three models | signs; Maki is made for places on maps, CC0, and fits the fronts of [imported buildings](geo.md) |
| Poly Haven textures | 20, 17 and 20 of 20, nearly all fit | photo materials, CC0 |
| Google Fonts | 12 of 12, all three | lettering over shops |
| ambientCG | 20, 20 and 18 of 20, but often the wrong thing (`Leather026` is black) | no: numbers say nothing |
| RAL colors | all right, and so is their hex, within a few steps of 255 | not needed: `#383e42` is as short |

Ready-made 3D models are left out on purpose: large, and an agent can't change them. Rare things and small models are not tested.

How it would work:

- **The name is looked up once, while building.** `src` asks no network: as for maps it makes the request and reads the answer, the host fetches. A host without network can bring a set along (all of Maki is 200 KB).
- **What was fetched stays on disk**, in a cache all houses share, under catalogue, version and name. The same icon is never fetched twice, and works offline from then on.
- **The house keeps what it uses.** An SVG goes into the file as today (an icon is about 200 characters), so a house opens without cache or network and doesn't change when a set does. A photo is 0.5 to 0.7 MB: a file beside
  the house, which `image` can name already.
- **The name stays beside it** (`from: "maki:pharmacy"`), with the license where one asks for credit. An agent that reads the house then gets the name instead of the drawing.
- **A wrong name gets the nearest real ones back**, so a miss costs one short round.

What speaks against more of it: icons are drawn for buttons. On signs they are right, as wallpaper they look like an app. Logos of real brands are not put on houses by themselves.

Order: a few Maki icons with the next fronts (pharmacy, bank, hotel, kiosk), brought along, without any lookup. If they look good: the lookup with its cache, then photos. After that icons as solid shapes, like a cross that stands out
from the wall; filled sets such as Maki suit that, line icons need more work.

## What an agent gets to see (2026-12-30)

A program can return a lot in one call, and pictures are the most expensive part of it. How many, how large and how arranged was decided by feel and never tried out:
`look` gives single pictures of 1024 x 768, at most four per program; a thing alone comes from the front and the back on one sheet; own furniture comes on a sheet of up to twelve.

**The question:** four perspectives as four pictures, or as one sheet? Which is cheaper, and with which does an agent find more mistakes?

**What it costs** follows from the documentation of the providers (read 2026-12-30, tokens calculated, not measured):

| | 4 pictures of 1024 x 768 | one sheet of 2048 x 1536 | one sheet of 1024 x 768 |
| --- | --- | --- | --- |
| Claude (4.7 and later; 28 px patches) | 4,144 | 4,070 | 1,036 |
| OpenAI (GPT-5.4 and later; 32 px patches, times 1.2) | 3,688 | 3,687, at detail `high` about 3,000 | 922 |
| Gemini (3 and 4; a fixed number per picture) | 4,480 | 1,120 | 1,120 |

So with Claude and OpenAI pixels cost, not the number of pictures: a sheet saves nothing by itself, only smaller views do. With Gemini a sheet costs a quarter, and gets a
quarter of the detail. Older Claude models scale a picture down to about 1,570 tokens. What an agent's own program does to pictures on their way to the model is not known.

**What is open is how well they see.** To be tried with houses that have known mistakes (a chair in a wall, a floating vase, a door behind a wardrobe, a wrong color), the same views each time:

- four pictures, one sheet with the same pixels, one sheet with a quarter of them; mistakes found, false alarms, tokens, time;
- whether words below each view help, and whether an agent still knows which view it saw something in;
- several models, for what suits one may not suit another.

**What could come of it:**

- `look([...])` with several views on one sheet, or a small sheet first and one view large when something looks odd;
- before and after beside each other;
- a photo beside the picture from the same place, for rebuilding a real house;
- fewer pictures by themselves after a change, if they turn out not to help.

It belongs to a larger question: what else one powerful call should give back, in words, numbers and pictures, so that the next call is the right one. Not decided; a small series
first, before anything is built.

## Furniture as sets (2026-12-30)

Tried with `examples/midcentury/`: the same rooms with the same seeds, once with standard pieces, once with those in the colors of the look, once with pieces of its own. Colors
alone are the same home painted anew; pieces with an outline of their own make it another one, at eye level above all. From above colors do most of it. In a bedroom it took the
wardrobe, dresser and nightstands: a bed is mostly blanket. So the stock grows by **sets of about ten pieces, not by more options** on the pieces there are.

- **What a set costs**: a piece is 40 to 125 lines and one to three rounds of looking; ten pieces with all comparisons took two agents about 440,000 tokens.
- **Next for this one**: bench, shelf, table lamp. **Other sets** include art deco and industrial.
- **Kitchen and bath** are pieces since, which a look [can replace](rooms.md); this set has none of its own for them yet.
- **Not there yet**: a set that comes along by its name (`look: "midcentury"`); today a host has its files.
- **Since the files have [roles and tags](programs.md#what-a-file-says-about-itself)** a set could be put together: a look whose `kinds` are the best of the stock for each role and a few tags, written into the file once.
  The lists of types in `house/eyes.ts`, `place.ts` and `snap.ts` (seats, tables, tops) miss pieces from files, which are all `custom`: roles could take their place.

[The Japanese set](props.md#japanese-rooms) tries a change of height. In the same dining room a cushion goes partly under the table
just as a chair did. The tea tray counts towards the height of the table, and the back of a legless chair towards that of the seat.
It would help if pieces could say where a cup stands and how high somebody sits. A room could then put something else on the free end
of a table and a camera could look across it at the right height. A folding screen needs a place of its own in a room.

The corners of a thick `sheet` still take work. Narrower lines at its ends make the edge wavy. A `round` for `sheet` would do.

The prompt for houses has some 25 characters left below the limits in `test/tools.test.ts`: whatever comes next has to replace something.

## Make many, show the best (2026-12-30)

Making a room costs little, choosing one costs a person's time. The checks say what is wrong (a blocked door), not what is dull (a large bedroom that is empty in the middle). With a
score for a furnished room one could make fifty and show three; it would also drive [furniture by optimization](generators.md#worth-trying-the-best-first) and say whether a new set is worth it.

A cheap first test: a person picks favorites among some 30 generated rooms, and one looks whether simple measures (free middle, light, what faces what) or a model that sees pictures
pick the same. If neither does, there is no score to build on. Done, see below: neither does.

**The same for every level, from parts one can put together** (owner, 2026-12-30: "a bit of brute force, then take the best", with decision models for some of it). Pieces, rooms, houses, layouts and places all are a file with options and a seed, so one small tool would do for all:

| Part | What it is | Examples |
| --- | --- | --- |
| Make | seeds, and options to vary | 200 bedrooms, 50 old towns |
| Drop | yes or no, by a check | a blocked door, houses that found no plot |
| Measure | a number with a name, by code | free middle, light, longest walk, dead ends |
| Judge | a statement or "A or B?", asked of a decision model about a picture or a text | "This room looks lived in." |
| Choose | how many, and by what | the best three; [each best at something](reading.md#three-plans-each-best-at-something); three that differ most |

- **Cheap ones first**: checks and numbers for all, pictures and a model only for the ten or twenty that are left.
- **formhouse asks nobody**: a judge is a function the host hands in. A script beside `scripts/look.ts` would have the one that asks a model, with pictures from formshot.
- **The choice is written down**, as a seed and options in the file. So nothing is asked when a place grows, and it stays what it was.
- **"A or B?" rather than marks**: marks for pictures lay too close together ([weights](weights.md#a-first-look-at-many-seeds)). Asked both ways round, as a model may prefer the first. Whether that works better is not known.
- **What it can't do**: better than the best of what is made. If all fifty bedrooms are dull, the program for bedrooms is what to work on.

**The test, done on 2026-12-30: neither picks what a person picks.** 30 living rooms of one size, a person took six by how things are arranged. Five ways that were fixed before took five rooms each; chance hits 1.0 of them.

| | Hits of 5 |
| --- | --- |
| largest free floor in one piece | 1 |
| shortest way to the sofa | 1 |
| least crowded | 0.5 |
| a decision model, one picture at a time | 0.7 |
| the same model, "A or B?", all pairs both ways round | 1 |

- `emptySpot`, tried afterwards with four others, hits 3: a hint and no result, and perhaps it only says which rooms have no dining table. One person, one round, some rooms nearly twins.
- The model put the two rooms last in which things stand in each other's way. No check says anything about these: **a check for cramped rooms is worth more than a score for good ones**, as is asking the person what is wrong with a room.
- Look first whether the rooms differ at all. In a room with windows on three sides the sofa has one place, whatever the seed; in usual ones it has three or four. In a dining room the table stands in one place in each of the six rooms tried, with all of 16 seeds.

**So there is no tool that makes many and chooses.** One was built as a trial ([pull request 94](https://github.com/phil65/formhouse/pull/94), closed). What is left of the table above, make, drop, measure, sort, is ten lines in a program of an agent, and there the rule can be the one the wish asks for. What the program needs is in formhouse:
`mark()`/`back()` to try any change on a copy, `furnish()` with `freeFloor`/`emptySpot` ([how free a room is](quantities.md#how-free-a-room-is)), and `windows`/`through` on `house.rooms` ([a floor plan](house.md#a-floor-plan-from-wishes)). Asking a [decision model](weights.md#asked-by-a-host) stays with the host. The same for a place, only when somebody misses it.

## Rooms from questions (2026-12-30)

An idea of the owner: could a room be furnished by nothing but a decision model? The floor plan in areas, and the model says what goes where, again after each piece. [Tried in two rounds](#what-two-rounds-showed-2026-12-30) outside the package; nothing of it is built in.

[What such a model can't do](weights.md#what-it-is-not-for) stays true: it knows no metres, and nothing of what it said before. It answers in one go, without thinking. So it is never asked for a place in numbers. **Code knows what is
possible, the model says what is usual**, and what it was told before stands in the text of the next question.

### A kind of room, asked once

The one to try first. The model doesn't furnish a room, it says what a *kind* of room is, and that is data: from then on every room of this kind, of any size and seed, is furnished by code and asks nobody.

1. **What belongs there?** One request, a statement a piece, from the `about` of all that come along: "A workbench is among the things of a watchmaker's workshop." And how many: one, a few, many.
2. **How does it stand?** One request, some questions for each piece that was chosen. The options are the [words of a place](rooms.md#places) that are there already:
   - `against` a wall, `under` a window, in a corner, in the middle, `on` or `above` something;
   - what it goes with, out of the other chosen ones: the stool belongs to the workbench;
   - whether one must get to it, and from which side.
3. **Code does the rest**, as for every standard room: free ways, doors, windows, what overlaps.

- What comes of it is a small file one reads, changes and commits, like a look: `watchmaker.kind.json`. The programs in `src/rooms` stay for the rooms that need more.
- The probabilities are the dice: against a wall 0.7, under the window 0.3, and the seeds differ in a way that makes sense.
- Each question stands for itself, so two answers may not go together (the stool belongs to the bench, the bench to the stool). The order is made by code: the largest piece first, who goes with whom only towards larger ones.
- Two requests for a kind, some hundredths of a cent. A town could have a trade that nobody has written a room for.

### Other ways to ask

| | Asks | Good for | Weak at |
| --- | --- | --- | --- |
| **Spot by spot** | code finds the five to eight spots where the next piece fits and says them in words ("north wall, between window and corner, looks at the door"); a choice, then the next piece | one room that is odd: a tower, a slope, an L | the first pieces take what later ones need; ten requests a room |
| **Whole layouts** | code makes twenty that hold, says each in five short sentences; "which one?" | no piece takes another's place; one request | needs code that makes twenty different ones |
| **Small steps** | move, turn or swap one thing; "is it better now, A or B?"; the better one stays | any room, also one somebody furnished by hand; [furniture by optimization](generators.md#worth-trying-the-best-first) without a score by hand | a hundred steps are a hundred requests, one after the other |
| **A look from above** | a picture; "which is the emptiest part?", or a `box` around it; code puts something there | what is dull, which no check sees | whether they see that well is not known: marks for pictures lay close together |

**Text rather than pictures** as long as code knows the facts: what stands where is a few lines, always right, and new after each piece at no cost. Pictures are for what no code knows, whether it looks good, and so for the last few only.

### Further on

- **Who lives here.** One line about somebody, rolled once per house ("a widowed sailor who mends clocks"), stands before every question about the house. The rooms then belong together without knowing of each other: the ship on the shelf, the bench at the
  window, one chair at the table. In a town the line comes from the trade and the street.
- **What has just happened.** The last question for a room: a chair pushed back, a book left open, a half-packed trunk. Few things tell more of a room, and today everything stands as if nobody lived there.
- **Taste as numbers.** Twenty statements about a picture ("There is a clear centre", "It feels crowded") give twenty numbers. A person's picks say which of them count: a small sum with weights, no training of a model, and it can say why. It needs
  some hundred picks, and those come by themselves where people choose between rooms.
- **The same one level up**: which building belongs at this plot ("a corner at the market, the sun in the afternoon"), as a kind of town, asked once.
- **Where a kind is weak**: the pieces that were wished for and don't exist ("a lathe", 0.9) are a list of what to build next. The model can only be asked about names, so an agent writes thirty candidates for a kind first.

### What two rounds showed (2026-12-30)

A script and pictures in the owner's workspace (`experiments/room-kinds`), nothing in the package. Three requests to `typesafe/jev-1.16` make a kind of room as data, one general program writes an ordinary `.room.ts` from it, and the checks of
every room do the rest. 202 requests, one cent. The owner picked blind, ten pairs a round, seeds drawn once.

| A kind from the model against | The owner prefers the model |
| --- | --- |
| dice: the same things and rules, any possible place as likely | **8 of 10**; by chance once in 18 times |
| the standard rooms, written by hand: bedroom, dining, living, study, children's room | **2 of 9**, one pair "both bad" |

So it is nothing for usual rooms, and something for those without a program: a lighthouse keeper's room, a village library, a fisherman's hut, a tea room.

- **It knows what belongs where.** "Among the things in this room is a workbench": 43 of 45 things one would expect are in the first 20 of 124. Tools above the workbench 0.95, a mirror above the dresser 0.77, nightstands on both sides of the bed 0.99,
  chairs around the table 0.98, those of a waiting room in a row 0.89.
- **Plain names, not our descriptions**: with the `about` of the pieces it got worse. But a name must be plain: `mat` is an exercise mat, `cot` a baby's bed. About every third piece needed another word.
- **Whole answers**: "on the wall above the workbench" as one option, not a place and a partner apart. Those always go together.
- **It can't count** beside a list of things. By itself, with "none, one, two or more", it can.
- **What code knows isn't asked**: a stove is never offered the middle of the room.
- **Why the rooms by hand are better**: they place **groups**, not pieces (sofa, table, chair and lamp as one thing with its distances), choose sizes to fit, and use the second arm of an L. Taste comes from the building blocks, the model adds breadth.

Next, not tried: some twelve groups written once by hand (to sit together, to eat, to sleep, to work, to read, to cook, to wait, to sell, to store, to wash, to craft, to dress), of use to any room and to an agent. The model then only says which of them a kind of room has.

## Say what is good, and search (2026-12-30)

The owner's aim behind all this: **an agent says what makes something good, and our algorithms make variants until one fits.** The same three parts for a room, a house and a place:

| Part | Question | By | Is there |
| --- | --- | --- | --- |
| Make | what could it be? | a seed and options | yes, on every level |
| Check | does it hold? | code, free | mostly: `checkHouse`, `quantities`, `freeFloor`; short names are missing |
| Judge | does it feel right? | a small model, about a text or a picture | a function of the host; a picture for a script is missing |

```ts
// A draft, nothing of it runs
const best = await bestOf({
  make: (seed) => town({ layout: 'old-town', seed }),
  must: [has('church'), (t) => t.houses > 40],
  score: [look('The square is the clear centre'), look('The streets feel narrow and old')],
  tries: 50,
})
```

- **A condition is a function**, so `has` and `look` serve every level, an agent writes its own, and no algorithm has to know of them. [No solver for all levels](levels.md#rules) stays true: this stands outside and only chooses.
- **What it finds is written down** as a seed and options. Nothing is asked while something is drawn, and formhouse asks nobody: `look` belongs to the host.
- **A test of ours is the same with fixed tasks**: ten of them ("a tea room by the sea"), solved by an agent with the old and the new version, mistakes counted by code, ten pairs picked blind by a person. That took a minute a round.
- **Not known: whether a small model tells a good picture from a bad one.** A [first look](weights.md#a-first-look-at-many-seeds) had the levels close together. If it can't, `check` still holds and `look` only sorts roughly.
- **First step**: one case from end to end, outside the package. 30 old towns, the broken ones dropped by code, the others judged by picture, three shown; does a person take those rather than three by chance? The search is
  [a few lines in the program itself](#make-many-show-the-best-2026-12-30).

## Building in larger steps (2026-12-30)

Agreed with the owner as a plan; 1 to 4 are built, the others are not. The language of programs has the smallest step (`add("wall")`, `add("window")`) and the largest (a room that furnishes itself, `{from: "living"}`; a house from a few lines with `wishes`), and little
in between. "Add a bedroom in the east" means that an agent works out four corners, writes them twice, for the walls and for the outline of the room, and adds a door and maybe a roof. That is where gaps come from.

The most useful first; the names are drafts:

1. **A room beside a room**: built (2026-12-30, `src/house/room-ops.ts`): `addRoom({beside: "kitchen", side: "east", size: [4, 3], from: "bedroom"})`. It shares the wall that is there, adds the missing ones, a door and a flat roof, and furnishes itself. Open: windows by itself, another roof than a flat one.
2. **Split and join**: built, there as well: `split("living", {side: "north", size: 3})` makes a room of the part at that side, the same words as above instead of a place for the wall; `join("kitchen", "dining")` takes the walls between them away.
3. **Move a wall** with what hangs on it: built, see [pascal.md](pascal.md#5-move-a-wall-and-what-hangs-on-it).
4. **A storey**: built (2026-12-30, `src/house/storey.ts`): `addStorey({stairs: "hall"})`: outer walls and windows as below, the roof lifted with what is on it, one room to `split`. The place for the stairs is searched along the walls of the room, and walked with `findWay` and `shutRooms`
   before it counts; places that keep a door or drawer from opening come last. Tried on some 60 grown homes of 9 styles: valid houses, or refused with a reason (round towers with one small room, a house that ends in a parapet). Open: only on top, never in between; the front of a house in one piece from the
   ground (`log`, `harbour`) stays as high as it was, which is told; balconies are not covered.
5. **Windows in a row**: `windows("south", {count: 4})`, even, and above those of the storey below.
6. **A group of furniture**: a dining place for six, a corner to read in; less than a room, placed as one. See [the next section](#groups-of-furniture-2026-12-31).

**Rules for all of them**

- Only ordinary elements come out, with ids: walls, rooms, doors. The format has no new kinds, and everything can be changed one by one afterwards.
- All or nothing: when it doesn't fit nothing changes, and the answer says why and what would fit. When it does, the answer names what was made.
- Not everything becomes a function. Agents write loops well; it pays where geometry has to match, so for 1 to 4, less for 5.
- The prompt is nearly full (`test/tools.test.ts`): a short line for each, the rest in a guide that is read when it is needed.

1 to 3 need the same knowledge, which walls meet and which rooms lie along them: `src/house/walls.ts`.

**Does it help?** Tried 2026-12-30 with Haiku on the example house: six wishes (a bedroom in the west, an eat-in kitchen, a bath out of the bedroom, a wider hall, the west side a metre out on both storeys, a dining room at the end of the living room), each with and without the functions, two rounds.
All houses had the rooms that were asked for and no findings of the building check. What differs is the way there:

- First round: a draw, but for `moveWall` over two storeys (2 programs instead of 4, a sixth of the code). It showed what was wrong with the functions: a window left standing where the new wall ends, `moveWall` with a minus that went away from the room in `to`, a hinged door 2.6 m wide.
- Second round, with that repaired, five wishes: 27 programs instead of 52, 3 of them failed instead of 19, 30 % of the code, 9 % fewer tokens (most of them are the prompt), 57 % of the time. `join` alone is a draw, for a wall that goes as a whole; it stays for walls that go on, and because an agent
  built a corner with it. The wish with `moveWall` over both storeys did not run in this round. Without it the fireplace and the bed of the child stayed behind, a metre from the wall.

One run each, one simple house with right angles, no pictures, no rooms that furnish themselves: a direction, no measurement.

**A corner**: built 2026-12-30. For a small bath three of four agents wanted a corner of the bedroom, not a strip across it, so that bed and window stay; one put it together from `split`, `split` and `join`. `split("bedroom", {side: "south-west", size: [2.2, 1.7]})` is that in one step.

## Groups of furniture (2026-12-31)

**Built** as [furniture suites](rooms.md#furniture-suites): a group is a small program file, placed by what places the furniture of rooms (`src/props/furnish.ts`), and the rooms that come along use the same files. What a first try had shown ([pull request 136](https://github.com/phil65/formhouse/pull/136), closed):
ordinary things with ids are the right result, but a second way of placing them puts things into each other, and with a fixed list in the package nobody can bring a group of one's own.

## Shell first, or free? (2026-12-30)

The prompt has one light line since then: a new house begins with its shell, then come the rooms, the garden last, unless something speaks against it. The person sees a house soon and watches it fill. It asks for no
additional programs or pictures: the agent isn't to get slower only for what one sees meanwhile (owner).

Whether it helps is not known. An eval, not now: the same few wishes for a new house (a small one, one from a floor plan, a large one with a garden), with the line and without it, some runs each. Compared are the time
until something that looks like a house stands there, the time and tokens for all of it, programs and corrections, findings of the check of the building, and which result a person or a model that sees pictures likes better.
If the line costs time or quality, it goes again.

## What stands before a wall (2026-12-30)

Frames of beams, brick fronts, shutters and signs are loose pieces made of parts; the house doesn't know to which wall they belong. In the view of a storey they are cut with the walls since then (`src/view/cutaway.ts` finds them by where they stand).
Recommended, not decided by the owner:

- **No field for timber on a wall** (the open question in [scenery.md](scenery.md#open-question)): it would only help half-timbered houses, and what belongs together can be told from the numbers, as with walls and rooms.
- **Moving a wall takes along** (built) what lies on that wall alone; what reaches over several storeys stays and is told.
- **One piece per wall and storey** is what a style should make, as `timber` does. The starter style of contexter (`src/lib/scenery-files/default-style.ts`) makes one per side up to the gable, and agents copy it. `harbour`, `brownstone`, `warehouse`, `downtown` and
  `crooked` do so, too; they need no change until somebody moves walls there.

## Things as they are in life: material, mass, product (2026-12-30)

Asked by the owner: prices, then mass, then an identifier of the product a thing is. Built: how much there is of
everything, [products](quantities.md#products), and [what things weigh](quantities.md#what-things-weigh), with a `material` for parts whose surface doesn't say it.

**Mass** is worked out, never written, but where somebody knows it better. Left for later:

- A mass that depends on the options of a file whose parts can't tell: `mass` in `meta` is one number, for a short and a long treadmill.
- What a floor or a shelf may carry, not only what it does.
- The house itself: walls, slabs and roofs.
- How things fall, slide or tip in a film. Physics stays as [architecture](architecture.md) says: simulated once from a seed, kept as
  motion, looked up by the second. A game would need more than mass and its middle: a rough shape for touching (`hull.ts` has one), friction, and a loop, which is the host's.

**Product** is built: [`product`](quantities.md#products) at a thing or in the `meta` of a piece. Left for later:

- A product that depends on the options of its file: a color or size has its own number.
- A check of the sizes against those of the product.
- IFC takes it as it is (`Pset_ManufacturerTypeInformation`: `GlobalTradeItemNumber`, `ArticleNumber`, `Manufacturer`). The EU's
  product passports name the `gtin`, too; one for furniture is planned, not before 2028.

**Price is not in the house.** It is another one tomorrow and in the next shop. It is a table of the host, by `gtin`, `mpn`, kind
of piece or material, multiplied by what [`quantities`](quantities.md) counts, which is built.

## A catalogue rebuilt from open models (2026-12-30)

A finished 3D model (`.glb`) has the exact shape of a piece, but no parts, colors or sizes to change. Both ways to use one are built: [the model in the house as it is](models.md), and [a program made of it](from-models.md) (`*.prop.ts`), with sliders for width and color, and files of
some kilobytes instead of megabytes. `scripts/from-glb.ts` does most of the second without an agent. What is not there is the catalogue:

- **From where**: [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) has more than 7,900 products with 3D models under CC BY 4.0,
  with type, color, material and dimensions. Each piece from there needs its credit: in the `meta` of its file, and in a list that comes with the package.
  To look at before anything is published: whether brand names of the data should be left out.
- **Not from shops**: their models and names aren't ours to pass on. A person's own model of what they own goes the same way, for their house alone.
- **Steps**: some 20 pieces of the kinds the catalog is weak in, then a few hundred, if those are good and somebody has looked at the pictures. In between a check for pieces that are nearly the same: one program with
  sliders is better than ten chairs.
- **Open**: where they live (a package of its own rather than this one, for its size), and how a person finds a piece among hundreds (pictures, search by kind and size).

## Boat houses over the water (2026-12-30)

The style `boathouse` has the red wooden houses of a Norwegian fishing village, on land: every plot keeps away from the water. In Lofoten they stand half
over it, on posts, with a boat below. That takes plots along a shore whose back or front may be in the water, and is work on the layout, not on the style.
