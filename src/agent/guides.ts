/** What an agent needs to know to change a house, text by text: for the prompts here, and for hosts with tools of their own. */
import { STANDARD_PIECES, STANDARD_ROOMS, STANDARD_SUITES } from '../props/standard.js'
import { CATALOG, type CatalogEntry } from '../house/catalog.js'
import { FORMAT } from '../house/format.js'
import type { Part } from '../house/schema.js'
import { ENGLISH_EXAMPLES, type Examples } from './examples.js'
import { filmGuide } from './films.js'
import { JOINTS_GUIDE } from './joints.js'
import { movesGuide } from './moves.js'
import { CUTS_GUIDE, PARTS_GUIDE, SHAPES_GUIDE } from './parts.js'
import type { PromptOptions } from './prompt.js'
import { n } from './text.js'
import { UNDERLAY_GUIDE } from './underlays.js'
import { programGuide } from './run-guide.js'

/** Texts without headings, in Markdown. All but `format` and `edits` write changes as the programs of `run` do. */
export interface Guides {
  /** The house file field by field. */
  format: string
  /** The changes `applyOps` takes, and how the notation of the other guides translates into them. */
  edits: string
  /** Programs that change a house (`run` of `createTools`): what they can read and do, and the guides there are. For a host without a screen. */
  programs: string
  /** Places in words. */
  placing: string
  /** The types of things there are, with their sizes. */
  catalog: string
  /** How a piece is designed of parts. */
  parts: string
  surfaces: string
  /** A house from a floor plan, step by step. */
  floorPlan: string
}

export const guides = ({
  materials,
  props,
  examples = ENGLISH_EXAMPLES,
}: Pick<PromptOptions, 'materials' | 'props' | 'examples'> = {}): Guides => ({
  format: FORMAT,
  edits: EDITS,
  programs: `${programGuide(examples)}
For more than a line shows, read its guide first: \`return guide("lines")\` in a program.\n${guideLines(examples, true)}`,
  placing: PLACING,
  catalog: catalogText(),
  parts: `${pieceGuide(examples, 'living')}${props ? `\n${PROPS}` : ''}`,
  surfaces: surfaceGuide(listed(materials)),
  floorPlan: floorPlanGuide(examples),
})

// ---------------------------------------------------------------- guides that are read when a wish needs them

/** One such guide, as an Agent Skill has it (https://agentskills.io): a host can write it as `<name>/SKILL.md`. */
export interface Skill {
  /** Lowercase with hyphens; `guide(name)` in a program returns the text. */
  name: string
  /** What it is for and when to read it. */
  description: string
  /** The text, in Markdown, without a heading. */
  body: string
}

/**
 * `simple`: what the prompt says beside the description, enough for the simplest wish of the kind. `byNote`: the prompt
 * has no room for it, the notes after a change name it when one of them may be about such a thing.
 */
type Topic = Skill & { simple?: string; byNote?: true }

const topics = (examples: Examples): Topic[] => [
  {
    name: 'lines',
    description: 'For cables and pipes: other kinds, corners, through a floor, drilling.',
    simple:
      'A cable to a socket that is there: add("power", {stops: ["fusebox", "socket-2"], state: "planned"}), its way is laid by itself; say that an electrician has to lay it. Never say a wall is free of cables.',
    body: LINES,
  },
  {
    name: 'patterns',
    description: 'For wallpaper, tiles, fabric or a sign as SVG: seams.',
    simple:
      'Stripes: pattern("stripes", {svg: one tile with a viewBox, size: [width, height] in metres}), then "stripes" is a surface.',
    body: PATTERNS,
  },
  {
    name: 'shapes',
    description: 'For unusual custom parts: arcs, mouldings, crystals, animals, cloth, shells, spirals, wheels, gears.',
    body: SHAPES_GUIDE,
  },
  {
    name: 'cuts',
    description: 'For cut-outs (sinks, niches, bowls), panelled doors, open cupboards.',
    body: CUTS_GUIDE,
  },
  {
    name: 'rooms',
    description: 'For houses and rooms.',
    simple:
      'growPlan(wishes), growRooms(wishes), addRoom({beside: id, side: "east", size: [4, 3], from}), split(id, {side, size}), join(a, b), addStorey(), moveWall(id, 1).',
    body:
      ROOMS +
      `\n\nStandard pieces to use with from where the host takes files\n${Object.keys(STANDARD_PIECES).join(', ')}.`,
  },
  {
    name: 'floor-plan',
    description: 'For rebuilding from a floor plan. Always read it before.',
    body: floorPlanGuide(examples),
  },
  {
    name: 'joints',
    description: 'For parts that open: doors, drawers, lids.',
    body: JOINTS_GUIDE,
  },
  {
    name: 'builds',
    description: 'For several things of one program, with something to set: a stadium, stalls, a fence.',
    simple: 'Read it before: build() keeps the program, add() only what came of it.',
    body: BUILDS,
  },
  {
    name: 'quantities',
    description: 'For m² to paint or lay, counts, kg: quantities().',
    body: QUANTITIES,
  },
  {
    name: 'meant',
    description:
      'For notes about what is meant to be so: a plant of your own in a hedge, a beam, a void, the parts of one building.',
    body: MEANT,
    byNote: true,
  },
  {
    name: 'underlay',
    description: 'For a plan or aerial picture to draw over.',
    body: UNDERLAY_GUIDE,
  },
  {
    name: 'moves',
    description: 'For whether a thing fits through doors or up stairs: move().',
    body: movesGuide(examples),
  },
  {
    name: 'films',
    description: 'For films, tours, camera moves: film().',
    body: filmGuide(examples),
  },
]

