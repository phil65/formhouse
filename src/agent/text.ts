/** The house as compact text for the agent. */
import { isPattern } from '../house/pattern.js'
import { buildingRect } from '../house/building.js'
import { CATALOG, objectSize } from '../house/catalog.js'
import { outerSide } from '../house/doors.js'
import { type Found, find, unknownId } from '../house/find.js'
import type { Template } from '../house/furniture.js'
import { jointsOf } from '../house/joints.js'
import { lowerEdge, openingArea, openingRooms, placementWarnings, roomArea } from '../house/place.js'
import {
  bounds,
  floorElevation,
  isBox,
  pointInPolygon,
  roomAt,
  sideOf,
  wallDirection,
  wallLength,
  wallPoint,
} from '../house/plan.js'
import { lineLength } from '../house/lines.js'
import { underlaySize } from '../house/underlay.js'
import { capacity, FEEDS_ALONE, type CircuitGroup, largestFuse, powerOf, type Trouble } from '../house/power.js'
import { productName } from '../house/product.js'
import { thingsOfBuild } from '../house/builds.js'
import type {
  Build,
  Control,
  Building,
  Circuit,
  Floor,
  House,
  HouseObject,
  Line,
  Opening,
  P2,
  Rect,
  Roof,
  RoofItem,
  Room,
  Wall,
  Zone,
} from '../house/schema.js'

const COMPASS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west']

export const n = (value: number) => String(Math.round(value * 100) / 100 + 0)
export const at = ([x, y]: P2) => `(${n(x)}, ${n(y)})`
export const facing = (rotation: number) => COMPASS[Math.round((((rotation % 360) + 360) % 360) / 45) % 8]!
export const extent = ([w, s, e, north]: Rect) => `x ${n(w)}..${n(e)}, y ${n(s)}..${n(north)}`
export const quoted = (item: { id: string; name?: string }) => (item.name ? `${item.id} "${item.name}"` : item.id)
/** A note as one line, and not more of it than says what it is about: the whole one has the thing itself. */
export const noted = ({ note }: { note?: string }) => {
  const line = note?.replace(/\s+/g, ' ')
  return line ? `, note ${JSON.stringify(line.length > 120 ? `${line.slice(0, 117)}...` : line)}` : ''
}
export const fields = (item: object, ...names: string[]) =>
  names.flatMap((name) => {
    const value = (item as Record<string, unknown>)[name]
    return value === undefined ? [] : [`${name} ${typeof value === 'number' ? n(value) : String(value)}`]
  })

// ---------------------------------------------------------------- the house as text

/** An object as the agent knows it: `lift` is the lower edge above the floor, also of what hangs from the ceiling. */
export const asTold = (house: House, o: HouseObject): HouseObject =>
  CATALOG[o.type]?.stands === 'ceiling' ? { ...o, lift: lowerEdge(house, o) } : o

/** Trees and lamps have no front. */
export function hasFront(o: HouseObject): boolean {
  const entry = CATALOG[o.type]
  const [width, depth] = objectSize(o)
  return entry?.stands !== 'ceiling' && !(entry?.outdoor && width === depth)
}

function objectLine(house: House, object: HouseObject): string {
  const o = asTold(house, object)
  const type = o.type === o.id ? '' : ` ${o.type}`
  const extra = fields(
    o,
    'as',
    'solid',
    'group',
    'from',
    'lift',
    'stands',
    'surface',
    'accent',
    'mass',
    'power',
    'outlet',
    'circuit',
  )
  return `${quoted(o)}${type} ${at(o.position)}${hasFront(o) ? ` faces ${facing(o.rotation)}` : ''}, ${objectSize(o).map(n).join('x')}${extra.length ? `, ${extra.join(', ')}` : ''}${o.product ? `, product ${JSON.stringify(productName(o.product))}` : ''}${noted(o)}`
}

