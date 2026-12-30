/** How the helper describes the way of a thing through the house, and what it hears back. */
import { CATALOG, objectSize } from '../house/catalog.js'
import { find, unknownId } from '../house/find.js'
import { type Climb, climber, climbOf, type Hold } from '../house/climb.js'
import {
  checkMotion,
  type Finding,
  heldSize,
  loadOf,
  type Motion,
  type Pose,
  restingPose,
  type Station,
  turnBetween,
} from '../house/motion.js'
import { middleOf, type Place, PLACE_FIELDS, resolvePlace } from '../house/place.js'
import { floorElevation, SIDE_VECTOR, streetFloor } from '../house/plan.js'
import type { Floor, House, HouseObject, P2, P3, Side } from '../house/schema.js'
import { isFlight } from '../house/meant.js'
import { isStairs, upStairs } from '../house/stairs.js'
import { ENGLISH_EXAMPLES, type Examples } from './examples.js'
import { type Bag, isBag } from './program.js'

/** One description that was played through: what the person sees and what was in the way. */
export interface Try {
  motion: Motion
  findings: Finding[]
}

const FIELDS = ['at', 'stairs', 'up', 'faces', 'rotation', 'turn', 'upright', 'tipped', 'lift', 'level', 'say']
const MOST_STATIONS = 40
const OUTSIDE = 'that is outside, and it is upstairs: take the stairs down first ({stairs: id})'

const n = (value: number) => String(Math.round(value * 100) / 100 + 0)
const cm = (value: number) => `${Math.max(1, Math.round(value * 100))} cm`
const isPoint = (value: unknown): value is P2 =>
  Array.isArray(value) && value.length === 2 && value.every((one) => Number.isFinite(one))

/** The rotation with the front to a direction. */
const towards = ([x, y]: P2) => (Math.atan2(x, -y) * 180) / Math.PI

/** What `move()` returns: how to use it. */
export const movesGuide = ({
  carrying,
}: Examples = ENGLISH_EXAMPLES) => `move(id, stations, {without: [ids]}) carries a thing along a way and tells what is in the way; the person sees it move, with a slider. The house stays as it is.
- stations: a list, the first = where it begins. Between two on a floor it goes in a straight line and turns evenly on the way: so give a station before and behind every door, and turn where there is room.
  - at: [x, y] (the middle of the thing) or the id of a door, passage or room (its middle); left out = it stays there (or, first station: begins where it stands). {} = where it stands now. Instead of at a place in words like for add: {room, against}, {next_to} …: there it stands on its feet again.
  - faces: "north" … or a thing or [x, y]: where its front looks; rotation: degrees; turn: 40 = further by so much counter-clockwise. A sofa or wardrobe goes lengthwise when its front looks across the way.
  - upright: true = on one end, its width points up (degrees for less: leaning, it is lower and gets under a door frame; -90 = on the other end). tipped: true = on its back, its depth points up (a table, a wardrobe on its back). false = back on its feet. lift: metres above the floor (over low things; through a window with at: its id). They stay so until you say otherwise.
  - say: what is done on the way to this station, for the person, short and in their language.
- It returns {fits, text, problems, size}. fits: false = read the problems, try another way: turn, raise, tip, more room for the turn, another door. A try takes about 15 ms, over stairs 50: when one gets stuck, search in the program, with loops over angles, spots and ways to hold it, instead of giving up after a few (up to about 100 in one program, over stairs 40; for (const lean of [30, 40, 50]) …). The person sees the last four one after the other and the very last one stays: so end with the best. Another id after it goes on where the first has ended (first the table out of the way, then the sofa).
- To another floor: {stairs: id} carries it all the way up or down, right above the steps, leaning with them and turning with their corners; you give no heights. Begin and go on with stations on the two floors ({stairs} joins them): [{}, "bedroom-door", "landing", {stairs: "stairs"}, {at: "living-door"}]. With nothing said it is held lengthwise; faces (there where it ends), upright, tipped, lift, level: true (not leaning) change that. up: 0 to 1 = only so far; without at or stairs a station changes how it is held right there: {up: 0.5}, {turn: 90}, {upright: true}. On a short landing it stops with its front at the wall, and the next station lifts it from there over the edge: try that raised or turned, too. What gets stuck is mostly the edge of the opening in the ceiling, or a corner. Banisters are not checked: say that they may have to come off.
- The first station may be on another floor than where the thing stands now ("front-door"). Doors count as open with the leaf off. without = loose things (chairs, lamps, a table) that are put aside before; tell the person which. Rather that than a slalom around them.
- What fits here fits in the model, by its measures: say so when it is a matter of a few centimetres (measure the door and the thing). What you found no way for is not proven impossible: say that you found none.
Example: return move("sofa", [{at: [6, -1.5], faces: "west", say: "${carrying[0]}"}, {at: [6, 1.4], say: "${carrying[1]}"}, {upright: true, say: "${carrying[2]}"}, {at: [4, 2], say: "${carrying[3]}"}, {room: "living", against: "west"}])`

