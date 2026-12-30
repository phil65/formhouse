import { buildingFaults, isBuildingChanged } from './building-check.js'
import { CATALOG, objectSize, partBoxes, restSpot } from './catalog.js'
import { areaOf, edges, subtractEach } from './clipping.js'
import { isCurved, outlineOf } from './doors.js'
import { closest, find, type Found, type Kind, unknownId, entries } from './find.js'
import {
  SIDE_VECTOR,
  area,
  bounds,
  clearArea,
  clearOutline,
  dedupeOutline,
  floorElevation,
  hasFloorAbove,
  houseBounds,
  innerPoint,
  middleIn,
  pointInPolygon,
  roomAt,
  sideOf,
  wallDirection,
  wallJunctions,
  wallLength,
  wallPoint,
  groundFloor,
  groundsOf,
  streetFloor,
} from './plan.js'
import { column, type Column, columnsOf } from './filled.js'
import { openFault } from './joints.js'
import { inwardProblems } from './leaf.js'
import { actsAs, areOne, hangsOnOpenings, takesRoom } from './meant.js'
import type { Fault, Warning, WarningKind } from './problem.js'
import { isOver, liftOf, readStands, type Rest, restAt, restNamed, restsOf, topOf } from './rests.js'
import { roofAt, roofItemOverhang } from './roof.js'
import { canMirror, isStairs, mix, stairsGround, stairsRise, turnOf, wayUp } from './stairs.js'
import { type Asked, FARTHEST, leavesDoors, swingFaults } from './swing.js'
import type { Floor, House, HouseObject, Opening, P2, P3, Rect, Room, Side, View, Wall } from './schema.js'

/** Where something should stand, in words instead of coordinates. */
export interface Place {
  /** Room (or zone, such as a terrace). Alone: a sensible free spot in it. */
  room?: string
  /** Back to this wall of the room, or with `outside` to the outer wall. */
  against?: Side
  /** 0 = west or south end of the wall, 1 = east or north end; without it the nearest free spot. */
  along?: number
  /** In front of an opening, centred on it. */
  under?: string
  /** Beside an object or an opening. */
  next_to?: string
  /** As seen when looking at it from the front. */
  side?: 'left' | 'right' | 'front' | 'behind'
  /** On top of an object. */
  on?: string
  /** On the wall over a piece of furniture, a door or a window. */
  above?: string
  /** At the wall this thing looks at, right across from it. */
  opposite?: string
  /** At the next free seat of this table, looking at it. */
  around?: string
  /** Flat under these things, in their middle: a rug. */
  beneath?: string | string[]
  /** The front looks at this thing or point. With `against` the spot opposite it. Alone: it only turns. */
  facing?: string | P2
  center?: boolean
  /** On this side of the house. */
  outside?: Side
  /** Only in this part of the room: [west, south, east, north]. */
  within?: Rect
  /** Metres from the house (`outside`, default 1.5; 0 = at its wall), the wall (`against`), the opening or the thing. */
  distance?: number
  /** Metres that must be free: in front of what has its back to a wall, around everything else (a table, for its chairs). */
  clear?: number
  /** Metres to the right of there, as the thing stands that it goes by (`next_to`, `on`). */
  aside?: number
  /** Degrees it is turned in the end, counter-clockwise: nothing stands quite straight. */
  turn?: number
}
/** One, or several in order: the first one where it stands well. */
export type Places = Place | readonly Place[]

export const PLACE_FIELDS = [
  'room',
  'against',
  'along',
  'under',
  'next_to',
  'side',
  'on',
  'above',
  'opposite',
  'around',
  'beneath',
  'facing',
  'center',
  'outside',
  'within',
  'distance',
  'clear',
  'aside',
] as const satisfies (keyof Place)[]

/** `turn` is also a field of stairs: only within a `place` it is this one. */
const ALL_FIELDS = [...PLACE_FIELDS, 'turn'] as const

export interface Placement {
  /** Undefined = outside. */
  floor: string | undefined
  position: P2
  rotation: number
  /** Undefined = the catalog's default, or that of what it `stands` on. */
  lift: number | undefined
  /** What it stands on, as the thing has it. */
  stands?: string
}

/** What must be known of an object to find it a place. */
export type Placeable = Omit<HouseObject, 'position' | 'rotation'> & Partial<HouseObject>

/** A place that doesn't exist; the message says what to do instead. */
export class PlaceError extends Error {
  override name = 'PlaceError'
}

/** Gap between furniture and the wall, and between things next to each other. */
const WALL_GAP = 0.02
export const HUNG_GAP = 0.01
const NEXT_GAP = 0.1
const SIDES: Side[] = ['north', 'east', 'south', 'west']
const TABLES = ['table', 'roundtable', 'desk', 'counter', 'gardentable']
const SEATS = ['chair', 'armchair', 'sofa', 'bench']
/** At home on both sides of the front door. */
const ANYWHERE = ['custom', 'christmastree', 'presents', 'wreath', 'candles', 'cat', 'dog', 'plant', 'chair']
/** Fine in front of a window although they are tall. */
const WINDOW_FRIENDS = ['christmastree', 'plant', 'floorlamp', 'candles', 'cat', 'dog']

/** A spot where a door meets it counts for less than a mistake, and for more than one before a window. */
const BEHIND_DOOR = 200

const round = (n: number) => Math.round(n * 100) / 100 + 0
const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1]
const standing = (type: string) => CATALOG[type]?.stands ?? 'free'
const label = (o: { id: string; name?: string }) => (o.name ? `${o.name} (${o.id})` : o.id)

/** The direction the front of something looks to that is turned by so many degrees: at 0 to the south. One metre long. */
export function frontOf(rotation: number): P2 {
  const r = (rotation * Math.PI) / 180
  return [Math.sin(r), -Math.cos(r)]
}

function rotationTo([x, y]: P2): number {
  return normalRotation((Math.atan2(x, -y) * 180) / Math.PI)
}

/** 0 up to (not including) 360, whole tenths. */
export function normalRotation(degrees: number): number {
  return (((Math.round(degrees * 10) / 10) % 360) + 360) % 360
}

// ---------------------------------------------------------------- walls as places

/** A side of a wall that things can stand at, read from west to east or from south to north. */
export interface Face {
  side: Side
  /** On the wall's centre line, where t = 0. */
  origin: P2
  /** East or north along the wall. */
  dir: P2
  /** Away from the wall, to where the things stand. */
  out: P2
  /** Half of the wall's thickness, of the thickest one when there are several in a line: `depthAt` knows which is where. */
  depth: number
  walls: { start: number; end: number; depth: number }[]
  /** Free range of t between the neighbouring walls. */
  lo: number
  hi: number
}

function makeFace(
  side: Side,
  from: P2,
  to: P2,
  out: P2,
  depth: number,
  lo: number,
  hi: number,
  walls: Face['walls'] = [],
): Face {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  // A house with a single wall has no width: along it is then across the way out.
  const dir: P2 = length ? [(to[0] - from[0]) / length, (to[1] - from[1]) / length] : [-out[1], out[0]]
  const upwards = Math.abs(dir[0]) > Math.abs(dir[1]) ? dir[0] > 0 : dir[1] > 0
  if (upwards) return { side, origin: from, dir, out, depth, walls, lo, hi }
  const turned = walls.map((wall) => ({ ...wall, start: length - wall.end, end: length - wall.start }))
  return { side, origin: to, dir: [-dir[0], -dir[1]], out, depth, walls: turned, lo: length - hi, hi: length - lo }
}

/** The walls of a room as seen from inside. */
export function roomFaces(floor: Floor, room: Room): Face[] {
  const outline = dedupeOutline(room.outline).filter((p, i, all) => {
    const a = all.at(i - 1)!
    const b = all[(i + 1) % all.length]!
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6
  })
  const edges = outline.map((from, i) => {
    const to = outline[(i + 1) % outline.length]!
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const dir: P2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const normal: P2 = [-dir[1], dir[0]]
    const local = (p: P2): P2 => [
      dot([p[0] - from[0], p[1] - from[1]], dir),
      dot([p[0] - from[0], p[1] - from[1]], normal),
    ]
    const walls = floor.walls.flatMap((wall) => {
      const [a, b] = [local(wall.from), local(wall.to)]
      const [start, end] = [Math.max(0, Math.min(a[0], b[0])), Math.min(length, Math.max(a[0], b[0]))]
      return Math.abs(a[1]) < 0.06 && Math.abs(b[1]) < 0.06 && end - start > 0.1
        ? [{ start, end, depth: wall.thickness / 2 }]
        : []
    })
    const depth = Math.max(0, ...walls.map((wall) => wall.depth))
    return { from, to, dir, normal, length, walls, depth }
  })
  return edges.flatMap((edge, i) => {
    if (!edge.walls.length) return []
    // Of a wall in several thicknesses only the piece at the corner takes something away here.
    const before = edges.at(i - 1)!
    const after = edges[(i + 1) % edges.length]!
    const convex = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0] > 0
    const lo = Math.max(
      convex(before.dir, edge.dir) ? depthOf(before.walls, before.length) : 0,
      Math.min(...edge.walls.map((w) => w.start)),
    )
    const hi = Math.min(
      edge.length - (convex(edge.dir, after.dir) ? depthOf(after.walls, 0) : 0),
      Math.max(...edge.walls.map((w) => w.end)),
    )
    const side = sideOf([-edge.normal[0], -edge.normal[1]])
    return [makeFace(side, edge.from, edge.to, edge.normal, edge.depth, lo, hi, edge.walls)]
  })
}

/** The doors and windows of a face as [from, to, sill, top] along it. */
export function holes(floor: Floor, face: Face): [number, number, number, number][] {
  return floor.walls.flatMap((wall) => {
    const [dx, dy] = wallDirection(wall)
    if (Math.abs(dx * face.dir[1] - dy * face.dir[0]) > 0.02) return []
    return wall.openings.flatMap((o) => {
      const middle = wallPoint(wall, o.at)
      if (Math.abs(dot([middle[0] - face.origin[0], middle[1] - face.origin[1]], face.out)) > 0.06) return []
      const t = faceT(face, middle)
      return [[t - o.width / 2, t + o.width / 2, o.sill, o.sill + o.height]] as [number, number, number, number][]
    })
  })
}

/** The outer walls of a floor as seen from the garden. */
function outsideFaces(floor: Floor): Face[] {
  return floor.walls.filter((wall) => wall.exterior).map((wall) => outsideFace(wall, outerSide(floor, wall)))
}

/** On which side of an outer wall the garden is: 1 = left of its direction, -1 = right. */
export function outerSide(floor: Floor, wall: Wall): 1 | -1 {
  const length = wallLength(wall)
  const reach = wall.thickness / 2 + 0.15
  const rooms = (offset: number) =>
    [0.1, 0.3, 0.5, 0.7, 0.9].filter((f) => {
      const room = roomAt(floor, wallPoint(wall, length * f, offset))
      return room && !room.open
    }).length
  return rooms(reach) < rooms(-reach) ? 1 : -1
}

function outsideFace(wall: Wall, left: 1 | -1): Face {
  const [dx, dy] = wallDirection(wall)
  const out: P2 = [-dy * left, dx * left]
  return makeFace(sideOf(out), wall.from, wall.to, out, wall.thickness / 2, 0, wallLength(wall))
}

/** The rooms an opening joins, to the left and to the right of the wall's direction; undefined = outside. */
export function openingRooms(floor: Floor, wall: Wall, opening: Opening): [Room | undefined, Room | undefined] {
  const reach = wall.thickness / 2 + 0.15
  return [roomAt(floor, wallPoint(wall, opening.at, reach)), roomAt(floor, wallPoint(wall, opening.at, -reach))]
}

export const faceT = (face: Face, p: P2) => dot([p[0] - face.origin[0], p[1] - face.origin[1]], face.dir)

/** How far a point is from the centre line of the wall, to where the things stand. */
export const faceOff = (face: Face, p: P2) => dot([p[0] - face.origin[0], p[1] - face.origin[1]], face.out)

/** Half of the wall's thickness where something stands that reaches this far to both sides of `t`. */
export function depthAt(face: Face, t: number, half = 0): number {
  return face.walls.length ? depthOf(face.walls, t, Math.max(0, half - 0.01)) : face.depth
}