/** Where an opening ends along x or y, and what is on its two sides. */
export function openingSpot(floor: Floor, wall: Wall, o: Opening): { range: string; sides: string[] } {
  const ends = [wallPoint(wall, o.at - o.width / 2), wallPoint(wall, o.at + o.width / 2)]
  const axis = Math.abs(wallDirection(wall)[0]) > 0.5 ? 0 : 1
  const range = ends.map((p) => p[axis]).sort((a, b) => a - b)
  return {
    range: `${'xy'[axis]} ${range.map(n).join('..')}`,
    sides: openingRooms(floor, wall, o).map((room) => room?.id ?? 'outside'),
  }
}

function openingLine(floor: Floor, wall: Wall, o: Opening): string {
  const { range, sides } = openingSpot(floor, wall, o)
  const extra = fields(o, 'arch', 'round', 'surface', 'hinge', 'panes', 'shutters', 'trim')
  return `${o.id} ${o.type} at ${n(o.at)} (${range}), ${n(o.width)}x${n(o.height)}, sill ${n(o.sill)}, joins ${sides.join(' and ')}${extra.length ? `, ${extra.join(', ')}` : ''}`
}

/** Which side of the house an outer wall is on. */
export function wallKind(floor: Floor, wall: Wall): string {
  if (!wall.exterior) return 'inner wall'
  const [dx, dy] = wallDirection(wall)
  const left = outerSide(floor, wall)
  return `outer ${sideOf([-dy * left, dx * left])} wall`
}

export function wallLine(floor: Floor, wall: Wall): string {
  const length = wallLength(wall)
  const kind = `${wallKind(floor, wall)} running ${sideOf(wallDirection(wall))}`
  const surface = wall.surface ? `, ${wall.surface}` : ''
  return `${wall.id}: ${kind}, ${at(wall.from)} to ${at(wall.to)}, ${n(length)} m, ${n(wall.thickness)} thick${surface}`
}

function wallLines(floor: Floor, wall: Wall): string[] {
  return [`- ${wallLine(floor, wall)}`, ...wall.openings.map((o) => `  - ${openingLine(floor, wall, o)}`)]
}

export function objectsIn(house: House, floor: Floor, room: Room): HouseObject[] {
  return house.objects.filter((o) => o.floor === floor.id && pointInPolygon(o.position, room.outline))
}

export function roomLine(house: House, floor: Floor, room: Room): string {
  const box = bounds(room.outline)
  const hole = openingArea(house, floor, room)
  const without = hole > 0.005 ? ` without the opening of the stairs from below (${n(hole)} m2)` : ''
  const shape = isBox(room.outline) ? '' : `, outline ${room.outline.map(at).join(' ')}`
  return `${quoted(room)}: ${extent(box)}${shape}, ${n(roomArea(house, floor, room))} m2${without}, floor ${room.floor}, walls ${room.walls}${room.trim ? `, trim ${room.trim}` : ''}${room.open ? ', open: a balcony' : ''}${noted(room)}`
}

function roomLines(house: House, floor: Floor, room: Room): string[] {
  return [
    `- ${roomLine(house, floor, room)}`,
    ...objectsIn(house, floor, room).map((o) => `  - ${objectLine(house, o)}`),
  ]
}

const cableLine = (line: Line) =>
  `${quoted(line)} ${line.type}, ${line.state}, ${n(lineLength(line.path))} m: ${line.path.map((p) => `(${p.map(n).join(', ')})`).join(' ')}${noted(line)}`

/** The plans to draw over, on a floor or on the plot. */
export function underlayLines(house: House, floor?: string): string[] {
  return (house.underlays ?? [])
    .filter((one) => one.floor === floor)
    .map((one) => {
      const size = underlaySize(house, one).map(n).join('x')
      const turned = one.rotation ? `, turned ${n(one.rotation)}` : ''
      return `Under it to draw over: ${one.id} ${at(one.position)}, ${one.surface}, ${size} m${turned}${one.hidden ? ', hidden' : ''}`
    })
}