/** The guides that are not in the prompt, as data. In programs of `run` `guide(name)` returns them. */
export const skills = ({ examples = ENGLISH_EXAMPLES }: Pick<PromptOptions, 'examples'> = {}): Skill[] =>
  topics(examples).map(({ name, description, body }) => ({ name, description, body }))

/** What `guide(name)` returns; without a name what there is. */
export function guideText(name: unknown, examples?: Examples): string {
  const all = skills({ examples })
  if (name === undefined || name === null) return all.map((one) => `- ${one.name}: ${one.description}`).join('\n')
  const found = all.find((one) => one.name === name)
  if (!found) throw new Error(`There is no guide "${String(name)}"; there are ${all.map((one) => one.name).join(', ')}`)
  return found.body
}

/** The guides as the prompt names them, a line each. `all`: with those that only a note names, where there is no limit. */
export const guideLines = (examples: Examples, all = false): string =>
  topics(examples)
    .filter(({ byNote }) => all || !byNote)
    .map(({ name, description, simple }) => `- ${name}: ${description}${simple ? ` ${simple}` : ''}`)
    .join('\n')

/** What the notes after a change say once, when one of them may be about something that is meant to be so. */
export const MEANT_HINT =
  'If a note is about what is meant to be so (a plant of your own in a hedge, a beam, parts of one building), guide("meant") has what the thing says then. Real mistakes are fixed, not said away.'

const MEANT = `The house says of a thing what it is, and the notes follow from that. Say only what is true of the thing. A real mistake is fixed by moving or changing it, never with one of these: a sofa in a table, a shelf in a wall, a wardrobe before a door stay mistakes.
- set(id, {as: "bush"}) on a custom piece: the catalog type it is. It has the name, the power and the rules of that type: a plant of your own stands in a hedge, in a bed or under a tree as a bush does, a table of your own has chairs under it, a car of your own stands in the garage door, a wreath of your own hangs on a door. A staircase of your own (as: "stairs") stands over the stairs from below as the next flight does: its front is where one steps onto it, and there has to be a floor before it. It opens no floor itself.
- set(id, {solid: false}): it takes no room. For a beam under the roof, the cable of a hanging lamp, a garland, and for flat stairs that only open the ceiling over a room: {type: "stairs", size: [w, d, 0.05], solid: false}. Nothing is held against it any more, and of it only that it is in a room of its floor, or outside on the plot. Nobody climbs it: the way up needs stairs that take room. In a film the camera goes through it, but it still hides what is behind it. Never for furniture, nor for anything one walks around.
- set(id, {group: "stadium"}) on each part of one building: its stands, roof and pylons may touch and stand in each other. Any name, the same on all of them. Walls, doors and every other thing are held against each part as before. Not for things that only stand close together.
- null takes each of them away again; house.text(id) shows them. Another type or another file (from) is another thing: as and solid go with the old one unless the same set() says them, group stays.`

