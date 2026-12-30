/**
 * Places a furniture suite into a house as ordinary objects with ids of their own.
 * Tries places in the given order and takes the first that fits; when none fits, says by how much and changes nothing.
 */
import type { Op } from '../house/edit.js'
import { entries, find } from '../house/find.js'
import {
  faceIn,
  findPlace,
  footprint,
  holes,
  openingRooms,
  type Place,
  PLACE_FIELDS,
  PlaceError,
  type Places,
  roomFaces,
} from '../house/place.js'
import { bounds, clearOutline, innerPoint, roomAt } from '../house/plan.js'
import {
  errorsIn,
  filled,
  type FilledHouse,
  type FindProp,
  type NamedProp,
  refuseFilled,
  type WrittenHouse,
} from '../house/props.js'
import { emptySpot } from '../house/room-free.js'
import type { Floor, House, HouseObject, P2, Rect, Room, Side } from '../house/schema.js'
import { isRecord } from '../house/shapes.js'
import { leavesDoors } from '../house/swing.js'
import type { Access } from '../house/ways.js'
import type { OptionValues } from '../sandbox/options.js'
import { propRunner } from './edit.js'
import type { ReadProp } from './fill.js'
import { checkPlaces, renamePlace, suiteInfo, type SuiteName, suiteThings } from './suites.js'

const cm = (n: number) => Math.round(n * 100) / 100 + 0
const TOP_PLACE_KEYS: readonly string[] = [...PLACE_FIELDS, 'turn']
const WISH_KEYS = new Set(['place', 'options', 'seed', 'prefix', ...TOP_PLACE_KEYS])

/** What `placeSuite` accepts: either `place` (one or a list) or place fields directly at the top level. */
export interface PlaceSuiteWish extends Partial<Place> {
  place?: Places
  options?: OptionValues
  seed?: number | string
  /** Put before every id, such as "lounge" -> "lounge-sofa". */
  prefix?: string
}

export interface PlaceSuiteOptions {
  /** Reads piece files by name; standard pieces work without one. */
  read?: ReadProp
  /** Pieces already run for this house, reused when given. */
  known?: FindProp
  signal?: AbortSignal
}

/** Returned when a suite fits at a place. */
export interface PlacedSuite {
  fits: true
  /** Ordinary objects to add, each with its own unique id, position, rotation and floor. */
  objects: HouseObject[]
  /** Ready for `applyOps`. */
  ops: Op[]
  /** Ids of the placed objects, in order. */
  ids: string[]
  /** Names of spareable items left out for lack of room, in placement order. */
  spared: string[]
}

/** Returned when no given place fits the core of the suite; the house is unchanged. */
export interface SuiteRefusal {
  fits: false
  /** Metres missing on each axis, or on the widest free spot when blocked by doors, windows or furniture. */
  short: { width?: number; depth?: number; spot?: number }
  /** Minimum [width, depth] in metres needed for the core of the suite. */
  needed: P2
  /** Available [width, depth] in metres at the spot, when known. */
  available?: P2
  /** Plain English explanation saying why and by how much it does not fit. */
  reason: string
}

export type SuitePlacement = PlacedSuite | SuiteRefusal

function parseWish(
  name: unknown,
  wish: unknown,
): {
  suiteName: SuiteName
  places: Place[]
  options?: OptionValues
  seed?: number | string
  prefix: string
} {
  // Validate suite name first for clear error messages.
  const info = suiteInfo(name as string)
  if (!isRecord(wish))
    throw new Error(`suite "${info.name}": fields are missing, such as { room: "living", against: "north" }`)
  const odd = Object.keys(wish).find((key) => !WISH_KEYS.has(key))
  if (odd) throw new Error(`suite "${info.name}" has no field "${odd}"`)
  const topPlace: Record<string, unknown> = {}
  for (const key of TOP_PLACE_KEYS) {
    if (wish[key] !== undefined) topPlace[key] = wish[key]
  }
  const hasTop = Object.keys(topPlace).length > 0
  if (wish.place !== undefined && hasTop)
    throw new Error(`suite "${info.name}": give either place or ${Object.keys(topPlace)[0]} at the top level, not both`)
  const places = checkPlaces(wish.place !== undefined ? wish.place : hasTop ? topPlace : undefined, info.name)
  const { options, seed, prefix = '' } = wish as PlaceSuiteWish
  if (typeof prefix !== 'string' || (prefix && !/^[a-z0-9][\w-]*$/i.test(prefix)))
    throw new Error(`suite "${info.name}": prefix must be letters, digits and "-", got ${JSON.stringify(prefix)}`)
  if (seed !== undefined && !(typeof seed === 'string' || (typeof seed === 'number' && Number.isFinite(seed))))
    throw new Error(`suite "${info.name}": seed must be a number or text`)
  // Validate options against the suite schema right away.
  suiteInfo(info.name, options)
  return { suiteName: info.name, places, options, seed, prefix }
}