export const floorLine = (house: House, floor: Floor) =>
  `${quoted(floor)}: walls ${n(floor.height)} m high, floor ${n(floorElevation(house, floor.id))} m above the ground`

function floorLines(house: House, floor: Floor): string[] {
  const cables = (house.lines ?? []).filter((line) => line.floor === floor.id)
  const lost = house.objects.filter((o) => o.floor === floor.id && !roomAt(floor, o.position))
  return [
    `Floor ${floorLine(house, floor)}`,
    'Rooms and what is in them:',
    ...floor.rooms.flatMap((room) => roomLines(house, floor, room)),
    ...(lost.length ? ['Outside every room:', ...lost.map((o) => `  - ${objectLine(house, o)}`)] : []),
    "Walls and their openings (at = metres from the wall's first point):",
    ...floor.walls.flatMap((wall) => wallLines(floor, wall)),
    ...(cables.length
      ? ['Cables and pipes (corners as x, y, height above the floor):', ...cables.map((line) => `- ${cableLine(line)}`)]
      : []),
    ...underlayLines(house, floor.id),
  ]
}

export const sceneLine = ({ scene }: House) =>
  `Scene: ${scene.time}, ${scene.season}, ${scene.snowfall ? 'snow is falling' : 'no snowfall'}, ground ${scene.ground}, plot ${extent(scene.plot)}`

function outsideLines(house: House): string[] {
  return [
    sceneLine(house),
    ...house.scene.zones.map((z) => `- ${zoneLine(z)}`),
    ...underlayLines(house),
    'Outside:',
    ...house.objects.filter((o) => !o.floor).map((o) => `- ${objectLine(house, o)}`),
  ]
}

export const roofLine = (roof: Roof) =>
  `${roof.id}: ${roof.type}, ${extent(roof.rect)}, eaves ${n(roof.eaves)}, pitch ${n(roof.pitch)}, overhang ${n(roof.overhang)}, ${[roof.surface, ...fields(roof, 'steep', 'kink', 'ridge', 'fall', 'lights')].join(', ')}`

const roofItemLine = (i: RoofItem) =>
  [`${i.id} ${i.type} ${at(i.position)} ${i.size.map(n).join('x')}`, ...fields(i, 'surface')].join(', ')

export const roofLines = (roof: Roof): string[] => [
  `- roof ${roofLine(roof)}`,
  ...roof.items.map((item) => `  - ${roofItemLine(item)}`),
]

/** With more than `most` corners it only says how many there are. */
export function zoneLine(z: Zone, most = Number.POSITIVE_INFINITY): string {
  const corners =
    z.outline.length > most
      ? `of ${z.outline.length} points (house.text("${z.id}") has them)`
      : z.outline.map(at).join(' ')
  const shape = isBox(z.outline) ? '' : `, outline ${corners}`
  const high = z.elevation === undefined ? '' : `, ${n(z.elevation)} m above the ground`
  return `zone ${quoted(z)}: ${extent(bounds(z.outline))}${shape}, ${z.surface}${high}${noted(z)}`
}

/** Without walls and a `rect` of its own the building has no outer faces yet. */
function flatText(house: House, { storey, storeys }: Building): string {
  const rect = buildingRect(house)
  return `a flat on storey ${storey} (0 = ground floor) of a building with ${storeys} storeys${rect ? `, outer faces ${extent(rect)}` : ''}`
}

/** What the house itself is, without what is in it. */
export const houseLine = (house: House) =>
  `"${house.name}", ${house.building ? flatText(house, house.building) : 'a house of its own, not a flat'}`

/** A build in one line: what can be set, and how to get at its program. */
function buildLine(house: House, build: Build): string {
  const { id, controls } = build
  const { length } = thingsOfBuild(house, build)
  const set = optionsText(controls)
  return `Build "${id}": ${length} thing${length === 1 ? '' : 's'} ("${id}.…") made by one program${set ? `; ${set}` : ''}. set("${id}", {options: {…}}) makes it again, build("${id}") has its program.`
}