/** The thickest of the walls within reach of `t`; right at a joint or past an end, of the nearest ones. */
function depthOf(walls: Face['walls'], t: number, reach = 0): number {
  const off = walls.map(({ start, end }) => Math.max(start - t, t - end) - reach)
  const nearest = Math.max(-1e-6, Math.min(...off))
  return Math.max(0, ...walls.filter((_, i) => off[i]! < 0 || off[i]! <= nearest + 1e-6).map(({ depth }) => depth))
}

/** From a point to the nearest point of a wall. */
function faceDistance(face: Face, p: P2): number {
  const t = Math.min(face.hi, Math.max(face.lo, faceT(face, p)))
  return Math.hypot(face.origin[0] + face.dir[0] * t - p[0], face.origin[1] + face.dir[1] * t - p[1])
}

/** Where an object stands that has its back to a face, its middle at `t`. */
export function atFace(face: Face, t: number, object: Placeable, gap?: number): { position: P2; rotation: number } {
  const hung = standing(object.type) === 'hung'
  const [width, depth] = objectSize(object)
  const away = depthAt(face, t, width / 2) + depth / 2 + (gap ?? (hung ? HUNG_GAP : WALL_GAP))
  return {
    position: [
      round(face.origin[0] + face.dir[0] * t + face.out[0] * away),
      round(face.origin[1] + face.dir[1] * t + face.out[1] * away),
    ],
    rotation: rotationTo(face.out),
  }
}

// ---------------------------------------------------------------- finding a place

/** What else is wrong with a spot, beside what is always checked. */
export type Judge = (object: HouseObject) => boolean
/** The words that say where, not how it stands there. */
const SPOTS = [
  'room',
  'against',
  'under',
  'next_to',
  'on',
  'above',
  'opposite',
  'around',
  'beneath',
  'center',
  'outside',
] as const
const MOST_PLACES = 60

/** Turns a place in words into coordinates; free spots close to `near` are preferred. Throws `PlaceError`. */
export const resolvePlace = (house: House, object: Placeable, place: Places, near?: P2): Placement =>
  findPlace(house, object, place, near).spot

/** The same with how wrong it is there. With a `judge` only a spot where nothing at all is wrong ends the list. */
export function findPlace(
  house: House,
  object: Placeable,
  place: Places,
  near?: P2,
  judge?: Judge,
): { spot: Placement; wrong: number } {
  const all = Array.isArray(place) ? (place as Place[]) : [place as Place]
  if (!all.length || all.length > MOST_PLACES)
    throw new PlaceError(
      `place: a list has 1 to ${MOST_PLACES} places, in order, such as [{"next_to": "sofa"}, {"room": "living"}]`,
    )
  for (const one of all) checkPlace(one)
  const free = standingFree(object)
  let least: { spot: Placement; wrong: number } | undefined
  let refused: PlaceError | undefined
  for (const one of all) {
    try {
      const spot = placeOne(house, object, one, near, judge)
      if (all.length === 1 && !judge) return { spot, wrong: 0 }
      const there = { ...free, ...spot } as HouseObject
      const wrong =
        penalty(house, roomy(there, one), one.around === undefined ? undefined : exactly(house)) + judged(judge, there)
      if (!least || wrong < least.wrong) least = { spot, wrong }
      if (wrong < (judge ? 1 : 1000)) break
    } catch (error) {
      if (!(error instanceof PlaceError)) throw error
      refused ??= error
    }
  }
  if (!least) throw refused!
  return least
}
/** Another place is another height: what it stands on now has no say in it. */
function standingFree({ stands: _, ...object }: Placeable): Placeable {
  return object
}
const judged = (judge: Judge | undefined, object: HouseObject) => (judge && !judge(object) ? 1000 : 0)

/** With what is to be free around it, as a thing of that size. */
function roomy(object: HouseObject, { clear = 0, against, under, opposite }: Place): HouseObject {
  if (clear <= 0) return object
  const { parts: _, recipe: __, ...rest } = object
  const [w, d, h] = objectSize(object)
  // The back of it stays where it is.
  const isBack = against !== undefined || under !== undefined || opposite !== undefined
  if (!isBack) return { ...rest, size: [w + 2 * clear, d + 2 * clear, h] }
  const [front, [x, y]] = [frontOf(object.rotation), object.position]
  return { ...rest, size: [w, d + clear, h], position: [x + (front[0] * clear) / 2, y + (front[1] * clear) / 2] }
}

function placeOne(house: House, object: Placeable, place: Place, near?: P2, judge?: Judge): Placement {
  const { facing, turn = 0, ...rest } = place
  const turned = (spot: Placement, by = turn): Placement =>
    by ? { ...spot, rotation: normalRotation(spot.rotation + by) } : spot
  if (facing === undefined) return placeAt(house, object, rest, turned, turn, near, judge)
  const goal = typeof facing === 'string' ? middleOf(house, facing) : facing
  if (!goal)
    throw new PlaceError(`place.facing: ${unknownId(house, String(facing), 'object', 'opening', 'room', 'zone')}`)
  const words = SPOTS.some((key) => rest[key] !== undefined)
  if (!words && !object.position) throw new PlaceError('place.facing: say also where, such as {"room": "living"}')
  const looking = (spot: Placement): Placement => {
    const [dx, dy] = [goal[0] - spot.position[0], goal[1] - spot.position[1]]
    if (Math.hypot(dx, dy) < 0.05) return turned(spot)
    const exact = rotationTo([dx, dy])
    const straight = Math.round(exact / 90) * 90
    const rotation = Math.abs(exact - straight) < 20 ? straight : Math.round(exact / 5) * 5
    return { ...spot, rotation: normalRotation(rotation + turn) }
  }
  if (!words) {
    const { floor, lift, stands } = object
    return looking({ floor, position: object.position!, rotation: 0, lift, ...(stands !== undefined && { stands }) })
  }
  // What has its back to a wall keeps it there.
  const keeps = rest.against || rest.under || rest.above || rest.opposite || standing(object.type) === 'hung'
  const start = near ?? (rest.against ? goal : undefined)
  return keeps
    ? placeAt(house, object, rest, turned, turn, start, judge)
    : placeAt(house, object, rest, looking, 0, start, judge)
}

/** What a thing takes along the axes it had before it was turned by so many degrees. */
function sizeTurned(object: Placeable, turn: number): P3 {
  const [w, d, h] = objectSize(object)
  const [cos, sin] = [Math.cos, Math.sin].map((of) => Math.abs(of((turn * Math.PI) / 180))) as P2
  return [w * cos + d * sin, w * sin + d * cos, h]
}

/** The middle of a thing on the plan. */
export function middleOf(house: House, id: string): P2 | undefined {
  const found = find(house, id, 'object', 'opening', 'room', 'zone')
  if (!found) return undefined
  if (found.kind === 'object') return found.item.position
  if (found.kind === 'opening') return wallPoint(found.wall, found.item.at)
  return middleIn(found.item.outline)
}