const BUILDS = `build(id, {code, options, at, rotation, floor, seed}): one program makes several things together and stays with the house, so that you, another agent or the person can change one number later. What add() makes from a loop is only its result. For one chair add() is enough; take a build for what has rows, copies, or measures that hang together.
build("market", {at: [12, -8], code: \`
export const options = {
  stalls: { type: "integer", minimum: 1, maximum: 12, default: 5 },
  awning: { type: "string", format: "color", default: "#b5483a" },
} as const
const APART = 3.2
export default function market({ stalls, awning }, dice) {
  const stall = (i) => thing("stall-" + (i + 1), { at: [(i - (stalls - 1) / 2) * APART, 0], rotation: 0, name: "Stall", parts: [
    { name: "table", shape: "box", size: [2.4, 0.9, 0.85], surface: "wood" },
    { name: "posts", shape: "box", size: [0.06, 0.06, 2.4], at: [1.25, 0.65, 0], mirror: "xy", surface: "wood" },
    { name: "roof", shape: "box", size: [2.8, 1.7, 0.05], at: [0, 0, 2.4], surface: awning },
  ] })
  return { things: [Array.from({ length: stalls }, (_, i) => stall(i)), thing("bench", { type: "bench", at: [0, 5] })] }
}\`})
- The program knows nothing of the house: no house, add, check or pattern, no Math.random. thing(name, fields) takes the fields of add() but no place in words: at: [x, y] in metres from the point where the build stands, rotation in degrees. Let that be the point that stays when it grows: the middle, or the corner by the house. Its result goes into things; lists in lists and false are fine. arc({…}), arcPoints({…}), offset(points, by) and cutAll(parts, cuts) are there. Patterns are drawn before, with pattern(), and used by name.
- Names stay the same when an option changes: "stall-3", "row-12", for things and for parts. Changes by hand are kept by them.
- options, at most 12: numbers with minimum, maximum and default (multipleOf: steps), {type: "string", enum: […]}, {type: "string", format: "color"}, {type: "boolean"}. What people would want to set: how many, how long, colors. Other measures are constants on top.
- dice.between(name, from, to), .whole, .pick(name, list), .chance(name, share): the same every time; another seed is another throw.
- In the house its things are "market.stall-1" and so on, with the group "market": they may touch. Everything works on them as on others, and what you or the person change there stays when the program runs again. A thing that was moved keeps its distance from where the program puts it, so it goes along when that moves: you are told from where to where.
- set("market", {options: {stalls: 8}}) or {at}, {rotation}: makes it again. remove, look and select take "market" for all of it.
- build("market") reads it: code, options with their ranges, things, byHand = what was changed since the program made it. Change the program by its text: build("market", {code: build("market").code.replace("APART = 3.2", "APART = 4")}). For more than a few lines give the whole text anew; options go into the same call. build() lists the ids.
- fresh: true beside the other fields makes it without what was changed by hand.
- A second one of the same program: build("market-2", {like: "market", at: [40, 0], options: {stalls: 3}}). A change of the program goes for both.
- A change of something the program makes belongs into the program; set() on one of its things is for the exception.`

