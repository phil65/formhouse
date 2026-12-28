/** What an agent needs to know to change a house, text by text: for the prompts here, and for hosts with tools of their own. */
import { CATALOG, type CatalogEntry } from '../house/catalog.js'
import { FORMAT } from '../house/format.js'
import type { Part } from '../house/schema.js'
import { ENGLISH_EXAMPLES, type Examples } from './examples.js'
import { PARTS_GUIDE } from './parts.js'
import type { PromptOptions } from './prompt.js'
import { n } from './text.js'

/** Texts without headings, in Markdown. All but `format` and `edits` write changes as the programs of `run` do. */
export interface Guides {
  /** The house file field by field. */
  format: string
  /** The changes `applyOps` takes, and how the notation of the other guides translates into them. */
  edits: string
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
  placing: PLACING,
  catalog: catalogText(),
  parts: `${pieceGuide(examples, 'living')}${props ? `\n${PROPS}` : ''}`,
  surfaces: surfaceGuide(listed(materials)),
  floorPlan: floorPlanGuide(examples),
})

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
- Places in words instead of coordinates, the rotation follows: {room: "living", against: "north"} (a free spot there; along: 0 to 1 for a wanted one), {under: windowId} in front of it, {next_to: id, side: "left"|"right"|"front"|"behind", distance}, {on: id}, {above: id} on the wall over it, {room: zoneId}, {outside: "south", distance: 3}, {center: true}. Or exact: {room, at: [x, y]}. With any of these facing: id turns the front to something; never work out angles yourself. With against it stands opposite: a sofa that looks at the fireplace is {room: "living", against: "east", facing: "fireplace"} or {room: "living", at: [3, 4], facing: "fireplace"}. A seat in front of the fireplace: {next_to: "fireplace", side: "front", distance: 2}.
- To swap two things or make room, move all of them in the same program.`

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
  { shape: 'box', size: [0.9, 0.52, 0.03], at: [0, 0, 0.73], round: 0.012, surface: WOOD },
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
  { shape: 'cylinder', size: [0.022, 0.022, 0.18], at: [-0.2, 0.05, 0.8], surface: BRASS },
  { shape: 'cylinder', size: [0.035, 0.035, 0.05], at: [-0.12, 0.05, 1.05], surface: '#c8475a' },
  { shape: 'cushion', size: [0.1, 0.1, 0.06], at: [0.32, -0.1, 0.76], surface: '#c8475a' },
  { shape: 'box', size: [0.24, 0.32, 0.006], at: [-0.3, -0.08, 0.76], rotate: [0, 0, 8], surface: '#dfe8dc' },
]

/** Of a piece in a file of its own. */
export const PROPS =
  'A piece from a file of its own: add("custom", {from: "armchair.prop.ts", values: {width: 0.9}, room: "living"}), its name as it would be written in the house file. `values` are those of its controls that differ from the file, set as a whole. It has no `parts` and no `surface` here: its looks change by `values`.'

/** How things are made of parts, with one that is worth copying. */
export const pieceGuide = (examples: Examples, room: string): string => `${PARTS_GUIDE}
add("custom", {name: "${examples.sewingTable}", room: "${room}", against: "south", parts: ${JSON.stringify(EXAMPLE_PARTS)}})`

export const floorPlanGuide = ({
  livingRoom,
}: Examples): string => `1. Read it whole, then enlarge with \`area\` until every measurement and label is read. Get the scale from a written measurement; up is north unless an arrow says otherwise. What can't be read, estimate from the scale and say so at the end.
2. Work it out before you edit: x and y in metres from the south-west corner. Walls are centre lines; walls that meet share the exact point, an inner wall ends on the centre line it runs into. Outer walls about 0.3 thick, inner 0.12. Measures on a plan run along the outer faces (the size of the whole house) or between the inner faces (a room's clear width, its area); centre lines lie half a wall thickness further in or out: 13.80 m outside with 0.30 walls is 13.50 between their centre lines, a room 4.79 m wide inside between walls of 0.30 and 0.12 is 4.79 + 0.15 + 0.06 = 5.00. Every room's \`outline\` runs along the centre lines, counter-clockwise, with no gaps between rooms. Doors 0.9 x 2.05, windows about 1.2 x 1.3 at sill 0.9 unless the plan says more.
3. One program (with \`edit\` for the whole list): remove the old walls, rooms and what doesn't fit any more, add walls and rooms to the floor, openings to the walls' ids, another floor to "floors", and set each roof's \`rect\` to the outer faces and \`eaves\` to the top of the walls. A wall and a room say their \`kind\`, everything else its \`type\`:
edit([
  {op: "add", to: "ground", item: {kind: "wall", id: "w-south", from: [0, 0], to: [5, 0], exterior: true}},
  {op: "add", to: "ground", item: {kind: "room", id: "living", name: "${livingRoom}", outline: [[0, 0], [5, 0], [5, 4], [0, 4]], floor: "parquet"}},
  {op: "add", to: "w-south", item: {type: "door", at: 1.2, width: 0.9}}, // at = metres along the wall
  {op: "add", to: "w-south", item: {type: "window", at: 3.4, width: 1.6, height: 1.3, sill: 0.9}},
  {op: "add", to: "roofs", item: {id: "roof", type: "hip", rect: [-0.15, -0.15, 5.15, 4.15], eaves: 2.75, pitch: 35}},
  {op: "add", to: "roof", item: {type: "skylight", position: [2.5, 1]}}, // position = [x, y]
  {op: "add", to: "ground", item: {type: "windingstairs", position: [4, 2.7], rotation: 0}},
])
Stairs open the floor above them by themselves: build them once, on the floor where they begin. Four types: straight, around a corner, winding (half a turn, tight) and spiral; size is the box they need, its height the way from floor to floor.
4. Look from "above" at each floor and from outside, compare with the plan room by room, correct. Then furnish what the plan shows.`
