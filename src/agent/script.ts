import { type Functions, lazy, prepared, type Run } from 'madmanscript'
import { objectSize, partsSize } from '../house/catalog.js'
import { blockedWays } from '../house/blocked.js'
import { applyOps, brief, fieldChange } from '../house/edit.js'
import { entries, type Found, find, unknownId } from '../house/find.js'
import { buildingFaults, listed } from '../house/building-check.js'
import { longFaults } from '../house/expanse.js'
import {
  frontOf,
  lowerEdge,
  standsOn,
  openingRooms,
  outerSide,
  placementFaults,
  placementWarnings,
  roomArea,
  asWarnings,
  faultsAfter,
} from '../house/place.js'
import {
  bounds,
  clearOutline,
  type Corner,
  DIRECTION_VECTOR,
  floorElevation,
  pointInPolygon,
  roomAt,
  sideOf,
  wallDirection,
  wallLength,
  wallPoint,
  wallView,
} from '../house/plan.js'
import { restsOf } from '../house/rests.js'
import { isOutlet, lineLength, withoutCable } from '../house/lines.js'
import { NO_VIEW } from './no-view.js'
import { moveWall } from '../house/move-wall.js'
import { addRoom, type Division, joinRooms, type NewRoom, type RoomChange, splitRoom } from '../house/room-ops.js'
import { shellHouse } from '../house/shell.js'
import { addStorey, type NewStorey } from '../house/storey.js'
import { growRooms } from '../scenery/insides/grow-rooms.js'
import {
  checkLayout,
  drawPlan,
  growPlan,
  type PlanAssignment,
  type PlanGrowth,
  type PlanLayout,
  planLayout,
  type PlanOptions,
  planRooms,
  type PlanWishes,
  scorePlan,
} from '../scenery/plans/index.js'
import { emptySpot, floorWays, floorWindows, freeFloor } from '../house/room-free.js'
import { Turns } from '../steps.js'
import { lengthOf } from '../house/motion.js'
import { powerOf } from '../house/power.js'
import { quantities } from '../house/quantities.js'
import {
  type Floor,
  type House,
  type HouseObject,
  LINE_TYPES,
  type Build,
  type Changes,
  type P2,
  type PhotoMaterial,
  type Rect,
  type Room,
  type Side,
  type View,
} from '../house/schema.js'
import { roofItemBounds } from '../house/roof.js'
import { isStairs, stairsToNowhere } from '../house/stairs.js'
import type { HouseStore } from '../house/store.js'
import { underlaySize } from '../house/underlay.js'
import {
  type Fault,
  MOST_WARNINGS,
  type Warning,
  WARNING_KINDS,
  type WarningKind,
  warningLines,
} from '../house/problem.js'
import { fileProblems } from '../house/files.js'
import { type FindRoom, type Furnished, idIn, isFurnished, roomKey, thingsOf, twice } from '../house/rooms.js'
import {
  filled,
  type FilledHouse,
  type FindProp,
  namesProps,
  type NamedProp,
  type Prop,
  roomFaults,
  type WrittenHouse,
} from '../house/props.js'
import { restyleObject } from '../props/restyle.js'
import { asking, isAlike, propRunner, readOnce, refuseBroken } from '../props/edit.js'
import {
  type PlacedSuite,
  placeSuite,
  type PropsOptions,
  type SuiteInfo,
  suiteInfo,
  type SuiteRequest,
} from '../props/fill.js'
import type { Places } from '../house/place.js'
import { bringOwn, isFileName, isPattern, keptLook, ownOf, patternImage, svgOf } from '../house/pattern.js'
import { surfaceFaults, validateHouse } from '../house/validate.js'
import {
  type Bag,
  type Content,
  fail,
  HOUSE_TIMEOUT,
  ideasIn,
  imageOf,
  isBag,
  LABEL,
  NEXT,
  ProgramError,
  runProgram,
  type Tool,
} from './program.js'
import {
  asTold,
  describeHouse,
  facing,
  floorLine,
  furnitureLines,
  houseLine,
  objectsIn,
  patternLines,
  powerText,
  roofLine,
  wallLine,
} from './text.js'
import { arc, arcPoints, offset } from '../props/arc.js'
import { cutAll, wholeText } from '../props/cut-all.js'
import { type BuildFields, type BuildResult, changesByHand, noBuild, rebuild } from '../props/build.js'
import { BuildError, buildIn, thingsOfBuild } from '../house/builds.js'
import { filmGuide, filmReport, type FilmTry, isPoint, readFilm, readStill, remarkText, tryFilm } from './films.js'
import { dropFilm, findKept, keepFilm, newlyInTheWay, tryKept, writtenOf } from './kept.js'
import { placeText, troubleAt } from './camera.js'
import { guideText, MEANT_HINT } from './guides.js'
import { Refit, settable } from './refit.js'
import { weigher } from './weight.js'
import { UNDERLAY_GUIDE } from './underlays.js'
import { movesGuide, report, type Try, tryOut, withTrack } from './moves.js'
import type { ToolOptions, ViewControl, ViewTarget } from './tools.js'

const BUILD_FIELDS = ['options', 'code', 'at', 'position', 'rotation', 'seed', 'floor', 'fresh']
const MAX_PICTURES = 4
/** So often a program runs again because it names a prop nobody has run yet; mostly it names all of them the first time. */
const MAX_ROUNDS = 12
/** With more things than these the house's films are not looked at again after every change. */
const LARGE_HOUSE = 150
/** Milliseconds after which no further film is looked at again. */
const FILM_CHECKS = 500
/** Of the ways and films that were tried in one program the person sees this many. */
const MAX_TRIES = 4

/** What a person can click in a view. */
const SELECTABLE = ['object', 'opening', 'room', 'wall', 'zone', 'roof', 'roofItem', 'line'] as const

const round = (value: number) => Math.round(value * 100) / 100 + 0

// ---------------------------------------------------------------- things as a program sees them

const edges = ([west, south, east, north]: Rect) => ({
  west: round(west),
  south: round(south),
  east: round(east),
  north: round(north),
})

const middle = ([west, south, east, north]: Rect) => ({ x: round((west + east) / 2), y: round((south + north) / 2) })

interface FloorInfo {
  ways: Map<Room, string[]>
  windows: Map<Room, Side[]>
}
const cachedFloors = new WeakMap<House, Map<string, FloorInfo>>()
function floorInfo(house: House, floor: Floor): FloorInfo {
  let byFloor = cachedFloors.get(house)
  if (!byFloor) cachedFloors.set(house, (byFloor = new Map()))
  let info = byFloor.get(floor.id)
  if (!info) byFloor.set(floor.id, (info = { ways: floorWays(house, floor), windows: floorWindows(floor) }))
  return info
}

function objectBounds(object: HouseObject): Rect {
  const [w, d] = objectSize(object)
  const [fx, fy] = frontOf(object.rotation).map(Math.abs) as P2
  const [x, y] = object.position
  const [dx, dy] = [(fy * w + fx * d) / 2, (fx * w + fy * d) / 2]
  return [x - dx, y - dy, x + dx, y + dy]
}

/** A thing with what follows from it: where it ends, what room it is in, what it joins. */
export function thing(house: House, found: Found): Bag {
  const { kind, id } = found
  switch (kind) {
    case 'object': {
      const { item } = found
      const floor = house.floors.find((f) => f.id === item.floor)
      const size = objectSize(item)
      const lift = round(lowerEdge(house, item))
      const on = standsOn(house, item)
      const rests = restsOf(item).flatMap(({ name }) => (name === undefined ? [] : [name]))
      const { recipe, parts, ...plain } = item
      return {
        ...plain,
        // Those of a prop are in its file.
        ...(parts && item.from === undefined && { parts }),
        ...(recipe?.controls.length && { controls: settable(recipe.controls) }),
        kind,
        floor: item.floor ?? null,
        room: (floor && roomAt(floor, item.position)?.id) ?? null,
        x: item.position[0],
        y: item.position[1],
        ...edges(objectBounds(item)),
        size: size.map(round),
        faces: facing(item.rotation),
        lift,
        top: round(lift + size[2]),
        ...(on && { stands: on.stands ?? on.base.id }),
        ...(rests.length && { rests }),
      }
    }
    case 'opening': {
      const { item, wall, floor } = found
      const ends = [wallPoint(wall, item.at - item.width / 2), wallPoint(wall, item.at + item.width / 2)]
      const [x, y] = wallPoint(wall, item.at)
      const rooms = openingRooms(floor, wall, item).map((room) => room?.id ?? 'outside')
      return { ...item, kind, wall: wall.id, floor: floor.id, rooms, x: round(x), y: round(y), ...edges(bounds(ends)) }
    }
    case 'room': {
      const { item, floor } = found
      const box = bounds(item.outline)
      const clear = clearOutline(floor, item)
      const [cw, cs, ce, cn] = clear.length ? bounds(clear) : box
      const info = floorInfo(house, floor)
      const objects = house.objects.filter((o) => o.floor === floor.id && pointInPolygon(o.position, item.outline))
      return {
        ...item,
        kind,
        surface: item.floor,
        floor: floor.id,
        ...middle(box),
        ...edges(box),
        area: round(roomArea(house, floor, item)),
        size: [round(Math.max(0, ce - cw)), round(Math.max(0, cn - cs))],
        windows: [...(info.windows.get(item) ?? [])],
        through: info.ways.has(item) ? [...info.ways.get(item)!] : null,
        objects: objects.map((o) => o.id),
      }
    }
    case 'wall': {
      const { item, floor } = found
      const [dx, dy] = wallDirection(item)
      const left = outerSide(floor, item)
      const box = bounds([item.from, item.to])
      return {
        ...item,
        kind,
        floor: floor.id,
        length: round(wallLength(item)),
        side: item.exterior ? sideOf([-dy * left, dx * left]) : null,
        ...middle(box),
        ...edges(box),
        openings: item.openings.map((o) => o.id),
      }
    }
    case 'zone': {
      const box = bounds(found.item.outline)
      return { ...found.item, kind, ...middle(box), ...edges(box) }
    }
    case 'roof':
      return { ...found.item, kind, ...middle(found.item.rect), ...edges(found.item.rect) }
    case 'roofItem': {
      const { item, roof } = found
      const [x, y] = item.position
      return { ...item, kind, roof: roof.id, x, y, ...edges(roofItemBounds(roof, item)) }
    }
    case 'floor': {
      const { item } = found
      return {
        id,
        kind,
        name: item.name,
        height: item.height,
        elevation: round(floorElevation(house, id)),
        rooms: item.rooms.map((r) => r.id),
        walls: item.walls.map((w) => w.id),
      }
    }
    case 'line':
      return { ...found.item, kind, length: round(lineLength(found.item.path)) }
    case 'circuit': {
      const group = powerOf(house).circuits.find((one) => one.circuit!.id === id)!
      const { outlets, devices, load, feed, length, troubles } = group
      return { ...found.item, kind, outlets, devices, load, feed, length, troubles }
    }
    case 'underlay': {
      const { item } = found
      const [x, y] = item.position
      return { ...item, kind, floor: item.floor ?? null, x, y, size: underlaySize(house, item) }
    }
    case 'house':
      return {
        id,
        kind,
        name: found.item.name,
        building: found.item.building,
        ...(found.item.trim !== undefined && { trim: found.item.trim }),
      }
    default:
      return { ...found.item, kind, id }
  }
}

const LISTS = {
  objects: 'object',
  rooms: 'room',
  walls: 'wall',
  openings: 'opening',
  zones: 'zone',
  floors: 'floor',
  roofs: 'roof',
  lines: 'line',
  circuits: 'circuit',
  underlays: 'underlay',
} as const

// ---------------------------------------------------------------- what the person sees of a change