const ROOMS = `Each does all of it in one step: walls that meet, outlines, a door, a roof. When it doesn't fit nothing changes, and the error says what would. What comes out are ordinary walls, rooms and doors: change them one by one afterwards. Sizes in metres, from the middle of one wall to that of the next.
- Only for a whole new home. growPlan({people: 4, area: 130, storeys: 2, kitchen: "back", rooms: ["study"], seed: 7}) replaces the whole house including the plot and things, keeping its name. Returns room ids; some 0.2 s each, and its warnings are in problems(). Look at each floor and tell the person what couldn't fit. To change the present house use the other calls below.
  Everything is optional. area in m² for all storeys together, or size: [width along street, depth]. storeys 1 to 3. shape: "compact", "long", "L" or "courtyard". type: "hall", "corridor", "open" or, for one storey, "flat" or "shotgun" (long row).
  street, garden and sun each take a compass side like "south". The living room likes garden and sun. kitchen: "front", "left", "right" or "back" seen from the street. bedrooms counts children and guests too, baths counts bathrooms. rooms adds any of study, dining, sitting, children, guestroom, storeroom. Living room and kitchen are always there.
  By room id, sizes: {living: [20, 26], study: 12} in m² (one number aims within 10%), near: [["study", "living"]] for a common wall, away: [["bedroom", "kitchen"]] to keep apart. Repeated ids have numbers from 2, as in "bath-2". Another seed tries other divisions.
- The steps inside growPlan by themselves, for your own rules or edited walls (metres and compass sides, under 1 ms each except drawPlan):
  - planRooms(wishes) returns [{id, kind, floor, usual, least, most, wide, day, sleeps, wet, light}]: the rooms the wishes come to and their sizes in m².
  - planLayout(wishes) returns one empty layout for that seed, without choosing: {outline, size, cut?, type, street, garden, sun, entry, stairs?, seed, floors: [{id, hall: [[west, south, east, north]], spaces: [{id, rect, area, size, sides, hall, doors}]}]}. sides = compass sides with an outer wall >= 1.12 m (room for a window); hall = touches the hall with >= 1.06 m (room for a door); doors = neighbouring spaces with >= 1.06 m.
  - checkLayout(layout) checks an edited layout (moved walls, split/merged spaces) and returns a fresh copy with updated outline, area, size, sides, hall and doors, or throws on overlaps, gaps or a broken hall.
  - scorePlan(layout, rooms, options?) rates an assignment ({spaceId: roomId}, e.g. {"g-1": "living"}) by our own taste as named numbers (lower is better; stack and light can be negative): {sizes, shape, light, ways, neighbours, stack, hallShare, doors, unreachable, dark, narrow}. Pass wishes and optional doors: [["hall", "living"], ["bedroom", "bath"]] (omitted = default rule, hall + through day rooms).
  - drawPlan(layout, rooms, options?) replaces the house (keeping its name) with walls, doors, windows, stairs and roof for that layout and assignment, and returns {rooms: [ids], problems: [texts]}. Some 5 to 20 ms each. Accepts the same optional wishes and doors as scorePlan. Unreachable rooms, missing windows, tight sizes or missed wishes come back in problems; only broken geometry or invalid ids throw.
- shell({size: [west to east, south to north], height: 2.5, roof: "gable"}) replaces everything, too, by one empty room with a door in the south, for a hut or a garage: walls g-south, g-east, g-north, g-west, room-1, front-door, roof. Each side 2 to 30 m. roof: also "hip", "shed", "flat" …, or fields {type: "shed", pitch: 12, surface}.
- growRooms({seed: 3, bedrooms: 2, baths: 1, rooms: ["study"], kitchen: "back"}) divides the house that is there into the rooms of a household, all fields optional as in growPlan. growPlan draws a new house around the wishes; this one keeps the house and finds the rooms that go into it. Returns the room ids.
  It has to be empty: outer walls with a front door, and one room on each storey that nothing furnishes. Windows first, for rooms to live in go where they are. Everything outside stays, so do things, colors and floors (a room program such as bath may still set its own surfaces when furnished). Things of the person that stand where a wall or a door is now have to be moved. With several storeys it puts in stairs, in the place of those between them. The rooms furnish themselves. What has no place is told.
  "Show me another way": use mark()/back(m) in a program, or undo and growRooms with another seed. It doesn't remember the empty house, so undo takes back what changed since then too. A small house has only a few good divisions, and several seeds give the same one: compare where the rooms lie with the last time before you call it another, and else take the next seed or change a wish.
- addRoom({beside: roomId, side: "north"|"east"|"south"|"west", size: [west to east, south to north], name, from, at, door, roof}) returns the id of the new room. It shares the wall of the house that is there. size: 3 = only how far it goes out, as long as that side. at: how many metres from the southern or western end of that side it begins. Windows that looked out there move aside or go, which is told. It has a flat roof where nothing is over it (roof: false: none) and no window yet: add("window", {}, wallId), its walls are called after it, "bedroom-2-west".
- split(roomId, {side, size, name, from, door}): the part at that side, so many metres deep, becomes a room of its own; returns its id. The other part keeps the id, name and what furnishes it. A wall that would end in a window goes up to 40 cm beside it, which is told. Things of the person that stand where the wall is now have to be moved.
  A corner of it instead, so that bed and window stay where they are: side: "south-west", size: [west to east, south to north]. Two walls then, the door in one of them.
- join(roomId, otherId, {name}): the walls between them go, with their doors. The first one stays, with its floor and walls; what furnished the other by itself is gone.
- addStorey({stairs, over, name, height, room, windows}) puts one on top, returns the id of its one large room: divide that with split. It has outer walls as the storey below, windows above those there (windows: false: none), and the roof goes up with all that is on it. stairs: the id of the room below they begin in (without it where there is a place), {room, type: "spiralstairs"}, or false. They stand where one gets up and past them. over: [room ids] when it covers a part only; a garage with a roof of its own is left out anyway. room: a name, or fields as from. A roof that began low over the old rooms does so over the new ones; what it tells of eaves makes the walls upright.
- door: true (without it), false, "passage", "glassdoor", or fields: {width: 1.2, at: metres from the first point of the wall}. It is put where nothing stands, if there is such a place; wider than 1.4 m it is a passage: door: {width: 2.6}.
- from: ${Object.keys(STANDARD_ROOMS)
  .map((name) => `"${name}"`)
  .join(
    ', ',
  )} furnishes the room. All other fields of a room go as well: floor, walls (without them as in another such room, else as beside it), id.
- mark() and back(m): mark() saves the house and all state of the program and returns a mark; back(m) puts everything back to it (house, changes, hints, patterns, films, views). Program variables stay as they are. A mark stays valid across many back(m) calls and try/finally. If a program goes back to its first mark and keeps nothing, nothing is committed.
- furnish(ids?): furnishes the named room or rooms (all rooms with from, plus any pieces from files whose surroundings changed, without an argument) right now and returns the ids of the things made, so house.objects, house.text(id), problems(id), freeFloor(id) and emptySpot(id) see the furniture. Some 0.3 s per room: name only the room(s) you read. Only where pieces and rooms come from files. Without furnish(), rooms are furnished only after the program ends.
- Furniture suites (where pieces come from files): addSuite(name, {room, against|center|within|opposite, options, seed, prefix}) places a whole group as ordinary objects and returns {ids, dropped} (or throws without changing anything when it doesn't fit); pass place: [...] for fallback spots tried in order. suiteInfo(name, options?) returns {minSize, idealSize, drop, items, options}. Suites: ${Object.keys(STANDARD_SUITES).join(', ')} (or any custom *.suite.ts file).
- Reading rooms: every room in house.rooms and house.get(id) has size ([west-east, south-north] between walls), windows (compass sides with exterior windows or glass doors) and through (ids of rooms one has to walk through from the hall or landing, or null when unreachable). freeFloor(room) gives the share of the floor with nothing standing on it (0 to 1), emptySpot(room) the metres across the widest free circle; they say how much room is free, not whether the room is good, and need furnish(room) first when the room has from.
- moveWall(wallId or [ids], metres, {to, only}): with its corners, rooms, roof and what stands against it. An outer one goes outwards without to; one inside needs to: "north"… or the id of the room it goes into. only: roomId, just the part along that room. For all storeys name the wall of each: ["g-west", "u-west"].
Example, an empty house divided:
shell({size: [10, 8]})
for (const wall of ["g-south", "g-east", "g-north", "g-west"]) for (const at of [2, 6.5]) add("window", {at}, wall)
addStorey()
return growRooms({bedrooms: 3, seed: 2})
Example, a bath out of a large bedroom:
const bath = split("bedroom", {side: "west", size: 2, name: "Bath", from: "bath"})
return problems()
Example, a storey with two bedrooms on a bungalow:
const landing = addStorey({stairs: "hall", name: "Upstairs", room: "Landing"})
split(landing, {side: "west", size: 4, name: "Bedroom", from: "bedroom"})
split(landing, {side: "north-east", size: [3.5, 4], name: "Children", from: "children"})
return problems()
Example, of ten living rooms the one with the widest free spot:
const start = mark(), rooms = []
for (let seed = 1; seed <= 10; seed++) {
  set("living", {from: "living", seed})
  furnish("living")
  if (!problems("living").length) rooms.push({seed, emptySpot: emptySpot("living")})
  back(start)
}
rooms.sort((a, b) => b.emptySpot - a.emptySpot)
if (rooms.length) set("living", {from: "living", seed: rooms[0].seed})
return rooms
Example, a plan in which nobody walks through a room to get to bed:
const wishes = {people: 5, area: 140, rooms: ["dining", "study"]}
const start = mark()
for (let seed = 1; seed <= 10; seed++) {
  growPlan({...wishes, seed})
  if (!house.rooms.some((r) => /^(bedroom|children)/.test(r.id) && r.through?.length)) return house.rooms.map((r) => r.id)
  if (seed < 10) back(start)
}
return house.rooms.map((r) => r.id)
`