/** The stations as the helper wrote them, as poses. Throws with what is wrong. */
export function readStations(house: House, object: HouseObject, raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 2) throw new Error('move(id, stations): give at least two stations')
  if (raw.length > MOST_STATIONS) throw new Error(`move: at most ${MOST_STATIONS} stations`)
  const start = restingPose(house, object)
  const floorOf = (id: string) => house.floors.find((f) => f.id === id)!
  if (!floorOf(start.floor)) throw new Error('move: the house has no floor yet')
  const open = new Set<string>()
  const stations: Station[] = []
  /** Metres it is carried above the floor (or the steps); stays so. */
  let lift = Math.max(0, start.z - floorElevation(house, start.floor))
  /** The stairs it is on, and how far. */
  let on: { climb: Climb; carry: ReturnType<typeof climber>; s: number; hold: Hold; rising: boolean } | undefined

  for (const [i, one] of raw.entries()) {
    // Just where it is: "hall" or [x, y].
    const given: unknown = typeof one === 'string' || isPoint(one) ? { at: one } : one
    const wrong = (text: string) => new Error(`station ${i + 1}: ${text}`)
    if (!isBag(given)) throw wrong('give an object such as {at: [x, y], faces: "north"}')
    const unknown = Object.keys(given).find(
      (key) => !FIELDS.includes(key) && !(PLACE_FIELDS as readonly string[]).includes(key),
    )
    if (unknown) throw wrong(`there is no "${unknown}"; it takes ${FIELDS.join(', ')} or a place in words`)
    const before: Pose = stations.at(-1) ?? start
    const words = Object.fromEntries(
      PLACE_FIELDS.flatMap((key) => (given[key] === undefined ? [] : [[key, given[key]]])),
    ) as Place
    const placedInWords = Object.keys(words).length > 0
    if (placedInWords && given.at !== undefined) throw wrong('either at or a place in words, not both')
    const ways = ['faces', 'rotation', 'turn'].filter((key) => given[key] !== undefined)
    if (ways.length > 1) throw wrong(`only one of ${ways.join(' and ')}`)

    // How it is held.
    const angle = (key: string) => (given[key] === true ? 90 : given[key] === false ? 0 : number(given, key, 90, wrong))
    let { end, back } = placedInWords ? { end: 0, back: 0 } : before
    if (given.upright !== undefined) {
      end = angle('upright')
      if (end) back = 0
    }
    if (given.tipped !== undefined) {
      back = angle('tipped')
      if (back) end = 0
    }
    if (given.lift !== undefined) {
      lift = number(given, 'lift', 10, wrong)
      if (lift < 0) throw wrong('lift is from 0 up')
    }
    /** The direction it is turned in at the end; undefined = nothing said. */
    const turned = (at: P2): number | undefined => {
      if (given.turn !== undefined) return before.turn + number(given, 'turn', 1080, wrong)
      if (given.rotation !== undefined) return nearest(before.turn, number(given, 'rotation', 1080, wrong))
      if (given.faces === undefined) return undefined
      const side = Object.hasOwn(SIDE_VECTOR, String(given.faces)) ? SIDE_VECTOR[given.faces as Side] : undefined
      const goal = side ? undefined : isPoint(given.faces) ? given.faces : middleOf(house, String(given.faces))
      if (!side && !goal) throw wrong('faces: north, east, south, west, the id of a thing or [x, y]')
      const way: P2 = side ?? [goal![0] - at[0], goal![1] - at[1]]
      return Math.hypot(...way) > 0.01 ? nearest(before.turn, towards(way)) : before.turn
    }
    const say = typeof given.say === 'string' && given.say.trim() ? { say: given.say.trim().slice(0, 120) } : {}

    // On the stairs, or something changed while it is there.
    if (given.stairs !== undefined || (on && given.at === undefined && !placedInWords)) {
      if (given.at !== undefined || placedInWords) throw wrong('either stairs or another place, not both')
      if (!i) throw wrong('begin on a floor, then the stairs')
      if (given.stairs !== undefined && on?.climb.stairs.id !== idOf(given.stairs)) {
        if (on) throw wrong(`it is still on "${on.climb.stairs.id}": first a station on the floor between`)
        on = undefined
      }
      const climb = on?.climb ?? stairsFrom(given.stairs, before.floor, wrong)
      const { length, heading } = climb
      const carry = on?.carry ?? climber(house, object, climb)
      const entry = before.floor === climb.high.id ? length : 0
      const hold: Hold = {
        rel: on?.hold.rel ?? 0,
        end,
        back,
        lift,
        level: given.level === undefined ? (on?.hold.level ?? false) : given.level === true,
      }
      const share = given.up === undefined ? undefined : number(given, 'up', 1, wrong)
      if (share !== undefined && share < 0) throw wrong('up is from 0 to 1')
      // Turned on the spot, or on to the other end: as far as there is room.
      const rising = on?.rising ?? !entry
      const there = on && on.s === carry.farthest(rising, on.hold)
      const upwards = share === undefined ? rising !== Boolean(there) : share > 0.5
      const stays = on && given.stairs === undefined && share === undefined
      /** Where it gets to when it is turned like this, and turned so that it looks there where it should. */
      const goal = (rel: number) => {
        if (stays) return on!.s
        const most = carry.farthest(upwards, { ...hold, rel })
        if (share === undefined) return most
        return upwards ? Math.min(share * length, most) : Math.max(share * length, most)
      }
      const looking = (at: number) => nearest(hold.rel, turned(climb.point(at))! - heading(at))
      let s = upwards ? length : 0
      if (given.faces !== undefined || given.rotation !== undefined) {
        // How far it gets depends on how it is turned, and the other way round.
        for (let tries = 0, last = NaN; tries < 4 && s !== last; tries++) [last, s] = [s, goal(looking(s))]
        hold.rel = looking(s)
      } else {
        // Further turned than the stairs turn it.
        if (given.turn !== undefined)
          hold.rel = on ? hold.rel + number(given, 'turn', 1080, wrong) : turned(before.at)! - heading(entry)
        else if (!on) hold.rel = carry.lengthwise(before, entry, hold)
        s = goal(hold.rel)
      }
      const path = on ? carry.ride(before, on.s, s, on.hold, hold) : carry.enter(before, s, hold)
      stations.push({ ...path.at(-1)!, ...say, path: path.slice(0, -1) })
      on = { climb, carry, s, hold, rising: share === undefined && given.stairs !== undefined ? upwards : rising }
      continue
    }

    const here = on ? (on.s < on.climb.length / 2 ? on.climb.low : on.climb.high) : floorOf(before.floor)
    const to = placedInWords ? inWords(words, before, here, wrong) : pointOf(given.at, before, here, wrong)
    // The way begins anywhere; from there on the stairs are the only way to another floor.
    if (i && to.floor !== here && !(on && [on.climb.low, on.climb.high].includes(to.floor)))
      throw wrong(`that is on floor "${to.floor.id}", and it is on "${here.id}": ${wayUp(here, to.floor)}`)
    if (placedInWords && given.lift === undefined) lift = to.lift
    const pose: Pose = {
      ...before,
      at: to.at,
      z: floorElevation(house, to.floor.id) + lift,
      floor: to.floor.id,
      turn: turned(to.at) ?? (to.rotation === undefined ? before.turn : nearest(before.turn, to.rotation)),
      end,
      back,
      lean: 0,
    }
    const path = on?.carry.leave(before, on.s, on.hold, { ...on.hold, lift }, pose)
    const { path: _, say: __, ...clean } = pose as Station
    stations.push({ ...clean, ...say, ...(path && { path }) })
    on = undefined
  }
  return { stations, open: [...open] }

  function stairsFrom(given: unknown, floor: string, wrong: (text: string) => Error): Climb {
    const found = find(house, idOf(given), 'object')
    if (!found || !isFlight(found.item)) {
      const all = house.objects.filter(isFlight).map((o) => `"${o.id}"`)
      throw wrong(`stairs: ${all.length ? `there are ${all.join(', ')}` : 'the house has none'}`)
    }
    const climb = climbOf(house, found.item)
    if (!climb) throw wrong(`"${found.id}" leads to no other floor`)
    if (floor !== climb.low.id && floor !== climb.high.id)
      throw wrong(`"${found.id}" joins "${climb.low.id}" and "${climb.high.id}", but it is on "${floor}"`)
    return climb
  }

  function wayUp(from: Floor, to: Floor): string {
    const joins = house.objects.find((o) => {
      const climb = climbOf(house, o)
      return climb && [climb.low, climb.high].includes(from) && [climb.low, climb.high].includes(to)
    })
    return joins ? `first {stairs: "${joins.id}"}` : 'take the stairs, floor by floor ({stairs: id})'
  }

  function inWords(place: Place, before: Pose, here: Floor, wrong: (text: string) => Error) {
    const spot = resolvePlace(house, { ...object, floor: here.id, position: before.at }, place, before.at)
    const floor = spot.floor === undefined ? streetFloor(house) : floorOf(spot.floor)
    if (!floor || (spot.floor === undefined && here !== floor && i0(before))) throw wrong(OUTSIDE)
    const resting = restingPose(house, {
      ...object,
      ...spot,
      floor: spot.floor,
      lift: spot.lift,
      stands: spot.stands,
    } as HouseObject)
    return {
      floor,
      at: spot.position,
      rotation: spot.rotation,
      lift: Math.max(0, resting.z - floorElevation(house, floor.id)),
    }
  }

  function pointOf(at: unknown, before: Pose, here: Floor, wrong: (text: string) => Error) {
    const spot = (floor: Floor, point: P2, rotation?: number) => ({ floor, at: point, rotation, lift: 0 })
    if (at === undefined) return spot(here, before.at)
    if (isPoint(at)) return spot(here, at)
    const id = idOf(at)
    if (id === object.id) return spot(floorOf(start.floor), object.position)
    const found = find(house, id, 'opening', 'room', 'zone')
    if (!found) {
      if (find(house, id, 'object'))
        throw wrong(`"${id}" stands there itself: give a point beside it or {next_to: "${id}"}`)
      throw wrong(unknownId(house, id, 'opening', 'room', 'zone'))
    }
    if (found.kind === 'zone') {
      if (here !== streetFloor(house) && i0(before)) throw wrong(OUTSIDE)
      return spot(streetFloor(house) ?? here, middleOf(house, found.id)!)
    }
    if (found.kind === 'opening') open.add(found.id)
    return spot((found as { floor: Floor }).floor, middleOf(house, found.id)!)
  }

  /** Not the first station: that one may be anywhere. */
  function i0(before: Pose): boolean {
    return before !== start
  }
}

