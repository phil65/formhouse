/** How the helper describes a film of the house, and what it hears back. */
import { CATALOG } from '../house/catalog.js'
import {
  type Aim,
  type Change,
  clamp,
  type Curve,
  CURVES,
  type Extent,
  extentOf,
  type Film,
  type Key,
  minus,
  rehearse,
  SCENE,
  secondsOf,
  type Shot,
  type Step,
  type Values,
} from '../house/film.js'
import { EYES, eyesAt, footingAt } from '../house/eyes.js'
import { checkFilm, doorNear, doorsOnTheWay, type Remark } from '../house/film-check.js'
import { entries, type Found, find, unknownId } from '../house/find.js'
import { jointAt, jointsOf } from '../house/joints.js'
import { awayIn, lengthOf, loadOf, type Motion, restingPose, turnBetween } from '../house/motion.js'
import { bounds, clearOutline, floorElevation, houseBounds, pointInPolygon, roomAt, wallPoint } from '../house/plan.js'
import type { Floor, House, P2, P3, Scene, Wall } from '../house/schema.js'
import { MOST_SHOTS } from '../house/shapes.js'
import { hoursOf } from '../house/sun.js'
import { canBeOpen, switched } from '../house/switch.js'
import { ENGLISH_EXAMPLES, type Examples } from './examples.js'
import type { Written } from './kept.js'
import { type Bag, isBag } from './program.js'

/** Lens in millimetres, as photographers say it: 35 is what one sees of a house, 20 gets a room into the picture. */
const LENS = { outside: 35, inside: 20 }
const MOST = { shots: MOST_SHOTS, keys: 40, changes: 80, seconds: 300, pieces: 1500 }
const DIRECTIONS: Record<string, P2> = {
  north: [0, 1],
  'north-east': [1, 1],
  east: [1, 0],
  'south-east': [1, -1],
  south: [0, -1],
  'south-west': [-1, -1],
  west: [-1, 0],
  'north-west': [-1, 1],
}

/** What `film()` returns: how to use it. */
export const filmGuide = ({
  comeIn,
}: Examples = ENGLISH_EXAMPLES) => `film(shots, {name, things, in, out}) is a film of the house you design yourself: camera moves, and things that change meanwhile. The person gets it with a slider; you get a sheet of numbered stills and what is wrong. The house stays as it is: nothing of it has to be put back. Call it again = another try.
name: "Tour of the garden" = what the film is called, in the language of the person; always give one. The same name again is the next try of that film and takes its place, another name is another film: they want two = two names.
There are no presets: turn the words of the person (calm, elegant, a drone, over the top) into keys, seconds and easing. First think of what each shot shows and how it goes on; a room, a view, a thing deserves 3 to 6 s. One long flowing shot or a few with a cut are both better than many short ones. Then look at the stills like a cameraman (what fills the picture, is it a wall, is it tilted for a reason) and mend it with one or two more tries.
- shots: a list of shots, each a list of keys or {keys, …}. The camera flows through all keys of a shot without stopping; it starts and stops softly.
- A key = where the camera is + what it looks at + what is different then:
  - at: [x, y, z] (z above the ground: upstairs add house.get(floor).elevation), [x, y] or a room, door, zone or thing (its middle, at eye level there; height: metres above that floor for another). Or {focus: id, from: "south" | "south-west" | … | "above", distance, height}: as far away as fits (indoors it stays in the room). {eyes: id, focus: id} works as in look. A key may be just "kitchen-door" or [6, 2].
  - look: an id, "house", [x, y, z], a direction ("north") or "ahead" (where it flies; best on a way through rooms). Left out = as in the key before.
  - lens: millimetres (14 very wide, 20 for rooms, 35 for the house, 85 picks out a thing from afar); roll: degrees it leans.
  - seconds: to get here from the key before (left out = a calm pace); hold: it stays so long. say: a short sentence for the person in their language, on the way to here.
  - orbit: 120 instead of at = around what it looks at (or around: id) by so many degrees, counter-clockwise from above, -120 the other way; distance and height = where it ends up.
  - ease: how it goes from the key before to here: "linear", "in", "out", "in-out" (stops at both) or a cubic bezier [x1, y1, x2, y2]; only for an accent, without it it flows. path: "straight" = no curve.
- For the whole shot: {keys, ease: "linear" (is moving already and goes on moving: for cuts in full flight) | "in" | "out", seconds: all together, say, blend: 1.2 (melts out of the shot before) or fade: 1 (through black; without either a cut), follow: id}. follow = the camera goes along with a thing you sent on its way with move() in the same program just before; its keys are where it would be if the thing stayed, and it looks at the thing.
- things: [{what, …}], everything that changes, only in the film:
  - what: an id or list of ids, or {room, floor, type, kind: "object" | "wall" | "opening" | "room" | "roof" | "lamp"} (together = and): {room: "living"} = its furniture, "ground" = that whole floor, "main-roof". A wall takes its windows and pictures along, a table what stands on it.
  - when: shot: 2, after: 1.5 = seconds after that shot begins; or start: seconds of the film.
  - from: {…} = comes from this to how it is in the house; to: {…} = goes from how it is to this; or keys: [{…}, {…, seconds, hold, ease}, …] as many as you like, the first = how it begins. seconds: how long it takes (1), ease as above ([0.3, 1.5, 0.6, 1] goes a little too far and back: popping up). stagger: 0.1 = each begins so much after the one before, in the order of your list (sort it in the program).
  - what can change: opacity 0 to 1 (walls, roofs, floors too), up: metres (or by: [x, y, z]), at: [x, y] and rotation (another place), turn: degrees, scale, color, on (lamps), open: 0 to 1 (doors; what: "wardrobe" opens all of it, "wardrobe/left door" one door or drawer). from: "before" = from where it was before the changes of this program: a rearrangement as a move.
  - {what: "sofa", way: true, shot: 1} = it goes the way move() found for it in this program (follow does that by itself).
  - what: "scene" with sun: {month, hour}, snowfall: 0 to 1, season: {what: "scene", keys: [{sun: {month: 6, hour: 15}}, {sun: {month: 6, hour: 22}, seconds: 10}]}. When it gets dark the lamps and windows light up by themselves. Without sun the film has the light of the house; with it only month and hour count, from the first second on, not the time of the house (evening is 18.3 to 19.2 in October, 21.3 to 22.5 in June).
- Through doors, openings and stairs the camera is free: a key in front of and one behind each door, in line with it, at 1.4 to 1.7 above the floor. Doors open by themselves when it comes, and shut behind it. Through a wall, roof or ceiling only while that is faded out: fade it out before, and in again behind the camera.
- Seen from above a floor needs what is over it gone: {what: ["main-roof"], to: {opacity: 0, up: 2}} (and the upper floor by its id).
- For the whole film: in: 1, out: 1.5 = seconds out of black at the beginning, into black at the end.
- keep: "Tour of the garden" keeps it with the house under that name (the same name again replaces it); the person can keep a film themselves, too. Kept films are in house.films with their shots as written. film("tour-of-the-garden") plays one as the house is now and returns its shots and things to change; film(id, null) forgets it. After a change you are told when a kept film has something in its way (not in a very large house: play it again there). Not kept: follow, way: true and from: "before", which live from this program.
Told are: walls and things it goes through, over 2 m/s indoors, turning faster than a picture's width in 1.6 s, jerks, what it looks at but is hidden, changes nobody sees. Fast on purpose is fine; walls are not.
Example: return film([
  {keys: [{focus: "house", from: "south-west", height: 7}, {at: [6, -6, 2], look: "front-door", seconds: 6, say: "${comeIn}"}, {at: [6, -1.2, 1.7], look: "ahead", seconds: 3}, {at: [6, 1.5, 1.7], look: "ahead"}]},
  {blend: 1, keys: [{at: [4.2, 7.2, 1.7], look: "fireplace"}, {at: [3.8, 2, 1.5], look: "fireplace", seconds: 7}]},
], {things: [{what: {type: "floorlamp"}, shot: 2, after: 2, from: {on: false}}]}).text`