/** Finds the target floor and room (if any) named or implied by a place. */
function targetOf(house: House, place: Place): { floor?: Floor; room?: Room } {
  if (place.room !== undefined) {
    const found = find(house, place.room, 'room', 'zone')
    if (!found) throw new PlaceError(`place.room: no room or zone "${place.room}"`)
    return found.kind === 'room' ? { floor: found.floor, room: found.item } : {}
  }
  if (place.under !== undefined) {
    const found = find(house, place.under, 'opening')
    if (!found) throw new PlaceError(`place.under: no opening "${place.under}"`)
    const rooms = openingRooms(found.floor, found.wall, found.item).filter((one): one is Room => one !== undefined)
    return rooms.length === 1 ? { floor: found.floor, room: rooms[0] } : { floor: found.floor }
  }
  const ref = place.next_to ?? place.opposite ?? place.around
  if (ref !== undefined) {
    const found = find(house, ref, 'object', 'opening')
    if (!found) return {}
    if (found.kind === 'opening') {
      const rooms = openingRooms(found.floor, found.wall, found.item).filter((one): one is Room => one !== undefined)
      return rooms.length === 1 ? { floor: found.floor, room: rooms[0] } : { floor: found.floor }
    }
    const floor = house.floors.find((f) => f.id === found.item.floor)
    const room = floor && roomAt(floor, found.item.position)
    return { floor, room }
  }
  return {}
}

/** Assigns unique ids in the house for every thing in a suite, without colliding with each other. */
function assignIds(house: House, ids: readonly string[], prefix: string): Map<string, string> {
  const used = new Set(entries(house).map(({ id }) => id))
  const map = new Map<string, string>()
  for (const id of ids) {
    const base = prefix ? `${prefix}-${id}` : id
    let name = base
    for (let n = 2; used.has(name); n++) name = `${base}-${n}`
    used.add(name)
    map.set(id, name)
  }
  return map
}

const isNorthSouth = (side: Side) => side === 'north' || side === 'south'

/** Longest clear stretch along matching faces of a wall, counting space under high windows (sill >= 0.8 m) as usable. */
function wallStretch(floor: Floor, room: Room, side: Side, within?: Rect): number | undefined {
  const faces = roomFaces(floor, room).filter((f) => f.side === side)
  if (!faces.length) return undefined
  let best = 0
  for (const face of faces) {
    const part = within ? faceIn(face, within) : { lo: face.lo, hi: face.hi }
    if (!part) continue
    const blocked = holes(floor, face)
      .filter(([, , sill]) => sill < 0.8)
      .sort((a, b) => a[0] - b[0])
    let free = 0
    let at = part.lo
    for (const [from, to] of blocked) {
      free = Math.max(free, Math.min(from, part.hi) - at)
      at = Math.max(at, to)
    }
    best = Math.max(best, free, part.hi - at)
  }
  return cm(best)
}

/** Estimates available [width, depth] in metres in the suite's orientation at `place`. */
function availableAt(floor: Floor | undefined, room: Room | undefined, place: Place, needed: P2): P2 | undefined {
  if (place.within) {
    const [w, s, e, n] = place.within
    const [rw, rd] = [cm(e - w), cm(n - s)]
    if (place.against) return isNorthSouth(place.against) ? [rw, rd] : [rd, rw]
    if (place.turn !== undefined) return Math.abs(place.turn % 180) === 90 ? [rd, rw] : [rw, rd]
    return alignSpan([rw, rd], needed)
  }
  if (!floor || !room) return undefined
  const [w, s, e, n] = bounds(clearOutline(floor, room))
  const [rw, rd] = [cm(e - w), cm(n - s)]
  if (place.against) {
    const stretch = wallStretch(floor, room, place.against)
    const depth = isNorthSouth(place.against) ? rd : rw
    return [stretch ?? (isNorthSouth(place.against) ? rw : rd), depth]
  }
  if (place.turn !== undefined) return Math.abs(place.turn % 180) === 90 ? [rd, rw] : [rw, rd]
  return alignSpan([rw, rd], needed)
}

/** Orients a free room span to match the suite's longer side so we do not falsely report a rotated fit as too narrow. */
function alignSpan([rw, rd]: P2, [nw, nd]: P2): P2 {
  const roomWide = rw >= rd
  const needWide = nw >= nd
  return roomWide === needWide ? [rw, rd] : [rd, rw]
}