/** What is said of a house before its floors: a flat, its materials and films. */
export function aboutLines(house: House): string[] {
  const photos = Object.keys(house.materials).filter(
    (name) => house.materials[name]!.image !== undefined && !isPattern(house.materials[name]!.image),
  )
  const patterns = Object.keys(house.materials).filter(
    (name) => house.materials[name]!.image === undefined || isPattern(house.materials[name]!.image),
  )
  return [
    ...(house.building
      ? [`It is ${flatText(house, house.building)}. The rest of the building is drawn by itself.`]
      : []),
    ...(house.trim ? [`Trim: ${house.trim}`] : []),
    ...(photos.length ? [`Photo materials: ${photos.join(', ')}`] : []),
    ...(patterns.length ? [`Your patterns: ${patterns.join(', ')}`] : []),
    ...(house.builds ?? []).map((build) => buildLine(house, build)),
    ...(house.films?.length
      ? [`Films kept with the house (film(id) plays one): ${house.films.map((film) => quoted(film)).join(', ')}`]
      : []),
  ]
}

/** The whole plan without its first line, which names the house and says how to read the numbers. */
function wholeText(house: House): string {
  return [
    ...aboutLines(house),
    ...house.floors.flatMap((floor) => floorLines(house, floor)),
    'Roofs:',
    ...house.roofs.flatMap(roofLines),
    ...outsideLines(house),
  ].join('\n')
}

/** The plan as compact text: everything, or one part (a floor, a room, "outside", any id). */
export function describeHouse(house: House, part?: string): string {
  if (!part || part === 'house')
    return `${house.name}. Metres; x = east, y = north; object sizes are width x depth x height.\n${wholeText(house)}`
  if (part === 'outside' || part === 'scene') return outsideLines(house).join('\n')
  if (part === 'garden') {
    const room = find(house, part, 'room')
    return room ? describe(house, room).join('\n') : outsideLines(house).join('\n')
  }
  const found = find(house, part)
  if (found) return describe(house, found).join('\n')
  throw new Error(`${unknownId(house, part)} Or use "outside".`)
}

const kilowatts = (watts: number) => (watts < 1000 ? `${n(watts)} W` : `${n(watts / 1000)} kW`)

function troubleText(trouble: Trouble, { fuse, wire }: Circuit): string {
  switch (trouble.kind) {
    case 'device':
      return `TOO MUCH: ${trouble.id} alone takes ${kilowatts(trouble.watts)}; it needs a circuit of its own, a stove or a wallbox with phases: 3`
    case 'sum':
      return 'not everything can run at the same time'
    case 'thin':
      return `DANGEROUS: a wire of ${n(wire)} mm2 stands at most ${largestFuse(wire)} A; ${n(trouble.wire)} mm2 for ${fuse} A, or a smaller fuse`
    case 'long':
      return `long for its wire (${n(trouble.length)} m, loses more than 3 % of the voltage): better ${trouble.wire ? `${n(trouble.wire)} mm2` : 'a smaller fuse'}`
    case 'overfed':
      return 'TOO MUCH is fed in for this fuse'
    case 'fed':
      return `DANGEROUS: more than ${FEEDS_ALONE} W are fed in where other things hang, too (the fuse does not see that current): it needs a circuit of its own`
  }
}

const HOW_TO_WIRE = [
  'How to change it:',
  '- add("circuit", {name: "Kitchen", fuse: 16 (A), wire: 1.5 (mm2), phases: 3 only for stove, wallbox, water heater, outlets: [ids]}), set(id, …), remove(id). One outlet of those a cable joins is enough. The person reads the name: use their language.',
  '- set(device, {power: watts}): what it takes when it runs; 0 = none, negative = it feeds in (a balcony solar panel: -800); null = the usual again.',
  '- A device is at the nearest socket of its room (lamps: lampoutlet); set(device, {outlet: id}) for another one, set(device, {circuit: id}) for one wired without a socket.',
  '- These are rules of thumb for planning. Say that an electrician has to check and connect it.',
]