const KEY_FIELDS = [
  'at',
  'floor',
  'look',
  'focus',
  'from',
  'eyes',
  'distance',
  'height',
  'orbit',
  'around',
  'lens',
  'zoom',
  'roll',
  'seconds',
  'hold',
  'say',
  'ease',
  'path',
]
const SHOT_FIELDS = ['keys', 'ease', 'path', 'seconds', 'say', 'cut', 'blend', 'fade', 'follow', 'lens', 'look']
const STATE_FIELDS = [
  'opacity',
  'visible',
  'by',
  'up',
  'at',
  'rotation',
  'turn',
  'scale',
  'on',
  'open',
  'color',
  'sun',
  'snowfall',
  'season',
]
const THING_FIELDS = [
  'what',
  'way',
  'shot',
  'after',
  'start',
  'from',
  'to',
  'keys',
  'seconds',
  'hold',
  'ease',
  'stagger',
]

/** A mistake in what was written for a film, as opposed to an unexpected error from our own code. */
class FilmMistake extends Error {}

type Wrong = (text: string) => Error
const mistake: Wrong = (text) => new FilmMistake(text)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export const isPoint = (value: unknown): value is P2 | P3 =>
  Array.isArray(value) && (value.length === 2 || value.length === 3) && value.every(isNumber)
const n = (value: number) => String(Math.round(value * 100) / 100 + 0)
const s = (value: number) => String(Math.round(value * 10) / 10 + 0)
const fovOf = (lens: number) => (Math.atan(12 / lens) * 360) / Math.PI
const words = (value: unknown) => (typeof value === 'string' && value.trim() ? { say: value.trim().slice(0, 160) } : {})

function number(given: Bag, key: string, low: number, high: number, wrong: Wrong): number | undefined {
  const value = given[key]
  if (value === undefined || value === null) return undefined
  if (!isNumber(value) || value < low || value > high) throw wrong(`${key} is a number from ${low} to ${high}`)
  return value
}

function curve(value: unknown, wrong: Wrong): Curve | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'string') {
    // That is how it flies anyway.
    if (value === 'smooth') return undefined
    const known =
      CURVES[
        value
          .toLowerCase()
          .replace(/^ease-?/, '')
          .replaceAll('_', '-') || 'in-out'
      ]
    if (known) return known
  }
  if (Array.isArray(value) && value.length === 4 && value.every(isNumber)) {
    const [x1, , x2] = value as Curve
    if (x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1) return value as Curve
  }
  throw wrong('ease is "linear", "in", "out", "in-out" or a cubic bezier [x1, y1, x2, y2] with x from 0 to 1')
}

function known(given: Bag, fields: string[], wrong: Wrong): void {
  const unknown = Object.keys(given).find((key) => !fields.includes(key))
  if (unknown) throw wrong(`there is no "${unknown}"; it takes ${fields.join(', ')}`)
}

const idOf = (value: unknown) => (isBag(value) ? value.id : value)

// ---------------------------------------------------------------- the camera

interface Before {
  key: Key
  /** The floor its height counted from. */
  floor: Floor | undefined
  /** The lens that was asked for; it stays until another one is. */
  lens: number | undefined
}

/** Where someone would be who is at a thing: a point on the plan, the floor and how high the eyes are. */
function spotAt(house: House, found: Found): { at: P2; floor: Floor | undefined } | undefined {
  switch (found.kind) {
    case 'object': {
      return { at: found.item.position, floor: house.floors.find((f) => f.id === found.item.floor) }
    }
    case 'room':
      return { at: inside(found.floor, found.id), floor: found.floor }
    case 'opening':
      return { at: wallPoint(found.wall, found.item.at), floor: found.floor }
    case 'zone': {
      const [w, so, e, no] = bounds(found.item.outline)
      return { at: [(w + e) / 2, (so + no) / 2], floor: undefined }
    }
    default:
      return undefined
  }
}

/** A room's middle; of an L the middle of a part. */
function inside(floor: Floor, id: string): P2 {
  const { outline } = floor.rooms.find((room) => room.id === id)!
  const [w, so, e, no] = bounds(outline)
  const middle: P2 = [(w + e) / 2, (so + no) / 2]
  if (pointInPolygon(middle, outline)) return middle
  const inner = [0.25, 0.75].flatMap((x) => [0.25, 0.75].map((y): P2 => [w + (e - w) * x, so + (no - so) * y]))
  return inner.find((p) => pointInPolygon(p, outline)) ?? middle
}

/** Reads the keys of one shot. */
function readKeys(house: House, raw: unknown[], defaults: Bag, name: string): Key[] {
  if (!raw.length) throw mistake(`${name}: it needs at least one key`)
  if (raw.length > MOST.keys) throw mistake(`${name}: at most ${MOST.keys} keys`)
  const keys: Key[] = []
  let before: Before | undefined
  for (const [i, one] of raw.entries()) {
    const wrong: Wrong = (text) => mistake(`${name}, key ${i + 1}: ${text}`)
    const given: unknown = typeof one === 'string' || isPoint(one) ? { at: one } : one
    if (!isBag(given)) throw wrong('give an object such as {at: [x, y, z], look: "sofa", seconds: 3}')
    known(given, KEY_FIELDS, wrong)
    before = readKey(house, given, before, defaults, raw.length === 1, wrong)
    keys.push(before.key)
  }
  // Without a word it looks where it goes; a single picture at the house.
  return keys
}

/** Where a still picture is taken from and what it looks at, in the words of a key. */
export function readStill(house: House, given: Bag, wrong: Wrong): Pick<Key, 'at' | 'aim'> {
  return readKey(house, given, undefined, {}, true, wrong).key
}