/** `turned`: how it stands in the end, for a spot where it is found; `turn`: by how much that is off its wall, if that is known. */
function placeAt(
  house: House,
  given: Placeable,
  place: Place,
  turned: (spot: Placement) => Placement,
  turn: number,
  near?: P2,
  judge?: Judge,
): Placement {
  const object = standingFree(given)
  const others: House = { ...house, objects: house.objects.filter((o) => o.id !== object.id) }
  const [width, depth] = objectSize(object)
  // Before a wall it takes the room it has once it is turned.
  const atWall = { ...object, size: sizeTurned(object, turn) }
  const [wide] = atWall.size
  const stands = standing(object.as ?? object.type)
  const outdoor = CATALOG[object.type]?.outdoor === true
  const { along, distance = 1.5 } = place

  /** Whether the doors of its floor still open with it there. */
  const doors = new Map<string, (object: HouseObject) => boolean>()
  const opens = (there: HouseObject): boolean => {
    const floor = house.floors.find(({ id }) => id === there.floor)
    if (!floor) return true
    let own = doors.get(floor.id)
    if (!own) doors.set(floor.id, (own = leavesDoors(house, floor)))
    return own(there)
  }

  /** The candidate with the fewest problems, then the first or cheapest one. */
  function best(candidates: Iterable<Placement & { cost?: number }>): Placement {
    let winner: Placement | undefined
    let [lowest, first] = [Infinity, Infinity]
    const exact = place.around === undefined ? undefined : exactly(others)
    // The cheap ones to begin with: once one of them is fine, hardly any other has to be looked at. Any order has the same winner.
    const sorted = Array.from(candidates, ({ cost = 0, ...one }, i) => ({ cost, one, i })).sort(
      (a, b) => a.cost - b.cost,
    )
    for (const { cost, one, i } of sorted) {
      const isLess = (total: number) => total < lowest || (total === lowest && i < first)
      if (!isLess(cost)) continue
      const candidate = turned(one)
      const there = { ...object, ...candidate } as HouseObject
      let total = cost + penalty(others, roomy(there, place), exact)
      if (isLess(total)) total += judged(judge, there)
      if (isLess(total) && !opens(there)) total += BEHIND_DOOR
      if (isLess(total)) [winner, lowest, first] = [candidate, total, i]
    }
    return winner!
  }

  /** Spots along walls: the wanted one, or the free one nearest to the middle (or to `wanted`). */
  function* spots(faces: Face[], floor: Floor, inside: boolean, wanted?: number, gap?: number) {
    const longest = Math.max(...faces.map((f) => f.hi - f.lo))
    for (const face of faces) {
      const { lo, hi } = face
      // Without a wish the longest wall; with one the wall that is near.
      const far = near ? faceDistance(face, near) : longest - (hi - lo)
      const fits = hi - lo >= wide
      const [first, last] = fits ? [lo + wide / 2, hi - wide / 2] : [(lo + hi) / 2, (lo + hi) / 2]
      const at = (t: number, cost: number) => ({
        ...atFace(face, t, atWall, gap),
        floor: inside ? floor.id : undefined,
        lift: wallLift(floor, inside),
        cost,
      })
      if (along !== undefined) {
        yield at(first + (last - first) * along, far)
        continue
      }
      const middle = Math.min(last, Math.max(first, wanted ?? (near ? faceT(face, near) : (lo + hi) / 2)))
      const steps = Math.ceil((last - first) / 0.05)
      yield at(middle, far)
      for (let i = 0; i <= steps; i++) {
        const t = first + ((last - first) * i) / Math.max(1, steps)
        yield at(t, far + Math.abs(t - middle))
      }
    }
  }

  /** The free spot in an area nearest to its middle. */
  function* areaSpots(outline: P2[], floor: string | undefined, exact: boolean) {
    const [w, s, e, n] = bounds(outline)
    const middle: P2 = near && pointInPolygon(near, outline) ? near : [(w + e) / 2, (s + n) / 2]
    const rotation = place.outside ? rotationTo(SIDE_VECTOR[place.outside]) : 0
    const centred = pointInPolygon(middle, outline)
    if (centred) yield { floor, position: [round(middle[0]), round(middle[1])] as P2, rotation, lift: keepLift() }
    if (centred && exact) return
    const step = Math.max(0.2, Math.sqrt(((e - w) * (n - s)) / 900))
    let found = centred
    for (let x = w + step / 2; x < e; x += step) {
      for (let y = s + step / 2; y < n; y += step) {
        if (!pointInPolygon([x, y], outline)) continue
        const cost = Math.hypot(x - middle[0], y - middle[1])
        found = true
        yield { floor, position: [round(x), round(y)] as P2, rotation, lift: keepLift(), cost }
      }
    }
    // A narrow one can lie between all of them.
    if (!found) {
      const [x, y] = innerPoint(outline)
      yield { floor, position: [round(x), round(y)] as P2, rotation, lift: keepLift() }
    }
  }

  /** Hung things keep a height someone chose, everything else goes back to the floor. */
  function keepLift(): number | undefined {
    return object.type === 'custom' || (stands === 'hung' && object.floor) ? object.lift : undefined
  }
  function wallLift(floor: Floor, inside: boolean): number | undefined {
    if (inside || stands !== 'hung') return keepLift()
    // Outside it hangs as high as its type does: of a piece of one's own the one it says it is, as for `stands`.
    return round((CATALOG[actsAs(object)]?.lift ?? 0) + floorElevation(house, floor.id))
  }

  if (place.on !== undefined) {
    const { base, rest, stands: ref } = restFor(others, place.on, 'place.on')
    if (isUnder(house, object, base)) throw new PlaceError(`place.on: ${base.id} stands on ${object.id} itself`)
    const [front, [x, y]] = [frontOf(base.rotation), base.position]
    const [middle, forward] = spotOn(base, rest, [width, depth])
    const right = middle + (place.aside ?? 0)
    const aside: P2 = [
      round(x - front[1] * right + front[0] * forward),
      round(y + front[0] * right + front[1] * forward),
    ]
    return turned({
      floor: base.floor,
      position: right || forward ? aside : base.position,
      rotation: base.rotation,
      lift: undefined,
      stands: ref,
    })
  }

  if (place.beneath !== undefined) {
    const ids = [place.beneath].flat()
    const over = ids.flatMap((id) => find(others, id, 'object')?.item ?? [])
    if (!over.length) throw new PlaceError(`place.beneath: ${unknownId(others, ids[0], 'object')}`)
    const [w, s, e, n] = bounds(over.flatMap((one) => footprint(one)))
    const { floor, rotation } = over[0]!
    return turned({ floor, position: [round((w + e) / 2), round((s + n) / 2)], rotation, lift: undefined })
  }

  if (place.around !== undefined) {
    const table = find(others, place.around, 'object')?.item
    if (!table) throw new PlaceError(`place.around: ${unknownId(others, place.around, 'object')}`)
    return best(seatsAt(table))
  }

  if (place.opposite !== undefined) {
    const from = find(others, place.opposite, 'object')?.item
    if (!from) throw new PlaceError(`place.opposite: ${unknownId(others, place.opposite, 'object')}`)
    return best(acrossFrom(from))
  }

  if (place.above !== undefined) {
    const found = find(others, place.above, 'object', 'opening')
    if (!found) throw new PlaceError(`place.above: ${unknownId(others, place.above, 'object', 'opening')}`)
    const over = (face: Face, t: number, floor: Floor, inside: boolean, top: number) => {
      const usual = CATALOG[object.type]?.lift ?? 0
      const ceiling = floor.height - objectSize(object)[2] - 0.05
      const lift = Math.min(Math.max(usual, top + 0.15), Math.max(top, ceiling))
      return {
        ...atFace(face, t, atWall, stands === 'hung' ? undefined : HUNG_GAP),
        floor: inside ? floor.id : undefined,
        lift: round(lift + (inside ? 0 : floorElevation(house, floor.id))),
      }
    }
    if (found.kind === 'opening') {
      const { face, t, inside } = openingFace(found, 'above')
      return turned(over(face, t, found.floor, inside, found.item.sill + found.item.height))
    }
    const base = found.item
    const floor = house.floors.find((f) => f.id === base.floor)
    const room = floor && roomAt(floor, base.position)
    const front = frontOf(base.rotation)
    const face = room
      ? roomFaces(floor, room)
          .filter((f) => dot(f.out, front) > 0.9 && faceDistance(f, base.position) < objectSize(base)[1] / 2 + 0.6)
          .sort((a, b) => faceDistance(a, base.position) - faceDistance(b, base.position))[0]
      : undefined
    if (!face)
      throw new PlaceError(`place.above: "${base.id}" has no wall right behind it; use {"on": …} or \`against\``)
    return turned(over(face, faceT(face, base.position), floor!, true, liftOf(house, base) + objectSize(base)[2]))
  }

  if (place.next_to !== undefined) {
    const found = find(others, place.next_to, 'object', 'opening')
    if (!found) throw new PlaceError(`place.next_to: ${unknownId(others, place.next_to, 'object', 'opening')}`)
    if (found.kind === 'object') return best(stands === 'hung' ? hungBeside(found.item) : beside(found.item))
    const { side } = place
    if (side === 'behind' || side === 'front') {
      throw new PlaceError(
        `place.side: next to an opening it is "left" or "right"; use {"under": "${found.id}"} for in front of it`,
      )
    }
    const { face, t, inside } = openingFace(found, 'next_to')
    // Seen by someone who looks at the wall, "right" is this way:
    const right = Math.sign(dot([-face.out[1], face.out[0]], face.dir))
    const reach = found.item.width / 2 + NEXT_GAP + wide / 2
    const signs = side === 'left' ? [-right] : side === 'right' ? [right] : [right, -right]
    return best(
      signs.map((sign) => ({
        ...atFace(face, t + sign * reach, atWall),
        floor: inside ? found.floor.id : undefined,
        lift: wallLift(found.floor, inside),
      })),
    )
  }

  if (place.under !== undefined) {
    const found = find(house, place.under, 'opening')
    if (!found) throw new PlaceError(`place.under: ${unknownId(house, place.under, 'opening')}`)
    const { face, t, inside } = openingFace(found, 'under')
    // Near a corner it moves off the centre rather than into the wall.
    const middle = face.hi - face.lo >= wide ? Math.min(face.hi - wide / 2, Math.max(face.lo + wide / 2, t)) : t
    return turned({
      ...atFace(face, middle, atWall, place.distance),
      floor: inside ? found.floor.id : undefined,
      lift: wallLift(found.floor, inside),
    })
  }

  if (place.outside !== undefined) {
    const side = place.outside
    if (stands === 'hung' || place.against !== undefined || distance <= 0) {
      const floor = groundFloor(house)
      const faces = floor ? outsideFaces(floor).filter((face) => face.side === side) : []
      if (floor && faces.length) return best(spots(faces, floor, false))
      throw new PlaceError(`place.outside: the house has no outer wall on its ${side} side`)
    }
    const [w, s, e, n] = houseBounds(house)
    const wall = Math.max(0, ...house.floors.flatMap((f) => f.walls.map((x) => x.thickness / 2)))
    const corners: Record<Side, [P2, P2]> = {
      north: [
        [w, n],
        [e, n],
      ],
      east: [
        [e, s],
        [e, n],
      ],
      south: [
        [w, s],
        [e, s],
      ],
      west: [
        [w, s],
        [w, n],
      ],
    }
    const [from, to] = corners[side]
    const length = side === 'north' || side === 'south' ? e - w : n - s
    const face = makeFace(side, from, to, SIDE_VECTOR[side], wall, 0, length)
    return best(spots([face], groundFloor(house)!, false, undefined, distance))
  }

  const target = place.room === undefined ? currentRoom() : find(house, place.room, 'room', 'zone')
  if (!target) {
    if (place.room !== undefined) throw new PlaceError(`place.room: ${unknownId(house, place.room, 'room', 'zone')}`)
    throw new PlaceError('place: say in which `room`, or use `next_to`, `under` or `outside`')
  }
  if (target.kind === 'zone') {
    if (place.against) throw new PlaceError('place.against: a zone has no walls; use {"outside": side, "distance": 0}')
    return best(areaSpots(target.item.outline, undefined, place.center === true))
  }
  const { item: room, floor } = target
  const part = place.within
  if (place.against === undefined && (place.center || stands === 'ceiling' || stands === 'free')) {
    return best(areaSpots(part ? partOf(room, part) : room.outline, floor.id, place.center === true))
  }
  const all = roomFaces(floor, room).flatMap((face) => (part ? (faceIn(face, part) ?? []) : [face]))
  const faces = place.against ? all.filter((face) => face.side === place.against) : all
  if (!faces.length) {
    const sides = SIDES.filter((side) => all.some((face) => face.side === side))
    throw new PlaceError(
      `place.against: ${label(room)} has no wall on its ${place.against ?? 'sides'}${part ? ' in that part' : ''}; ${sides.length ? `it has ${sides.join(', ')}` : 'use {"center": true}'}`,
    )
  }
  return best(spots(faces, floor, true, undefined, place.distance))

  function currentRoom() {
    const floor = house.floors.find((f) => f.id === object.floor)
    const room = floor && object.position && roomAt(floor, object.position)
    return room && ({ kind: 'room', id: room.id, item: room, floor } as const)
  }

  /** The side of an opening that is meant: the named room, outside, or the only room there is. */
  function openingFace(found: { item: Opening; wall: Wall; floor: Floor }, field: string) {
    const { item: opening, wall, floor } = found
    const [left, right] = openingRooms(floor, wall, opening)
    const rooms = [left, right].filter((room) => room !== undefined)
    const names = rooms.map((room) => `"${room.id}"`).join(' and ')
    const center = wallPoint(wall, opening.at)
    const wantsOutside =
      place.outside !== undefined ||
      (place.room === undefined && rooms.length < 2 && (outdoor || hangsOnOpenings(object)))
    if (wantsOutside || !rooms.length) {
      if (left && right) throw new PlaceError(`place.${field}: "${opening.id}" is inside, between ${names}`)
      const face = outsideFace(wall, left ? -1 : 1)
      return { face, t: faceT(face, center), inside: false }
    }
    let room = rooms[0]!
    if (place.room !== undefined) {
      const wanted = find(house, place.room, 'room')
      if (!wanted) throw new PlaceError(`place.room: ${unknownId(house, place.room, 'room')}`)
      const match = rooms.find((r) => r.id === wanted.id)
      if (!match) throw new PlaceError(`place.${field}: "${opening.id}" is not in "${wanted.id}" but in ${names}`)
      room = match
    } else if (rooms.length > 1) {
      const current = currentRoom()
      const match = rooms.find((r) => r.id === current?.id)
      if (!match)
        throw new PlaceError(`place.${field}: "${opening.id}" joins ${names}; add \`room\` to say on which side`)
      room = match
    }
    const face = roomFaces(floor, room).find((f) => {
      const t = faceT(f, center)
      const off = dot([center[0] - f.origin[0], center[1] - f.origin[1]], f.out)
      return Math.abs(off) < 0.06 && t > f.lo && t < f.hi
    })
    if (!face)
      throw new PlaceError(`place.${field}: "${opening.id}" is not on the outline of "${room.id}"; use \`position\``)
    return { face, t: faceT(face, center), inside: true }
  }

  /** What hangs needs a wall: where that is not beside the thing itself, the nearest free spot on a wall of its room. */
  function* hungBeside(base: HouseObject): Generator<Placement & { cost: number }> {
    const wanted = [...beside(base)]
    const floor = house.floors.find((f) => f.id === base.floor)
    const room = floor && roomAt(floor, base.position)
    if (!room) return yield* wanted
    const faces = roomFaces(floor, room)
    const [front, half] = [frontOf(base.rotation), objectSize(base).map((size) => size / 2) as [number, number, number]]
    const right: P2 = [-front[1], front[0]]
    const low = CATALOG[object.type]?.lift ?? 0
    for (const spot of wanted) {
      const onIt = faces.some((face) => {
        const behind = dot([spot.position[0] - face.origin[0], spot.position[1] - face.origin[1]], face.out)
        const flat = dot(face.out, frontOf(spot.rotation)) > 0.99
        const wall = depthAt(face, faceT(face, spot.position), width / 2)
        return flat && Math.abs(behind - wall - depth / 2) < 0.06 && faceDistance(face, spot.position) < behind + 0.01
      })
      // Beside a thing that stands free it would hang in the air; better there than nowhere.
      yield onIt ? spot : { ...spot, cost: 5000 }
    }
    for (const { position: goal, lift: given } of wanted) {
      const lift = given ?? low
      const way: P2 = [goal[0] - base.position[0], goal[1] - base.position[1]]
      const across = Math.abs(dot(way, right)) > Math.abs(dot(way, front))
      const axis = (across ? right : front).map((n) => n * Math.sign(dot(way, across ? right : front))) as P2
      for (const face of faces) {
        const [first, last] = [face.lo + width / 2, face.hi - width / 2]
        if (last < first) continue
        const frames = holes(floor, face).filter(([, , sill, top]) => sill < lift + objectSize(object)[2] && top > lift)
        const reach = (Math.abs(dot(axis, face.dir)) * width + Math.abs(dot(axis, face.out)) * depth) / 2
        const steps = Math.ceil((last - first) / 0.05)
        const nearest = Math.min(last, Math.max(first, faceT(face, goal)))
        const all = [
          nearest,
          ...Array.from({ length: steps + 1 }, (_, i) => first + ((last - first) * i) / (steps || 1)),
        ]
        for (const t of all) {
          const spot = atFace(face, t, object)
          const off = Math.hypot(spot.position[0] - goal[0], spot.position[1] - goal[1])
          // Over the thing or on its other side only when there is no room on this one.
          const along = dot([spot.position[0] - base.position[0], spot.position[1] - base.position[1]], axis)
          const there = along > half[across ? 0 : 1] + reach - 0.02
          const tight = frames.some(([from, to]) => t + width / 2 > from - NEXT_GAP && t - width / 2 < to + NEXT_GAP)
          yield { ...spot, floor: floor.id, lift: given, cost: 4 + off + (there ? 0 : 50) + (tight ? 10 : 0) }
        }
      }
    }
  }

  /** Spots around another object. */
  function* beside(base: HouseObject): Generator<Placement & { cost: number }> {
    const [bw, bd] = objectSize(base)
    const isTable = TABLES.includes(base.as ?? base.type)
    const chair = object.type === 'chair' && isTable
    const usual = standing(base.as ?? base.type)
    const backs = usual === 'wall' || usual === 'hung' || hasBackToWall(house, base)
    const sides = place.side ? [place.side] : (['right', 'left', 'front', 'behind'] as const)
    // Beside the lamp on the desk is on the desk as well.
    const isLoose = stands !== 'hung' && stands !== 'ceiling' && !isUnder(house, object, base)
    const ref = isLoose ? standsOn(house, base)?.stands : undefined
    const shared = ref === undefined ? undefined : restFor(others, ref, 'stands')
    const front = frontOf(base.rotation)
    const right: P2 = [-front[1], front[0]]
    for (const [i, side] of sides.entries()) {
      const across = side === 'left' || side === 'right'
      const away = side === 'left' || side === 'behind' ? -1 : 1
      const axis = across ? right : front
      // Chairs look at their table, seats at what they are put in front of; the rest stands the same way.
      const faces = chair || (side === 'front' && SEATS.includes(object.type) && !SEATS.includes(base.type))
      const rotation = faces ? rotationTo([-axis[0] * away, -axis[1] * away]) : base.rotation
      const turned = faces && across
      const reach = turned ? depth : across ? width : depth
      let gap = NEXT_GAP
      if (chair) gap = -0.05
      else if (side === 'front') gap = faces && !isTable ? 1.2 : 0.4
      gap = place.distance ?? gap
      const offset = away * ((across ? bw : bd) / 2 + gap + reach / 2)
      const back = across && backs && !faces ? (depth - bd) / 2 : 0
      const { aside = 0 } = place
      const [more, on] = across ? [front, back] : [right, aside]
      const position: P2 = [
        round(base.position[0] + axis[0] * offset + more[0] * on),
        round(base.position[1] + axis[1] * offset + more[1] * on),
      ]
      yield {
        floor: base.floor,
        position,
        rotation: normalRotation(rotation),
        lift: stands === 'hung' && standing(base.type) === 'hung' ? base.lift : keepLift(),
        ...(shared && isOver(shared.base, shared.rest, position) && { lift: undefined, stands: shared.stands }),
        // Without a wish: beside it first, in front of or behind it only when there is no room.
        cost: i,
      }
    }
  }

  /** Where one sits at a table: along its sides, one across from the other, then at its ends. */
  function* seatsAt(table: HouseObject): Generator<Placement & { cost: number }> {
    const [w, d] = objectSize(table)
    const front = frontOf(table.rotation)
    const right: P2 = [-front[1], front[0]]
    const many = Math.max(1, Math.floor((w - 0.3) / 0.62))
    const spots = Array.from({ length: many }, (_, i) => ((i + 0.5) / many - 0.5) * w)
    // [to the right, to the front, turned by]
    const sides = spots.flatMap((x, i): P3[] => [
      [x, 1, 180],
      [spots[many - 1 - i]!, -1, 0],
    ])
    const ends: P3[] = [
      [1, 0, -90],
      [-1, 0, 90],
    ]
    const under = place.distance === undefined ? -0.14 : place.distance
    const out = (half: number) => half + depth / 2 + under
    for (const [i, [x, y, turn]] of [...sides, ...ends].entries()) {
      const [across, forward] = y ? [x, y * out(d / 2)] : [x * out(w / 2), 0]
      yield {
        floor: table.floor,
        position: [
          round(table.position[0] + right[0] * across + front[0] * forward),
          round(table.position[1] + right[1] * across + front[1] * forward),
        ],
        rotation: normalRotation(table.rotation + turn),
        lift: keepLift(),
        cost: i,
      }
    }
  }

  /** At the wall a thing looks at: right across, or a little beside that. */
  function* acrossFrom(from: HouseObject): Generator<Placement & { cost: number }> {
    const floor = house.floors.find((f) => f.id === from.floor)
    const room = floor && roomAt(floor, from.position)
    const front = frontOf(from.rotation)
    const [near] = (room ? roomFaces(floor, room) : [])
      .flatMap((face) => {
        const down = -dot(front, face.out)
        const off = faceOff(face, from.position)
        const hit: P2 = [from.position[0] + (front[0] * off) / down, from.position[1] + (front[1] * off) / down]
        const t = faceT(face, hit)
        return down > 0.7 && off > 0 && t > face.lo && t < face.hi ? [{ face, off, t }] : []
      })
      .sort((a, b) => a.off - b.off)
    if (!near) throw new PlaceError(`place.opposite: "${from.id}" looks at no wall; use \`against\``)
    const { face, t } = near
    const [first, last] = [face.lo + width / 2, face.hi - width / 2]
    if (last < first) throw new PlaceError(`place.opposite: the wall "${from.id}" looks at is too short for it`)
    const middle = Math.min(last, Math.max(first, t))
    for (let off = 0; off <= MOST_ASIDE; off += 0.1)
      for (const at of off ? [middle - off, middle + off] : [middle])
        if (at >= first - 1e-6 && at <= last + 1e-6)
          yield { ...atFace(face, at, object), floor: floor!.id, lift: wallLift(floor!, true), cost: off }
  }
}