/** Whether what was changed inside belongs to a building whose outer walls were, too: rooms, and things in these. */
function isBuilding(house: House, found: Found[]): boolean {
  const floors = new Set(
    found.flatMap((f) => (f.kind === 'wall' && viewOf(house, f) === 'outside' ? [f.floor.id] : [])),
  )
  const rooms = new Set(found.flatMap((f) => (f.kind === 'room' ? [f.id] : [])))
  return found.every((f) => {
    if (viewOf(house, f) === 'outside') return true
    if (f.kind === 'object') return rooms.has(String(thing(house, f).room))
    return (f.kind === 'wall' || f.kind === 'room' || f.kind === 'opening') && floors.has(f.floor.id)
  })
}

/** The view that shows what was changed: the thing itself, its room, or its side of the house. */
export function viewOfChanges(house: House, ids: string[]): ViewTarget | undefined {
  const found = ids.map((id) => find(house, id)).filter((f) => f !== undefined && f.kind !== 'circuit') as Found[]
  if (!found.length) return undefined
  const views = new Set<View>(found.map((f) => viewOf(house, f)))
  // In the walls nobody sees them otherwise.
  const inWalls = found.filter((f) => f.kind === 'line' || (f.kind === 'object' && isOutlet(f.item.type)))
  // Power for the whole house is on every floor: the one with most of it, where its cables begin.
  if ((views.size > 1 || found.length > 24) && inWalls.length * 2 >= found.length)
    return { view: mostOften(inWalls.map((f) => viewOf(house, f))), lines: true }
  if (views.size > 1 && !isBuilding(house, found)) return undefined
  const view = views.size > 1 ? 'outside' : [...views][0]!
  if (found.every((f) => f.kind === 'underlay')) return { view, from: 'above', focus: found[0]!.id }
  const whole = ['scene', 'house', 'floor', ...(view === 'outside' ? [] : ['wall'])]
  if (found.some((f) => whole.includes(f.kind))) return { view }
  // Of a new building its outside; what is in a wall or on a roof is seen with these.
  const all = new Set(found.map((f) => f.id))
  const shown = found.filter((f) => {
    if (views.size > 1 && viewOf(house, f) !== 'outside') return false
    return !(f.kind === 'opening' && all.has(f.wall.id)) && !(f.kind === 'roofItem' && all.has(f.roof.id))
  })
  if (shown.length > 24) return { view }
  if (view !== 'outside') {
    const rooms = new Set(
      shown.map((f) => (f.kind === 'object' ? thing(house, f).room : f.kind === 'room' ? f.id : null)),
    )
    const [room] = rooms
    if (shown.length > 1 && rooms.size === 1 && room && inWalls.length < shown.length)
      return { view, focus: String(room) }
  }
  const [first, ...rest] = shown
  const from = view === 'outside' && !(rest.length && first!.kind === 'wall') ? sideSeen(first!) : undefined
  const lines = view !== 'outside' && inWalls.length > 0
  return {
    view,
    ...(from && { from }),
    ...(lines && { lines }),
    focus: first!.id,
    ...(rest.length && { around: rest.map((f) => f.id) }),
  }
}

/** What was changed in one of several views. */
interface Part {
  view: View
  /** What of it there is to look at. */
  ids: string[]
  /** What is told of it: also what is gone. */
  names: string[]
}

/**
 * What was changed by the views it is seen in, those with most of it first. For what is gone stands what it was in: the
 * room, the wall, the floor. Weather and time of day are seen from everywhere.
 */
function partsOf(before: House, after: House, ids: string[]): Part[] {
  const parts = new Map<View, Part & { gone: string[] }>()
  for (const id of ids) {
    const now = find(after, id)
    const found = now ?? find(before, id)
    if (!found || found.kind === 'scene' || found.kind === 'circuit') continue
    const view = viewOf(now ? after : before, found)
    const known = view === 'outside' || after.floors.some((floor) => floor.id === view) ? view : 'outside'
    const part = parts.get(known) ?? { view: known, ids: [], names: [], gone: [] }
    parts.set(known, part)
    part.names.push(id)
    if (now) part.ids.push(id)
    else part.gone.push(placeOf(before, after, found) ?? (known === 'outside' ? 'house' : known))
  }
  return [...parts.values()]
    .map(({ gone, ...part }) => ({ ...part, ids: part.ids.length ? part.ids : [...new Set(gone)] }))
    .sort((a, b) => b.names.length - a.names.length)
}

/** What a thing that is gone was in, if that is still there. */
function placeOf(before: House, after: House, found: Found): string | undefined {
  const id =
    found.kind === 'object'
      ? thing(before, found).room
      : found.kind === 'opening'
        ? found.wall.id
        : found.kind === 'roofItem'
          ? found.roof.id
          : undefined
  return id && find(after, String(id)) ? String(id) : undefined
}

/** The side of the house from which an outer wall, a door or a window is seen. */
function sideSeen(found: Found): Side | undefined {
  if (found.kind === 'opening') return outsideOf(found)
  if (found.kind !== 'wall') return undefined
  const [dx, dy] = wallDirection(found.item)
  const left = outerSide(found.floor, found.item)
  return sideOf([-dy * left, dx * left])
}

function mostOften<T>(values: T[]): T {
  const count = new Map<T, number>()
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1)
  return [...count].reduce((best, one) => (one[1] > best[1] ? one : best))[0]
}

const whereabouts = (o: HouseObject | undefined) =>
  o && JSON.stringify([o.floor, o.position, o.rotation, o.size, o.lift, o.stands, o.type, o.parts, o.open])

/** A thing without what has an entry of its own. */
function withoutParts({ kind, item }: Found): object {
  switch (kind) {
    case 'house':
      return { name: item.name, building: item.building }
    case 'floor':
      return { ...item, walls: undefined, rooms: undefined }
    case 'wall':
      return { ...item, openings: undefined }
    case 'roof':
      return { ...item, items: undefined }
    case 'scene':
      return { ...item, zones: undefined }
    default:
      return item
  }
}

/** What is different, one line per thing: for the agent, when the person has changed something itself. */
export function differences(before: House, after: House): string[] {
  if (before === after) return []
  const old = new Map(entries(before).map((e) => [e.id, e]))
  const floors = new Set(before.floors.map((f) => f.id))
  const lines: string[] = []
  for (const entry of entries(after)) {
    const was = old.get(entry.id)
    old.delete(entry.id)
    if (was && JSON.stringify(withoutParts(was)) === JSON.stringify(withoutParts(entry))) continue
    // That a new floor has walls goes without saying.
    if (!was && entry.kind === 'wall' && !floors.has(entry.floor.id)) continue
    lines.push(`${was ? 'changed' : 'new'}: ${describeThing(after, entry)}`)
  }
  for (const id of old.keys()) lines.push(`gone: ${id}`)
  return lines
}

/** The same, short enough to go along with a message: what is left out is said. */
export function newsFor(before: House, after: House, most = 12): string[] {
  const lines = differences(before, after)
  if (lines.length <= most + 1) return lines
  return [...lines.slice(0, most), `... and ${lines.length - most} more: read the house again`]
}

function describeThing(house: House, entry: Found): string {
  if (entry.kind === 'scene') {
    const { time, season, snowfall } = entry.item
    return `scene ${time}, ${season}${snowfall ? ', snow falling' : ''}`
  }
  if (entry.kind === 'house') return `house ${houseLine(house)}`
  if (entry.kind === 'floor') return `floor ${floorLine(house, entry.item)}`
  if (entry.kind === 'wall') return `wall ${wallLine(entry.floor, entry.item)}`
  if (entry.kind === 'roof') return `roof ${roofLine(entry.item)}`
  return ['object', 'line', 'circuit'].includes(entry.kind)
    ? describeHouse(house, entry.id).split('\n')[0]!
    : `${entry.kind} ${entry.id}`
}

// ---------------------------------------------------------------- the tool

const unfurnished = (house: WrittenHouse): WrittenHouse => ({
  ...house,
  floors: house.floors.map((floor) => ({ ...floor, rooms: floor.rooms.map(({ from: _, ...room }) => room) })),
})

/** What piece programs read from the surrounding house (floor heights and looks). */
const propEnv = (house: House) =>
  JSON.stringify([
    house.look,
    Object.keys(house.materials),
    house.floors.map(({ id, height, rooms }) => [
      id,
      height,
      rooms.flatMap(({ look, outline }) => (look === undefined ? [] : [[look, outline]])),
    ]),
  ])

/** One room that has been furnished in this run, with the key it was furnished for. */
interface FurnishedRoom {
  key: string
  made: Furnished
  of: FindProp
}

function furnishedFrom(house: WrittenHouse, of: FindProp | undefined): Map<string, FurnishedRoom> {
  const map = new Map<string, FurnishedRoom>()
  if (!of?.room) return map
  for (const floor of house.floors)
    for (const room of floor.rooms) {
      if (!isFurnished(room)) continue
      const made = of.room(house, room)
      if (made && !roomFaults(house, room, of, 'error').length)
        map.set(room.id, { key: roomKey(house, floor, room), made, of })
    }
  return map
}

function roomKeysMap(house: WrittenHouse): Map<string, string> {
  const map = new Map<string, string>()
  for (const floor of house.floors)
    for (const room of floor.rooms) if (isFurnished(room)) map.set(room.id, roomKey(house, floor, room))
  return map
}

interface FurnishedEntry {
  env: string
  of: FindProp
  rooms: Map<string, { key: string; made: Furnished }>
}

interface Snapshot {
  written: WrittenHouse
  draft: House
  furnished: Map<string, FurnishedRoom>
  pieceProps: { env: string; of: FindProp } | undefined
  changed: Set<string>
  patterned: Set<string>
  hints: Set<string>
  planProblems: Warning[]
  pictures: ViewTarget[]
  shown: ViewTarget | undefined
  selected: string[] | undefined
  tries: Try[]
  films: (FilmTry & { text: string })[]
  filmed: Map<string, string>
  keptAt: Map<string, House>
  seeded: Set<string>
}

/**
 * Runs a program that isn't a text of the agent's, such as that of a file, with the functions of the tool. The rooms are empty
 * to it: what furnishes them comes after the program and goes around what is there. An agent works in a house as it is; a program
 * makes it from nothing each time, and a door that goes around a cupboard that goes around a door comes to no end.
 */
export interface Running extends PropsOptions {
  run: (functions: Functions) => Promise<Run>
}