function readKey(
  house: House,
  given: Bag,
  before: Before | undefined,
  defaults: Bag,
  alone: boolean,
  wrong: Wrong,
): Before {
  const must = (value: unknown) => {
    const found = find(house, String(idOf(value)))
    if (!found) throw wrong(unknownId(house, idOf(value)))
    return found
  }
  const height = number(given, 'height', -20, 200, wrong)
  const { from } = given
  const places = ['at', 'eyes', 'from', 'orbit'].filter((key) => given[key] !== undefined)
  if (places.length > 1) throw wrong(`only one of ${places.join(' and ')}: each of them says where the camera is`)
  const looked = given.look ?? given.focus

  const zoom = number(given, 'zoom', 0.2, 20, wrong)
  const asked =
    number(given, 'lens', 8, 400, wrong) ??
    (zoom === undefined ? (before?.lens ?? number(defaults, 'lens', 8, 400, wrong)) : undefined)
  // Without a word the lens is wide in a room.
  const usualLens = (indoors: unknown) => (indoors ? LENS.inside : LENS.outside) * (zoom ?? 1)

  // What it looks at.
  let aim: Aim = before?.key.aim ?? 'ahead'
  const said = looked ?? (before ? undefined : defaults.look)
  let direction: P2 | undefined
  if (said === 'ahead') aim = 'ahead'
  else if (said === 'house' || said === 'outside') aim = { id: 'house' }
  else if (typeof said === 'string' && Object.hasOwn(DIRECTIONS, said)) direction = DIRECTIONS[said]
  else if (isPoint(said)) aim = { at: [said[0], said[1], said[2] ?? (before?.key.at[2] ?? EYES) - 0.3] }
  else if (said !== undefined) {
    const { id, kind } = must(said)
    if (!extentOf(house, id)) throw wrong(`one can't look at "${id}" (${kind}); give a thing, a room or a point`)
    aim = { id }
  }

  const levelOf = (id: unknown) => {
    const found = find(house, String(idOf(id)), 'floor')
    if (!found) throw wrong(unknownId(house, idOf(id), 'floor'))
    return found.item
  }
  const ground = (floor: Floor | undefined) => (floor ? floorElevation(house, floor.id) : 0)
  /** The floor a point without a height is on: the one it says, the one the camera was on, or the ground floor. */
  const floorAt = (point: P2) => {
    if (given.floor !== undefined) return levelOf(given.floor)
    const level = before?.floor ?? house.floors.find((f) => ground(f) >= 0)
    return level && roomAt(level, point) ? level : undefined
  }

  let at: P3
  let floor = before?.floor
  let orbit: Key['orbit']
  const place = given.at ?? given.eyes
  if (isPoint(place)) {
    const point: P2 = [place[0], place[1]]
    floor = floorAt(point)
    at = [...point, place[2] ?? ground(floor) + (height ?? EYES)]
    // Upstairs by its height alone.
    if (place[2] !== undefined && given.floor === undefined)
      floor = house.floors.findLast((f) => ground(f) <= at[2] && roomAt(f, point))
  } else if (place !== undefined) {
    const found = must(place)
    const spot = spotAt(house, found)
    if (!spot)
      throw wrong(`"${found.id}" (${found.kind}) is no place for a camera; give a room, a door, a thing or [x, y, z]`)
    floor = spot.floor
    const thing = found.kind === 'object' ? found.item : undefined
    const foot = found.kind === 'zone' ? (found.item.elevation ?? 0) : ground(floor)
    const standing = (thing ? footingAt(house, thing) : foot) + (height ?? EYES)
    at = [...spot.at, thing && given.eyes !== undefined && height === undefined ? eyesAt(house, thing) : standing]
    if (given.eyes !== undefined && looked === undefined && found.kind === 'object') {
      const angle = (found.item.rotation * Math.PI) / 180
      direction = [Math.sin(angle), -Math.cos(angle)]
    }
  } else if (given.orbit !== undefined) {
    if (!before) throw wrong('a shot can not begin with an orbit: first a key that says where the camera is')
    const degrees = number(given, 'orbit', -1440, 1440, wrong)!
    if (Math.abs(degrees) < 1) throw wrong('orbit: degrees around, such as 90 or -180')
    const around = given.around ?? looked
    const last = before.key.aim
    let center: P3 | undefined
    if (isPoint(around)) center = [around[0], around[1], around[2] ?? 1]
    else if (around !== undefined && around !== 'ahead') center = extentOf(house, must(around).id)?.middle
    else if (last !== 'ahead') center = 'id' in last ? extentOf(house, last.id)?.middle : last.at
    if (!center) throw wrong('orbit: around what? Give around: an id or [x, y]')
    if (aim === 'ahead' && looked === undefined) aim = isPoint(around) ? { at: center } : { id: must(around).id }
    const { key } = before
    const start = Math.atan2(key.at[1] - center[1], key.at[0] - center[0])
    const radius =
      number(given, 'distance', 0.1, 300, wrong) ?? Math.hypot(key.at[0] - center[0], key.at[1] - center[1])
    if (radius < 0.1) throw wrong('orbit: the camera is right above it; begin beside it, or give a distance')
    const angle = start + (degrees * Math.PI) / 180
    at = [
      center[0] + Math.cos(angle) * radius,
      center[1] + Math.sin(angle) * radius,
      height === undefined ? key.at[2] : ground(before.floor) + height,
    ]
    orbit = { center, degrees }
  } else if (from !== undefined || (looked !== undefined && !before) || given.distance !== undefined) {
    if (aim === 'ahead') throw wrong('from: of what? Give focus: an id (or "house")')
    ;({ at, floor } = seenFrom(house, aim, given, (indoors) => fovOf(asked ?? usualLens(indoors)), wrong))
  } else if (before) {
    at = [before.key.at[0], before.key.at[1], height === undefined ? before.key.at[2] : ground(floor) + height]
  } else throw wrong('where is the camera? Give at: [x, y, z] or a place, or {focus: id, from: "south"}')
  if (direction) {
    const l = Math.hypot(...direction)
    aim = { at: [at[0] + (direction[0] / l) * 60, at[1] + (direction[1] / l) * 60, at[2] - 3] }
  }
  // One picture has no way to look along.
  if (alone && aim === 'ahead') aim = { id: 'house' }

  if (given.path !== undefined && !['smooth', 'straight'].includes(String(given.path)))
    throw wrong('path is "smooth" or "straight"')
  const path = given.path ?? defaults.path
  const ease = curve(given.ease, wrong)
  const seconds = number(given, 'seconds', 0, MOST.seconds, wrong)
  const key: Key = {
    at,
    aim,
    fov: fovOf(asked ?? usualLens(floor)),
    roll: number(given, 'roll', -180, 180, wrong) ?? 0,
    seconds: 0,
    hold: number(given, 'hold', 0, 60, wrong) ?? (alone ? (seconds ?? 3) : 0),
    ...(ease && { ease }),
    ...(path === 'straight' && { straight: true }),
    ...(orbit && { orbit }),
    ...words(given.say),
  }
  if (before) key.seconds = Math.max(0.1, seconds ?? calm(house, before.key, key))
  return { key, floor, lens: asked }
}