/** Metres beside the middle where one still looks at a thing. */
const MOST_ASIDE = 1.2

/** Whether a piece of parts, which may stand anywhere, was put with its back to a wall. */
function hasBackToWall(house: House, object: HouseObject): boolean {
  if (object.type !== 'custom') return false
  const floor = house.floors.find((f) => f.id === object.floor)
  const room = floor && roomAt(floor, object.position)
  if (!room) return false
  const front = frontOf(object.rotation)
  return roomFaces(floor, room).some((face) => {
    const behind = faceOff(face, object.position) - objectSize(object)[1] / 2
    const t = faceT(face, object.position)
    const isThere = t > face.lo && t < face.hi
    return isThere && dot(face.out, front) > 0.99 && behind - depthAt(face, t) < 0.1 && behind > 0
  })
}

const cornersOf = ([w, s, e, n]: Rect): P2[] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
]

/** The corners of a part of a room, or an error when it isn't in it. */
function partOf(room: Room, part: Rect): P2[] {
  const middle: P2 = [(part[0] + part[2]) / 2, (part[1] + part[3]) / 2]
  if (!pointInPolygon(middle, room.outline))
    throw new PlaceError(`place.within: the middle of [${part.join(', ')}] is not in ${label(room)}`)
  return cornersOf(part)
}

/** What of a wall is in a part of the room; nothing when that doesn't reach it. */
export function faceIn(face: Face, part: Rect): Face | undefined {
  const corners = cornersOf(part)
  const [ts, offs] = [corners.map((p) => faceT(face, p)), corners.map((p) => faceOff(face, p))]
  // As a rule a part goes from wall to wall, not from the middle of one to that of the other.
  if (Math.min(...offs) > face.depth + 0.15 || Math.max(...offs) < 0.3) return undefined
  const [lo, hi] = [Math.max(face.lo, Math.min(...ts)), Math.min(face.hi, Math.max(...ts))]
  return hi - lo > 0.1 ? { ...face, lo, hi } : undefined
}

/** Throws a `PlaceError` when one of its words isn't right in itself; whether there is such a thing is not looked at. */
export function checkPlace(place: Place) {
  const wrong = (message: string) => {
    throw new PlaceError(`place${message}`)
  }
  if (typeof place !== 'object' || place === null || Array.isArray(place)) {
    wrong(' must be an object, such as {"room": "living", "against": "north"}')
  }
  for (const [field, value] of Object.entries(place) as [string, unknown][]) {
    if (value === undefined) continue
    if (!(ALL_FIELDS as readonly string[]).includes(field)) {
      const near = closest(field, ALL_FIELDS, 1)[0]
      wrong(`: unknown field "${field}"${near ? `, did you mean "${near}"?` : `; it takes ${ALL_FIELDS.join(', ')}`}`)
    }
    if ((field === 'against' || field === 'outside') && !SIDES.includes(value as Side)) {
      wrong(`.${field} must be one of ${SIDES.join(', ')}, got ${JSON.stringify(value)}`)
    }
    if (field === 'side' && !['left', 'right', 'front', 'behind'].includes(value as string)) {
      wrong(`.side must be left, right, front or behind, got ${JSON.stringify(value)}`)
    }
    if (field === 'within' && !(Array.isArray(value) && value.length === 4 && value.every(Number.isFinite))) {
      wrong(`.within must be [west, south, east, north] in metres, got ${JSON.stringify(value)}`)
    }
    if (field === 'beneath') {
      const ids = [value].flat()
      if (!ids.length || !ids.every((one) => typeof one === 'string'))
        wrong(`.beneath must be an id or a list of ids, got ${JSON.stringify(value)}`)
    }
    if (field === 'along' && !(typeof value === 'number' && value >= 0 && value <= 1)) {
      wrong(`.along must be a number from 0 (west or south end) to 1, got ${JSON.stringify(value)}`)
    }
    if (field === 'distance' && !(typeof value === 'number' && value >= 0 && value <= 200)) {
      wrong(`.distance must be metres from 0 to 200, got ${JSON.stringify(value)}`)
    }
    if (field === 'clear' && !(typeof value === 'number' && value >= 0 && value <= 10)) {
      wrong(`.clear must be metres from 0 to 10, got ${JSON.stringify(value)}`)
    }
    if (field === 'aside' && !(typeof value === 'number' && Math.abs(value) <= 50)) {
      wrong(`.aside must be metres to the right, or to the left below 0, got ${JSON.stringify(value)}`)
    }
    if (field === 'turn' && !Number.isFinite(value)) {
      wrong(`.turn must be degrees, got ${JSON.stringify(value)}`)
    }
    const isPoint = Array.isArray(value) && value.length === 2 && value.every((v) => Number.isFinite(v))
    if (field === 'facing' && typeof value !== 'string' && !isPoint) {
      wrong(`.facing must be an id or a point [x, y], got ${JSON.stringify(value)}`)
    }
    if (field === 'center' && typeof value !== 'boolean') wrong('.center must be true')
    if (
      ['room', 'under', 'next_to', 'on', 'above', 'opposite', 'around'].includes(field) &&
      typeof value !== 'string'
    ) {
      wrong(`.${field} must be an id, got ${JSON.stringify(value)}`)
    }
  }
}

/** The room something outside is in by mistake. The garden goes on under the balcony of a flat upstairs. */
function roomOver(house: House, point: P2): Room | undefined {
  const level = groundFloor(house)
  const room = level && roomAt(level, point)
  return room?.open && !streetFloor(house) ? undefined : room
}

// ---------------------------------------------------------------- moving by hand

/**
 * Where an object comes to stand that someone drags to `point`: it stays between the walls of a room, or in
 * the garden; hung things slide along the walls. Undefined: not there, it stays where it was.
 * `start`: as it was before; what stood in a wall already (a sofa across a corridor) still goes on in its room.
 */