/** One tool instead of many: a program reads, changes and looks at the house in a single call. */
export function runTool(store: HouseStore, view: ViewControl, options: ToolOptions = {}, running?: Running): Tool {
  const { furniture, active = () => true, wish = () => 0, examples, timeout = HOUSE_TIMEOUT } = options
  /** What was changed for the wish the agent is at, in one or more programs. */
  let touched = new Set<string>()
  /** Whether this chat has heard of the guide for what is meant to be so. */
  let isMeantSaid = false
  let current = wish()
  const weigh = weigher()
  /** The last change: of which house, to which one, and which things. */
  /** `files`: what was wrong with those the change names. */
  let last:
    | {
        before: House
        after: House
        ids: string[]
        files: Warning[]
        oldRoomWarnings: Set<string>
        planProblems: Warning[]
      }
    | undefined
  /** What the props of the house and those it was asked about were the last time. */
  let ran: FindProp | undefined
  const known = options.materials && Object.keys(options.materials)

  return {
    name: 'run',
    description:
      'Runs a short JavaScript program that reads and changes the house; the functions are in your instructions. ' +
      'All changes of a program are one step to undo; if it fails, nothing is changed. After changes you get what looks wrong and a picture, and the person sees them.',
    inputSchema: {
      type: 'object',
      properties: {
        label: LABEL,
        code: { type: 'string', description: 'the body of a function; `return` what you want to know' },
        next: NEXT,
      },
      required: ['label', 'code'],
    },
    async handler({ code, label, next }) {
      if (!active()) {
        throw new Error(
          'Nothing was done: the person has opened another house, and this chat belongs to the one before. Stop here.',
        )
      }
      const before: WrittenHouse = store.house
      /** Whether there is a person who sees the house, and are pictures of it. */
      const isSeen = view !== NO_VIEW
      /** Things that name a prop nobody has run yet. */
      const unknown: NamedProp[] = []
      const refit = new Refit(furniture)
      const read = options.props && readOnce(options.props)
      const runNamed =
        options.props && propRunner(before, read!, running && { timeout: running.timeout, signal: running.signal })
      const hasNamed = (house: WrittenHouse) =>
        running ? house.objects.some(({ from }) => from !== undefined) : namesProps(house)
      // A file may be another one by now.
      const old = ran
      ran = runNamed && hasNamed(before) ? await runNamed([], old) : undefined
      let heard = before
      let heardEnv = propEnv(before)
      let heardRoomKeys = new Map<string, string>()
      /** Latest `FindProp` from `furnish()`, passed into replays so `runHouse` reuses cached rooms. */
      let furnishOf: FindProp | undefined
      /** Initial rooms of `before`, preserved across replays even when >24 rooms are tried via `furnish()`. */
      const initialFurnished = furnishedFrom(before, ran)
      /** Rooms furnished in the current branch (`mark`/`back` snapshot this). */
      let furnished = new Map(initialFurnished)
      /** Latest piece provider and the house surroundings (`propEnv`) it was computed for. */
      let pieceProps: { env: string; of: FindProp } | undefined = ran ? { env: heardEnv, of: ran } : undefined
      /** Pieces matching the current surroundings first, then room providers, then baseline `ran`. */
      const findPieceAt = (object: NamedProp, env: string): Prop | undefined => {
        if (object.from === undefined) return undefined
        if (pieceProps?.env === env) {
          const found = pieceProps.of(object)
          if (found) return found
        }
        return ran && heardEnv === env ? ran(object) : undefined
      }
      const findPiece = (object: NamedProp): Prop | undefined => {
        if (object.from === undefined) return undefined
        const atEnv = findPieceAt(object, propEnv(written))
        if (atEnv) return atEnv
        for (const entry of furnished.values()) {
          const found = entry.of(object)
          if (found) return found
        }
        return ran?.(object)
      }
      const othersFor =
        (entryOf: FindProp): FindRoom =>
        (house, item) => {
          const floor = house.floors.find((one) => one.rooms.includes(item))
          if (floor && isFurnished(item) && isRoomFresh(house, floor, item)) return roomOf(house, item)
          return (isFurnished(item) ? entryOf.room?.(house, item) : undefined) ?? roomOf(house, item)
        }
      const roomOf: FindRoom = (house, item) => {
        if (running || !isFurnished(item)) return undefined
        const floor = house.floors.find((one) => one.rooms.includes(item))
        const key = floor && roomKey(house, floor, item)
        const entry = furnished.get(item.id)
        if (entry) {
          // Exact match for the room's current state.
          if (entry.key === key)
            return {
              ...entry.made,
              faults: [...entry.made.faults, ...twice(house, item, entry.made)],
              others: othersFor(entry.of),
            }
          // During a replay round, `ran` has an exact match for `heard` (e.g. for `refuseBroken` on a newly broken room).
          if (key && heardRoomKeys.get(item.id) === key && ran?.room) {
            const fromRan = ran.room(house, item)
            if (fromRan) return { ...fromRan, others: roomOf }
          }
          // Otherwise keep the most recent furnish of this room (never resurrect an older pre-furnish `ran` entry).
          return {
            ...entry.made,
            faults: [...entry.made.faults, ...twice(house, item, entry.made)],
            others: othersFor(entry.of),
          }
        }
        // Only pull from `ran` on an exact `heard` roomKey match so another plan's furniture never leaks into a `growPlan` try.
        if (key && heardRoomKeys.get(item.id) === key && ran?.room) {
          const fromRan = ran.room(house, item)
          if (fromRan) return { ...fromRan, others: roomOf }
        }
        return undefined
      }
      const props: FindProp | undefined =
        options.props &&
        Object.assign((object: NamedProp) => asking(findPiece, unknown)(object), {
          room: roomOf,
        })
      /** The house with what is in its props, to look at. `written` is the one that is changed. */
      const whole = (house: WrittenHouse): House => (props && hasNamed(house) ? filled(house, props) : house)
      let written = before
      const start = whole(before)
      let draft = start
      const startRoomWarnings = new Set(
        props && !running
          ? before.floors
              .flatMap(({ rooms }) =>
                rooms.filter(isFurnished).flatMap((room) => roomFaults(before, room, props, 'warning')),
              )
              .map(({ message }) => message)
          : [],
      )
      const change = (next: WrittenHouse) => {
        written = next
        draft = whole(next)
      }
      /** The house the store has after this program: the old one when all is as it was, or `written` with its photos. */
      let kept = before
      const changed = new Set<string>()
      /** Patterns drawn or changed: materials, which have no ids of their own. */
      const patterned = new Set<string>()
      const hints = new Set<string>()
      let planProblems: Warning[] = []
      const pictures: ViewTarget[] = []
      let shown: ViewTarget | undefined
      /** What the person has selected after this program; undefined: what they had. */
      let selected: string[] | undefined
      /** The ways things were carried in this program, the one that is being put together last. */
      const tries: Try[] = []
      const films: (FilmTry & { text: string })[] = []
      /** The house's own films that this program kept or forgot, with what to say of each. */
      const filmed = new Map<string, string>()
      /** The house as it was when this program kept a film: what it changed after that is looked at. */
      const keptAt = new Map<string, typeof start>()
      const marks: Snapshot[] = []

      /** What `growRooms` made of which house: the program may run again, and it takes a second or two. */
      const grown = new Map<string, { house: WrittenHouse; notes: string[]; changed: string[] }>()

      /** Refusals reach the program as errors it can catch, with the line they came from. */
      const guard = <T>(work: () => T): T => {
        try {
          return work()
        } catch (error) {
          throw error instanceof Error ? fail(error.message) : error
        }
      }
      const apply = (ops: unknown) => {
        const own = (type: string) => furniture?.find(type)
        const result = applyOps(written, refit.ops(written, ops, own), own, { fromFloor: true, props })
        if (props) refuseBroken(written, result, props)
        return result
      }
      const edit = (ops: unknown): string[] =>
        guard(() => {
          const result = apply(ops)
          if (props && !running) noteSeeds(written, result.house)
          if (furnished.size) {
            const roomIds = new Set(result.house.floors.flatMap(({ rooms }) => rooms.map(({ id }) => id)))
            for (const id of furnished.keys()) if (!roomIds.has(id)) furnished.delete(id)
          }
          change(result.house)
          for (const id of result.changed) changed.add(id)
          for (const text of result.joined) hints.add(`${text[0]!.toUpperCase()}${text.slice(1)}.`)
          return result.changed
        })
      // JSON has no NaN or undefined in arrays: both would otherwise share a key with null.
      const keyOf = (...all: unknown[]) =>
        JSON.stringify(all, (_, value: unknown) =>
          value === undefined
            ? '\0undefined'
            : typeof value === 'number' && !Number.isFinite(value)
              ? String(value)
              : value,
        )
      /** Cached across replay rounds: furnishing, suites, and floor plans. */
      const furnishCache = new Map<string, FurnishedEntry>()
      const suiteInfoCache = new Map<string, SuiteInfo>()
      const suitePlaceCache = new WeakMap<House, Map<string, PlacedSuite & { of: FindProp }>>()
      const planned = new Map<string, PlanGrowth>()
      const drawnPlans = new Map<string, PlanGrowth>()
      /** The rooms this program gave a seed since they were last furnished. */
      const seeded = new Set<string>()
      /** A room is furnished once the program has run: what it reads between two seeds is not of the first one. */
      const noteSeeds = (was: WrittenHouse, is: WrittenHouse) => {
        const old = new Map(was.floors.flatMap(({ rooms }) => rooms.map((room) => [room.id, room.seed] as const)))
        for (const { id, seed } of is.floors.flatMap(({ rooms }) => rooms)) {
          if (seed === old.get(id)) continue
          if (seeded.has(id))
            hints.add(
              `This program gave "${id}" several seeds, and only the last one was furnished: what it read before that is not of the others. Call furnish("${id}") before reading it, see guide("rooms").`,
            )
          seeded.add(id)
        }
      }
      const must = (id: unknown, ...kinds: Found['kind'][]) => {
        const found = find(draft, String(isBag(id) ? id.id : id), ...kinds)
        if (!found) throw fail(unknownId(draft, isBag(id) ? id.id : id, ...kinds))
        return found
      }
      const buildOf = (id: unknown) => buildIn(written, isBag(id) ? id.id : id)
      /** A build stands for all its things. */
      const withThings = (ids: unknown): unknown[] =>
        (Array.isArray(ids) ? ids : [ids]).flatMap((id) => {
          const build = buildOf(id)
          return build ? thingsOfBuild(written, build).map((one) => one.id) : [id]
        })
      const idsOf = (ids: unknown, ...kinds: Found['kind'][]) => withThings(ids).map((id) => must(id, ...kinds).id)
      const styled = new WeakMap<WrittenHouse, Map<string, Awaited<ReturnType<typeof restyleObject>>>>()
      /** What came of a build, by the house it was in: its program runs before the call, for the program waits for it. */
      const built = new WeakMap<WrittenHouse, Map<string, BuildResult>>()
      /** The same for what was changed by hand, for whoever reads one. */
      const hands = new WeakMap<WrittenHouse, Map<string, Changes>>()
      const inThis = <T>(all: WeakMap<WrittenHouse, Map<string, T>>) => {
        const known = all.get(written) ?? new Map<string, T>()
        all.set(written, known)
        return known
      }
      /** For a function that may make a build: `asked` says which one, and with what. */
      const building = (
        asked: (args: readonly unknown[]) => [string, BuildFields | undefined] | undefined,
        run: (id: unknown, fields: unknown) => unknown,
      ) =>
        prepared(run, async ({ args, signal }) => {
          const [id, fields] = asked(args) ?? []
          if (id === undefined) return
          // A break before each: without one a loop of what is known goes on past the time limit.
          await new Promise<void>((go) => setTimeout(go, 0))
          const key = keyOf(id, fields)
          const [made, read] = [inThis(built), inThis(hands)]
          if (fields ? made.has(key) : read.has(key)) return
          try {
            if (fields) made.set(key, await rebuild(written, id, fields, { signal }))
            else read.set(key, await changesByHand(written, id, { signal }))
          } catch (error) {
            throw error instanceof BuildError ? fail(error.message) : error
          }
        })
      const takeBuild = ([id, fields]: [string, BuildFields]) => {
        const {
          house,
          build,
          things,
          gone,
          waiting,
          changed: others,
          along,
          problems,
        } = inThis(built).get(keyOf(id, fields))!
        change(house)
        for (const one of [...things, ...gone, ...others]) changed.add(one)
        for (const text of problems) hints.add(`Build "${id}": ${text}.`)
        if (along.length) {
          const spot = ([x, y]: P2) => `[${round(x)}, ${round(y)}]`
          const moved = along.map(({ id, from, to }) => `${id} from ${spot(from)} to ${spot(to)}`)
          hints.add(
            `Moved by hand in "${id}", and went along with the rest: ${few(moved).join('; ')}. If it is to stay where it was: set("${along[0]!.id}", {at: ${spot(along[0]!.from)}}).`,
          )
        }
        if (waiting.length)
          hints.add(
            `Changed by hand in "${id}", but not there now: ${few(waiting).join(', ')}. The changes wait until they fit again.`,
          )
        return aboutBuild(house, build)
      }
      const aboutBuild = (house: WrittenHouse, build: Build) => {
        const { id, controls, position, rotation } = build
        return {
          id,
          options: settable(controls),
          ...(position && { at: position }),
          ...(rotation && { rotation }),
          things: thingsOfBuild(house, build).map((one) => one.id),
        }
      }
      /** With its program, which whoever has just written it knows. */
      const readBuild = (id: unknown) => {
        const build = buildOf(id)
        if (!build) throw fail(noBuild(written, id))
        const byHand = inThis(hands).get(keyOf(build.id, undefined))!
        return {
          ...aboutBuild(written, build),
          ...(Object.keys(byHand).length && { byHand }),
          code: written.sources![build.from]!,
        }
      }
      /** The fields of a build as an agent writes them; those of its things are none of these. */
      const buildFields = (given: unknown): BuildFields | undefined => {
        if (!isBag(given)) return undefined
        const { at, ...rest } = given
        return { ...rest, ...(at !== undefined && { position: at as P2 }) }
      }
      const isForBuild = ([id, fields]: readonly unknown[]) =>
        buildOf(id) !== undefined && isBag(fields) && Object.keys(fields).some((key) => BUILD_FIELDS.includes(key))
      /** Of what makes or takes a whole room; what one may not expect is told. */
      const inSteps = (name: string, work: () => RoomChange): string => {
        const { ops, notes, id } = guard(work)
        edit(ops)
        for (const text of notes) hints.add(`${name}: ${text}.`)
        return id
      }
      const target = (value: unknown): ViewTarget => {
        if (value === undefined || value === null) return {}
        const wanted = isBag(value) ? value : { focus: value }
        const result: ViewTarget = {}
        for (const key of Object.keys(wanted)) {
          if (!['focus', 'at', 'from', 'view', 'eyes', 'alone', 'mode', 'lines', 'underlay'].includes(key)) {
            throw fail(`look and show take focus, at, from, view, eyes, alone, lines and underlay, not "${key}"`)
          }
        }
        const free = wanted.at !== undefined
        for (const key of ['from', 'eyes', 'alone', 'mode'])
          if (free && wanted[key] !== undefined && wanted[key] !== false)
            throw fail(`at says where the camera is: leave out ${key}, or at`)
        if (free && !(Array.isArray(wanted.focus) ? wanted.focus.length : wanted.focus))
          throw fail('look({at: [x, y, z], focus}): what does it look at? focus: an id, "house" or [x, y, z]')
        if (wanted.from !== undefined) {
          if (wanted.from !== 'above' && !Object.hasOwn(DIRECTION_VECTOR, String(wanted.from))) {
            throw fail(
              `from must be north, east, south, west, a corner like north-east, or above; to look from a thing use {eyes: id, focus: id}`,
            )
          }
          result.from = wanted.from as Side | Corner | 'above'
        }
        if (wanted.mode !== undefined) {
          const modes = ['free', 'dollhouse', 'plan', 'walk'] as const
          const mode = modes.find((m) => m === wanted.mode)
          if (!mode) throw fail(`mode must be one of ${modes.join(', ')}`)
          result.mode = mode
        }
        if (typeof wanted.lines === 'boolean') result.lines = wanted.lines
        if (typeof wanted.underlay === 'boolean') result.underlay = wanted.underlay
        if (wanted.view !== undefined)
          result.view = wanted.view === 'outside' ? 'outside' : must(wanted.view, 'floor').id
        if (wanted.eyes !== undefined) result.eyes = must(wanted.eyes, 'object', 'opening', 'room', 'zone').id
        if (free) {
          const { focus } = wanted
          const floor = result.view === 'outside' ? undefined : result.view
          // What it looks at may be a cable or a circuit, which no film can: those are found below.
          const given = { at: wanted.at, floor, look: isPoint(focus) ? focus : [0, 0, 0] }
          const { at, aim } = readStill(draft, given, (text) => fail(`look: ${text}`))
          result.at = at
          if (isPoint(focus) && typeof aim === 'object' && 'at' in aim) return { ...result, look: aim.at }
        }
        const list = (wanted.focus === undefined ? [] : withThings(wanted.focus)).flatMap((id) => {
          const found = must(id)
          if (found.kind !== 'circuit') return [found]
          // A fuse is seen by what hangs on it.
          const { outlets } = powerOf(draft).circuits.find((one) => one.circuit!.id === found.id)!
          if (!outlets.length) throw fail(`nothing hangs on the circuit ${found.id} yet`)
          result.lines ??= true
          return outlets.map((one) => must(one))
        })
        const [first, ...rest] = list
        // Its focus never takes the camera to another floor, nor the roof away.
        if (free) {
          if (first?.kind === 'line') result.lines ??= true
          return { ...result, focus: first!.id, ...(rest.length && { around: rest.map((f) => f.id) }) }
        }
        if (first?.kind === 'floor') result.view ??= first.id
        else if (first && first.kind !== 'house' && first.kind !== 'scene') {
          result.focus = first.id
          if (rest.length) result.around = rest.map((f) => f.id)
          // Things in a room show only on their floor, whatever view was asked for.
          if (!result.eyes) {
            if (first.kind === 'line') result.lines ??= true
            // A room can also be meant as the part of the house one sees from the garden.
            const inside = first.kind === 'object' || first.kind === 'line'
            if (inside || (first.kind === 'room' && result.view !== 'outside')) result.view = viewOf(draft, first)
            result.view ??= viewOf(draft, first)
          }
          if (first.kind === 'opening' && result.view === 'outside') result.from ??= outsideOf(first)
          if (first.kind === 'underlay') result.from ??= 'above'
        }
        if (wanted.alone === true) {
          if (first?.kind !== 'object') throw fail('alone: only an object can be shown alone')
          return { focus: first.id, alone: true, view: viewOf(draft, first) }
        }
        if (!result.view && !result.from && !result.focus && !result.eyes) return result
        if (!result.eyes) result.view ??= attempt(() => view.current())?.view ?? 'outside'
        return result
      }
      const surfaces = (ids: string[], before: House) => {
        if (!known) return []
        const now = store.filled(draft)
        const own = surfaceFaults(now, known, ids)
        if (before.materials === draft.materials) return own
        // A pattern that is gone was perhaps on things nobody touched. What follows "try" is another list then.
        const wrong = (text: string) => text.split('; try ')[0]
        const old = new Set(surfaceFaults(before, known).map(({ message }) => wrong(message)))
        return [...own, ...surfaceFaults(now, known).filter(({ message }) => !old.has(wrong(message)))]
      }
      const roomWarnings = (ids: string[], oldWarnings?: ReadonlySet<string>): Fault[] => {
        if (!props || running) return []
        const wanted = new Set(ids)
        return written.floors.flatMap(({ rooms }) =>
          rooms
            .filter(isFurnished)
            .flatMap((room) =>
              roomFaults(written, room, props, 'warning').filter(
                ({ message }) => wanted.has(room.id) || (oldWarnings !== undefined && !oldWarnings.has(message)),
              ),
            ),
        )
      }
      const warnings = (
        ids: string[],
        before = start,
        oldWarnings: ReadonlySet<string> = startRoomWarnings,
        extraPlan: readonly Warning[] = planProblems,
      ): Warning[] => {
        const all = [
          ...extraPlan,
          ...asWarnings(roomWarnings(ids, oldWarnings)),
          ...asWarnings(faultsAfter(before, draft, ids)),
          ...asWarnings(blockedWays(before, draft, ids)),
          ...stairsToNowhere(before, draft).map((message): Warning => ({ kind: 'stairs', message })),
          ...asWarnings(longFaults(before, draft, ids)),
          ...asWarnings(surfaces(ids, before)),
        ]
        return [...new Map(all.map((one) => [one.message, one])).values()]
      }
      const isRoomFresh = (house: WrittenHouse, floor: Floor, room: Room): boolean => {
        const key = roomKey(house, floor, room)
        const entry = furnished.get(room.id)
        if (entry) return entry.key === key
        return false
      }
      const furnishTargets = (arg: unknown): { floor: Floor; room: Room }[] => {
        if (arg === undefined || arg === null)
          return written.floors.flatMap((floor) => floor.rooms.filter(isFurnished).map((room) => ({ floor, room })))
        const ids = new Set(idsOf(arg, 'room'))
        return written.floors.flatMap((floor) =>
          floor.rooms.filter((room) => ids.has(room.id) && isFurnished(room)).map((room) => ({ floor, room })),
        )
      }
      /** Rooms whose sockets are named by `changes` of `targets`: included in the run so cross-room plugs validate. */
      const plugDeps = (targets: { floor: Floor; room: Room }[]): { floor: Floor; room: Room }[] => {
        const seen = new Set(targets.map(({ room }) => room.id))
        const wanted = targets.flatMap(({ room }) =>
          Object.values(room.changes ?? {}).flatMap((change) =>
            change !== 'none' && typeof change.outlet === 'string' ? [change.outlet] : [],
          ),
        )
        if (!wanted.length) return []
        return written.floors.flatMap((floor) =>
          floor.rooms
            .filter(
              (room) => !seen.has(room.id) && isFurnished(room) && wanted.some((id) => id.startsWith(idIn(room, ''))),
            )
            .map((room) => ({ floor, room })),
        )
      }
      const targetedHouse = (rooms: { floor: Floor; room: Room }[]): WrittenHouse => {
        const keep = new Set(rooms.map(({ room }) => room.id))
        return {
          ...written,
          floors: written.floors.map((floor) => ({
            ...floor,
            rooms: floor.rooms.map((room) => {
              if (keep.has(room.id) || !isFurnished(room)) return room
              const { from: _, options: __, seed: ___, changes: ____, ...plain } = room
              return plain
            }),
          })),
        }
      }
      const furnishKey = (rooms: { floor: Floor; room: Room }[]) => {
        const propObjects = written.objects.filter(({ from }) => from !== undefined)
        return keyOf(
          propEnv(written),
          propObjects,
          rooms.map(({ floor, room }) => [roomKey(written, floor, room), room.changes ?? null]),
        )
      }
      const measureRoom = (id: unknown, measure: (house: FilledHouse, room: string) => number): number => {
        const roomId = must(id, 'room').id
        const found = find(written, roomId, 'room')
        if (found && isFurnished(found.item)) {
          if (!isRoomFresh(written, found.floor, found.item)) {
            const how =
              options.props && !running
                ? `call furnish("${roomId}") first`
                : 'rooms with from are furnished after the program runs'
            const why = furnished.has(roomId) ? 'changed since it was furnished' : 'is not furnished yet'
            throw new Error(`room "${roomId}" ${why}: ${how}`)
          }
        }
        return measure(draft as FilledHouse, roomId)
      }
      const asOp = (type: unknown, fields: unknown, to: unknown) => {
        const item: Bag = { ...(isBag(fields) ? fields : {}) }
        if (!['wall', 'room', 'zone', 'floor', 'circuit', 'underlay'].includes(String(type))) item.type = type
        else item.kind = type
        // `at` is where an opening is on its wall; for everything else people mean the position.
        if (Array.isArray(item.at)) {
          item.position = item.at
          delete item.at
        }
        const list = {
          gable: 'roofs',
          hip: 'roofs',
          shed: 'roofs',
          flat: 'roofs',
          mansard: 'roofs',
          gambrel: 'roofs',
          barrel: 'roofs',
          zone: 'zones',
          floor: 'floors',
          circuit: 'circuits',
        }
        const line = (LINE_TYPES as readonly unknown[]).includes(type)
        const goal = to ?? (line ? 'lines' : list[type as keyof typeof list])
        return { op: 'add', ...(goal !== undefined && { to: isBag(goal) ? goal.id : goal }), item }
      }

      const lists = Object.fromEntries(
        Object.entries(LISTS).map(([name, kind]) => [
          name,
          lazy(() => entries(draft).flatMap((e) => (e.kind === kind ? [thing(draft, e)] : []))),
        ]),
      )
      const functions = () => ({
        house: {
          ...lists,
          films: lazy(() => structuredClone(written.films ?? [])),
          get: (id: unknown) => {
            const build = buildOf(id)
            return build
              ? { ...aboutBuild(written, build), code: written.sources![build.from]! }
              : thing(draft, must(id))
          },
          text: (part: unknown) =>
            guard(() =>
              part === 'furniture'
                ? [...furnitureLines(furniture?.list() ?? []), ...patternLines(options.patterns?.list() ?? [])].join(
                    '\n',
                  )
                : describeHouse(
                    draft,
                    part === undefined || part === null ? undefined : String(isBag(part) ? part.id : part),
                  ),
            ),
        },
        ...(!running && {
          restyle: prepared(
            (id: unknown, fields: unknown) => {
              const result = inThis(styled).get(keyOf(id, fields))!
              pieceProps = { env: propEnv(result.house), of: result.of }
              change(result.house)
              for (const one of result.changed) changed.add(one)
            },
            async ({ args: [id, fields], signal }) => {
              if (!isBag(fields)) throw fail('restyle(id, {color, material, era}): give at least one of these')
              const key = keyOf(id, fields)
              const cache = inThis(styled)
              await new Promise<void>((go) => setTimeout(go, 0))
              if (cache.has(key)) return
              try {
                const before = pieceProps ?? (ran && { of: ran })
                cache.set(key, await restyleObject(written, must(id, 'object').id, fields, { read, signal, before }))
              } catch (error) {
                throw error instanceof Error ? fail(error.message) : error
              }
            },
          ),
          build: building(
            ([id, fields]) => {
              // Without fields it is read, if it is there.
              if (fields !== undefined) return [String(id), buildFields(fields) ?? {}]
              const build = buildOf(id)
              return build && [build.id, undefined]
            },
            (id: unknown, fields: unknown) => {
              if (id === undefined) return (written.builds ?? []).map((one) => one.id)
              if (fields === undefined) return readBuild(id)
              return guard(() => takeBuild([String(id), buildFields(fields) ?? {}]))
            },
          ),
        }),
        set: building(
          (args) => (isForBuild(args) ? [buildOf(args[0])!.id, buildFields(args[1])!] : undefined),
          (ids: unknown, fields: unknown) => {
            if (isForBuild([ids, fields])) return void takeBuild([buildOf(ids)!.id, buildFields(fields)!])
            if (!isBag(fields)) throw fail('set(id, fields): the fields to change are missing')
            const { at, ...rest } = fields
            const list = idsOf(ids)
            // A filter may find nothing.
            if (!list.length) return
            edit(
              list.map((id) => ({
                op: 'set',
                id,
                item: Array.isArray(at) ? { ...rest, position: at } : fields,
              })),
            )
          },
        ),
        add: (type: unknown, fields: unknown, to: unknown) => {
          if (typeof type !== 'string') throw fail('add(type, fields, to): the type is missing')
          try {
            return edit([asOp(type, fields, to)])[0]
          } catch (error) {
            const topic = type === 'underlay' ? type : (LINE_TYPES as readonly string[]).includes(type) && 'lines'
            if (!topic || !(error instanceof Error)) throw error
            throw fail(`${error.message}; guide("${topic}") has the rules`)
          }
        },
        ...(props && {
          prop: (ref: unknown) =>
            guard(() => {
              const there = find(draft, String(ref))
              const { from, ...how }: NamedProp = there ? (there.item as HouseObject) : { from: String(ref) }
              if (from === undefined || (there && there.kind !== 'object'))
                throw new Error(`"${String(ref)}" is in the house, but not from a file: house.get(id) has what it is`)
              const found = props({ from, ...how })
              if (!found?.parts)
                throw new Error(
                  `the file "${from}" ${found?.faults.find(({ severity }) => severity === 'error')?.message ?? 'was never read'}`,
                )
              const { parts, controls, name, lift } = found
              return { name, size: partsSize(parts).map(round), lift, controls: settable(controls) }
            }),
          suiteInfo: prepared(
            (name: unknown, opts: unknown) =>
              guard(() => {
                if (typeof name !== 'string' || !name.trim())
                  throw new Error('suiteInfo(name, options?): the suite name is missing')
                return suiteInfoCache.get(keyOf(name, opts))!
              }),
            async ({ args: [name, opts], signal }) => {
              await new Promise<void>((go) => setTimeout(go, 0))
              if (typeof name !== 'string' || !name.trim())
                throw fail('suiteInfo(name, options?): the suite name is missing')
              const key = keyOf(name, opts)
              if (suiteInfoCache.has(key)) return
              try {
                const info = await suiteInfo(
                  name,
                  isBag(opts) ? opts : {},
                  {},
                  { read, signal, materials: written.materials },
                )
                suiteInfoCache.set(key, info)
              } catch (error) {
                throw error instanceof Error ? fail(`suiteInfo: ${error.message}`) : error
              }
            },
          ),
          addSuite: prepared(
            (name: unknown, req: unknown) =>
              guard(() => {
                if (typeof name !== 'string' || !name.trim())
                  throw new Error('addSuite(name, placeOrOptions): the suite name is missing')
                const placed = suitePlaceCache.get(draft)?.get(keyOf(name, req))
                if (!placed) throw new Error(`addSuite: suite "${name}" could not be placed`)
                if (!placed.ok) throw new Error(`addSuite: ${placed.reason ?? `suite "${name}" does not fit`}`)
                const env = propEnv(placed.house)
                const prev = pieceProps?.env === env ? pieceProps.of : undefined
                const merged: FindProp = (obj) => placed.of(obj) ?? prev?.(obj)
                pieceProps = { env, of: merged }
                change(placed.house)
                for (const id of placed.ids) changed.add(id)
                return { ids: placed.ids, dropped: placed.dropped }
              }),
            async ({ args: [name, req], signal }) => {
              await new Promise<void>((go) => setTimeout(go, 0))
              if (typeof name !== 'string' || !name.trim())
                throw fail('addSuite(name, placeOrOptions): the suite name is missing')
              let map = suitePlaceCache.get(draft)
              if (!map) suitePlaceCache.set(draft, (map = new Map()))
              const key = keyOf(name, req)
              if (map.has(key)) return
              const currentOf = pieceProps?.env === propEnv(written) ? pieceProps.of : ran
              try {
                // Pass `filledHouse: draft` so `*.house.ts` keeps rooms empty while interactive `run` sees furnished rooms.
                const placed = await placeSuite(
                  written,
                  name,
                  req as SuiteRequest | Places,
                  {},
                  { read, signal, filledHouse: draft, ...(currentOf && { before: { of: currentOf } }) },
                )
                map.set(key, placed)
              } catch (error) {
                throw error instanceof Error ? fail(`addSuite: ${error.message}`) : error
              }
            },
          ),
        }),
        mark: () => {
          marks.push({
            written,
            draft,
            furnished: new Map(furnished),
            pieceProps,
            changed: new Set(changed),
            patterned: new Set(patterned),
            hints: new Set(hints),
            planProblems: [...planProblems],
            pictures: [...pictures],
            shown,
            selected: selected && [...selected],
            tries: [...tries],
            films: [...films],
            filmed: new Map(filmed),
            keptAt: new Map(keptAt),
            seeded: new Set(seeded),
          })
          return marks.length
        },
        back: (point: unknown) => {
          if (typeof point !== 'number' || !Number.isInteger(point) || point < 1 || point > marks.length)
            throw fail('back(mark): pass the mark that mark() returned')
          const saved = marks[point - 1]!
          written = saved.written
          draft = saved.draft
          furnished = new Map(saved.furnished)
          pieceProps = saved.pieceProps
          changed.clear()
          for (const id of saved.changed) changed.add(id)
          patterned.clear()
          for (const name of saved.patterned) patterned.add(name)
          hints.clear()
          for (const text of saved.hints) hints.add(text)
          planProblems = [...saved.planProblems]
          pictures.splice(0, pictures.length, ...saved.pictures)
          shown = saved.shown
          selected = saved.selected && [...saved.selected]
          tries.splice(0, tries.length, ...saved.tries)
          films.splice(0, films.length, ...saved.films)
          filmed.clear()
          for (const entry of saved.filmed) filmed.set(...entry)
          keptAt.clear()
          for (const entry of saved.keptAt) keptAt.set(...entry)
          seeded.clear()
          for (const id of saved.seeded) seeded.add(id)
        },
        freeFloor: (room: unknown) => guard(() => measureRoom(room, freeFloor)),
        emptySpot: (room: unknown) => guard(() => measureRoom(room, emptySpot)),
        // The rooms are furnished before the call returns: the program waits for it.
        ...(options.props &&
          !running && {
            furnish: prepared(
              (arg: unknown) => {
                const targets = furnishTargets(arg)
                if (!targets.length && !written.objects.some(({ from }) => from !== undefined)) return []
                const needed = [...targets, ...plugDeps(targets)]
                const entry = furnishCache.get(furnishKey(needed))!
                const candidateRoom: FindRoom = (house, item) => {
                  const hit = entry.rooms.get(item.id)
                  if (hit && isFurnished(item))
                    return {
                      ...hit.made,
                      faults: [...hit.made.faults, ...twice(house, item, hit.made)],
                      others: candidateRoom,
                    }
                  return othersFor(entry.of)(house, item)
                }
                const candidate: FindProp = Object.assign((object: NamedProp) => entry.of(object), {
                  room: candidateRoom,
                })
                // Validate against `written` (not `targeted`) so cross-room sockets and current house IDs are respected.
                for (const { room } of targets) {
                  const [wrong] = roomFaults(written, room, candidate, 'error')
                  if (wrong) throw fail(`furnish: ${wrong.message}`)
                }
                for (const { room } of targets) {
                  const hit = entry.rooms.get(room.id)
                  if (hit) furnished.set(room.id, { key: hit.key, made: hit.made, of: entry.of })
                  seeded.delete(room.id)
                }
                pieceProps = { env: entry.env, of: entry.of }
                draft = whole(written)
                // Compute IDs against current `written` so IDs belonging to the house itself are never reported as room things.
                return targets.flatMap(({ room }) => {
                  const made = roomOf(written, room)
                  return made ? thingsOf(written, room, made).things.map((one) => one.id) : []
                })
              },
              async ({ args: [arg], signal }) => {
                // A break before each: without one a cached loop goes on past the time limit.
                await new Promise<void>((go) => setTimeout(go, 0))
                const targets = furnishTargets(arg)
                if (!targets.length && !written.objects.some(({ from }) => from !== undefined)) return
                const needed = [...targets, ...plugDeps(targets)]
                const key = furnishKey(needed)
                if (furnishCache.has(key)) return
                const targeted = targetedHouse(needed)
                try {
                  const of = await propRunner(targeted, read!, { signal })([], furnishOf ?? ran, targeted)
                  furnishOf = of
                  const rooms = new Map<string, { key: string; made: Furnished }>()
                  for (const { floor, room } of needed) {
                    const made = of.room?.(targeted, room)
                    if (made) rooms.set(room.id, { key: roomKey(written, floor, room), made })
                  }
                  furnishCache.set(key, { env: propEnv(written), of, rooms })
                } catch (error) {
                  throw error instanceof Error ? fail(`furnish: ${error.message}`) : error
                }
              },
            ),
          }),
        power: (part: unknown) =>
          guard(() => {
            if (part === undefined || part === null) return powerText(draft)
            return powerText(draft, must(part, 'circuit', 'room').id)
          }),
        arc,
        arcPoints,
        offset,
        cutAll: (parts: unknown, cuts: unknown) => {
          const { parts: now, whole } = cutAll(parts, cuts)
          const text = wholeText(whole)
          if (text) hints.add(`${text}.`)
          return now.flat()
        },
        quantities: () => guard(() => quantities(draft)),
        underlay: () => UNDERLAY_GUIDE,
        move: (id: unknown, stations: unknown, options: unknown) =>
          guard(() => {
            if (id === undefined) return movesGuide(examples)
            const thing = must(id, 'object').id
            const last = tries.at(-1)?.motion
            const again = last?.tracks.findIndex((track) => track.id === thing) ?? -1
            // The same thing again is another try; what was carried before it stays.
            const kept = again < 0 ? last : { ...last!, tracks: last!.tracks.slice(0, again) }
            const before = kept?.tracks.length ? kept : undefined
            const start = before ? lengthOf(before) + 0.6 : 0
            const tried = tryOut(draft, withTrack(draft, before, thing, stations, start, options))
            // Further things of the same way are no other try.
            if (last && again < 0) tries.pop()
            tries.push(tried)
            if (tries.length > MAX_TRIES) tries.shift()
            return report(draft, tried, tried.motion.tracks.length - 1)
          }),
        guide: (name: unknown) => guard(() => guideText(name, examples)),
        film: (shots: unknown, options: unknown) =>
          guard(() => {
            if (shots === undefined) return filmGuide(examples)
            const show = (tried: FilmTry, text: string) => {
              films.push({ ...tried, text })
              if (films.length > MAX_TRIES) films.shift()
            }
            // One of the house's own: played as the house is now, or forgotten.
            if (typeof shots === 'string') {
              const one = findKept(written, shots)
              if (!one) {
                const names = (written.films ?? []).map(({ id }) => id).join(', ')
                throw new Error(`The house keeps no film "${shots}"${names ? `; it has ${names}` : ''}`)
              }
              // A copy: the program changes what it gets.
              const own = structuredClone({
                shots: one.shots,
                things: one.things ?? [],
                in: one.in ?? 0,
                out: one.out ?? 0,
              })
              if (options === null) {
                change(dropFilm(written, one.id))
                filmed.set(one.id, `film "${one.id}" forgotten`)
                return `Forgot the film ${one.id}.`
              }
              const { film, remarks, error } = tryKept(draft, one)
              if (!film) {
                const text = `The film ${one.id} ("${one.name}") can't be read against the house as it is now: ${error}. Change its shots and keep it again under the same name, or film("${one.id}", null).`
                return { good: false, text, id: one.id, name: one.name, ...own }
              }
              const told = filmReport(draft, { film, remarks }, own.things)
              const { id, name } = one
              show({ film, remarks, written: structuredClone(own), name, kept: { id, name } }, told.text)
              return { ...told, id: one.id, name: one.name, ...own }
            }
            const film = readFilm(draft, shots, options, { motion: tries.at(-1)?.motion, before: start })
            const tried: FilmTry = tryFilm(draft, film)
            // As readFilm takes them: everything in one object, or the options beside the shots.
            const said = isBag(shots) && shots.shots !== undefined ? shots : isBag(options) ? options : {}
            const { things, keep, name = keep } = said
            if (typeof name === 'string' && name.trim()) tried.name = name.trim()
            const told = filmReport(draft, tried, things === undefined ? [] : [things].flat())
            const own = writtenOf(draft, shots, options, film)
            if (own) tried.written = own
            if (keep !== undefined && keep !== false) {
              if (typeof keep !== 'string' || !keep.trim())
                throw new Error('keep: the name the film is kept under, such as "Tour of the garden"')
              if (!own)
                throw new Error(
                  'This film lives from its program (follow, way: true or from: "before") and can\'t be kept with the house',
                )
              const { house: next, id } = keepFilm(written, own, keep)
              change(next)
              filmed.set(id, `film "${id}" kept`)
              keptAt.set(id, draft)
              tried.kept = { id, name: keep.trim() }
              show(tried, told.text)
              return { ...told, kept: id }
            }
            show(tried, told.text)
            return told
          }),
        remove: (ids: unknown) => {
          const list = idsOf(ids)
          if (list.length) edit(list.map((id) => ({ op: 'remove', id })))
        },
        pattern: (name: unknown, fields: unknown) =>
          guard(() => {
            if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/i.test(name)) {
              throw new Error('pattern(name, {svg, size}): the name is letters, digits and "-"')
            }
            const old = draft.materials[name]
            // One of the person's own patterns comes into this house
            const own = options.patterns?.find(name)
            if (isBag(fields) && fields.own === true) {
              if (!own) throw new Error(`They have no pattern "${name}"; house.text("furniture") lists them`)
              const brought = bringOwn(written, own)
              change(brought.house)
              patterned.add(brought.name)
              return brought.name
            }
            if (own && !old && fields === undefined) {
              change(bringOwn(written, own).house)
              patterned.add(own.id)
              return svgOf(own.material.image)
            }
            if (own && old && own.id === name && !ownOf(draft, name, [own])?.now) {
              hints.add(
                `"${name}" is an earlier look of their pattern "${own.name}" in this house. As it looks now: pattern("${name}", {own: true}) brings it and gives its name here.`,
              )
            }
            const named = (old && 'from' in old) || (options.files && (!old || isFileName(old.image)))
            if (old && !isPattern(old.image) && !named) {
              throw new Error(`"${name}" is a photo of the real house: give the pattern another name`)
            }
            if (fields === undefined) {
              if (!old) throw new Error(`There is no pattern "${name}"`)
              return old.image && isPattern(old.image) ? svgOf(old.image) : { ...old }
            }
            const materials = { ...draft.materials }
            if (fields === null) delete materials[name]
            else {
              const { svg, image, size = old?.size ?? [1, 1], roughness = old?.roughness } = isBag(fields) ? fields : {}
              const file = options.files && svg === undefined && typeof image === 'string' ? image : undefined
              if (file !== undefined && !isFileName(file)) {
                throw new Error(`image must be the name of a file, not an address: ${file.slice(0, 60)}`)
              }
              if (file === undefined && typeof svg !== 'string') {
                throw new Error(
                  'pattern(name, {svg, size: [width, height] in metres, roughness}): the svg is missing; guide("patterns") has the rules',
                )
              }
              const picture = file ?? patternImage(svg as string)
              const material: PhotoMaterial = {
                image: picture,
                size: size as P2,
                ...(old?.image !== undefined && keptLook(old, picture)),
              }
              if (typeof roughness === 'number') material.roughness = roughness
              materials[name] = material
            }
            const next = { ...written, materials }
            // One that is gone may leave things behind that can't do without it.
            const known = fields === null ? validateHouse(written) : []
            const problem = validateHouse(next).find((text) =>
              fields === null ? !known.includes(text) : text.startsWith(`material "${name}"`),
            )
            if (problem) throw new Error(fields === null ? `pattern "${name}" is still needed: ${problem}` : problem)
            change(next)
            patterned.add(name)
          }),
        edit,
        moveWall: (ids: unknown, metres: unknown, options: unknown) => {
          const { ops, notes } = guard(() => {
            // What a room furnishes itself with goes to its new walls by itself.
            const own = new Set(written.objects.map(({ id }) => id))
            const list = idsOf(ids, 'wall')
            return moveWall(draft, list, metres as number, isBag(options) ? options : {}, (id) => own.has(id))
          })
          const done = edit(ops)
          for (const text of notes) hints.add(`moveWall: ${text}.`)
          return done
        },
        growPlan: prepared(
          (fields: unknown = {}) =>
            guard(() => {
              const { house, problems } = planned.get(keyOf(fields))!
              if (!house) throw new Error(`growPlan: ${problems[0]!.message}. See guide("rooms")`)
              const next: WrittenHouse = { ...structuredClone(house), name: written.name }
              for (const { id, kind } of [...entries(written), ...entries(next)])
                if (kind !== 'house' && kind !== 'scene') changed.add(id)
              planProblems = problems.map(({ message }): Warning => ({ kind: 'plan', message }))
              furnished.clear()
              change(next)
              return next.floors.flatMap((floor) => floor.rooms.map((room) => room.id))
            }),
          async ({ args: [fields = {}] }) => {
            // A break before each: without one a loop of these goes on past the time limit, and the page stands still.
            await new Promise<void>((go) => setTimeout(go, 0))
            const key = keyOf(fields)
            if (planned.has(key)) return
            guard(() => planned.set(key, growPlan(fields as PlanWishes)))
          },
        ),
        planRooms: (fields: unknown) => guard(() => planRooms(fields as PlanWishes)),
        planLayout: (fields: unknown) => guard(() => planLayout(fields as PlanWishes)),
        checkLayout: (layout: unknown) => guard(() => checkLayout(layout as PlanLayout)),
        scorePlan: (layout: unknown, rooms: unknown, options: unknown) =>
          guard(() => scorePlan(layout as PlanLayout, rooms as PlanAssignment, options as PlanOptions | undefined)),
        drawPlan: prepared(
          (layout: unknown, rooms: unknown, options: unknown) =>
            guard(() => {
              const found = drawnPlans.get(keyOf(layout, rooms, options))!
              if (!found.house) throw new Error(`drawPlan: ${found.problems[0]!.message}. See guide("rooms")`)
              const next: WrittenHouse = { ...structuredClone(found.house), name: written.name }
              for (const { id, kind } of [...entries(written), ...entries(next)])
                if (kind !== 'house' && kind !== 'scene') changed.add(id)
              planProblems = found.problems.map(({ message }): Warning => ({ kind: 'plan', message }))
              furnished.clear()
              change(next)
              const messages = found.problems.map(({ message }) => message)
              return { rooms: next.floors.flatMap((floor) => floor.rooms.map((room) => room.id)), problems: messages }
            }),
          async ({ args: [layout, rooms, options] }) => {
            const key = guard(() => keyOf(layout, rooms, options))
            if (drawnPlans.has(key)) return
            await new Promise<void>((go) => setTimeout(go, 0))
            drawnPlans.set(
              key,
              drawPlan(layout as PlanLayout, rooms as PlanAssignment, options as PlanOptions | undefined),
            )
          },
        ),
        shell: (fields: unknown) =>
          guard(() => {
            const house = shellHouse(written.name, fields)
            const [wrong] = validateHouse(house)
            if (wrong) throw new Error(`shell: ${wrong}`)
            for (const { id, kind } of [...entries(written), ...entries(house)])
              if (kind !== 'house' && kind !== 'scene') changed.add(id)
            planProblems = []
            furnished.clear()
            change(house)
            return house.floors[0]!.rooms[0]!.id
          }),
        // The planning comes before the call, in short steps: the program waits for it, and the page can draw.
        growRooms: prepared(
          (raw: unknown) =>
            guard(() => {
              const fields = raw === undefined ? {} : raw
              if (!isBag(fields))
                throw new Error('growRooms: give fields such as {bedrooms: 2, seed: 1}. See guide("rooms")')
              const { house, notes, changed: diff } = grown.get(keyOf(written, fields))!
              if (props) refuseBroken(written, { house, changed: diff }, props)
              for (const id of diff) {
                changed.add(id)
                furnished.delete(id)
              }
              planProblems = notes.map((text): Warning => ({ kind: 'plan', message: `growRooms: ${text}` }))
              change(house)
              return house.floors.flatMap((floor) => floor.rooms.map((room) => room.id))
            }),
          async ({ args: [raw], signal }) => {
            // A break before each: without one a cached loop goes on past the time limit.
            await new Promise<void>((go) => setTimeout(go, 0))
            const fields = raw === undefined ? {} : raw
            if (!isBag(fields)) throw fail('growRooms: give fields such as {bedrooms: 2, seed: 1}. See guide("rooms")')
            const key = keyOf(written, fields)
            if (grown.has(key)) return
            try {
              const result = await new Turns(signal).run(growRooms(written, fields))
              // Compute changed IDs against the exact `written` used to plan so cached replays don't mark untouched items.
              const old = new Map(entries(written).map(({ id, item }) => [id, item as object]))
              const diff: string[] = []
              for (const { id, kind, item } of entries(result.house)) {
                if (old.get(id) !== item && kind !== 'house' && kind !== 'floor') diff.push(id)
                old.delete(id)
              }
              for (const id of old.keys()) diff.push(id)
              grown.set(key, { ...result, changed: diff })
            } catch (error) {
              throw error instanceof Error ? fail(`growRooms: ${error.message}. See guide("rooms")`) : error
            }
          },
        ),
        addStorey: (fields: unknown) =>
          inSteps('addStorey', () => {
            // What a room furnishes itself with goes around the stairs by itself.
            const own = new Set(written.objects.map(({ id }) => id))
            return addStorey(draft, (fields ?? {}) as NewStorey, (id) => own.has(id))
          }),
        addRoom: (fields: unknown) => inSteps('addRoom', () => addRoom(draft, fields as NewRoom)),
        split: (room: unknown, fields: unknown) =>
          inSteps('split', () => splitRoom(draft, must(room, 'room').id, fields as Division)),
        join: (room: unknown, other: unknown, fields: unknown) =>
          inSteps('join', () =>
            joinRooms(draft, must(room, 'room').id, must(other, 'room').id, isBag(fields) ? fields : {}),
          ),
        check: (what: unknown, fields: unknown) =>
          guard(() => {
            const tried = (op: Bag) => apply([op]).warnings
            const asNew = () => tried(asOp(what, fields, undefined))
            const own = isBag(what) || find(draft, String(what), 'object')
            if (!own) return asNew()
            if (!Object.keys(isBag(fields) ? fields : {}).length) return placementWarnings(draft, idsOf(what))
            const asIs = () =>
              tried({
                op: 'set',
                id: must(what, 'object').id,
                item: Array.isArray((fields as Bag)?.at)
                  ? { ...(fields as Bag), position: (fields as Bag).at, at: undefined }
                  : fields,
              })
            // The first chair is called "chair": whoever says that and a place means another one.
            const wrong = isBag(what) ? undefined : attempt(asNew)
            if (!wrong) return asIs()
            if (wrong.length && attempt(asIs)?.length === 0) {
              hints.add(
                `check("${String(what)}", …) was about a new one, next to the one that is there; to move that: check({id: "${String(what)}"}, …)`,
              )
            }
            return wrong
          }),
        problems: (what: unknown) => {
          // A thing from `house` has a kind, too: that of the thing.
          const asked = isBag(what) && Object.keys(what).every((key) => key === 'id' || key === 'kind')
          const { id, kind } = asked ? what : { id: what, kind: undefined }
          if (kind !== undefined && !WARNING_KINDS.some((one) => one === kind)) {
            throw fail(`problems: kind must be one of ${WARNING_KINDS.join(', ')}, not ${JSON.stringify(kind)}`)
          }
          const texts = (all: Warning[]) =>
            all.filter((one) => kind === undefined || one.kind === kind).map(({ message }) => message)
          if (id !== undefined) {
            const ids = idsOf(id)
            const inRooms = ids.flatMap((one) => {
              const found = find(draft, one, 'room')
              return found ? objectsIn(draft, found.floor, found.item).map(({ id }) => id) : []
            })
            const placeIds = [...new Set([...ids, ...inRooms])]
            const looks = known ? surfaceFaults(store.filled(draft), known, ids) : []
            return texts(
              asWarnings([
                ...roomWarnings(ids),
                ...placementFaults(draft, placeIds),
                ...buildingFaults(draft, undefined, ids),
                ...looks,
              ]),
            )
          }
          // Nothing is changed yet: it is about the last change, of which the agent may have heard only a part. Not when
          // the house is another one since then, by the person's hand or by "undo".
          if (written !== before || last?.after !== before) return texts(warnings([...changed]))
          return texts([...last.files, ...warnings(last.ids, last.before, last.oldRoomWarnings, last.planProblems)])
        },
        look: (value: unknown) => {
          if (pictures.length >= MAX_PICTURES) throw fail(`at most ${MAX_PICTURES} pictures in one program`)
          pictures.push(target(value))
        },
        show: (value: unknown) => {
          const given = target(value)
          if (given.at) throw fail('show: at is for look; a film of one key takes the person to such a place')
          const { from, ...now } = attempt(() => view.current()) ?? {}
          // A plan is seen from above: another way of looking leads out of that.
          const side = given.mode && from === 'above' ? undefined : from
          shown = given.view || given.eyes ? given : { ...now, ...(side && { from: side }), ...given }
        },
        select: (ids: unknown) => {
          if (!view.select) throw fail('select: there is nothing to select in here; leave it out')
          selected = [...new Set(idsOf(ids, ...SELECTABLE))]
        },
      })
      const run = () =>
        running
          ? running.run(functions())
          : runProgram(String(code ?? ''), functions, { foreign: options.foreign, timeout })
      const allFurnished = (house: WrittenHouse): boolean => {
        const env = propEnv(house)
        // Pieces must be evaluated in the current surroundings (floor heights, looks).
        if (pieceProps?.env !== env && !(ran && heardEnv === env)) return false
        if (house.objects.some((one) => one.from !== undefined && !findPieceAt(one, env))) return false
        for (const floor of house.floors)
          for (const room of floor.rooms) if (isFurnished(room) && !isRoomFresh(house, floor, room)) return false
        return true
      }
      /** Everything it asked for has run, for rooms as high as they are now and in their looks. */
      const isKnown = () =>
        !refit.isOpen &&
        !unknown.length &&
        (!hasNamed(written) || !runNamed || (ran && isAlike(written, heard)) || (!running && allFurnished(written)))
      const isFinalError = (error: unknown) =>
        error instanceof ProgramError &&
        (error.endless ||
          error.message.includes('call furnish(') ||
          error.message.includes('are furnished after the program runs') ||
          (!unknown.length &&
            !refit.isOpen &&
            (error.message.includes(': furnish: ') ||
              error.message.includes(': growRooms: ') ||
              error.message.includes(': addSuite: ') ||
              error.message.includes(': suiteInfo: '))))
      /** How large a prop is, is only known once it has run: then the program begins anew. */
      const { value, logs } = await (async () => {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          try {
            const result = await run()
            if (isKnown()) return result
          } catch (error) {
            // What took too long, or asked for an unfurnished room, would fail the same way again.
            if (isKnown() || isFinalError(error)) throw error
          }
          heard = written
          heardEnv = propEnv(heard)
          heardRoomKeys = roomKeysMap(heard)
          await refit.make()
          if (runNamed && (unknown.length || hasNamed(heard))) {
            // Always run through `runNamed` (seeded with `furnishOf` so `runHouse` reuses cached rooms without dropping `prop()`s).
            ran = await runNamed(unknown.splice(0), furnishOf ?? ran ?? old, running ? unfurnished(heard) : heard)
          }
          furnished = new Map(initialFurnished)
          pieceProps = ran ? { env: heardEnv, of: ran } : undefined
          change(before)
          for (const list of [changed, patterned, hints, seeded, filmed, keptAt]) list.clear()
          for (const list of [pictures, tries, films, marks]) list.length = 0
          planProblems = []
          shown = selected = undefined
        }
        throw new Error(
          'Nothing was changed: the program names other props, other options, looks or heights of floors each time it runs.',
        )
      })()
      if (props && !running && written !== before)
        refuseBroken(before, { house: written, changed: [...changed] }, props)
      if (!running && pieceProps && pieceProps.env === propEnv(written) && pieceProps.of !== ran) ran = pieceProps.of
      if (!active()) throw new Error('Nothing was done: the person has opened another house. Stop here.')
      if (store.house !== before)
        throw new Error('Nothing was changed: the person changed the house just now. Run it again.')

      options.onIdeas?.(ideasIn(next))
      const lines: string[] = []
      const ids = [...changed].filter((id) => find(draft, id))
      if (changed.size || patterned.size || filmed.size) {
        const summary = [
          ...summarize(before, written, [...changed]),
          ...filmed.values(),
          ...[...patterned].map(
            (name) =>
              `pattern "${name}" ${draft.materials[name] ? (isPattern(draft.materials[name].image) ? 'drawn' : 'set') : 'gone'}`,
          ),
        ]
        const problems = warnings([...changed])
        const names = Object.keys(draft.materials).filter((name) => draft.materials[name] !== before.materials[name])
        store.commit(written, typeof label === 'string' && label ? label : summary.join('; '), undefined, before)
        kept = store.house
        last = {
          before: start,
          after: kept,
          ids: [...changed],
          files: [],
          oldRoomWarnings: startRoomWarnings,
          planProblems: [...planProblems],
        }
        lines.push(summary.length ? 'Done.' : 'Everything is as it was.', ...shorten(summary))
        if (options.files) {
          const found = await troubleOf(options.files, written)
          const about = found.filter((text) => names.some((name) => text.startsWith(`material "${name}":`)))
          last.files = about.map((message): Warning => ({ kind: 'file', message }))
          problems.unshift(...last.files)
          if (!active()) return [{ type: 'text', text: lines.join('\n') }]
        }
        const many = problems.length > MOST_WARNINGS
        if (problems.length)
          lines.push(
            many ? `Check these, ${problems.length} in all:` : 'Check these:',
            ...warningLines(problems).map((w) => `- ${w}`),
          )
        if (many)
          lines.push(`return problems({kind: "${kindOfMost(problems)}"}) lists those of one kind, problems() all`)
        if (!isMeantSaid && problems.some((one) => mayBeMeant(draft, one))) {
          isMeantSaid = true
          hints.add(MEANT_HINT)
        }
        // The last correction is mostly something small; they want to see the whole.
        if (current !== wish()) [touched, current] = [new Set(), wish()]
        /** What there is to look at; time of day and weather are seen from everywhere. */
        const seen = ids.filter((id) => id !== 'scene')
        for (const id of ids) touched.add(id)
        // Only a hint: whoever wants a socket somewhere, or records those there are, needs no cable.
        const bare = withoutCable(draft, touched)
        if (bare.length)
          hints.add(
            `No cable goes to ${bare.slice(0, 12).join(', ')}${bare.length > 12 ? ` and ${bare.length - 12} more` : ''}. If the person wants power laid, add("power", {stops}) from the fusebox to each; else leave it.`,
          )
        // What the change did to the films that are kept with the house. In a large house looking a film over
        // takes seconds: there the app does it when the film is played again.
        const worth = changed.size > 0 && draft.objects.length <= LARGE_HOUSE
        const until = performance.now() + FILM_CHECKS
        for (const one of worth ? (written.films ?? []) : []) {
          if (performance.now() > until) break
          const since = keptAt.get(one.id) ?? start
          if (since === draft) continue
          const { film, remarks, error } = newlyInTheWay(since, draft, one)
          const again = `return film("${one.id}") shows it with its shots`
          if (!film && error) hints.add(`The kept film ${one.id} can't be read any more: ${error}. ${again}.`)
          else if (remarks.length)
            hints.add(
              `The kept film ${one.id} ("${one.name}") has something in its way now: ${remarkText(draft, remarks[0]!, one.things ?? [])}${remarks.length > 1 ? `, and ${remarks.length - 1} more` : ''}. ${again}.`,
            )
        }
        const now = attempt(() => view.current()) ?? {}
        const inView = now.view ?? 'outside'
        const parts = partsOf(start, draft, [...changed])
        // What no single view shows: where they are looking if something was changed there, else where most was.
        const part = parts.find((one) => one.view === inView) ?? parts[0]
        const inOne = part && (viewOfChanges(draft, part.ids) ?? { view: part.view })
        const about = [...touched].filter((id) => id !== 'scene' && find(draft, id))
        const whole = viewOfChanges(draft, about) ?? (parts.length > 1 ? viewOfChanges(draft, seen) : undefined)
        // Of a wish in several programs the whole, unless this one was about something else.
        const own = whole && seen.length && parts.some((one) => one.view === whole.view) ? whole : inOne
        // Other places than before are worth a look; a new color isn't.
        const old = new Map(start.objects.map((o) => [o.id, o]))
        const moved = seen.filter((id) => {
          const object = draft.objects.find((o) => o.id === id)
          return object ? whereabouts(object) !== whereabouts(old.get(id)) : !colorOnly(start, draft, id)
        })
        if (isSeen && !pictures.length && moved.length) {
          pictures.push(viewOfChanges(draft, moved) ?? own ?? { view: 'outside' })
          const looks = (o: HouseObject | undefined) => o && JSON.stringify([o.type, o.size, o.parts])
          const designed = moved.filter((id) => {
            const object = draft.objects.find((o) => o.id === id)
            // Of a row of stalls the whole says more than each of them.
            const isOne = !written.builds?.some((build) => id.startsWith(`${build.id}.`))
            return isOne && object?.type === 'custom' && looks(object) !== looks(old.get(id))
          })
          const most = MAX_PICTURES - pictures.length
          for (const id of designed.slice(0, most)) pictures.push({ focus: id, alone: true })
          const rest = designed.slice(most)
          if (rest.length) hints.add(`Not shown alone: ${rest.join(', ')}; look({focus: id, alone: true}) does it.`)
        }
        if (isSeen && !shown && own) {
          if (moved.length || own.view !== inView) shown = own
          // They are looking there already: for a color, or for what is gone, only if they don't see the place.
          else if (own.focus) attempt(() => view.reveal?.(own.focus!, 0))
          const elsewhere = parts.filter((one) => one.view !== own.view)
          const things = seen.map((id) => find(draft, id)!)
          // A new building is seen from outside with all that is in it.
          if (elsewhere.length && !(things.length && isBuilding(draft, things)))
            hints.add(
              `Changed where they don't look now: ${elsewhere.map((one) => `${one.view} (${listed(few(one.names))})`).join('; ')}. Tell them, or show(…) it.`,
            )
        }
      }
      if (shown && isSeen) {
        const target = shown
        const trouble = failure(() => view.show(target))
        lines.push(
          trouble === undefined
            ? `The person now sees: ${describeTarget(target)}`
            : `Their view could not be moved (${trouble}); what was changed stays changed.`,
        )
      }
      if (selected) {
        // Some of it may be gone: removed later in the program, or by the person meanwhile. By its id only, not its name.
        const now = store.house === kept ? draft : whole(store.house)
        const kinds: readonly string[] = SELECTABLE
        const ids = new Set(entries(now).flatMap(({ kind, id }) => (kinds.includes(kind) ? [id] : [])))
        const there = selected.filter((id) => ids.has(id))
        const trouble = failure(() => view.select?.(there))
        lines.push(
          trouble === undefined
            ? `The person now has selected: ${there.length > 12 ? `${there.length} things` : there.join(', ') || 'nothing'}`
            : `Nothing could be selected for them (${trouble}); what was changed stays changed.`,
        )
      }
      if (tries.length) {
        // The house may have changed after it, in the same program.
        const played = tries.flatMap(({ motion }) =>
          motion.tracks.every(({ id }) => draft.objects.some((o) => o.id === id)) ? [tryOut(draft, motion)] : [],
        )
        const last = played.at(-1)
        if (last) {
          // Somebody watching a film sees it there.
          const trouble = films.length ? undefined : failure(() => options.onMoves?.(played, wish()))
          const fits = !last.findings.some((one) => !one.tight)
          const name = last.motion.tracks.map((track) => track.id).join(', ')
          lines.push(
            films.length || trouble !== undefined
              ? `The way of ${name} ${fits ? 'gets through' : 'gets stuck'}.`
              : `The person now sees the way of ${name}, and that it ${fits ? 'gets through' : 'gets stuck'}.`,
          )
          // Whoever returns nothing hears it all the same.
          if (value === undefined || value === null)
            lines.push(...last.motion.tracks.map((_, i) => report(draft, last, i).text))
        }
      }
      if (films.length) {
        if (isSeen) lines.push('The person now sees the film.')
        if (value === undefined || value === null) lines.push(films.at(-1)!.text)
      }
      if (value !== undefined && value !== null) {
        lines.push(typeof value === 'string' ? value : JSON.stringify(value))
      }
      lines.push(...hints, ...logs)
      const content: Content[] = [{ type: 'text', text: lines.join('\n') || 'Done; nothing was changed or returned.' }]
      for (const picture of pictures) {
        // The person may have opened another house in the meantime.
        if (!active()) break
        const image = imageOf((await asked(() => view.capture(picture))) ?? '')
        if (!image) {
          content.push({ type: 'text', text: 'A picture could not be taken; go by the numbers.' })
          continue
        }
        content.push({
          type: 'text',
          text: [`Picture: ${captionOf(draft, picture)}`, ...troubleAt(draft, picture)].join('\n'),
        })
        content.push(image)
      }
      // The view has built the house by now, for the pictures; without one nobody waits for it.
      const drawn = changed.size && pictures.length && store.house === kept
      const weights = drawn ? attempt(() => view.weights?.()) : undefined
      const heavy = weights && weigh(draft, weights, [...changed])
      if (heavy) content.push({ type: 'text', text: heavy })
      if (films.length) {
        // The stills first: taking them while it runs would make it stop.
        const sheet = await asked(() => view.sheet?.(films.at(-1)!.film))
        const image = sheet && imageOf(sheet.picture)
        if (image) {
          const dark = sheet.dark.length
            ? ` Nearly black: ${sheet.dark.map((one) => (typeof one === 'string' ? one : `${one.name} (${one.time.toFixed(1)} s)`)).join(', ')}.`
            : ''
          content.push({
            type: 'text',
            text: `The film in stills, numbered shot.key with the second ("+": halfway to the next key, or the end of its hold).${dark}`,
          })
          content.push(image)
        }
        // Meanwhile the house may have become another one.
        if (active() && store.house === kept) failure(() => options.onFilms?.(films, wish()))
      }
      return content
    },
  }
}