/** As far away as the thing fits into the picture; in a room not behind its walls. */
function seenFrom(
  house: House,
  aim: { id: string } | { at: P3 },
  given: Bag,
  fovIn: (indoors: boolean) => number,
  wrong: Wrong,
) {
  const side = String(given.from ?? 'south')
  if (side !== 'above' && !Object.hasOwn(DIRECTIONS, side))
    throw wrong(`from is above or one of ${Object.keys(DIRECTIONS).join(', ')}; to look from a thing use at or eyes`)
  const extent: Extent = 'id' in aim ? extentOf(house, aim.id)! : { middle: aim.at, size: [1, 1, 1] }
  const { middle } = extent
  const found = 'id' in aim ? find(house, aim.id) : undefined
  const floor =
    found?.kind === 'object'
      ? house.floors.find((f) => f.id === found.item.floor)
      : found?.kind === 'room' || (found?.kind === 'opening' && !found.wall.exterior)
        ? found.floor
        : undefined
  const ground = floor ? floorElevation(house, floor.id) : 0
  const distance = number(given, 'distance', 0.2, 400, wrong)
  const fov = fovIn(floor !== undefined)
  const radius = Math.max(0.5, Math.hypot(...extent.size) / 2)
  const fits = distance ?? (radius / Math.sin((fov * Math.PI) / 360)) * (floor ? 1.25 : 1.05)
  const height = number(given, 'height', -20, 200, wrong)
  if (side === 'above') {
    const z = height === undefined ? middle[2] + fits : ground + height
    // A little to the south: so north is up in the picture.
    return { at: [middle[0], middle[1] - 0.02, z] as P3, floor: undefined }
  }
  const [dx, dy] = DIRECTIONS[side]!
  const l = Math.hypot(dx, dy)
  const room = floor && roomAt(floor, [middle[0], middle[1]])
  if (!floor || !room || distance !== undefined) {
    const z = height === undefined ? Math.max(ground + EYES, middle[2] + fits * 0.24) : ground + height
    return { at: [middle[0] + (dx / l) * fits, middle[1] + (dy / l) * fits, z] as P3, floor }
  }
  const outline = clearOutline(floor, room)
  // Not in a wardrobe that stands there.
  const high = house.objects
    .filter((o) => o.floor === floor.id && 'id' in aim && o.id !== aim.id && CATALOG[o.type]?.stands !== 'ceiling')
    .map((o) => extentOf(house, o.id)!)
    .filter((one) => one.middle[2] + one.size[2] / 2 > ground + 1.3 && one.middle[2] - one.size[2] / 2 < ground + 1.7)
  const free = (p: P2) =>
    pointInPolygon(p, outline) &&
    !high.some((one) => [0, 1].every((i) => Math.abs(p[i]! - one.middle[i]!) < one.size[i]! / 2 + 0.25))
  let far = 0
  while (far < fits && free([middle[0] + (dx / l) * (far + 0.4), middle[1] + (dy / l) * (far + 0.4)])) far += 0.05
  return { at: [middle[0] + (dx / l) * far, middle[1] + (dy / l) * far, ground + (height ?? 1.5)] as P3, floor }
}

/** Seconds for a way that nobody gave any. */
function calm(house: House, a: Key, b: Key): number {
  const direct = Math.hypot(...minus(b.at, a.at))
  const { orbit } = b
  const arc = orbit
    ? (Math.abs(orbit.degrees) / 180) * Math.PI * Math.hypot(b.at[0] - orbit.center[0], b.at[1] - orbit.center[1])
    : 0
  const [w, so, e, no] = houseBounds(house)
  const away = (p: P3) =>
    Math.hypot(Math.max(w - p[0], 0, p[0] - e), Math.max(so - p[1], 0, p[1] - no), Math.max(0, p[2] - 6))
  const pace = clamp(1.1 + 0.3 * Math.min(away(a.at), away(b.at)), 1.1, 9)
  const look = ({ at, aim }: Key) => {
    if (aim === 'ahead') return undefined
    const way = minus('id' in aim ? (extentOf(house, aim.id)?.middle ?? at) : aim.at, at)
    return Math.atan2(way[0], way[1])
  }
  const [one, other] = [look(a), look(b)]
  const turn =
    one === undefined || other === undefined ? 0 : Math.abs(turnBetween((one * 180) / Math.PI, (other * 180) / Math.PI))
  return Math.max(1.5, Math.max(direct, arc) / pace, turn / 28)
}

// ---------------------------------------------------------------- shots

/** One key, a list of keys, or a list of shots: whatever was meant. */
function shotsIn(raw: unknown): Bag[] {
  const isKeys = (one: unknown) => Array.isArray(one) && !isPoint(one)
  const isShot = (one: unknown) => isKeys(one) || (isBag(one) && one.keys !== undefined)
  if (isBag(raw)) return [raw.keys === undefined ? { keys: [raw] } : raw]
  if (!Array.isArray(raw) || !raw.length) throw mistake('film(shots): give a list of shots, each a list of keys')
  if (!raw.some(isShot)) return [{ keys: raw }]
  return raw.map((one): Bag => {
    if (isKeys(one)) return { keys: one }
    if (isBag(one) && one.keys !== undefined) return one
    // A single key among shots is a shot that stands still; what belongs to the shot is taken from it.
    if (!isBag(one)) return { keys: [one] }
    const own = Object.fromEntries(
      Object.entries(one).filter(([key]) => ['cut', 'blend', 'fade', 'follow'].includes(key)),
    )
    return { ...own, keys: [Object.fromEntries(Object.entries(one).filter(([key]) => !(key in own)))] }
  })
}

function readShot(house: House, given: Bag, index: number, motion: Motion | undefined): Shot {
  const name = `shot ${index + 1}`
  const wrong: Wrong = (text) => mistake(`${name}: ${text}`)
  known(given, SHOT_FIELDS, wrong)
  const raw = Array.isArray(given.keys) && !isPoint(given.keys) ? given.keys : [given.keys]
  const follow = given.follow === undefined ? undefined : String(idOf(given.follow))
  const way = motion?.tracks.find((track) => track.id === follow)
  if (follow !== undefined && !way)
    throw wrong(
      `"${follow}" has no way to follow: send it on one with move("${follow}", […]) before, in the same program`,
    )
  const defaults: Bag = { look: given.look ?? follow, path: given.path, lens: given.lens }
  const keys = readKeys(house, raw, defaults, name)
  const ease = curve(given.ease, wrong)
  const soft: [boolean, boolean] = [true, true]
  if (ease) {
    // Words are for the whole shot: how it starts and how it stops. Four numbers for each way in it.
    if (Array.isArray(given.ease)) for (const key of keys) key.ease ??= ease
    else
      [soft[0], soft[1]] = [ease !== CURVES.linear && ease !== CURVES.out, ease !== CURVES.linear && ease !== CURVES.in]
  }
  const shot: Shot = { keys, enter: { how: 'cut', seconds: 0 }, soft, ...(follow && { follow }), ...words(given.say) }
  // A thing that is followed is seen all the way, unless the seconds are given.
  const timed = raw.some((key) => isBag(key) && (key.seconds !== undefined || key.hold !== undefined))
  const wanted =
    number(given, 'seconds', 0.1, MOST.seconds, wrong) ?? (follow && !timed ? lengthOf(motion!) + 0.5 : undefined)
  const now = secondsOf(shot)
  if (wanted !== undefined && now > 0)
    for (const key of keys) [key.seconds, key.hold] = [(key.seconds * wanted) / now, (key.hold * wanted) / now]
  for (const how of ['blend', 'fade'] as const) {
    const value = given[how]
    if (value === undefined || value === false) continue
    const seconds = value === true ? 1 : number(given, how, 0, 10, wrong)!
    if (index || how === 'fade') shot.enter = { how, seconds }
  }
  return shot
}