function describePlace(place: Place, room?: Room): string {
  const where = room ? `in "${room.id}"` : place.room ? `in "${place.room}"` : ''
  const how = place.against
    ? `against ${place.against}`
    : place.under
      ? `under ${place.under}`
      : place.center
        ? 'center'
        : place.within
          ? `within [${place.within.join(', ')}]`
          : place.next_to
            ? `next to ${place.next_to}`
            : ''
  return [where, how && `(${how})`].filter(Boolean).join(' ')
}

interface FailedAttempt {
  place: Place
  failedId: string
  floor?: Floor
  room?: Room
}

function refusalOf(
  full: FilledHouse,
  suiteName: SuiteName,
  options: OptionValues | undefined,
  attempt: FailedAttempt,
): SuiteRefusal {
  const { size, minSize } = suiteInfo(suiteName, options)
  const available = availableAt(attempt.floor, attempt.room, attempt.place, minSize)
  const short: SuiteRefusal['short'] = {}
  const bits: string[] = []
  if (available) {
    const dw = cm(minSize[0] - available[0])
    const dd = cm(minSize[1] - available[1])
    if (dw > 0.01) {
      short.width = dw
      bits.push(`${dw} m too narrow`)
    }
    if (dd > 0.01) {
      short.depth = dd
      bits.push(`${dd} m too shallow`)
    }
  }
  const spotLabel = describePlace(attempt.place, attempt.room)
  const needs = `needs at least ${minSize[0]} x ${minSize[1]} m (full ${size[0]} x ${size[1]} m)`
  if (bits.length) {
    const avail = available ? `, available ${available[0]} x ${available[1]} m (${bits.join(', ')})` : ''
    return {
      fits: false,
      short,
      needed: minSize,
      ...(available && { available }),
      reason: `"${suiteName}" does not fit ${spotLabel}: ${needs}${avail}`,
    }
  }
  // Dimensions look large enough on paper: a door, window or existing object blocked the core piece.
  let spotText = ''
  if (attempt.room) {
    const spot = cm(emptySpot(full, attempt.room.id))
    const least = Math.min(minSize[0], minSize[1])
    const gap = cm(least - spot)
    if (gap > 0.01) {
      short.spot = gap
      spotText = `; widest free spot is ${spot} m (${gap} m short of ${least} m)`
    } else {
      spotText = `; widest free spot is ${spot} m`
    }
  }
  const avail = available ? `, available ${available[0]} x ${available[1]} m` : ''
  return {
    fits: false,
    short,
    needed: minSize,
    ...(available && { available }),
    reason: `"${suiteName}" does not fit ${spotLabel}: no clear place for ${attempt.failedId} (${needs}${avail}${spotText})`,
  }
}

/**
 * Finds spots for a suite in a written house without changing it.
 * Places are tried in the given order; the first place where all core pieces fit is returned.
 */