/** The circuits, what hangs on them and what is wrong with them; `only`: the id of one of them, or of a room. */
export function powerText(house: House, only?: string): string {
  const { circuits, loose, bare, devices, unplugged } = powerOf(house)
  const what = (id: string) => {
    const { watts, guessed, outlet } = devices.get(id)!
    const from = outlet !== undefined && outlet !== id ? ` at ${outlet}` : ''
    return `${id} ${watts < 0 ? `feeds in ${kilowatts(-watts)}` : kilowatts(watts)}${guessed ? ' (guessed)' : ''}${from}`
  }
  const sums = ({ load, feed, length }: CircuitGroup) =>
    [
      `${kilowatts(load)} together`,
      ...(feed ? [`${kilowatts(feed)} fed in`] : []),
      length === undefined ? 'no cable to the fuse box' : `${n(length)} m of cable from the fuse box`,
    ].join(', ')
  const parts = ({ outlets, devices: ids }: CircuitGroup) => [
    `  outlets: ${outlets.join(', ') || 'none'}`,
    `  devices: ${ids.map(what).join(', ') || 'none'}`,
  ]
  // By its id: a circuit may have the name of a room.
  const floor = house.floors.find((f) => f.rooms.some((one) => one.id === only))
  const room = floor && { floor, item: floor.rooms.find((one) => one.id === only)! }
  const inRoom = (id: string) => {
    if (!room) return true
    const object = house.objects.find((o) => o.id === id)
    return object?.floor === room.floor.id && pointInPolygon(object.position, room.item.outline)
  }
  const isMeant = ({ circuit, outlets, devices: ids }: CircuitGroup) =>
    room ? [...outlets, ...ids].some(inRoom) : !only || circuit?.id === only
  const lines = circuits.filter(isMeant).flatMap((group) => {
    const circuit = group.circuit!
    const { fuse, wire, phases = 1 } = circuit
    return [
      `- circuit ${quoted(circuit)}: ${fuse} A${phases === 3 ? ' three-phase' : ''}, ${n(wire)} mm2, takes up to ${kilowatts(capacity(circuit))}; ${sums(group)}`,
      ...parts(group),
      ...group.troubles.map((trouble) => `  ! ${troubleText(trouble, circuit)}`),
    ]
  })
  if (only !== undefined && !room) return lines.join('\n')
  const [open, without, lost] = [loose.filter(isMeant), bare.filter(inRoom), unplugged.filter(inRoom)]
  return [
    ...(lines.length ? ['Circuits:', ...lines] : [room ? `No circuits in ${room.item.id} yet.` : 'No circuits yet.']),
    ...(open.length ? ['Joined by cables, but without a circuit:'] : []),
    ...open.flatMap((group) => [`- ${sums(group)}`, ...parts(group)]),
    ...(without.length
      ? [
          `Outlets without a cable and a circuit: ${without.join(', ')}; plugged in there: ${
            [...devices.values()]
              .filter((d) => d.outlet !== undefined && without.includes(d.outlet))
              .map((d) => what(d.id))
              .join(', ') || 'nothing'
          }`,
        ]
      : []),
    ...(lost.length ? [`Devices without a socket within reach: ${lost.map(what).join(', ')}`] : []),
    ...(room ? [] : HOW_TO_WIRE),
  ].join('\n')
}