// ---------------------------------------------------------------- things that change

/** What hangs on a wall, inside and outside. */
function hungOn(house: House, wall: Wall, floor: Floor): string[] {
  const [dx, dy] = [wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]]
  const length = Math.hypot(dx, dy) || 1
  return house.objects.flatMap((object) => {
    if (CATALOG[object.type]?.stands !== 'hung' || (object.floor !== undefined && object.floor !== floor.id)) return []
    if (!object.floor && !wall.exterior) return []
    const [px, py] = [object.position[0] - wall.from[0], object.position[1] - wall.from[1]]
    const along = (px * dx + py * dy) / length
    const off = Math.abs(py * dx - px * dy) / length
    return along > 0 && along < length && off < wall.thickness / 2 + 0.35 ? [object.id] : []
  })
}

/** What the helper means, as pieces: a thing and what goes along with it. */
export function pick(house: House, what: unknown, wrong: Wrong): string[][] {
  const pieces: string[][] = []
  const taken = new Set<string>()
  const take = (...ids: string[]) => {
    const fresh = ids.filter((id) => !taken.has(id))
    for (const id of fresh) taken.add(id)
    if (fresh.length) pieces.push(fresh)
  }
  const one = (found: Found): void => {
    switch (found.kind) {
      case 'object':
        return take(found.id, ...loadOf(house, found.id))
      case 'wall':
        return take(found.id, ...found.item.openings.map((o) => o.id), ...hungOn(house, found.item, found.floor))
      case 'floor': {
        for (const room of found.item.rooms) take(room.id)
        for (const wall of found.item.walls) one({ kind: 'wall', id: wall.id, item: wall, floor: found.item })
        for (const object of house.objects) if (object.floor === found.id) take(object.id)
        return
      }
      case 'house':
        for (const item of house.floors) one({ kind: 'floor', id: item.id, item })
        for (const roof of house.roofs) one({ kind: 'roof', id: roof.id, item: roof })
        return
      case 'roof':
        return take(found.id, ...found.item.items.map((item) => item.id))
      case 'opening':
      case 'room':
      case 'zone':
      case 'roofItem':
        return take(found.id)
      default:
        throw wrong(`"${found.id}" (${found.kind}) can't be seen in a film`)
    }
  }
  for (const given of Array.isArray(what) ? what : [what]) {
    if (isBag(given) && given.id === undefined) {
      known(given, ['room', 'floor', 'type', 'kind'], wrong)
      const some = chosen(house, given, wrong)
      if (!some.length) throw wrong(`nothing is ${JSON.stringify(given)}`)
      for (const found of some) one(found)
      continue
    }
    const ref = String(idOf(given))
    if (jointAt(house, ref)) {
      take(ref)
      continue
    }
    const found = find(house, ref) ?? (ref === 'outside' ? undefined : fail())
    if (found) one(found)
    else for (const object of house.objects) if (!object.floor) take(object.id)
    function fail(): never {
      const thing = house.objects.find((o) => o.id === ref.split('/', 1)[0])
      const names = ref.includes('/') && thing ? jointsOf(thing).map(({ name }) => `"${thing.id}/${name}"`) : []
      if (names.length) throw wrong(`"${ref}" is not there; what opens on it is ${names.join(', ')}`)
      throw wrong(unknownId(house, ref))
    }
  }
  return pieces
}

const KINDS = ['object', 'wall', 'opening', 'room', 'zone', 'roof', 'lamp']

function chosen(house: House, { room, floor, type, kind }: Bag, wrong: Wrong): Found[] {
  const must = (ref: unknown, ...kinds: ('room' | 'zone' | 'floor')[]) => {
    const found = find(house, String(idOf(ref)), ...kinds)
    if (!found) throw wrong(unknownId(house, idOf(ref), ...kinds))
    return found
  }
  const area = room === undefined ? undefined : must(room, 'room', 'zone')
  const level = floor === undefined || floor === 'outside' ? undefined : must(floor, 'floor').id
  const sort = String(kind ?? (type === undefined && !area && level ? 'any' : 'object')).replace(/s$/, '')
  if (sort !== 'any' && !KINDS.includes(sort)) throw wrong(`kind is one of ${KINDS.join(', ')}`)
  return entries(house).filter((one) => {
    if (sort === 'lamp') {
      if (one.kind !== 'object' || switched(house, one.id)?.kind !== 'lamp') return false
    } else if (sort === 'any' ? !['object', 'wall', 'room'].includes(one.kind) : one.kind !== sort) return false
    if (type !== undefined && (!('type' in one.item) || one.item.type !== type)) return false
    const on = one.kind === 'object' ? one.item.floor : 'floor' in one ? one.floor.id : undefined
    if (floor === 'outside' ? on !== undefined : level !== undefined && on !== level) return false
    if (!area) return true
    if (one.kind !== 'object') return false
    if (area.kind === 'zone') return !one.item.floor && pointInPolygon(one.item.position, area.item.outline)
    return area.kind === 'room' && on === area.floor.id && pointInPolygon(one.item.position, area.item.outline)
  })
}

const SEASONS: Scene['season'][] = ['summer', 'autumn', 'winter']