const QUANTITIES = `quantities() in a program returns what there is of everything now, in metres and square metres: never work it out from sizes yourself.
- floors and walls of the rooms by surface, {"parquet": 42.3}: from wall to wall, without doors and windows. ceiling (all of it, along slopes), sloped (what of that is slope), skirting (metres of skirting board).
- outside.walls and outside.roofs by surface: outer walls above the ground, roofs along the slope.
- openings: [{type, width, height, exterior, count, ids}], one entry for each size, skylights too. pieces: [{type, from, name, product, mass, count, ids}], everything that is placed, in the garden, too.
- Which product of a shop a thing is, only as the person or a page says it: set("sofa", {product: {brand, name, mpn, gtin, url}}), at least one of them. gtin: the digits below the barcode, as a text.
- What things weigh, in kilograms: mass of each entry of pieces, {kg, by} for all of them together, and mass: {kg, guess, missing} for all pieces: guess is what of kg is only guessed, missing has the ids that no one knows. by: "stated", "parts" (worked out from their volume and material) or "guess": say so.
- A weight that the person or a page says: set("sofa", {mass: 62}). A designed piece without one: its parts of a bare color or cloth need a material, "oak", "steel", "foam".
- rooms: [{id, name, storey, floors, walls, ceiling, sloped, skirting}], the same for each room.
- Net sizes: say that people order some 10% more for cuts and waste. No linings of doors and windows, no edges of steps. There are no prices in the house: ask for one, or work with what the person says.
Example, paint and parquet:
const all = quantities()
return {paint: Object.values(all.walls).reduce((a, b) => a + b, 0) + all.ceiling, parquet: all.floors.parquet ?? 0}`