function describe(house: House, found: Found): string[] {
  switch (found.kind) {
    case 'floor':
      return floorLines(house, found.item)
    case 'room': {
      const { floor, item: room } = found
      const box = bounds(room.outline)
      const near = floor.walls.filter(
        (wall) => wall.openings.some((o) => openingRooms(floor, wall, o).includes(room)) || touches(wall, room),
      )
      return [
        `Room on floor ${floor.id}, middle ${at([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2])}`,
        ...roomLines(house, floor, room),
        'Its walls:',
        ...near.flatMap((wall) => [
          `- ${wallLine(floor, wall)}`,
          ...wall.openings
            .filter((o) => openingRooms(floor, wall, o).includes(room))
            .map((o) => `  - ${openingLine(floor, wall, o)}`),
        ]),
      ]
    }
    case 'wall':
      return [`On floor ${found.floor.id}:`, ...wallLines(found.floor, found.item)]
    case 'opening':
      return [
        `In wall ${wallLine(found.floor, found.wall)}, floor ${found.floor.id}:`,
        `- ${openingLine(found.floor, found.wall, found.item)}`,
      ]
    case 'object': {
      const floor = house.floors.find((f) => f.id === found.item.floor)
      const room = floor && roomAt(floor, found.item.position)
      return [
        `${objectLine(house, found.item)}; ${floor ? `in ${room?.id ?? 'no room'} on floor ${floor.id}` : 'outside'}`,
        // Its programs are for the workshop, and what is in a file isn't changed here.
        JSON.stringify({
          ...asTold(house, found.item),
          recipe: undefined,
          ...(found.item.from && { parts: undefined }),
        }),
        ...(found.item.recipe?.controls.length ? [optionsText(found.item.recipe.controls)] : []),
        ...opensLine(found.item),
        ...placementWarnings(house, [found.id]).map((w) => `Note: ${w}`),
      ]
    }
    case 'circuit':
      return powerText(house, found.id).split('\n')
    case 'line':
      return [`On floor ${found.item.floor}: ${cableLine(found.item)}`]
    case 'roof':
      return [`roof ${roofLine(found.item)}`, ...roofLines(found.item).slice(1)]
    case 'roofItem':
      return [`On roof ${found.roof.id}: ${roofItemLine(found.item)}`]
    case 'zone':
      return [zoneLine(found.item)]
    default:
      return [`${found.kind} ${JSON.stringify(found.item)}`]
  }
}

/** What `open` of a thing can name. */
function opensLine(object: HouseObject): string[] {
  const names = jointsOf(object).map(({ name }) => JSON.stringify(name))
  return names.length ? [`Opens: ${names.join(', ')} (open: true, or a list of these names)`] : []
}

function touches(wall: Wall, room: Room): boolean {
  const reach = wall.thickness / 2 + 0.15
  const length = wallLength(wall)
  return [0.1, 0.3, 0.5, 0.7, 0.9].some((f) =>
    [reach, -reach].some((side) => pointInPolygon(wallPoint(wall, length * f, side), room.outline)),
  )
}

/** The person's own patterns, for the agent. */
export function patternLines(list: { id: string; name: string }[]): string[] {
  if (!list.length) return []
  return [
    "My patterns (the person's own, drawn in the workshop; pattern(id, {own: true}) brings one into this house as it looks now and gives its name there, which is a surface):",
    ...list.map((p) => `- ${p.id}: ${p.name}`),
  ]
}

/** What can be set on a piece, each with what it is now. */
export function optionsText(controls: Control[] = []): string {
  if (!controls.length) return ''
  const one = ({ name, kind, value, min, max, options }: Control) => {
    const range =
      kind === 'number' ? ` (${n(min!)} to ${n(max!)})` : kind === 'choice' ? ` (${options!.join(', ')})` : ''
    return `${JSON.stringify(name)}: ${JSON.stringify(value)}${range}`
  }
  return `options: ${controls.map(one).join(', ')}`
}

export function furnitureLines(list: Template[]): string[] {
  if (!list.length) return ["My furniture (the person's own pieces): nothing yet"]
  return [
    "My furniture (the person's own pieces; add one with its id as `type`):",
    ...list.map(
      (t) =>
        `- ${quoted(t)}: ${t.type}, ${objectSize(t).map(n).join('x')}${t.outdoor ? ', belongs outside' : ''}${t.recipe?.controls.length ? `; ${optionsText(t.recipe.controls)}` : ''}`,
    ),
  ]
}