/** How a thing is in one key, for this piece. */
function readState(house: House, given: Bag, id: string, wrong: Wrong): Values {
  known(given, [...STATE_FIELDS, 'seconds', 'hold', 'ease', 'say'], wrong)
  const out: Values = {}
  if (id === SCENE) {
    const sun = given.sun === undefined ? {} : given.sun
    if (!isBag(sun)) throw wrong('sun: {month: 1-12, hour: 0-24}')
    const [hour, month] = [number(sun, 'hour', 0, 72, wrong), number(sun, 'month', 1, 12.99, wrong)]
    if (hour !== undefined) out.hour = hour
    if (month !== undefined) out.month = month
    if (given.snowfall !== undefined)
      out.snow = typeof given.snowfall === 'boolean' ? Number(given.snowfall) : number(given, 'snowfall', 0, 1, wrong)!
    if (given.season !== undefined) {
      if (!SEASONS.includes(given.season as Scene['season'])) throw wrong(`season is one of ${SEASONS.join(', ')}`)
      out.season = given.season as Scene['season']
    }
    if (!Object.keys(out).length) throw wrong('of the scene sun: {month, hour}, snowfall and season can change')
    return out
  }
  const only = ['sun', 'snowfall', 'season'].find((key) => given[key] !== undefined)
  if (only) throw wrong(`${only} belongs to {what: "scene"}`)
  const joint = jointAt(house, id)
  const odd = joint && STATE_FIELDS.find((key) => key !== 'open' && given[key] !== undefined)
  if (odd) throw wrong(`"${id}" can only open: ${odd} belongs to {what: "${joint.object.id}"}`)
  const opacity =
    number(given, 'opacity', 0, 1, wrong) ?? (typeof given.visible === 'boolean' ? Number(given.visible) : undefined)
  if (opacity !== undefined) out.opacity = opacity
  const scale = number(given, 'scale', 0, 20, wrong)
  if (scale !== undefined) out.scale = scale
  const object = house.objects.find((o) => o.id === id)
  const { by, up, at } = given
  if ([by, up, at].filter((one) => one !== undefined).length > 1 && at !== undefined)
    throw wrong('either at (a place) or by and up (from its place), not both')
  if (by !== undefined && !isPoint(by)) throw wrong('by: [east, north, up] in metres')
  const rise = number(given, 'up', -100, 100, wrong)
  if (by !== undefined || rise !== undefined) {
    const [x, y, z = 0] = (by ?? [0, 0, 0]) as P3
    out.by = [x, y, z + (rise ?? 0)]
  }
  if (at !== undefined) {
    if (!isPoint(at)) throw wrong('at: [x, y] or [x, y, height above the ground]')
    if (!object) throw wrong(`"${id}" is part of the house: move it with by: [x, y, z] or up`)
    const rest = restingPose(house, object)
    out.by = [at[0] - rest.at[0], at[1] - rest.at[1], at.length === 3 ? at[2] - rest.z : 0]
  }
  const turn = number(given, 'turn', -3600, 3600, wrong)
  if (turn !== undefined) out.turn = turn
  const rotation = number(given, 'rotation', -3600, 3600, wrong)
  if (rotation !== undefined) {
    if (!object) throw wrong(`"${id}" has no rotation; use turn: degrees`)
    out.turn = turnBetween(object.rotation, rotation)
  }
  if (given.on !== undefined) {
    if (switched(house, id)?.kind !== 'lamp') throw wrong(`"${id}" can't be switched on`)
    out.on = given.on === true || given.on === 1
  }
  if (given.open !== undefined) {
    const opens = joint || (object ? canBeOpen(object) : switched(house, id)?.kind === 'door')
    if (!opens) throw wrong(`"${id}" is no door that opens, and has none`)
    out.open = typeof given.open === 'boolean' ? Number(given.open) : number(given, 'open', 0, 1, wrong)!
  }
  if (given.color !== undefined) {
    if (!object) throw wrong(`color: only things (furniture, garden) can change it in a film, not "${id}"`)
    if (typeof given.color !== 'string') throw wrong('color: a surface such as "#7a8f6a" or "brick"')
    out.color = given.color
  }
  if (!Object.keys(out).length) throw wrong(`what changes? Give ${STATE_FIELDS.slice(0, 11).join(', ')}`)
  return out
}

/** How things are in the house, for what a key says about them. */
function usual(house: House, id: string, values: Values): Values {
  const { sun, season, snowfall } = house.scene
  const rest: Required<Values> = {
    opacity: 1,
    by: [0, 0, 0],
    turn: 0,
    scale: 1,
    on: switched(house, id)?.on ?? false,
    open: null,
    color: null,
    hour: sun?.hour ?? { day: 13, evening: 21.5, night: 24 }[house.scene.time],
    month: sun?.month ?? 6,
    snow: Number(snowfall),
    season,
  }
  return Object.fromEntries(Object.keys(values).map((key) => [key, rest[key as keyof Values]]))
}

/** `way: false` says nothing, like any field that is left out. */
const goesItsWay = ({ way }: Bag): boolean => way !== undefined && way !== null && way !== false

function readChange(
  house: House,
  given: unknown,
  index: number,
  shots: { from: number; until: number }[],
  before: House,
  ways: { motion: Motion | undefined; found: Film['ways'] },
): Change[] {
  const wrong: Wrong = (text) => mistake(`things ${index + 1}: ${text}`)
  if (!isBag(given)) throw wrong('give an object such as {what: "main-roof", shot: 2, to: {opacity: 0}}')
  known(given, [...THING_FIELDS, ...STATE_FIELDS], wrong)
  if (given.what === undefined) throw wrong('what: an id, a list of ids or {room, floor, type, kind} is missing')
  const loose = Object.fromEntries(Object.entries(given).filter(([key]) => STATE_FIELDS.includes(key)))
  // Said without `to`, it is where it goes.
  const to = given.to ?? (Object.keys(loose).length ? loose : undefined)
  const shot = number(given, 'shot', 1, shots.length, wrong)
  if (shot !== undefined && !Number.isInteger(shot)) throw wrong(`shot is a whole number from 1 to ${shots.length}`)
  if (shot !== undefined && given.start !== undefined) throw wrong('either shot (with after) or start')
  const from = (shots[(shot ?? 1) - 1]?.from ?? 0) + (number(given, 'after', -60, MOST.seconds, wrong) ?? 0)
  const start = number(given, 'start', 0, MOST.seconds, wrong) ?? Math.max(0, from)
  if (goesItsWay(given)) {
    // It goes its way as move() had it: that is no change of its own.
    if (!ways.motion?.tracks.some((track) => track.id === idOf(given.what)))
      throw wrong(`"${String(idOf(given.what))}" has no way: send it on one with move(…) before, in the same program`)
    ways.found.push({ motion: ways.motion, from: start })
    return []
  }
  const shapes = [given.keys, given.from, to].filter((one) => one !== undefined).length
  if (!shapes) throw wrong('from: {…} (to how it is), to: {…} or keys: [{…}, {…}] is missing')
  if (given.keys !== undefined && shapes > 1) throw wrong('either keys or from and to')
  const stagger = number(given, 'stagger', 0, 30, wrong) ?? 0
  const scenic = ['scene', 'sun', 'sky', 'season', 'snow', 'snowfall'].includes(String(given.what))
  const pieces = scenic ? [[SCENE]] : pick(house, given.what, wrong)
  const ease = curve(given.ease, wrong) ?? CURVES['in-out']!
  const long = scenic ? Math.max(1, shots[(shot ?? shots.length) - 1]!.until - start) : 1
  const seconds = number(given, 'seconds', 0, MOST.seconds, wrong) ?? long

  return pieces.flatMap(([id, ...others], i): Change[] => {
    if (id === undefined) return []
    const step = (values: Values, one: Bag = {}, first = false): Step => ({
      seconds: first ? 0 : Math.max(0.01, number(one, 'seconds', 0, MOST.seconds, wrong) ?? seconds),
      hold: number(one, 'hold', 0, MOST.seconds, wrong) ?? 0,
      ease: curve(one.ease, wrong) ?? ease,
      values,
    })
    const state = (raw: unknown, where: Wrong = wrong): Values | undefined => {
      if (raw === 'before') return backThen(before, house, id)
      if (!isBag(raw)) throw where('give what is different then, such as {opacity: 0, up: 2}')
      return readState(house, raw, id, where)
    }
    let steps: Step[]
    if (given.keys !== undefined) {
      if (!Array.isArray(given.keys) || !given.keys.length) throw wrong('keys: a list, the first = how it begins')
      steps = given.keys.map((raw, k) => {
        const where: Wrong = (text) => mistake(`things ${index + 1}, key ${k + 1}: ${text}`)
        return step(state(raw, where) ?? {}, isBag(raw) ? raw : {}, k === 0)
      })
      // What only a later key mentions begins as it is in the house.
      const all: Values = Object.assign({}, ...steps.map((one) => one.values))
      steps[0]!.values = { ...usual(house, id, all), ...steps[0]!.values }
      if (steps.length === 1) steps.push(step(steps[0]!.values))
    } else {
      const [first, last] = [given.from, to].map((raw) => (raw === undefined ? undefined : state(raw)))
      if (given.from !== undefined && !first) return []
      const all = { ...first, ...last }
      steps = [step({ ...usual(house, id, all), ...first }, {}, true), step({ ...usual(house, id, all), ...last })]
    }
    return [{ id, with: others, from: start + i * stagger, steps, entry: index }]
  })
}