const idOf = (value: unknown) => String(isBag(value) ? value.id : value)

/** The same direction, the shorter way round. */
const nearest = (from: number, to: number) => from + turnBetween(from, to)

function number(given: Bag, key: string, most: number, wrong: (text: string) => Error): number {
  const value = given[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > most)
    throw wrong(`${key} is a number up to ${most}`)
  return value
}

/** Adds the way of a thing to a motion: after what is in it already. */
export function withTrack(
  house: House,
  before: Motion | undefined,
  id: string,
  raw: unknown,
  seconds: number,
  options?: unknown,
): Motion {
  const found = find(house, id, 'object')
  if (!found) throw new Error(unknownId(house, id, 'object'))
  const object = found.item
  if (CATALOG[object.type]?.stands === 'ceiling' || isStairs(object.type))
    throw new Error(`move: "${id}" is fixed to the house`)
  const extra = Object.keys(isBag(options) ? options : {}).find((key) => key !== 'without')
  if (extra) throw new Error(`move(id, stations, {without: [ids]}) has no "${extra}"`)
  const given = isBag(options) && options.without !== undefined ? [options.without].flat() : []
  const aside = given.map((one) => {
    const thing = find(house, String(isBag(one) ? one.id : one), 'object')
    if (!thing) throw new Error(`without: ${unknownId(house, String(one), 'object')}`)
    if (isStairs(thing.item.type)) throw new Error(`without: "${thing.id}" is fixed to the house`)
    return thing.id
  })
  const { stations, open } = readStations(house, object, raw)
  const track = {
    id: object.id,
    from: seconds,
    stations,
    ...(open.length && { open }),
    ...(aside.length && { aside }),
  }
  return { tracks: [...(before?.tracks ?? []), track] }
}