/** Notes that are often about what somebody built so on purpose. */
const OFTEN_MEANT: WarningKind[] = ['door', 'window', 'stairs', 'overlap', 'height', 'hang']
/** As low as an opening in the ceiling, which flat stairs stand for. */
const NO_FLIGHT = 1

/**
 * Whether a note is about a piece of one's own, or about stairs nobody climbs: such a thing may be meant to be so. Of two that
 * are in each other either may be the one.
 */
function mayBeMeant(house: House, { kind, id, other }: Warning): boolean {
  if (!OFTEN_MEANT.includes(kind)) return false
  const things = house.objects.filter((one) => one.id === id || one.id === other)
  return things.some((one) => one.type === 'custom' || (isStairs(one.type) && objectSize(one)[2] < NO_FLIGHT))
}

/** The first kind there are several of: an example that says something. */
const kindOfMost = (warnings: Warning[]) =>
  WARNING_KINDS.find((kind) => warnings.filter((one) => one.kind === kind).length > 1) ?? warnings[0]!.kind

/** What is wrong with the files of a house that was changed already: whatever happens here is no reason to do it again. */
async function troubleOf(files: NonNullable<ToolOptions['files']>, house: House): Promise<string[]> {
  try {
    return fileProblems(house, await files(house))
  } catch (error) {
    return Object.keys(house.materials).map((name) => `material "${name}": the files can't be read: ${String(error)}`)
  }
}