export function slide(
  house: House,
  object: HouseObject,
  point: P2,
  start?: HouseObject,
): Pick<HouseObject, 'position' | 'rotation'> | undefined {
  const floor = house.floors.find((f) => f.id === object.floor)
  const level = floor ?? groundFloor(house)
  if (standing(object.type) === 'hung') {
    const room = floor && (roomAt(floor, point) ?? roomAt(floor, object.position))
    const faces = room ? roomFaces(floor, room) : level ? outsideFaces(level) : []
    const half = objectSize(object)[0] / 2
    const face = faces
      .filter((f) => f.hi - f.lo >= 2 * half)
      .sort((a, b) => faceDistance(a, point) - faceDistance(b, point))[0]
    return face && atFace(face, Math.min(face.hi - half, Math.max(face.lo + half, faceT(face, point))), object)
  }
  const { rotation } = object
  const shape = footprint({ ...object, position: [0, 0] })
  const [w, s, e, n] = bounds(shape)
  const between = (value: number, low: number, high: number) =>
    round(low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value)))
  const free = (position: P2) =>
    !level?.walls.some((wall) => penetration(footprint({ ...object, position }), wallFootprint(wall)) > 0.03)
  if (!floor) {
    const edges = groundsOf(house)
    const { position: from } = start ?? object
    // What stands beyond it already may stay out there.
    const [west, south, east, north] = bounds([
      [edges[0], edges[1]],
      [edges[2], edges[3]],
      ...shape.map(([x, y]): P2 => [x + from[0], y + from[1]]),
    ])
    const at = ([x, y]: P2): P2 => [between(x, west - w, east - e), between(y, south - s, north - n)]
    // Along the house instead of into it.
    return [point, [point[0], object.position[1]] as P2, [object.position[0], point[1]] as P2]
      .map(at)
      .filter((position) => free(position) && !roomOver(house, position))
      .map((position) => ({ position, rotation }))[0]
  }
  const room = roomAt(floor, point) ?? roomAt(floor, object.position)
  if (!room) return { position: point, rotation }
  const [west, south, east, north] = bounds(room.outline)
  const faces = roomFaces(floor, room)
  const gap = (side: Side, at: P2) => {
    const half = side === 'west' || side === 'east' ? n : e
    const depths = faces
      .filter((face) => face.side === side)
      .map((face) => depthAt(face, Math.min(face.hi - half, Math.max(face.lo + half, faceT(face, at))), half))
    return depths.length ? Math.max(...depths) + WALL_GAP : 0
  }
  const inside = (at: P2): P2 => [
    between(at[0], west + gap('west', at) - w, east - gap('east', at) - e),
    between(at[1], south + gap('south', at) - s, north - gap('north', at) - n),
  ]
  const fits = (position: P2) => pointInPolygon(position, room.outline) && free(position)
  const position = inside(point)
  if (fits(position)) return { position, rotation }
  // A corner of the room or a wall in it juts in: along that wall instead of into it.
  const [x, y] = object.position
  const along = [
    inside(besideWalls(level!.walls, shape, position)),
    inside([position[0], y]),
    inside([x, position[1]]),
  ].filter(fits)
  if (along.length) {
    const far = (p: P2) => Math.hypot(p[0] - position[0], p[1] - position[1])
    return { position: along.reduce((a, b) => (far(b) < far(a) ? b : a)), rotation }
  }
  const stuck =
    start &&
    roomAt(floor, start.position) === room &&
    floor.walls.some((wall) => penetration(footprint(start), wallFootprint(wall)) > 0.03)
  return stuck && pointInPolygon(position, room.outline) ? { position, rotation } : undefined
}

/** The nearest place where a shape is out of the walls it is in. */
function besideWalls(walls: Wall[], shape: P2[], [x, y]: P2): P2 {
  for (let i = 0; i < 4; i++) {
    const deepest = walls
      .map((wall) =>
        wayOut(
          shape.map(([a, b]): P2 => [a + x, b + y]),
          wallFootprint(wall),
        ),
      )
      .reduce((a, b) => (b.depth > a.depth ? b : a), { depth: 0, axis: [0, 0] as P2 })
    if (deepest.depth <= 0.03) break
    x += deepest.axis[0] * (deepest.depth + WALL_GAP)
    y += deepest.axis[1] * (deepest.depth + WALL_GAP)
  }
  return [x, y]
}

/** The surface that `stands` means, or an error with those there are. */
export function restFor(house: House, stands: string, said: string): { base: HouseObject; rest: Rest; stands: string } {
  const { id, name } = readStands(stands)
  const base = find(house, id, 'object')?.item
  if (!base) throw new PlaceError(`${said}: ${unknownId(house, id, 'object')}`)
  const rest = restNamed(base, name)
  if (!rest) {
    throw new PlaceError(`${said}: nothing on ${base.id} is called "${name}"${withRests(base)}`)
  }
  return { base, rest, stands: name === undefined ? base.id : `${base.id}/${name}` }
}

/** Where something this wide and deep is put down on a surface: how far to the right of the middle of the thing and to its front. */
function spotOn(base: HouseObject, { areas, name }: Rest, size: readonly number[]): P2 {
  if ((base.as ?? base.type) === 'kitchen' && (name === undefined || name === 'worktop')) return restSpot(base, size)
  const share = ([l, f, r, b]: Rect) => (r - l) * (b - f)
  const [l, f, r, b] = areas.reduce((a, one) => (share(one) > share(a) + 1e-6 ? one : a))
  return [(l + r) / 2, -(f + b) / 2]
}

/** What is wrong with what a thing says it stands on, as far as that is known. */
function lostStand(house: House, { stands, floor }: HouseObject): string | undefined {
  if (stands === undefined) return undefined
  const { id, name } = readStands(stands)
  const base = house.objects.find((one) => one.id === id)
  // The things of a room that furnishes itself are only there once its file is read.
  const isLater = house.floors.some(({ rooms }) =>
    rooms.some((room) => room.from !== undefined && id.startsWith(`${room.id}.`)),
  )
  if (!base) return isLater ? undefined : `stands on "${stands}", which isn't there: say on what it stands, or its lift`
  if (base.floor !== floor) return `stands on ${label(base)}, which is on another floor`
  if ((base.from === undefined || base.parts) && !restNamed(base, name))
    return `stands on "${stands}", but ${label(base)} has no "${name}"${withRests(base)}`
  return undefined
}

/** The names of what one can stand on. */
function withRests(base: HouseObject): string {
  const names = restsOf(base).flatMap(({ name }) => (name === undefined ? [] : [`"${base.id}/${name}"`]))
  return `: its top is "${base.id}"${names.length ? `, and there is ${names.join(', ')}` : ''}`
}

/** What an object stands on: as it says, else (in older houses) going by its height. */
export const restsOn = (house: House, object: HouseObject): HouseObject | undefined => standsOn(house, object)?.base

/** Whether one thing stands on another, at any level. */
export function isUnder(house: House, lower: Pick<HouseObject, 'id'>, upper: HouseObject): boolean {
  const seen = new Set<string>()
  for (let under = restsOn(house, upper); under && !seen.has(under.id); under = restsOn(house, under)) {
    if (under.id === lower.id) return true
    seen.add(under.id)
  }
  return false
}

/** The same with what `stands` is for it; without that it isn't clear on which part it stands. */
export function standsOn(house: House, object: HouseObject): { base: HouseObject; stands?: string } | undefined {
  if (object.lift === undefined && object.stands !== undefined) {
    const { id } = readStands(object.stands)
    const base = house.objects.find((one) => one.id === id)
    return base && base !== object ? { base, stands: object.stands } : undefined
  }
  const lift = liftOf(house, object)
  if (lift < 0.05 || standing(object.type) === 'hung' || standing(object.type) === 'ceiling') return undefined
  // On a sofa or a bed, houses from before `top` have things at its full height, later ones at a share of any height.
  let best: { base: HouseObject; off: number; stands?: string } | undefined
  for (const base of house.objects) {
    // The height of a lamp counts from the ceiling, and nothing stands on it.
    if (base.id === object.id || base.floor !== object.floor || standing(base.type) === 'ceiling') continue
    const [x, y] = [base.position[0] - object.position[0], base.position[1] - object.position[1]]
    const [w, d, h] = objectSize(base)
    if (Math.hypot(x, y) > Math.hypot(w, d) / 2 + 0.02) continue
    const low = liftOf(house, base)
    if (lift < low - 0.02 || lift > low + h + 0.02 || !pointInPolygon(object.position, footprint(base))) continue
    const rest = restAt(base, lift - low, object.position)
    const heights = [topOf(house, base), low + h, low + h * (CATALOG[base.type]?.top ?? 1)]
    const off = Math.min(rest?.off ?? Infinity, ...heights.map((height) => Math.abs(height - lift)))
    if (off < 0.02 && (!best || off < best.off - 1e-6)) best = { base, off, ...(rest && { stands: rest.stands }) }
  }
  return best
}

/** Whether a point lies on an object's horizontal footprint (with a small margin for rounding). */
export function onFootprint(point: P2, object: HouseObject, margin = 0.02): boolean {
  return pointInPolygon(point, footprint(object, margin))
}

// ---------------------------------------------------------------- what is wrong with a place

type FoundOf<K extends Kind> = Extract<Found, { kind: K }>

interface Problem {
  kind: WarningKind
  text: string
  /** The same for both sides of a pair, so it is told once. */
  key: string
  /** Of a pair the other one. */
  other?: string
  /** A hint rather than a mistake. */
  mild?: boolean
}

/** Where the floor with this index is open for the stairs that come up from the floor below. */
export function stairOpenings(house: House, index: number): P2[][] {
  const below = house.floors[index - 1]
  return below ? house.objects.filter((o) => isStairs(o.type) && o.floor === below.id).flatMap(stairsGround) : []
}

/** How much of a room the stairs that come up from the floor below take, in square metres. */
export function openingArea(house: House, floor: Floor, room: Room): number {
  const holes = stairOpenings(house, house.floors.indexOf(floor))
  if (!holes.length) return 0
  const inside = clearOutline(floor, room)
  // Two that lie over each other are one.
  return Math.max(0, area(inside) - areaOf(holes.reduce((left, hole) => subtractEach(left, edges(hole)), [inside])))
}

/** What one can walk on in a room, in square metres: from wall to wall, without the opening of the stairs from below. */
export const roomArea = (house: House, floor: Floor, room: Room): number =>
  Math.max(0, clearArea(floor, room) - openingArea(house, floor, room))

/** Problems of an opening: floor-to-ceiling window, hitting another wall, or a too-narrow garage door. */
function openingProblems({ id, item, wall, floor }: FoundOf<'opening'>): string[] {
  const out: string[] = []
  if (item.type === 'window' && item.sill <= 0.1 && item.height >= 1.8) {
    const instead = wall.exterior ? '"glassdoor" or "door"' : '"door", "glassdoor" or "passage"'
    out.push(
      `${id} is a window down to the floor${wall.exterior ? '' : ' between two rooms'}: is a door meant? Then set its type to ${instead}`,
    )
  }
  const [from, to] = [item.at - item.width / 2, item.at + item.width / 2]
  for (const hit of wallJunctions(floor, wall)) {
    if (from < hit.to - 0.01 && to > hit.from + 0.01) {
      out.push(`${id} meets the wall ${hit.wall.id}: move it along ${wall.id} so it stays clear`)
    }
  }
  if (item.type === 'garage' && item.width < 2) {
    out.push(`${id} is only ${item.width} m wide for a garage door (usual: 2.5 m)`)
  }
  return out
}

/** What looks wrong about where these things are: one line each, with a hint. */
export const placementWarnings = (house: House, ids: Iterable<string>): string[] =>
  placementFaults(house, ids).map(({ message }) => message)

/**
 * After a change to the things with these ids: what looks wrong about them, and what does since then about others. A new
 * wall cuts through a window nobody touched, a lower roof through a door; what was wrong before is not told again. Of the
 * building it is only what is new. `ids` also has those that are gone.
 */