const about = (house: House, id: string) => {
  const found = find(house, id)
  return found && 'name' in found.item && found.item.name ? `${found.item.name} (${id})` : id
}

/** How far up the stairs that is, when they are part of this leg. */
function onStairs(house: House, motion: Motion, track: number, leg: number, at: P2): string {
  if (!motion.tracks[track]!.stations[leg + 1]?.path) return ''
  const ups = house.objects.flatMap((o) => (isFlight(o) ? [upStairs(o, at)] : []))
  const up = ups.find((one) => one !== undefined)
  return up === undefined ? '' : `, ${Math.round(up * 100)} % up the stairs`
}

/** One finding in words for the helper. */
function findingText(house: House, motion: Motion, { track, leg, kind, id, amount, tight, at, fit }: Finding): string {
  const { stations, id: thing } = motion.tracks[track]!
  const where = `Between station ${leg + 1} and ${leg + 2}${motion.tracks.length > 1 ? ` of ${thing}` : ''} (middle at [${at.map(n).join(', ')}]${onStairs(house, motion, track, leg, at)})`
  const what = about(house, id)
  if (kind === 'well')
    return `${where}: ${cm(amount)} over the edge of the opening in the ceiling that ${what} goes up through`
  if (kind === 'ceiling') return `${where}: ${cm(amount)} too high for the ceiling or roof in ${what}`
  if (kind === 'opening') {
    const needs = `it is ${n(fit!.needs[0])} m across and reaches up ${n(fit!.needs[1])} m there, the opening is ${n(fit!.has[0])} m wide and ${n(fit!.has[1])} m high`
    if (tight) return `${where}: tight in ${what}, only ${n(amount * 100)} cm left over; ${needs}`
    const over = fit!.over.map(({ side, by }) =>
      side === 'top'
        ? `${cm(by)} too high`
        : side === 'bottom'
          ? `${cm(by)} below its sill (lift it)`
          : `${cm(by)} over its ${side} edge`,
    )
    // Only out of line: that is easy to mend.
    const [wide, sides] = [
      fit!.needs[0] <= fit!.has[0],
      fit!.over.filter((o) => o.side !== 'top' && o.side !== 'bottom'),
    ]
    const hint = wide && sides.length === 1 && fit!.free ? `; there is room at the ${fit!.free}: move that way` : ''
    return `${where}: does not get through ${what}: ${over.join(', ')}; ${needs}${hint}`
  }
  const wall = kind === 'wall' ? 'the wall ' : ''
  if (tight) return `${where}: only ${cm(amount)} from ${wall}${what}`
  const size = heldSize(objectSize(house.objects.find((o) => o.id === thing)!), stations[leg]!)
  const held =
    kind === 'wall' && leg + 1 < stations.length
      ? ` (as held at station ${leg + 1} it is ${size.map(n).join(' x ')})`
      : ''
  return `${where}: ${cm(amount)} into ${wall}${what}${held}`
}