/** So much that went along, or is elsewhere, is told by name. */
const MOST_NAMED = 6

/** What is gone with a thing that was removed and that the program did not name itself: nobody notices a lost window. */
function goneWith(before: House, after: House, { kind, id }: Found, named: ReadonlySet<string>): string {
  const left = new Set(entries(after).map((one) => one.id))
  const parts = entries(before).flatMap((one) => {
    const isIn =
      (kind === 'wall' && one.kind === 'opening' && one.wall.id === id) ||
      (kind === 'roof' && one.kind === 'roofItem' && one.roof.id === id) ||
      // That a floor had walls goes without saying.
      (kind === 'floor' &&
        ((one.kind === 'room' && one.floor.id === id) ||
          (['object', 'line', 'underlay'].includes(one.kind) && (one.item as { floor?: string }).floor === id)))
    return isIn && !left.has(one.id) && !named.has(one.id) ? [one.id] : []
  })
  return parts.length ? `, with ${listed(few(parts))}` : ''
}

/** The first of them, and how many more there are; one more is said as quickly as its name. */
const few = (names: string[]): string[] =>
  names.length > MOST_NAMED + 1 ? [...names.slice(0, MOST_NAMED), `${names.length - MOST_NAMED} more`] : names

/** What is different in the end, one line per thing, however often a program changed it on the way. */
function summarize(before: House, after: House, ids: string[]): string[] {
  const named = new Set(ids)
  return ids.flatMap((id) => {
    // By its id only: a new "bathroom" is not the "bath" that is called so.
    const [a, b] = [before, after].map((house) => {
      const found = find(house, id)
      return found?.id === id ? found : undefined
    })
    if (!b) return a ? [`removed ${id}${goneWith(before, after, a, named)}`] : []
    const item = (b.kind === 'object' ? asTold(after, b.item) : b.item) as unknown as Bag
    if (!a) {
      const where = item.position ? ` at ${brief(item.position)}` : ''
      const faces = b.kind === 'object' ? ` facing ${facing(b.item.rotation)}` : ''
      return [
        `added ${typeof item.type === 'string' && item.type !== id ? `${item.type} ` : ''}"${id}"${where}${faces}`,
      ]
    }
    const old = (a.kind === 'object' ? asTold(before, a.item) : a.item) as unknown as Bag
    const fields = [...new Set([...Object.keys(old), ...Object.keys(item)])]
      .filter((key) => JSON.stringify(old[key]) !== JSON.stringify(item[key]))
      .map((key) =>
        key === 'rotation' && b.kind === 'object'
          ? `now facing ${facing(b.item.rotation)}`
          : fieldChange(key, old[key], item[key]),
      )
    return fields.length ? [`changed ${id}: ${fields.join(', ')}`] : []
  })
}