/** From where a thing was before this program changed it; undefined when it hasn't moved. */
function backThen(before: House, house: House, id: string): Values | undefined {
  const [was, is] = [before, house].map((one) => one.objects.find((o) => o.id === id))
  if (!is) return undefined
  // New ones appear.
  if (!was) return { opacity: 0 }
  const [a, b] = [restingPose(before, was), restingPose(house, is)]
  const by: P3 = [a.at[0] - b.at[0], a.at[1] - b.at[1], a.z - b.z]
  const turn = turnBetween(b.turn, a.turn)
  const color = was.surface !== is.surface && was.surface !== undefined ? { color: was.surface } : {}
  if (Math.hypot(...by) < 0.005 && Math.abs(turn) < 0.1 && !('color' in color)) return undefined
  return { by, turn, ...color }
}

// ---------------------------------------------------------------- the whole film

export interface FilmTry {
  film: Film
  remarks: Remark[]
  /** As it was written, when it can be kept with the house (`keepFilm`): not one that lives from its program. */
  written?: Written
  /** What it is called. The same name again is another try of it, another one another film. */
  name?: string
  /** It is one of the house's films. */
  kept?: { id: string; name: string }
}

/** A film as the helper wrote it. `motion`: what `move()` sent on its way in this program; `before`: the house before it. */
export function readFilm(
  house: House,
  raw: unknown,
  options: unknown = {},
  { motion, before = house }: { motion?: Motion | undefined; before?: House } = {},
): Film {
  // Everything in one object is as good.
  if (isBag(raw) && raw.shots !== undefined)
    return readFilm(house, raw.shots, { ...raw, shots: undefined }, { motion, before })
  const mistakes: string[] = []
  const tryOne = <T>(work: () => T): T | undefined => {
    try {
      return work()
    } catch (error) {
      if (error instanceof FilmMistake) {
        mistakes.push(error.message)
        return undefined
      }
      throw error
    }
  }
  const more = isBag(options) ? options : {}
  tryOne(() =>
    known(
      Object.fromEntries(Object.entries(more).filter(([, value]) => value !== undefined)),
      ['things', 'in', 'out', 'id', 'name', 'keep'],
      (text) => mistake(`film(shots, options): ${text}`),
    ),
  )
  const given = tryOne(() => shotsIn(raw))
  if (!given) throw new Error(mistakes.join('\n'))
  if (given.length > MOST.shots) {
    mistakes.push(`film: at most ${MOST.shots} shots`)
    throw new Error(mistakes.join('\n'))
  }
  const built = given.map((one, i) => tryOne(() => readShot(house, one, i, motion)))
  const shots = built.every((one): one is Shot => one !== undefined) ? built : undefined
  const black = (key: 'in' | 'out') =>
    more[key] === true ? 1 : (number(more, key, 0, 10, (text) => mistake(`film: ${text}`)) ?? 0)
  const [fadeIn, fadeOut] = [tryOne(() => black('in')) ?? 0, tryOne(() => black('out')) ?? 0]
  const things = more.things === undefined ? [] : [more.things].flat()
  if (!shots) {
    // Even if a shot failed, check `things` against the real shot count.
    if (things.length > MOST.changes)
      mistakes.push(`film: at most ${MOST.changes} entries in things; one can be for many`)
    else {
      const timings = given.map(() => ({ from: 0, until: 1 }))
      for (const [i, one] of things.entries())
        tryOne(() => readChange(house, one, i, timings, before, { motion, found: [] }))
    }
    throw new Error(mistakes.join('\n'))
  }
  if (fadeIn) shots[0]!.enter = { how: 'fade', seconds: fadeIn }
  for (const [i, { enter }] of shots.entries()) {
    // Two shots can't melt longer than the shorter of them lasts.
    const least = Math.min(secondsOf(shots[i]!), i ? secondsOf(shots[i - 1]!) : Infinity)
    enter.seconds = Math.min(enter.seconds, least * 0.9)
  }
  for (const [i, shot] of shots.entries()) {
    // Never three at once: what melts in at the beginning of a shot is there before the next one begins to.
    const blends = [i ? shot : undefined, shots[i + 1]].flatMap((one) =>
      one?.enter.how === 'blend' ? [one.enter] : [],
    )
    const share = secondsOf(shot) / blends.reduce((sum, enter) => sum + enter.seconds, 0)
    if (share < 1) for (const enter of blends) enter.seconds *= share
  }
  const film: Film = { shots, changes: [], ways: [], out: fadeOut }
  let rehearsal = rehearse(house, film)
  if (rehearsal.seconds > MOST.seconds) mistakes.push(`film: ${s(rehearsal.seconds)} s; at most ${MOST.seconds}`)
  if (things.length > MOST.changes)
    mistakes.push(`film: at most ${MOST.changes} entries in things; one can be for many`)
  else
    film.changes = things.flatMap(
      (one, i) =>
        tryOne(() => readChange(house, one, i, [...rehearsal.shots], before, { motion, found: film.ways })) ?? [],
    )
  if (film.changes.length > MOST.pieces) mistakes.push(`film: ${film.changes.length} things that change are too many`)
  if (mistakes.length) throw new Error(mistakes.join('\n'))
  const first = rehearsal.shots.find((shot) => shot.follow)
  if (motion && first && !film.ways.length) film.ways.push({ motion, from: first.from })
  // What move() put aside is out of the way before.
  for (const { motion: way, from } of film.ways) {
    for (const id of awayIn(house, way)) {
      const steps = [1, 0].map((opacity, i): Step => ({
        seconds: i * 0.5,
        hold: 0,
        ease: CURVES.linear!,
        values: { opacity },
      }))
      film.changes.push({ id, with: [], from: Math.max(0, from - 0.5), steps, entry: -1 })
    }
  }

  // Doors open for the camera, unless the helper has other plans for them.
  rehearsal = rehearse(house, film)
  const doors = new Map<string, number[]>()
  for (const { id, time } of doorsOnTheWay(rehearsal)) doors.set(id, [...(doors.get(id) ?? []), time])
  for (const [id, times] of doors) {
    if (find(house, id, 'opening')?.item.open || rehearsal.changing.get(id)?.has('open')) continue
    for (const [i, time] of times.entries()) {
      // Shut again behind it, unless it comes back at once.
      if (i && time - times[i - 1]! < 6) continue
      const last = times.slice(i).findLast((at, k, list) => list.slice(1, k + 1).every((one, m) => one - list[m]! < 6))!
      const from = Math.max(0, time - 2)
      const step = (open: 1 | null, seconds: number, hold = 0): Step => ({
        seconds,
        hold,
        ease: CURVES['in-out']!,
        values: { open },
      })
      // Where there is no time for that it is open when the film begins.
      const opening = time - from < 1.1 ? [step(1, 0, last + 1.5 - from)] : [step(null, 0), step(1, 1.1, Math.max(0, last + 1.5 - from - 1.1))] // prettier-ignore
      const steps = [...opening, step(null, 1.5)]
      film.changes.push({ id, with: [], from, steps, entry: -1 })
    }
  }
  return film
}