/** What the program gets back; `track`: only of this one. */
export function report(house: House, { motion, findings }: Try, track: number) {
  const mine = findings.filter((one) => one.track === track)
  const [hits, tight] = [mine.filter((one) => !one.tight), mine.filter((one) => one.tight)]
  const { id, stations } = motion.tracks[track]!
  const object = house.objects.find((o) => o.id === id)!
  const load = loadOf(house, id)
  const [solid, loose] = [hits.filter((one) => one.kind !== 'thing'), hits.filter((one) => one.kind === 'thing')]
  // Every thing once, with where it is worst.
  const things = [...new Set(loose.map((one) => one.id))].map((what) =>
    loose.filter((one) => one.id === what).reduce((worst, one) => (one.amount > worst.amount ? one : worst)),
  )
  const lines = [
    hits.length
      ? `${id} does not get through like this:`
      : `${id} gets through${tight.length ? ', but it is tight:' : '.'}`,
    ...solid.slice(0, 8).map((one) => `- ${findingText(house, motion, one)}`),
    ...(solid.length > 8 ? [`- and ${solid.length - 8} more`] : []),
    ...(things.length ? ['Things in the way (go around, or `without` if they can be put aside):'] : []),
    ...things.slice(0, 10).map((one) => `- ${findingText(house, motion, one)}`),
    ...tight.slice(0, 4).map((one) => `- ${findingText(house, motion, one)}`),
    ...(load.length ? [`Taken off before and not checked: ${load.join(', ')}`] : []),
  ]
  return {
    fits: !hits.length,
    text: lines.join('\n'),
    problems: hits.map((one) => ({
      station: one.leg + 1,
      what: one.id,
      kind: one.kind,
      missing: Math.round(one.amount * 100) / 100,
      at: one.at.map((v) => Math.round(v * 100) / 100),
    })),
    size: objectSize(object) as P3,
    stations: stations.length,
  }
}

export const tryOut = (house: House, motion: Motion): Try => ({ motion, findings: checkMotion(house, motion) })