/** Undefined when it can't be done. */
function attempt<T>(work: () => T): T | undefined {
  try {
    return work()
  } catch {
    return undefined
  }
}

/** The same of the person's view, which may be gone by now or fail at once. */
async function asked<T>(work: () => T | Promise<T>): Promise<T | undefined> {
  try {
    return await work()
  } catch {
    return undefined
  }
}

const shorten = (lines: string[]) =>
  (lines.length > 14 ? [...lines.slice(0, 12), `... and ${lines.length - 12} more`] : lines).map((line) => `- ${line}`)

/** Nothing but colors, materials or the name of a room, wall or opening changed. */
function colorOnly(before: House, after: House, id: string): boolean {
  const [a, b] = [find(before, id), find(after, id)]
  if (!a || !b || a.kind !== b.kind) return false
  const looks = [
    'surface',
    'accent',
    'walls',
    'name',
    'note',
    'shutters',
    'trim',
    ...(a.kind === 'room' ? ['floor'] : []),
  ]
  const rest = (item: object) => JSON.stringify(Object.entries(item).filter(([key]) => !looks.includes(key)))
  return rest(a.item) === rest(b.item)
}

/** What goes wrong at the person's end once the house is changed: an error would tell the agent that nothing is. */
function failure(work: () => void): string | undefined {
  try {
    work()
    return undefined
  } catch (error) {
    // Not every server has it.
    if (typeof reportError === 'function') reportError(error)
    return error instanceof Error ? error.message : String(error)
  }
}