const LINES = `add("power" or network, cold, warm, waste, heating, {stops: ["fusebox", "socket-2", [x, y, height above the floor]], state, name}) in a program:
- stops: at least two, ids of things or points in metres. The way through them is laid by itself, in the usual zones, around doors, from room to room through the ceiling (over: "floor" for the floor).
- A cable ends at objects (socket, lightswitch, lampoutlet, fusebox, a lamp): add these first; moved, their cables follow.
- state: "planned" (still to be laid), "measured" (the person gave the measures) or else "guessed".
- Lines have path (corners as [x, y, height above the floor]), length, floor: house.lines, house.text(id). look({view: floorId, lines: true}) shows them in the walls.
- Say that an electrician has to lay a plan, and that before drilling only a cable detector is sure. Never say a wall is free of cables.
- Which fuse and what hangs on it: return power().
Example:
const box = house.objects.find((o) => o.type === "fusebox")?.id ?? add("fusebox", {room: "hall", against: "north"})
const socket = add("socket", {room: "living", against: "north"})
add("power", {stops: [box, socket], state: "planned"})`

/** How a tile is drawn, here and at the pattern bench. */
export const TILE = {
  size: 'how large one tile is in reality, in metres. Wallpaper 0.4 to 0.6, tiles 0.1 to 0.3 (one tile or a few), fabric 0.1 to 0.3, a rug or a picture its whole size (then it shows once).',
  svg: 'One <svg> with a viewBox ("0 0 100 100"), plain shapes: rect, circle, ellipse, path, polygon, line, text; gradients if they help. Nothing from outside, no <style>, no classes, no scripts.',
  seams:
    'Seamless: what crosses an edge is drawn again on the opposite edge, shifted by the width or height of the viewBox. Look at the picture you get back for seams.',
  holes:
    'What is left empty is a hole one sees through, from both sides and in its shadow: a net, a fence, a grid is its threads without a <rect> behind them, on a thin box or an outline. Everything else needs a <rect> over all of the tile first.',
  calm: 'Calm and fine rather than loud: real wallpapers and fabrics have soft colors and small details. Text only when they ask for it (a sign, a picture with words).',
  roughness: '1 matt (paper, fabric, wood), 0.3 glazed tiles, 0.1 shiny.',
}

const PATTERNS = `pattern(name, {svg, size: [width, height], roughness}) in a program: the SVG is ONE tile, it repeats in both directions. Then the name (letters, digits and "-") is a surface like any other.
- size: ${TILE.size}
- ${TILE.svg}
- ${TILE.seams}
- ${TILE.holes}
- ${TILE.calm}
- roughness: ${TILE.roughness}
- pattern(name) gives its SVG back: change it and give the whole new one under the same name. pattern(name, null) takes it away.
Example:
pattern("dotted-paper", {svg: '<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#efe6d2"/><g fill="#b98a6a"><circle cx="50" cy="50" r="6"/><circle cx="0" cy="0" r="6"/><circle cx="100" cy="0" r="6"/><circle cx="0" cy="100" r="6"/><circle cx="100" cy="100" r="6"/></g></svg>', size: [0.2, 0.2], roughness: 1})
set("study", {walls: "dotted-paper"})
pattern("net", {svg: '<svg viewBox="0 0 100 100"><path d="M0 0H100V100H0Z" fill="none" stroke="#f4f4f0" stroke-width="12"/></svg>', size: [0.12, 0.12]})`

const EDITS = `A list of changes, done together: all of them, or none when one is wrong.
- {"op": "set", "id": "front-door", "item": {"surface": "#2f6b45"}}: only the fields that change; null takes an optional one away. The id "house" has \`name\` and \`building\`, "scene" the light, the season and the ground.
- {"op": "add", "to": "objects", "item": {"type": "armchair", "place": {"room": "living", "against": "north"}}}: \`to\` is "objects", "zones", "roofs", "floors", "lines", "circuits" or "underlays", or the id of the thing it becomes a part of: a floor for a wall or a room ("kind": "wall" or "room" in the item), a wall for doors and windows, a roof for chimneys, skylights and solar panels. What is left out gets its usual value, also the id.
- {"op": "remove", "id": "sofa"}: a floor goes with all that is on it.
- Of an object \`place\` says in words where it goes, instead of \`position\`, \`rotation\` and \`floor\`.
- Lists of things with ids (walls, rooms, openings, objects) can't be set: add, set and remove what is in them. An \`outline\`, a \`path\` or \`parts\` are set as a whole.
- What belongs together follows: things on a table that is moved, cables, the roof and the stairs when a floor gets higher.
Guides that write programs mean the same: add("bed", {room: "study"}) is {"op": "add", "to": "objects", "item": {"type": "bed", "place": {"room": "study"}}}, a third argument is \`to\`; set("rug", {…}) is {"op": "set", "id": "rug", "item": {…}}; one program is one list.`