export function tryFilm(house: House, film: Film): FilmTry {
  return { film, remarks: checkFilm(rehearse(house, film)) }
}

const round = (value: number) => Math.round(value * 100) / 100 + 0

/** What the program gets back. */
export function filmReport(house: House, { film, remarks }: FilmTry, things: unknown[] = []) {
  const { shots, seconds } = rehearse(house, film)
  const doors = film.changes.filter(({ entry, steps }) => entry < 0 && 'open' in steps[0]!.values).map(({ id }) => id)
  const counts = things.map((thing, i) => {
    // That is no change of its own.
    if (isBag(thing) && goesItsWay(thing)) return 'its way'
    const count = film.changes.filter((change) => change.entry === i).length
    return count === 1 ? '1 piece' : `${count} pieces`
  })
  const lines = [
    `The film lasts ${s(seconds)} s: ${shots.map((shot, i) => `shot ${i + 1} from ${s(shot.from)} (${s(shot.seconds)} s, keys at ${[shot.from, ...shot.legs.map((leg) => shot.from + leg.until)].map(s).join(', ')})`).join('; ')}.`,
    ...(counts.length ? [`things: ${counts.map((count, i) => `${i + 1} = ${count}`).join(', ')}.`] : []),
    ...(doors.length ? [`These doors open for the camera: ${doors.join(', ')}.`] : []),
    ...(remarks.length
      ? ['Look at these:', ...remarks.slice(0, 14).map((one) => `- ${remarkText(house, one, things)}`)]
      : ['Nothing in the way, nothing too fast.']),
    ...(remarks.length > 14 ? [`- and ${remarks.length - 14} more`] : []),
  ]
  return {
    good: !remarks.length,
    text: lines.join('\n'),
    seconds: round(seconds),
    problems: remarks.map(({ kind, shot, from, to, id, amount, at }) => ({
      kind,
      shot: shot + 1,
      from: round(from),
      to: round(to),
      what: id,
      ...(amount && { amount: round(amount) }),
      at: at.map(round),
    })),
  }
}

/** A remark in words, for the helper. `things`: the film's entries as they were written. */
export function remarkText(house: House, remark: Remark, things: unknown[]): string {
  const { kind, shot, from, to, id, amount, calm: pace, at, by } = remark
  const when = to - from < 0.15 ? `at ${s(from)} s` : `${s(from)} to ${s(to)} s`
  const where = `Shot ${shot + 1}, ${when}, camera at [${at.map(n).join(', ')}]`
  const what = find(house, id)
  const name = what && 'name' in what.item && what.item.name ? `${id} ("${what.item.name}")` : id
  switch (kind) {
    case 'wall': {
      const door = doorNear(house, id, at)
      return `${where}: goes through or touches the wall ${id}${door ? `; its door ${door.id} is at [${door.at.map(n).join(', ')}]: a key on either side of it, in line` : ''}; or fade ${id} out before`
    }
    case 'window':
      return `${where}: goes through the closed window ${id}; fade it out before, or go through a door`
    case 'door':
      return `${where}: goes through the door ${id}, which is ${amount < 0.01 ? 'shut' : `only ${Math.round(amount * 100)} % open`} then; open it before the camera gets there`
    case 'ceiling':
      return `${where}: goes through the floor or ceiling of ${name}; take the stairs, cut, or fade it out before`
    case 'roof':
      return `${where}: goes through the roof ${id}; fade it out before`
    case 'ground':
      return `${where}: is below the ground (z counts from the ground)`
    case 'thing':
      return `${where}: goes through ${name}; go around or above it`
    case 'fast':
      return `${where}: ${s(amount)} m/s, calm would be up to ${s(pace)} there: about ${s(Math.max(0.5, (to - from) * (amount / pace - 1)))} s more, or keys closer together`
    case 'turn':
      return `${where}: turns ${Math.round(amount)} degrees per second, more than ${Math.round(pace)} is hard to follow with this lens: more seconds, or something to look at that is not so far aside`
    case 'jerk':
      return `${where}: a jerk${id ? ' in turning' : ''}: the speed changes at once; leave ease away so that it flows through this key, or give it more seconds`
    case 'hidden':
      return `${where}: ${name}, which it looks at, is hidden behind ${by}`
    case 'unseen': {
      const entry = things[Number(id)]
      const label = isBag(entry) && typeof entry.what === 'string' ? entry.what : by
      return `Shot ${shot + 1}, ${when}: nobody sees things ${Number(id) + 1} (${label}) change: it isn't in the picture or hidden then`
    }
    case 'light': {
      const { time } = house.scene
      const month = Math.min(12, Math.max(1, Math.round(amount)))
      return `things ${Number(id) + 1}: the house has its light of the ${time}, but the sun of this film stands high from beginning to end, so all of it is in daylight: without sun in the film it keeps the light of the house, or take hours when it is dark (in month ${month} ${time} is from ${hoursOf(time === 'day' ? 'evening' : time, month)})`
    }
  }
}