// ---------------------------------------------------------------- where to look

function captionOf(house: House, picture: ViewTarget): string {
  const { alone, focus, eyes, at, look, view, ...rest } = picture
  if (alone) return `${focus} alone, front and back`
  if (eyes) return `from ${eyes}${focus ? ` to ${focus}` : ''}`
  if (!at) return view ? describeTarget(picture) : 'what the person sees'
  const toward = look && `to [${look.join(', ')}]`
  const shown = describeTarget({ ...rest, ...(focus && { focus }), view: view ?? 'outside' })
  return [placeText(house, at), toward, view || !shown.startsWith('outside') ? shown : shown.slice(9)]
    .filter(Boolean)
    .join(', ')
}

function describeTarget({ view, from, focus, around, lines, underlay }: ViewTarget): string {
  return [
    view ?? 'outside',
    from && `from ${from}`,
    focus && `at ${focus}${around?.length ? ` and ${around.length} more` : ''}`,
    lines && 'with the cables in the walls',
    underlay === false && 'without the plan under it',
  ]
    .filter(Boolean)
    .join(', ')
}

/** The view that shows a thing best. */
function viewOf(house: House, found: Found): View {
  if (found.kind === 'line') return found.item.floor
  if (found.kind === 'object' || found.kind === 'underlay') return found.item.floor ?? 'outside'
  if (found.kind === 'room') return found.floor.id
  if (found.kind === 'wall') return wallView(house, found.floor, found.item)
  if (found.kind === 'opening') return wallView(house, found.floor, found.wall, found.item)
  return 'outside'
}

/** The side from which an outer opening is seen. */
function outsideOf({ item, wall, floor }: Extract<Found, { kind: 'opening' }>): Side | undefined {
  const [left, right] = openingRooms(floor, wall, item)
  const [dx, dy] = wallDirection(wall)
  if (left && right) return undefined
  return sideOf(left ? [dy, -dx] : [-dy, dx])
}
