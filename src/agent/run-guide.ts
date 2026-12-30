/** The programs an agent writes: what there is to read and to change. Part of the prompt, and by itself for a host with an agent of its own. */
import type { Examples } from './examples.js'

const FUNCTIONS = (examples: Examples): string => `Reading, in metres:
- house.objects, .rooms, .walls, .openings, .zones, .floors, .roofs, .lines: arrays; house.get(id); house.text(id?) the same as a short text ("outside", "furniture" too)
- Every thing has id, kind, name, and all but floors and lines x, y (its middle) and west, east, south, north (where it ends). Objects also: type, room, floor, faces, rotation, size [width, depth, height], lift (lower edge above the floor, of lamps too), top, stands (on what), rests (its boards), surface, accent. Openings: type, wall, at, width, height, sill, rooms. Rooms: outline, area, objects, surface (its floor), walls (their color). Walls: from, to, length, side.
Changing:
- set(id or [ids], fields), add(type, fields, to) returns the new id, remove(id or [ids])
- check(type or id, fields): what would be wrong with it there; [] = it fits. "chair" and a place is a new chair, {id: "chair"} the one that is there.
- Fields of objects: surface, accent, on (lamps, fires, the tv: true or false; null = with the time of day), name, size, rotation, lift, parts (custom), a place in words (see above) or at: [x, y]. null = back to the default.
- note (objects, rooms, zones, lines): to remember about it ("${examples.remember}"); add to it.
- Doors and windows: add("window", {at, width, height, sill, panes, shutters}, wallId), at = metres from the wall's first point; also door (hinge), glassdoor, passage, garage. arch: height of a rounded top, within height (half the width: a half circle); round: radius of the corners (half of both = round). open: true or false for doors, also of a wardrobe. Rooms: walls, floor, name. Scene: set("scene", {time: day|evening|night, sun: {month: 1-12, hour: 0-24}, season: summer|autumn|winter, snowfall, ground}).
- Building (rooms: Guides): add("wall", {from, to, thickness, exterior}, floorId), add("room", {name, at: [x, y] in its walls or outline, floor, walls}, floorId), add("zone", {name, outline, surface}), add("gable" or hip, shed, flat, barrel, mansard, gambrel (steep, kink: pitch and height of its lower part), {rect: [west, south, east, north], eaves, pitch, overhang, lights}), add("chimney" or skylight, solar, {at}, roofId). A storey: add("floor", {name, height}) on top, a cellar with elevation: -2.3. A balcony or roof terrace: add("room", {…, open: true}, floorId), the wall to it stays an outer one with a glassdoor. A flat instead of a house: set("house", {building: {storey (0 = ground floor), storeys, rect: outer faces of the whole building}}), no roofs unless right under them; its front door is in the wall to a stairwell room. edit([{op: "set"|"add"|"remove", id, to, item}]) does several at once, when steps between aren't valid.
- Fuses, watts: return power(); later power(id) of a circuit or room.
`

const PICTURES = `Pictures and the person's view:
- After changes of place you and the person get a picture. Others, at most 4: look(id or {focus, from: "north", "south-west"… or "above", view: floorId or "outside"}); {eyes: "sofa", focus: "fireplace"} as if one sat there; {at: [x, y, z], focus: id or [x, y, z]} from anywhere, z above the ground (upstairs house.get(floorId).elevation + 1.6); {focus: id, alone: true} one piece, front and back; {view: floorId, lines: true} with the cables and pipes. show(…) takes the same for the person but at, also mode: "free", "dollhouse" (into the rooms), "plan" (names, sizes) or "walk" (at eye level). select(ids) selects for them.
`

const POSITIONS = `Work out positions in the program, not in your head:
const windows = house.openings.filter((o) => o.type === "window" && o.rooms.includes("study"))
for (const w of windows) if (!check("plant", {under: w.id}).length) add("plant", {under: w.id, accent: "#c46a4a"})
const desk = house.get("desk")
set("rug", {at: [desk.x, desk.south - 1], size: [desk.size[0] + 0.6, 1.4, 0.02]})
`

/** For an agent beside a person who sees the house. */
export const runGuide = (examples: Examples): string =>
  `# The \`run\` tool: a JavaScript program on the house, 30 s at most\n${FUNCTIONS(examples)}${PICTURES}${POSITIONS}`

/** For one without a screen, as on a server (`NO_VIEW`): nothing of pictures, and none of what only a prompt has beside it. */
export const programGuide = (examples: Examples): string =>
  `A program is the body of a JavaScript function, 30 s at most. All of it or nothing: when it stops with an error, nothing is changed. \`return\` what you want to know.\n${FUNCTIONS(examples)}${POSITIONS}`