/** Materials with what they look like. */
export const listed = (materials: Record<string, string> = {}): string[] =>
  Object.entries(materials).map(([name, about]) => (about ? `${name} (${about})` : name))

export const surfaceGuide = (materials: string[], tinted = 'brick:#c8a27a'): string =>
  `A CSS color ("#7a8f6a"), a material, or a tinted material ("${tinted}"). Prefer soft, natural colors to pure ones.${materials.length ? `\nMaterials: ${materials.join(', ')}` : ''}`

export const PLACING = `- Metres. x = east, y = north; the front of an object faces south at rotation 0, east at 90, north at 180, west at 270.
- Places in words instead of coordinates, the rotation follows: {room: "living", against: "north"} (a free spot there; along: 0 to 1 for a wanted one), {under: windowId} in front of it, {next_to: id, side: "left"|"right"|"front"|"behind", distance}, {on: id}, {on: "shelf/board 2"}, {above: id} on the wall over it, {room: zoneId}, {outside: "south", distance: 3}, {center: true}, {opposite: "sofa"} at the wall it faces, {around: "table"} for a seat, {beneath: "table"} a rug. clear: metres kept free before it. A list: the first one free. Or exact: {room, at: [x, y]}. With any of these facing: id turns the front to something; never work out angles yourself. With against it stands opposite: a sofa at the fireplace is {room: "living", against: "east", facing: "fireplace"} or {room: "living", at: [3, 4], facing: "fireplace"}.
- To swap things or make room, move all of them in one program.`

/** The types there are, with their sizes. */
export function catalogText(): string {
  const groups: [string, (e: CatalogEntry) => boolean][] = [
    ['Back to a wall', (e) => e.stands === 'wall'],
    ['Hung on a wall', (e) => e.stands === 'hung'],
    ['From the ceiling', (e) => e.stands === 'ceiling'],
    ['Free in a room', (e) => e.stands === 'free' && !e.outdoor],
    ['Garden', (e) => e.outdoor === true],
  ]
  const entry = ([type, e]: [string, CatalogEntry]) =>
    `${type} ${e.size.map(n).join('x')}${e.about ? ` (${e.about})` : ''}`
  const types = Object.entries(CATALOG).filter(([type]) => type !== 'custom')
  return groups
    .map(
      ([title, test]) =>
        `${title}: ${types
          .filter(([, e]) => test(e))
          .map(entry)
          .join(', ')}`,
    )
    .join('\n')
}

const WOOD = 'wood:#8a5a3c'
const BRASS = '#c9a35a'
/** Shows what makes a piece charming: turned legs, rounded edges, a drawer with knobs, the things on it. */
const EXAMPLE_PARTS: Part[] = [
  {
    shape: 'turned',
    size: [0.06, 0.06, 0.66],
    at: [0.35, 0.19, 0],
    profile: [
      [0.4, 0],
      [0.7, 0.05],
      [0.45, 0.1],
      [0.9, 0.5],
      [0.5, 0.72],
      [1, 0.78],
      [1, 1],
    ],
    mirror: 'xy',
    surface: WOOD,
  },
  { shape: 'box', size: [0.74, 0.42, 0.15], at: [0, 0, 0.58], round: 0.01, surface: WOOD },
  { shape: 'box', size: [0.9, 0.52, 0.03], at: [0, 0, 0.73], round: 0.012, surface: WOOD, rest: true },
  {
    shape: 'box',
    size: [0.3, 0.015, 0.1],
    at: [0.17, -0.215, 0.605],
    round: 0.006,
    mirror: 'x',
    surface: 'wood:#a06f4a',
  },
  { shape: 'sphere', size: [0.025, 0.025, 0.025], at: [0.17, -0.232, 0.642], mirror: 'x', surface: BRASS },
  { shape: 'box', size: [0.4, 0.17, 0.05], at: [-0.08, 0.05, 0.76], round: 0.012, surface: '#2b2a2c' },
  { shape: 'box', size: [0.08, 0.1, 0.2], at: [0.07, 0.05, 0.81], round: 0.025, surface: '#2b2a2c' },
  { shape: 'box', size: [0.34, 0.08, 0.08], at: [-0.06, 0.05, 0.97], round: 0.03, surface: '#2b2a2c' },
  { shape: 'cylinder', size: [0.13, 0.13, 0.03], at: [0.11, 0.05, 0.965], rotate: [0, 90, 0], surface: BRASS },
  { shape: 'cushion', size: [0.1, 0.1, 0.06], at: [0.32, -0.1, 0.76], surface: '#c8475a' },
]