export async function placeSuite(
  house: WrittenHouse,
  name: string,
  wish: PlaceSuiteWish,
  { read = () => undefined, known, signal }: PlaceSuiteOptions = {},
): Promise<SuitePlacement> {
  refuseFilled(house)
  const { suiteName, places, options, seed, prefix } = parseWish(name, wish)
  const targets = places.map((place) => targetOf(house, place))
  const baseSeed = seed ?? suiteName

  // Collect all pieces the suite may use across the given places so their real parts and sizes run once.
  const specs: NamedProp[] = []
  const seenSpec = new Set<string>()
  for (const [index, place] of places.entries()) {
    const { floor, room } = targets[index]!
    const position = room ? innerPoint(room.outline) : ([0, 0] as P2)
    for (const item of suiteThings(suiteName, { place, options, seed: baseSeed, prefix: '' })) {
      if (item.from === undefined) continue
      const pieceSeed = item.seed ?? `${baseSeed}/${item.id}`
      const key = JSON.stringify([floor?.id, room?.id, item.from, item.options, pieceSeed])
      if (seenSpec.has(key)) continue
      seenSpec.add(key)
      specs.push({
        id: item.id,
        from: item.from,
        ...(item.options && { options: item.options }),
        seed: pieceSeed,
        ...(floor && { floor: floor.id }),
        position,
      })
    }
  }
  const props = await propRunner(house, read, { signal })(specs, known, house)
  const full = filled(house, props)
  const { judgeOf, nearby } = await import('./furnish.js')

  let firstFailure: FailedAttempt | undefined
  let lastPlaceError: PlaceError | undefined
  let placeErrors = 0

  for (const [index, place] of places.entries()) {
    signal?.throwIfAborted()
    const { floor, room } = targets[index]!
    const things = suiteThings(suiteName, { place, options, seed: baseSeed, prefix: '' })
    const idMap = assignIds(
      house,
      things.map(({ id }) => id),
      prefix,
    )
    const internal = new Set(things.map(({ id }) => id))
    const position = room ? innerPoint(room.outline) : ([0, 0] as P2)
    const access = new Map<string, Access>(
      things.flatMap(({ id, access }) => (access ? [[idMap.get(id)!, access] as const] : [])),
    )

    const near = floor && room ? nearby(full, floor, room) : full
    const roomJudge =
      floor && room
        ? judgeOf(
            near,
            near.floors.find(({ id }) => id === floor.id)!,
            room,
            (openings) => leavesDoors(full, floor, openings),
          )
        : undefined
    const withinRect = place.within
    const judge =
      roomJudge || withinRect
        ? (others: readonly HouseObject[], acc: ReadonlyMap<string, Access>) => {
            const checkRoom = roomJudge?.(others, acc)
            return (object: HouseObject) => {
              if (checkRoom && !checkRoom(object)) return false
              if (withinRect) {
                const [w, s, e, n] = withinRect
                const shape = footprint(object, -0.03)
                if (!shape.every(([x, y]) => x >= w && x <= e && y >= s && y <= n)) return false
              }
              return true
            }
          }
        : undefined

    let now = near
    const placed: HouseObject[] = []
    const spared: string[] = []
    let failedId: string | undefined

    for (const item of things) {
      const assignedId = idMap.get(item.id)!
      const pieceSeed = item.seed ?? `${baseSeed}/${item.id}`
      const candidate: NamedProp = {
        id: assignedId,
        from: item.from,
        ...(item.options && { options: item.options }),
        seed: pieceSeed,
        ...(floor && { floor: floor.id }),
        position,
      }
      const prop = item.from === undefined ? undefined : props(candidate)
      if (item.from !== undefined && !prop?.parts) {
        const fault = errorsIn(prop?.faults ?? [])[0]
        throw new Error(`suite "${suiteName}" (${item.id}): ${fault?.message ?? `file "${item.from}" failed`}`)
      }
      const piece: Omit<HouseObject, 'position' | 'rotation'> = {
        id: assignedId,
        type: item.type ?? 'custom',
        ...(item.from !== undefined && { from: item.from }),
        ...(item.options && { options: item.options }),
        ...(item.from !== undefined && { seed: pieceSeed }),
        ...(floor && { floor: floor.id }),
        ...(prop?.as && { as: prop.as }),
        ...(prop?.lift !== undefined && { lift: prop.lift }),
        ...(prop?.parts && { parts: prop.parts }),
      }
      const itemPlaces = [item.place].flat().map((p) => renamePlace(p, idMap))
      try {
        const found = itemPlaces.length
          ? findPlace(now, piece, itemPlaces, undefined, judge?.(now.objects, access))
          : undefined
        if (found && found.wrong < 1) {
          const { spot } = found
          const written: HouseObject = {
            id: assignedId,
            type: item.type ?? 'custom',
            ...(item.from !== undefined && { from: item.from }),
            ...(item.options && { options: item.options }),
            ...(item.from !== undefined && { seed: pieceSeed }),
            ...(spot.floor !== undefined && { floor: spot.floor }),
            position: spot.position,
            rotation: spot.rotation,
            ...(spot.stands !== undefined && { stands: spot.stands }),
            ...(spot.stands === undefined &&
              spot.lift !== undefined &&
              spot.lift !== prop?.lift && { lift: spot.lift }),
          }
          placed.push(written)
          now = {
            ...now,
            objects: [
              ...now.objects,
              {
                ...piece,
                ...spot,
                ...(spot.stands === undefined &&
                  (spot.lift ?? piece.lift) !== undefined && { lift: spot.lift ?? piece.lift }),
              } as HouseObject,
            ],
          }
          continue
        }
      } catch (error) {
        if (!(error instanceof PlaceError)) throw error
        // A spareable piece referencing an earlier spareable piece that was dropped (such as lamp on nightstand) is spared too.
        const isInternalMissing = [item.place]
          .flat()
          .some((p) =>
            ['next_to', 'on', 'above', 'opposite', 'around', 'facing'].some(
              (key) =>
                typeof p[key as keyof Place] === 'string' && internal.has(String(p[key as keyof Place]).split('/')[0]!),
            ),
          )
        if (!isInternalMissing) {
          lastPlaceError = error
          placeErrors++
          failedId = item.id
          break
        }
      }
      if (!item.extra) {
        failedId = item.id
        break
      }
      spared.push(item.id)
    }

    if (!failedId) {
      const ops: Op[] = placed.map((item) => ({ op: 'add', to: 'objects', item: { ...item } }))
      return { fits: true, objects: placed, ops, ids: placed.map(({ id }) => id), spared }
    }
    firstFailure ??= { place, failedId, floor, room }
  }

  // If every place failed because the wall/spot doesn't exist at all (e.g. against a side the room lacks), say so directly.
  if (lastPlaceError && placeErrors === places.length) throw lastPlaceError
  return refusalOf(full, suiteName, options, firstFailure!)
}