export function faultsAfter(before: House, after: House, ids: string[]): Fault[] {
  const all = (house: House) => entries(house).map(({ id }) => id)
  const building = isBuildingChanged(before, after, ids) ? buildingFaults(after, before) : []
  const own = [...placementFaults(after, ids), ...building]
  if (onlyLook(before, after, ids)) return own
  const told = new Set(own.map(({ message }) => message))
  // The changed ones first here, too: of two in each other's way it is the same line then.
  const others = placementFaults(after, [...ids, ...all(after)]).filter(({ message }) => !told.has(message))
  const suspect = new Set(
    others.flatMap(({ item, other }) => {
      const id = (item as { id?: unknown }).id
      return [...(typeof id === 'string' ? [id] : []), ...(other ? [other] : [])]
    }),
  )
  const isOld = suspect.size
    ? among(
        placementWarnings(
          before,
          all(before).filter((id) => suspect.has(id)),
        ),
      )
    : () => false
  return [...own, ...others.filter(({ message }) => !isOld(message))]
}

/**
 * Whether these are areas on the ground that change nothing for the things: one that is no higher than the ground and lies
 * on none that is, and leaves things as far within the grounds as they were.
 */
function onlyLook(before: House, after: House, ids: string[]): boolean {
  const zones = [before, after].flatMap(({ scene }) => scene.zones)
  const changed = zones.filter(({ id }) => ids.includes(id)).map(({ outline }) => bounds(outline))
  const high = zones.flatMap(({ elevation, outline }) => (elevation ? [bounds(outline)] : []))
  if (!ids.every((id) => zones.some((zone) => zone.id === id)) || high.some((a) => changed.some((b) => meet(a, b))))
    return false
  const [was, is] = [groundsOf(before), groundsOf(after)]
  if (String(was) === String(is)) return true
  // It is also looked at where a thing in the way of a door could go instead.
  const isWellIn = (object: HouseObject, [w, s, e, n]: Rect) => {
    const [x, y] = object.position
    const [width, depth] = objectSize(object)
    return Math.min(x - w, e - x, y - s, n - y) > Math.hypot(width, depth) / 2 + FARTHEST + 0.1
  }
  return after.objects.every((object) => object.floor !== undefined || (isWellIn(object, was) && isWellIn(object, is)))
}

/** Faults for somebody who doesn't ask where they are in the file. */
export const asWarnings = (faults: Fault[], kind: WarningKind = 'piece'): Warning[] =>
  faults.map((fault) => {
    const { id = (fault.item as { id?: unknown }).id } = fault
    const { other } = fault
    return {
      kind: fault.kind ?? kind,
      message: fault.message,
      ...(typeof id === 'string' && { id }),
      ...(other && { other }),
    }
  })

/**
 * Whether a warning is among these. A house that is raised rounds its heights another way: a centimetre is nothing new.
 * Of a large house there are hundreds of them: only those with the same words are looked at number by number.
 */
function among(warnings: string[]): (message: string) => boolean {
  const read = (text: string) => {
    const parts = text.split(/(\d+(?:\.\d+)?)/)
    return { words: parts.filter((_, i) => i % 2 === 0).join('\0'), numbers: parts.filter((_, i) => i % 2).map(Number) }
  }
  const exactly = new Set(warnings)
  const byWords = new Map<string, number[][]>()
  for (const text of exactly) {
    const { words, numbers } = read(text)
    const alike = byWords.get(words)
    if (alike) alike.push(numbers)
    else byWords.set(words, [numbers])
  }
  return (message) => {
    if (exactly.has(message)) return true
    const { words, numbers } = read(message)
    return (byWords.get(words) ?? []).some((old) => old.every((n, i) => Math.abs(n - numbers[i]!) < 0.011))
  }
}

/** Whether it is told of a thing that it blocks this door. */
export const blocksDoor = (house: House, object: HouseObject, door: string): boolean =>
  problemsOf(house, object, exactly(house)).some(({ kind, key }) => kind === 'door' && key === `${object.id} ${door}`)

/** The same with the things: of two that are in each other's way, the one that comes first in `ids`. */
export function placementFaults(house: House, ids: Iterable<string>): Fault[] {
  const told = new Map<string, Fault>()
  const known = new Map(entries(house).map((found) => [found.id, found]))
  const objects = new Map(house.objects.toReversed().map((object) => [object.id, object]))
  const look = (id: string) => known.get(id) ?? find(house, id, 'opening', 'roofItem', 'floor')
  const exact = exactly(house)
  const problemsFor = once((object: HouseObject) => problemsOf(house, object, exact))
  for (const id of new Set(ids)) {
    const found = look(id)
    const opening = found?.kind === 'opening' ? found : undefined
    for (const [i, message] of (opening ? openingProblems(opening) : []).entries()) {
      told.set(`${id} opening ${i}`, { message, item: opening!.item, kind: 'opening' })
    }
    const object = objects.get(id)
    for (const problem of object ? problemsFor(object) : []) {
      if (told.has(problem.key)) continue
      const { text: message, kind, other } = problem
      told.set(problem.key, { message, item: object, kind, ...(other && { other }) })
    }
    const nothing = object && openFault(object)
    if (nothing) told.set(`${id} open`, { message: nothing, item: object, kind: 'piece' })
    for (const text of inwardProblems(object?.parts ?? [])) {
      told.set(`${id} ${text}`, { message: `${label(object!)}: ${text}`, item: object!, kind: 'piece' })
    }
  }
  for (const id of new Set(ids)) {
    const found = look(id)
    if (found?.kind !== 'opening' && found?.kind !== 'roofItem' && found?.kind !== 'floor') continue
    for (const [key, message] of structureWarnings(house, found)) {
      if (!told.has(key)) told.set(key, { message, item: found.item, kind: found.kind === 'floor' ? 'height' : 'roof' })
    }
  }
  const asked: Asked = {
    label,
    isSaid: (object, other) => {
      const keys = [`${object.id} ${other}`, pairOf(object.id, other)]
      return problemsFor(object).some(({ key }) => keys.includes(key))
    },
    fits: (object) => {
      const now = objects.get(object.id)!
      return problemsOf(house, object, exact).length <= problemsFor(now).length
    },
  }
  for (const { key, message, item } of swingFaults(house, new Set(ids), asked)) {
    told.set(key, { message, item, kind: 'opens' })
  }
  return [...told.values()]
}

/** Warnings about openings clipped by a roof slope, roof items overhanging a ridge or roof edge, and floors in each other. */
function structureWarnings(house: House, found: FoundOf<'opening' | 'roofItem' | 'floor'>): [string, string][] {
  const out: [string, string][] = []
  const { id } = found
  if (found.kind === 'floor') {
    const index = house.floors.indexOf(found.item)
    for (const i of [index - 1, index]) {
      const [low, high] = [house.floors[i], house.floors[i + 1]]
      const free = low && high ? floorElevation(house, high.id) - floorElevation(house, low.id) : Infinity
      if (free > (low?.height ?? 0) - 0.1) continue
      out.push([
        `${low!.id} ceiling`,
        `the walls of "${low!.id}" are ${low!.height} m high, but "${high!.id}" begins ${round(free)} m above it and cuts them off: change the elevation or the height of one of them`,
      ])
    }
    return out
  }
  if (found.kind === 'opening') {
    const { item, wall, floor } = found
    const elevation = floorElevation(house, floor.id)
    const half = item.width / 2
    const pts = isCurved(item) ? outlineOf(item) : [-half, 0, half].map((x): P2 => [x, item.height])
    const [{ slope, top }] = pts
      .map(([x, z]) => {
        const p = wallPoint(wall, item.at + x)
        const above = hasFloorAbove(house, floor.id, p) ? Infinity : (roofAt(house, ...p) ?? Infinity) - elevation
        return { slope: above, top: item.sill + z }
      })
      .sort((a, b) => a.slope - a.top - b.slope + b.top) as [{ slope: number; top: number }]
    if (top > slope + 0.02) {
      out.push([
        `${id} roof`,
        `${id} reaches ${round(top)} m, but the roof slope leaves only ${round(Math.max(0, slope))} m there: lower it, make it shorter, or move it`,
      ])
    }
  } else if (found.item.type !== 'chimney') {
    const { ridge, edge } = roofItemOverhang(found.roof, found.item)
    if (ridge > 0.02) {
      out.push([
        `${id} ridge`,
        `${id} sticks out over the ridge or hip of roof "${found.roof.id}": move it onto one slope or make it smaller`,
      ])
    }
    if (edge > 0.02) {
      out.push([
        `${id} edge`,
        `${id} reaches ${round(edge)} m past the edge of roof "${found.roof.id}": move it inward or make it smaller`,
      ])
    }
  }
  return out
}

/** How wrong a thing is where it stands: 100 for what one might want so, 1000 for each mistake. */
export const penalty = (house: House, object: HouseObject, exact?: Exact): number =>
  problemsOf(house, object, exact).reduce((sum, problem) => sum + (problem.mild ? 100 : 1000), 0)

/** Something outside that begins above a storey, a dormer or the beams of the one over it: there nobody sees it who looks into this one. */
export function isOverhead(house: House, object: HouseObject, view: View): boolean {
  const floor = object.floor === undefined && house.floors.find(({ id }) => id === view)
  if (!floor) return false
  const boxes = object.parts?.flatMap(partBoxes) ?? []
  const low = liftOf(house, object) + (boxes.length ? Math.min(...boxes.map(({ min }) => min[2])) : 0)
  return low > floorElevation(house, view) + floor.height - 0.35
}
export { liftOf, topOf }

/** The floor under something that hangs from its ceiling. */
const hangsOver = (house: House, object: HouseObject) =>
  standing(object.type) === 'ceiling' ? house.floors.find((f) => f.id === object.floor) : undefined

/** How high the lower edge of an object is above its floor, also of what hangs from the ceiling. */
export function lowerEdge(house: House, object: HouseObject): number {
  const floor = hangsOver(house, object)
  return floor ? round(floor.height - liftOf(house, object) - objectSize(object)[2]) : liftOf(house, object)
}

/** Hangs an object from the ceiling with its lower edge at this height; others have that as their `lift` anyway. */
export function hangAt(house: House, object: HouseObject, height: number): void {
  const floor = hangsOver(house, object)
  if (!floor) return
  const lift = round(floor.height - height - objectSize(object)[2])
  if (lift) object.lift = lift
  else delete object.lift
}

/** The corners of what an object covers on the ground (a tree: its trunk), counter-clockwise. */
export function footprint(object: HouseObject, margin = 0): P2[] {
  let [w, d] = objectSize(object)
  if (object.type === 'tree' || object.type === 'parasol') [w, d] = [Math.min(w, 0.6), Math.min(d, 0.6)]
  w += 2 * margin
  d += 2 * margin
  const front = frontOf(object.rotation)
  const right: P2 = [-front[1], front[0]]
  const [x, y] = object.position
  const corner = (a: number, b: number): P2 => [
    x + right[0] * a * w - front[0] * b * d,
    y + right[1] * a * w - front[1] * b * d,
  ]
  return [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)]
}

/** How deep two convex polygons are in each other; 0 = apart. */
const penetration = (a: P2[], b: P2[]): number => wayOut(a, b).depth

/** The same, with the direction in which the first one gets out of the other soonest. */
function wayOut(a: P2[], b: P2[]): { depth: number; axis: P2 } {
  let depth = Infinity
  let way: P2 = [0, 0]
  for (const polygon of [a, b]) {
    for (const [i, p] of polygon.entries()) {
      const q = polygon[(i + 1) % polygon.length]!
      const length = Math.hypot(q[0] - p[0], q[1] - p[1])
      const axis: P2 = [(q[1] - p[1]) / length, (p[0] - q[0]) / length]
      const [pa, pb] = [a.map((c) => dot(c, axis)), b.map((c) => dot(c, axis))]
      const [back, on] = [Math.max(...pa) - Math.min(...pb), Math.max(...pb) - Math.min(...pa)]
      if (Math.min(back, on) < depth) {
        depth = Math.min(back, on)
        way = back < on ? [-axis[0], -axis[1]] : axis
      }
      if (depth <= 0) return { depth: 0, axis: way }
    }
  }
  return { depth, axis: way }
}

/** What a wall covers of the plan, from end to end of its centre line. */
export function wallFootprint(wall: Wall): P2[] {
  const length = wallLength(wall)
  const half = wall.thickness / 2
  return [
    wallPoint(wall, 0, -half),
    wallPoint(wall, length, -half),
    wallPoint(wall, length, half),
    wallPoint(wall, 0, half),
  ]
}