/** As a program writes it: keys without quotes. */
const literal = (value: unknown) => JSON.stringify(value).replace(/"(\w+)":/g, '$1:')

/** Of a piece in a file of its own. */
export const PROPS =
  'Piece file: add("custom", {from: "armchair.prop.ts", options: {width: 0.9}, room: "living"}). Set options together, only differences. No parts or surface. Equal seeds give equal pieces. A kind without an ending uses a file or the look. width, depth and height are the outer size in metres. A finished 3D model has from: "sofa.glb", and options turn (90, 180, 270: its front is on another side) and scale (0.01: its file is in centimetres). For all pieces (cubes, closet, kitchenrun, wallunit and more) see guide("rooms"). ' +
  `Furnish a room: set("living", {from: "living", seed: 3}), another seed for another arrangement. Rooms: ${Object.keys(STANDARD_ROOMS).join(', ')}. Set or remove its things ("living.sofa") as usual. ` +
  `Suites: addSuite("dining", {room: "living", center: true, options: {seats: 6}}) places a group as ordinary objects (suiteInfo(name, options?) for size); suites: ${Object.keys(STANDARD_SUITES).join(', ')}.`

/** How things are made of parts, with one that is worth copying. */
export const pieceGuide = (examples: Examples, room: string): string => `${PARTS_GUIDE}
add("custom", {name: "${examples.sewingTable}", room: "${room}", against: "south", parts: ${literal(EXAMPLE_PARTS)}})`

export const floorPlanGuide = ({
  livingRoom,
}: Examples): string => `1. Read it whole, then enlarge it (\`documents\` does with \`area\`) until every measurement and label is read. Get the scale from a written measurement; up is north unless an arrow says otherwise. What can't be read, estimate from the scale and say so at the end.
2. Work it out before you edit: x and y in metres from the south-west corner. Walls are centre lines; walls that meet share the exact point, an inner wall ends on the centre line it runs into. Outer walls about 0.3 thick, inner 0.12. Measures on a plan run along the outer faces (the size of the whole house) or between the inner faces (a room's clear width, its area); centre lines lie half a wall thickness further in or out: 13.80 m outside with 0.30 walls is 13.50 between their centre lines, a room 4.79 m wide inside between walls of 0.30 and 0.12 is 4.79 + 0.15 + 0.06 = 5.00. Every room's \`outline\` runs along the centre lines, counter-clockwise, with no gaps between rooms; where walls are all around, \`at: [x, y]\`, a point in it, finds it (add the walls first). Doors 0.9 x 2.05, windows about 1.2 x 1.3 at sill 0.9 unless the plan says more.
3. One program (with \`edit\` for the whole list): remove the old walls, rooms and what doesn't fit any more, add walls and rooms to the floor, openings to the walls' ids, another floor to "floors", and set each roof's \`rect\` to the outer faces and \`eaves\` to the top of the walls. An opening with an arch has \`arch\`, a round window \`round\`. A wall and a room say their \`kind\`, everything else its \`type\`:
edit([
  {op: "add", to: "ground", item: {kind: "wall", id: "w-south", from: [0, 0], to: [5, 0], exterior: true}},
  {op: "add", to: "ground", item: {kind: "room", id: "living", name: "${livingRoom}", outline: [[0, 0], [5, 0], [5, 4], [0, 4]], floor: "parquet"}},
  {op: "add", to: "w-south", item: {type: "door", at: 1.2, width: 0.9}}, // at = metres along the wall
  {op: "add", to: "w-south", item: {type: "window", at: 3.4, width: 1.6, height: 1.3, sill: 0.9}},
  {op: "add", to: "roofs", item: {id: "roof", type: "hip", rect: [-0.15, -0.15, 5.15, 4.15], eaves: 2.75, pitch: 35}},
  {op: "add", to: "roof", item: {type: "skylight", position: [2.5, 1]}}, // position = [x, y]
  {op: "add", to: "ground", item: {type: "windingstairs", position: [4, 2.7], rotation: 0}},
])
Stairs open the floor above them by themselves: build them once, on the floor where they begin. Their size is the box they need, its height the way from floor to floor.
4. Look from "above" at each floor and from outside, compare with the plan room by room, correct. Then furnish what the plan shows.`