/** The part of a convex polygon in front of a wall, on one side, as a range along the wall. */
function inFront(polygon: P2[], wall: Wall, left: 1 | -1, reach: number): [number, number] | undefined {
  const [dx, dy] = wallDirection(wall)
  const points = polygon.map(([x, y]): P2 => {
    const p: P2 = [x - wall.from[0], y - wall.from[1]]
    return [dot(p, [dx, dy]), dot(p, [-dy, dx]) * left - wall.thickness / 2]
  })
  const kept = clip(
    clip(points, (p) => p[1] + 0.05),
    (p) => reach - p[1],
  )
  if (!kept.length) return undefined
  const ts = kept.map((p) => p[0])
  return [Math.min(...ts), Math.max(...ts)]
}

/** The part of a convex polygon in a wall or before it, on both sides, as a range along the wall. */
function around(polygon: P2[], wall: Wall, reach: number): [number, number] | undefined {
  const [dx, dy] = wallDirection(wall)
  const far = wall.thickness / 2 + reach
  const points = polygon.map(([x, y]): P2 => {
    const p: P2 = [x - wall.from[0], y - wall.from[1]]
    return [dot(p, [dx, dy]), dot(p, [-dy, dx])]
  })
  const kept = clip(
    clip(points, (p) => far + p[1]),
    (p) => far - p[1],
  )
  if (!kept.length) return undefined
  const ts = kept.map((p) => p[0])
  return [Math.min(...ts), Math.max(...ts)]
}

function clip(polygon: P2[], inside: (p: P2) => number): P2[] {
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    const [da, db] = [inside(a), inside(b)]
    const out: P2[] = da >= 0 ? [a] : []
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)])
    return out
  })
}

/** What grows into its like in a garden, and around the trees there. */
const GROWING = ['bush', 'hedge', 'flowerbed']
const TREES = ['tree', 'conifer']
/** Nearer than this, two of a kind are one that was added twice. */
const SAME_SPOT = 0.1

/**
 * The flights a thing may be: stairs are one, and so is a staircase of one's own that says which stairs it is, at its
 * size, with its front where one steps onto it. Which way a winding one of one's own turns nobody says: both.
 */
function flightsOf(object: HouseObject): HouseObject[] {
  if (isStairs(object.type)) return [object]
  const type = actsAs(object)
  if (!isStairs(type)) return []
  const flight = { ...object, type, size: objectSize(object) }
  return canMirror(type) ? [flight, { ...flight, turn: -turnOf(flight) }] : [flight]
}

/** Where one stands before the first step. Off spiral stairs one steps over their own place: only what is beyond it. */
function footOf(flight: HouseObject, shape: P2[]): P2[] {
  const [far, first] = wayUp(flight) as [P2, P2]
  return [...[0.2, 0.4, 0.6, 0.8].map((k) => mix(first, far, k)).filter((p) => !pointInPolygon(p, shape)), far]
}

/**
 * Pairs that belong into each other: chairs under tables, presents under the tree, a cat on the sofa, the bushes of a
 * hedge, a bush in a bed or at the foot of a tree. A piece of one's own is what its `as` says.
 */
function belongTogether(house: House, a: HouseObject, b: HouseObject): boolean {
  const [one, other] = [actsAs(a), actsAs(b)]
  const pair = (x: string[], y: string[]) =>
    (x.includes(one) && y.includes(other)) || (y.includes(one) && x.includes(other))
  if (pair(['presents', 'cat', 'dog'], ['christmastree']) || pair(['parasol'], TABLES)) return true
  if (pair(GROWING, [...GROWING, ...TREES])) {
    const apart = Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1])
    return one !== other || apart >= SAME_SPOT
  }
  if (pair(['chair'], TABLES)) {
    const [chair, table] = one === 'chair' ? [a, b] : [b, a]
    return !pointInPolygon(chair.position, footprint(table))
  }
  const [upper, lower] = liftOf(house, a) > liftOf(house, b) ? [a, b] : [b, a]
  if (upper.stands !== undefined && standsOn(house, upper)?.base.id === lower.id) return true
  // On a print or a mirror nothing stands: what is in the same spot there hangs in it.
  return (
    standing(upper.type) !== 'hung' &&
    thickness(lower) >= 0.1 &&
    liftOf(house, upper) > 0.2 &&
    pointInPolygon(upper.position, footprint(lower))
  )
}

/** The room a thing takes by its size. */
interface Spot {
  low: number
  high: number
  shape: P2[]
  box: Rect
  /** How far its corners are from its middle. */
  reach: number
}

interface WallBox {
  shape: P2[]
  box: Rect
  dir: P2
}

function spotOf(house: House, object: HouseObject): Spot {
  const [low, shape] = [liftOf(house, object), footprint(object)]
  return { low, high: low + objectSize(object)[2], shape, box: bounds(shape), reach: radius(shape, object.position) }
}

function wallBoxOf(wall: Wall): WallBox {
  const shape = wallFootprint(wall)
  return { shape, box: bounds(shape), dir: wallDirection(wall) }
}

/** One key for two things, whichever is looked at first; `say` has others, for one of them may be called "wall". */
const pairOf = (a: string, b: string) => [a, b].sort().join(' + ')

/** What things fill, each worked out once: every one is held against all others. */
interface Exact {
  /** By their parts. Undefined: only the size is known. */
  columns(object: HouseObject): Column[] | undefined
  spot(object: HouseObject): Spot
  wall(wall: Wall): WallBox
}

/** For one look at things: by the size only, nothing is kept. */
const bySize = (house: House): Exact => ({
  columns: () => undefined,
  spot: (object) => spotOf(house, object),
  wall: once(wallBoxOf),
})

function once<K, T>(work: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>()
  return (key) => {
    const before = known.get(key)
    if (before !== undefined || known.has(key)) return before!
    const now = work(key)
    known.set(key, now)
    return now
  }
}

/** As long as nobody changes the things. */
const exactly = (house: House): Exact => ({
  columns: once((object: HouseObject) => {
    const base = liftOf(house, object)
    return columnsOf(object)?.map((one) => ({ ...one, low: one.low + base, high: one.high + base }))
  }),
  spot: once((object: HouseObject) => spotOf(house, object)),
  wall: once(wallBoxOf),
})

const whole = (object: HouseObject, low: number): Column[] => [
  column(footprint(object), low, low + objectSize(object)[2]),
]

const thickness = (object: HouseObject) => Math.min(...objectSize(object).slice(0, 2))

/** Whether anything of one is in something of the other, deeper than `more` on the plan. */
function inEachOther(one: Column[], other: Column[], more: number): boolean {
  const [a, b] = [boxAround(one), boxAround(other)]
  const rest = other.filter(({ box }) => meet(box, a))
  return one.some(
    (x) =>
      meet(x.box, b) &&
      rest.some(
        (y) =>
          meet(x.box, y.box) &&
          Math.min(x.high, y.high) - Math.max(x.low, y.low) >= 0.03 &&
          penetration(x.outline, y.outline) > more,
      ),
  )
}

const meet = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

function boxAround(columns: Column[]): Rect {
  const box: Rect = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { box: one } of columns) {
    box[0] = Math.min(box[0], one[0])
    box[1] = Math.min(box[1], one[1])
    box[2] = Math.max(box[2], one[2])
    box[3] = Math.max(box[3], one[3])
  }
  return box
}

/** How deep columns are in a wall. What is in one of its openings, such as a curtain in the reveal, is not in it. */
function depthInWall(
  columns: Column[],
  wall: Wall,
  bottom: number,
  { shape, box, dir: [dx, dy] }: WallBox = wallBoxOf(wall),
): number {
  return Math.max(
    0,
    ...columns.map(({ outline, low, high, box: own }) => {
      if (!meet(own, box)) return 0
      const along = outline.map(([x, y]) => dot([x - wall.from[0], y - wall.from[1]], [dx, dy]))
      const open = wall.openings.some(({ at, width, sill, height }) => {
        const [from, to] = [at - width / 2 - 0.03, at + width / 2 + 0.03]
        const [foot, top] = [bottom + sill - 0.03, bottom + sill + height + 0.03]
        return Math.min(...along) >= from && Math.max(...along) <= to && low >= foot && high <= top
      })
      return open ? 0 : penetration(outline, shape)
    }),
  )
}

/** What a piece made of parts leaves free of a window or a door it stands in front of. */
function leftFree(columns: Column[], wall: Wall, opening: Opening, reach: number, bottom: number) {
  const [from, to] = [opening.at - opening.width / 2, opening.at + opening.width / 2]
  const [sill, top] = [bottom + opening.sill, bottom + opening.sill + opening.height]
  const inTheWay = columns.flatMap(({ outline, low, high }) => {
    const range = low < top && high > sill ? around(outline, wall, reach) : undefined
    return range && range[1] > from && range[0] < to ? [{ range, low, high }] : []
  })
  const CELLS = 12
  const cell = (i: number, a: number, b: number) => a + ((i + 0.5) / CELLS) * (b - a)
  let hidden = 0
  for (let i = 0; i < CELLS; i++) {
    const t = cell(i, from, to)
    const there = inTheWay.filter(({ range }) => range[0] <= t && t <= range[1])
    for (let k = 0; k < CELLS; k++) {
      const z = cell(k, sill, top)
      if (there.some(({ low, high }) => low <= z && z <= high)) hidden++
    }
  }
  // One steps over a sill, and walks under a canopy.
  const standing = inTheWay.filter(({ low, high }) => low <= bottom + 1.9 && high > sill + 0.12)
  let [free, at] = [0, from]
  for (const { range } of standing.sort((a, b) => a.range[0] - b.range[0])) {
    free = Math.max(free, range[0] - at)
    at = Math.max(at, range[1])
  }
  return { hidden: hidden / CELLS ** 2, free: Math.max(free, to - at) }
}

/** An outlet in the ceiling and the lamp that hangs at it. */
const lampAtOutlet = (house: House, a: HouseObject, b: HouseObject): boolean => {
  const [outlet, lamp] = a.type === 'lampoutlet' ? [a, b] : [b, a]
  if (outlet.type !== 'lampoutlet' || lamp.type === 'lampoutlet') return false
  return standing(lamp.type) === 'ceiling' || liftOf(house, lamp) > 1
}

/**
 * `exact`: a piece made of parts is only in the way where one of its parts is. Without it by its size, as when a free spot
 * is looked for: nobody wants the new chair under the arc lamp.
 */
function problemsOf(house: House, object: HouseObject, exact: Exact = bySize(house)): Problem[] {
  const out: Problem[] = []
  const name = label(object)
  const entry = CATALOG[object.type]
  const stands = standing(object.type)
  const flat = entry?.flat === true
  const height = objectSize(object)[2]
  const { low, high, shape, box, reach } = exact.spot(object)
  const floor = house.floors.find((f) => f.id === object.floor)
  const level = floor ?? groundFloor(house)
  // Of stairs only for what is under and over them: they stand before a window as a whole.
  const filled = exact.columns(object)
  const parts = isStairs(object.type) ? undefined : filled
  const say = (kind: WarningKind, key: string, text: string, mild = false) =>
    out.push({ kind, key: `${object.id} ${key}`, text, mild })

  const lost = object.lift === undefined ? lostStand(house, object) : undefined
  if (lost) say('hang', 'stands', `${name} ${lost}`)

  // Where it stands.
  const room = floor ? roomAt(floor, object.position) : roomOver(house, object.position)
  if (floor && !room) {
    say('room', 'room', `${name} is outside every room of "${floor.id}": give it a place with \`room\``)
  }
  // The cloth of a tent is around its room, which has no walls.
  const isAround = (outline: P2[]) =>
    !level?.walls.length && outline.every((p) => pointInPolygon(p, footprint(object, 0.1)))
  if (!floor && room && !(object.parts && isAround(room.outline))) {
    say(
      'room',
      'room',
      `${name} counts as outside but stands in ${label(room)}: use a place with \`room\`, or \`outside\``,
    )
  }
  if (!floor && !entry?.outdoor && !ANYWHERE.includes(object.type)) {
    say(
      'room',
      'indoor',
      `${name} is indoor furniture standing outside: use a place with \`room\` if that isn't meant`,
      true,
    )
  }
  if (!floor && !room && !inPlot(house, object.position)) {
    say('room', 'plot', `${name} stands beyond the garden's edge (plot ${groundsOf(house).join(', ')})`, true)
  }
  // In nobody's way: where it is was all there is to say.
  if (!takesRoom(object)) return out
  /** Itself, what takes no room, and the other parts of the building it is one of. */
  const isAside = (other: HouseObject) => other.id === object.id || !takesRoom(other) || areOne(object, other)
  if (stands === 'ceiling') {
    for (const other of house.objects) {
      if (isAside(other) || other.floor !== object.floor || standing(other.type) !== 'ceiling') continue
      if (penetration(shape, footprint(other)) <= 0.05 || lampAtOutlet(house, object, other)) continue
      const key = pairOf(object.id, other.id)
      const text = `${name} hangs in the same spot as ${label(other)}: move one of them`
      out.push({ kind: 'overlap', key, text, other: other.id })
    }
    if (!floor) return out
    const edge = lowerEdge(house, object)
    if (edge < -0.02) {
      say('hang', 'floor', `${name} hangs down through the floor, to ${edge} m: hang it higher`)
      return out
    }
    for (const other of house.objects) {
      if (other.floor !== object.floor || standing(other.type) === 'ceiling' || isStairs(other.type)) continue
      if (isAside(other)) continue
      const under = liftOf(house, other)
      const top = under + objectSize(other)[2]
      if (top < edge + 0.03 || under > edge + height - 0.03) continue
      if (CATALOG[other.type]?.flat || penetration(shape, footprint(other)) <= 0.05) continue
      if (lampAtOutlet(house, object, other)) continue
      const theirs = exact.columns(other)
      if (theirs && !inEachOther(whole(object, edge), theirs, 0.05)) continue
      const key = pairOf(object.id, other.id)
      const into = `${name} hangs down to ${edge} m, into ${label(other)}, which is ${round(top)} m high`
      out.push({ kind: 'hang', key, text: `${into}: hang it higher or move it`, other: other.id })
    }
    return out
  }

  /** Of the floor its walls stand on, as seen from what the thing stands on: outside that may be a terrace. */
  const terrace = house.scene.zones.findLast((zone) => pointInPolygon(object.position, zone.outline))?.elevation ?? 0
  const bottom = floor || !level ? 0 : floorElevation(house, level.id) - terrace
  if (level) {
    // A gallery above the ground floor can cross the line of its walls.
    const atWall = floor ? parts : parts?.filter(({ low }) => low < bottom + level.height - 0.001)
    for (const wall of level.walls) {
      // What stands outside is in one within only by way of the outer ones.
      if (!floor && !wall.exterior) continue
      const wb = exact.wall(wall)
      if (!meet(box, wb.box)) continue
      let depth = penetration(shape, wb.shape)
      if (depth > 0 && atWall) depth = depthInWall(atWall, wall, bottom, wb)
      if (depth > (stands === 'hung' ? 0.015 : 0.03)) {
        const move = `move it ${round(depth + WALL_GAP)} m or use place.against`
        say('wall', 'wall', `${name} is partly inside the wall ${wall.id}: ${move}`)
        break
      }
    }
  }
  if (stands === 'hung' && level) {
    const wide = footprint(object, 0.12)
    const wideBox = bounds(wide)
    const near = level.walls.some((wall) => {
      const wb = exact.wall(wall)
      return meet(wideBox, wb.box) && penetration(wide, wb.shape) > 0
    })
    if (!near) say('hang', 'air', `${name} hangs in the air, away from any wall: use place.against`)
  }

  if (floor && !flat && stands !== 'hung') {
    // The next flight belongs above the one from below; only where one steps onto it there must be a floor.
    const feet = flightsOf(object).map((flight) => footOf(flight, shape))
    const isIn = (one: P2[]) =>
      penetration(shape, one) > 0.05 &&
      // What hangs there or goes up beside it is in nobody's way.
      (!parts || parts.some(({ outline, low: foot }) => foot < 0.3 && penetration(outline, one) > 0.05))
    // A staircase of one's own is told of only where a thing that is none would be, too.
    const isOwn = !isStairs(object.type)
    const hole = stairOpenings(house, house.floors.indexOf(floor)).find((one) =>
      feet.length ? feet.every((foot) => foot.some((p) => pointInPolygon(p, one))) && (!isOwn || isIn(one)) : isIn(one),
    )
    if (hole) say('stairs', 'stairs', `${name} stands over the opening the stairs come up through: move it off there`)
  }

  // Other things in the same spot.
  for (const other of flat ? [] : house.objects) {
    if (other.floor !== object.floor || isAside(other)) continue
    // First what is quick: hardly any is near.
    const { low: otherLow, high: otherHigh, shape: otherShape, reach: far } = exact.spot(other)
    const [dx, dy] = [object.position[0] - other.position[0], object.position[1] - other.position[1]]
    if (dx * dx + dy * dy > (reach + far) ** 2) continue
    if (Math.min(high, otherHigh) - Math.max(low, otherLow) < 0.03) continue
    if (CATALOG[other.type]?.flat || standing(other.type) === 'ceiling') continue
    const hung = stands === 'hung' || standing(other.type) === 'hung'
    // Two prints are thinner than what things may reach into each other. A socket behind a fridge is in nobody's way.
    const most = Math.min(hung ? 0.015 : 0.05, Math.max(thickness(object), thickness(other)) / 2)
    if (penetration(shape, otherShape) <= most || belongTogether(house, object, other)) continue
    const theirs = exact.columns(other)
    if ((filled || theirs) && !inEachOther(filled ?? whole(object, low), theirs ?? whole(other, otherLow), most))
      continue
    const key = pairOf(object.id, other.id)
    out.push({ kind: 'overlap', key, text: `${name} overlaps ${label(other)}: move one of them`, other: other.id })
  }

  // Doors and windows. A wreath hangs on them.
  for (const wall of flat || hangsOnOpenings(object) ? [] : (level?.walls ?? [])) {
    if (!wall.openings.length || (!floor && !wall.exterior)) continue
    // A little more than the longest `reach` below.
    const [w, s, e, n] = exact.wall(wall).box
    if (!meet(box, [w - 0.56, s - 0.56, e + 0.56, n + 0.56])) continue
    for (const opening of wall.openings) {
      const isWindow = opening.type === 'window'
      if (flat || (!floor && (isWindow || !wall.exterior))) continue
      // Nothing that stands in the garden is in the way of a door upstairs.
      if (!floor && stands !== 'hung' && !streetFloor(house)) continue
      const [from, to] = [opening.at - opening.width / 2, opening.at + opening.width / 2]
      const reach = isWindow ? 0.45 : 0.55
      const sides = ([1, -1] as const).flatMap((left) => {
        // Only the side of the wall the object is on.
        const [dx, dy] = wallDirection(wall)
        const side = dot([object.position[0] - wall.from[0], object.position[1] - wall.from[1]], [-dy, dx])
        return side * left > 0 ? (inFront(shape, wall, left, reach) ?? []) : []
      })
      // A piece may also be in the opening itself.
      const range = parts ? (around(shape, wall, reach) ?? []) : sides
      if (!range.length || range[0]! >= to || range[1]! <= from) continue
      const covered = Math.min(to, range[1]!) - Math.max(from, range[0]!)
      const [sill, top] = [bottom + opening.sill, bottom + opening.sill + opening.height]
      const what = `${opening.type === 'glassdoor' ? 'glass door' : opening.type} ${opening.id}`
      if (stands === 'hung') {
        if (low >= top || high <= sill || covered < 0.05) continue
        say(isWindow ? 'window' : 'door', opening.id, `${name} hangs over the ${what}: move it along the wall`)
      } else if (isWindow) {
        if (WINDOW_FRIENDS.includes(actsAs(object)) || low >= top || high <= sill + 0.1) continue
        if (covered / opening.width < 0.3) continue
        if (parts && leftFree(parts, wall, opening, reach, bottom).hidden < 0.3) continue
        say(
          'window',
          opening.id,
          `note: ${name} (${round(high)} m high) covers part of the ${what} (sill ${sill} m)`,
          true,
        )
      } else {
        if (low > bottom + 1.9 || ['cat', 'dog'].includes(actsAs(object))) continue
        if (opening.type === 'garage' && ['car', 'pickup'].includes(actsAs(object))) continue
        const free = Math.max(range[0]! - from, to - range[1]!, 0)
        const needed = Math.min(0.7, opening.width * 0.75)
        if (free >= needed || (filled && leftFree(filled, wall, opening, reach, bottom).free >= needed)) continue
        say('door', opening.id, `${name} blocks the ${what}: move it away from there`)
      }
    }
  }

  // Under the ceiling or the roof; stairs go through on purpose, but should match the distance to the next floor.
  if (floor && isStairs(object.type)) {
    const rise = stairsRise(house, floor.id)
    // A flight from a landing ends where its lift and its height add up to; one up to a landing, where the next begins.
    const goesOn = house.objects.some(
      (other) =>
        other !== object &&
        other.floor === object.floor &&
        isStairs(other.type) &&
        Math.abs(liftOf(house, other) - high) <= 0.05,
    )
    if (rise !== undefined && Math.abs(high - rise) > 0.05 && !goesOn) {
      const above = house.floors[house.floors.indexOf(floor) + 1]!
      const is = `${Math.abs(low) > 0.05 ? `begins ${round(low)} m up and ` : ''}is ${round(height)} m high`
      say(
        'stairs',
        'stairs-height',
        `${name} ${is}, but "${above.id}" is ${rise} m above "${floor.id}": adjust its height`,
      )
    }
  }
  if (floor && !isStairs(object.type)) {
    const elevation = floorElevation(house, floor.id)
    const above = house.floors[house.floors.indexOf(floor) + 1]
    const holes = above ? stairOpenings(house, house.floors.indexOf(floor) + 1) : []
    /**
     * In the opening the stairs go up through, the ceiling is that of the room above, where there is one, and the roof
     * is over both.
     */
    const through = (outline: P2[]) =>
      above && holes.some((hole) => outline.every((p) => pointInPolygon(p, hole)))
        ? {
            ceiling: outline.some((p) => hasFloorAbove(house, floor.id, p))
              ? floorElevation(house, above.id) - elevation + above.height
              : Infinity,
            slope: Math.min(...outline.map((p) => (roofAt(house, ...p) ?? Infinity) - elevation)),
          }
        : undefined
    /** What is free over a point. Where no room is closed, a roof lower than the floor is under the thing, not over it. */
    const slopeAt = (p: P2) => {
      const slope = hasFloorAbove(house, floor.id, p) ? Infinity : (roofAt(house, ...p) ?? Infinity) - elevation
      return slope < -0.1 && (!room || room.open) ? Infinity : slope
    }
    // Over a roof terrace is the sky, unless a storey goes over it.
    const covered = !room?.open || shape.some((p) => hasFloorAbove(house, floor.id, p))
    const ceiling = covered ? floor.height : Infinity
    const tight = ({ outline, high: reaches }: Column) => {
      const open = through(outline)
      const [top, slope] = open ? [open.ceiling, open.slope] : [ceiling, Math.min(...outline.map(slopeAt))]
      return { slope, reaches, top, free: Math.min(top, slope) }
    }
    let worst = tight(column(shape, low, high))
    if (worst.reaches > worst.free + 0.02 && parts) {
      worst = parts.map(tight).reduce((a, b) => (b.reaches - b.free > a.reaches - a.free ? b : a))
    }
    if (worst.reaches > worst.free + 0.02) {
      const why = worst.slope < worst.top ? 'the roof slope leaves only' : 'the ceiling is at'
      const reaches = `${name} reaches ${round(worst.reaches)} m, but ${why} ${round(worst.free)} m there`
      say('height', 'height', `${reaches}: move it or make it lower`)
    }
  }
  return out
}

function inPlot(house: House, [x, y]: P2): boolean {
  const [w, s, e, n] = groundsOf(house)
  return x >= w && x <= e && y >= s && y <= n
}

const radius = (polygon: P2[], [x, y]: P2) => Math.max(...polygon.map((p) => Math.hypot(p[0] - x, p[1] - y)))
