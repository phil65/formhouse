/**
 * Concrete Pattern 4 adapter for a furnished room: diagnoses room defects from `describeHouse` + `freeFloor` +
 * `emptySpot` (plus an optional host-supplied `render` picture), applies targeted local room mutations, and gates
 * every candidate on `checkHouse` plus strict defect probability reduction.
 */
import { describeHouse } from '../../agent/text.js'
import { checkHouse } from '../../house/check.js'
import type { Files } from '../../house/files.js'
import { findPlace, normalRotation } from '../../house/place.js'
import { middleIn, pointInPolygon } from '../../house/plan.js'
import { type FilledHouse, type FindProp, namesProps, type WrittenHouse } from '../../house/props.js'
import { emptySpot, freeFloor } from '../../house/room-free.js'
import { idIn, isFurnished } from '../../house/rooms.js'
import type { Floor, HouseObject, Look, P2, Room, Side } from '../../house/schema.js'
import { fillProps, type PropsOptions } from '../../props/fill.js'
import type { Decide, Stop } from '../sentence/answers.js'
import { diagnoseWithDecide } from './diagnose.js'
import { type MutationCandidate, repairLoop, type RepairLoopOptions, type RepairResult } from './loop.js'

export const ROOM_DEFECTS = ['empty_center', 'too_cramped', 'poor_focal_point', 'bare_walls'] as const
export type RoomDefect = (typeof ROOM_DEFECTS)[number]

const ROOM_DEFECT_CRITERIA: Record<RoomDefect | 'none', string> = {
  empty_center: 'The middle of the room feels conspicuously empty or under-furnished with too much dead space.',
  too_cramped: 'The room feels overcrowded, cramped, or cluttered with too many pieces in the way.',
  poor_focal_point: 'The furniture arrangement lacks a clear focal point or cohesive main grouping.',
  bare_walls: 'The walls look bare and plain, lacking wall art, shelving, or accent lighting.',
  none: 'No major layout or furnishing defect stands out; the room looks balanced and habitable.',
}

/** Order in which non-essential pieces are pruned when a room is diagnosed as `too_cramped`. */
const PRUNE_PRIORITY = [
  'plant',
  'floorlamp',
  'clock',
  'picture',
  'mirror',
  'wallshelf',
  'chair',
  'armchair',
  'coffeetable',
  'rug',
  'shelf',
  'dresser',
] as const

const FOCAL_TYPES = new Set(['sofa', 'fireplace', 'tv', 'bed', 'table', 'roundtable', 'desk'])
const SECONDARY_SEATS = new Set(['armchair', 'chair'])
const SIDES: readonly Side[] = ['north', 'east', 'south', 'west']

export interface RepairRoomOptions {
  /** Custom files for props/rooms passed to `fillProps`. Default `{}`. */
  files?: Files
  /** Extra options forwarded to `fillProps` (e.g. `read`, `timeout`). */
  propsOptions?: PropsOptions
  /** Optional host renderer returning a base64 PNG/JPEG or data URL for visual diagnosis alongside room text. */
  render?: (house: FilledHouse, roomId: string) => Promise<string>
  /** Maximum repair steps. Default `4`. */
  maxSteps?: number
  /** Maximum local mutation attempts per step. Default `3`. */
  maxAttempts?: number
  /** Minimum probability drop to accept a mutation. Default `0.02`. */
  minDrop?: number
  /** Custom acceptance predicate overriding the default drop check. */
  accept?: RepairLoopOptions<WrittenHouse, RoomDefect>['accept']
  signal?: Stop
}

function locateRoom(house: WrittenHouse, roomId: string): { floor: Floor; room: Room } {
  for (const floor of house.floors) {
    const room = floor.rooms.find((one) => one.id === roomId)
    if (room) return { floor, room }
  }
  const all = house.floors.flatMap(({ rooms }) => rooms.map(({ id }) => `"${id}"`))
  throw new RangeError(`the house has no room "${roomId}": there ${all.length ? `are ${all.join(', ')}` : 'is none'}`)
}

function nextSeed(seed: number | string | undefined, offset: number): number | string {
  if (typeof seed === 'number') return seed + offset
  if (typeof seed === 'string') return `${seed}-r${offset}`
  return offset + 1
}

/** Standard rooms constrain `full` and `tidy` to `multipleOf: 0.1` in `0..1`. */
const snapTenth = (value: number): number => Math.max(0.1, Math.min(1, Math.round(value * 10) / 10))

/** Read effective numeric `full`/`tidy` honoring `room.options` > `room.look` > `house.look` precedence. */
function effectiveMoodValue(house: WrittenHouse, room: Room, key: string): number | undefined {
  const opt = room.options?.[key]
  if (typeof opt === 'number') return opt
  if (room.look && typeof room.look === 'object') {
    const own = room.look.values?.[key]
    if (typeof own === 'number') return own
  }
  if (house.look && typeof house.look === 'object') {
    const outer = house.look.values?.[key]
    if (typeof outer === 'number') return outer
  }
  return undefined
}

/**
 * Write snapped `full`/`tidy` values so they actually take effect: updates `room.options` for keys already pinned
 * there (so `room.options` never shadows `room.look`), and writes to `room.look.values` otherwise (avoiding invalid
 * option keys on rooms that only define `full`, e.g. `bath`).
 */
function setRoomMood(room: Room, patch: Record<string, number>): void {
  const snapped = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, snapTenth(v)]))
  if (typeof room.look === 'string') {
    // Only write `full` (supported across all standard rooms) or keys already explicitly set on `room.options`.
    const allowed = Object.fromEntries(
      Object.entries(snapped).filter(([k]) => k === 'full' || (room.options && Object.hasOwn(room.options, k))),
    )
    if (Object.keys(allowed).length) room.options = { ...room.options, ...allowed }
    return
  }
  const look: Look = room.look ? structuredClone(room.look) : {}
  look.values = { ...look.values, ...snapped }
  room.look = look
  if (room.options) {
    for (const [k, v] of Object.entries(snapped)) {
      if (Object.hasOwn(room.options, k)) room.options[k] = v
    }
  }
}

const objectsInRoom = (house: FilledHouse, floor: Floor, room: Room): HouseObject[] =>
  house.objects.filter((obj) => obj.floor === floor.id && pointInPolygon(obj.position, room.outline))

function prunableRank(obj: HouseObject): number {
  const kind = obj.type === 'custom' ? (obj.as ?? obj.from?.replace(/\.prop\.ts$/, '') ?? '') : obj.type
  return PRUNE_PRIORITY.indexOf(kind as (typeof PRUNE_PRIORITY)[number])
}

function uniqueId(house: WrittenHouse, base: string): string {
  const taken = new Set(house.objects.map(({ id }) => id))
  for (let i = 1; ; i++) {
    const id = `${base}-${i}`
    if (!taken.has(id)) return id
  }
}

function tryAddCatalogPiece(
  candidate: WrittenHouse,
  filled: FilledHouse,
  floor: Floor,
  room: Room,
  type: string,
  places: Parameters<typeof findPlace>[2],
): boolean {
  const id = uniqueId(candidate, `${room.id}-${type}`)
  try {
    const { spot, wrong } = findPlace(filled, { id, type, floor: floor.id }, places)
    if (wrong >= 200) return false
    candidate.objects.push({
      id,
      type,
      floor: spot.floor ?? floor.id,
      position: spot.position,
      rotation: spot.rotation,
      ...(spot.lift !== undefined && { lift: spot.lift }),
    })
    return true
  } catch {
    return false
  }
}

function rotationFacing(from: P2, target: P2): number {
  return normalRotation((Math.atan2(target[0] - from[0], -(target[1] - from[1])) * 180) / Math.PI)
}

function mutateRoom(
  house: WrittenHouse,
  filled: FilledHouse,
  roomId: string,
  issue: RoomDefect,
  attempt: number,
): MutationCandidate<WrittenHouse> | undefined {
  const candidate = structuredClone(house)
  const { floor, room } = locateRoom(candidate, roomId)
  const inRoom = objectsInRoom(filled, floor, room)
  const procedural = isFurnished(room)
  const prefix = idIn(room, '')

  if (issue === 'empty_center') {
    if (procedural) {
      if (attempt === 0) {
        const nextFull = snapTenth((effectiveMoodValue(candidate, room, 'full') ?? 0.6) + 0.3)
        setRoomMood(room, { full: nextFull })
        return { label: `raise "${roomId}" fullness to ${nextFull}`, state: candidate }
      }
      if (attempt === 1) {
        room.seed = nextSeed(room.seed, 1)
        setRoomMood(room, { full: 0.9 })
        return { label: `re-seed "${roomId}" (${room.seed}) with full=0.9`, state: candidate }
      }
      if (attempt === 2) {
        room.seed = nextSeed(room.seed, 2)
        setRoomMood(room, { full: 1 })
        return { label: `re-seed "${roomId}" (${room.seed}) with full=1`, state: candidate }
      }
      return undefined
    }
    if (attempt === 0) {
      const hasTable = inRoom.some((o) => o.type === 'coffeetable')
      const kind = hasTable ? 'rug' : 'coffeetable'
      if (tryAddCatalogPiece(candidate, filled, floor, room, kind, [{ room: roomId, center: true }, { room: roomId }]))
        return { label: `place centered ${kind} in "${roomId}"`, state: candidate }
    }
    if (attempt <= 1) {
      if (tryAddCatalogPiece(candidate, filled, floor, room, 'rug', [{ room: roomId, center: true }, { room: roomId }]))
        return { label: `add centered rug in "${roomId}"`, state: candidate }
    }
    if (attempt <= 2) {
      if (
        tryAddCatalogPiece(candidate, filled, floor, room, 'armchair', [
          { room: roomId, center: true },
          { room: roomId },
        ])
      )
        return { label: `add accent armchair in "${roomId}"`, state: candidate }
    }
    return undefined
  }

  if (issue === 'too_cramped') {
    const prunable = inRoom
      .map((obj) => ({ obj, rank: prunableRank(obj) }))
      .filter(({ rank }) => rank >= 0)
      .sort((a, b) => a.rank - b.rank)

    if (procedural) {
      if (attempt === 0) {
        const nextFull = snapTenth((effectiveMoodValue(candidate, room, 'full') ?? 0.6) - 0.3)
        setRoomMood(room, { full: nextFull, tidy: 0.9 })
        return { label: `reduce "${roomId}" fullness to ${nextFull} and tidy to 0.9`, state: candidate }
      }
      if (attempt === 1 && prunable.length) {
        const target = prunable[0]!.obj
        if (target.id.startsWith(prefix)) {
          const pieceName = target.id.slice(prefix.length)
          room.changes = { ...room.changes, [pieceName]: 'none' }
          return { label: `prune non-essential "${pieceName}" from "${roomId}"`, state: candidate }
        }
        candidate.objects = candidate.objects.filter(({ id }) => id !== target.id)
        return { label: `remove non-essential "${target.id}" from "${roomId}"`, state: candidate }
      }
      if (attempt === 2) {
        room.seed = nextSeed(room.seed, 1)
        setRoomMood(room, { full: 0.2, tidy: 1 })
        return { label: `re-seed "${roomId}" (${room.seed}) with full=0.2, tidy=1`, state: candidate }
      }
      return undefined
    }
    const target = prunable[attempt]?.obj ?? prunable[0]?.obj
    if (!target) return undefined
    const removeIds = new Set([target.id])
    if (attempt === 1 && prunable.length > 1) removeIds.add(prunable[0]!.obj.id)
    candidate.objects = candidate.objects.filter(({ id }) => !removeIds.has(id))
    return { label: `remove ${[...removeIds].join(', ')} from "${roomId}"`, state: candidate }
  }

  if (issue === 'poor_focal_point') {
    if (procedural) {
      if (attempt === 0) {
        room.seed = nextSeed(room.seed, 1)
        setRoomMood(room, { tidy: 0.9 })
        return { label: `re-seed "${roomId}" (${room.seed}) for cleaner focal grouping`, state: candidate }
      }
      if (attempt === 1) {
        room.seed = nextSeed(room.seed, 2)
        setRoomMood(room, { tidy: 0.8 })
        return { label: `re-seed "${roomId}" (${room.seed}) with tidy=0.8`, state: candidate }
      }
      if (attempt === 2) {
        room.seed = nextSeed(room.seed, 3)
        setRoomMood(room, { full: 0.8, tidy: 0.9 })
        return { label: `re-seed "${roomId}" (${room.seed}) with full=0.8, tidy=0.9`, state: candidate }
      }
      return undefined
    }
    const anchor = inRoom.find((o) => FOCAL_TYPES.has(o.type))
    const focus: P2 = anchor?.position ?? middleIn(room.outline)
    if (attempt === 0) {
      let rotated = 0
      for (const obj of candidate.objects) {
        if (obj.floor !== floor.id || !pointInPolygon(obj.position, room.outline)) continue
        if (!SECONDARY_SEATS.has(obj.type) || obj.id === anchor?.id) continue
        const nextRot = rotationFacing(obj.position, focus)
        if (Math.abs(nextRot - obj.rotation) > 5) {
          obj.rotation = nextRot
          rotated++
        }
      }
      if (rotated > 0) return { label: `turn ${rotated} seat(s) toward focal point in "${roomId}"`, state: candidate }
    }
    if (attempt <= 1) {
      const places = anchor
        ? [
            { room: roomId, beneath: anchor.id },
            { room: roomId, center: true },
          ]
        : [{ room: roomId, center: true }]
      if (tryAddCatalogPiece(candidate, filled, floor, room, 'rug', places))
        return { label: `anchor focal area with rug in "${roomId}"`, state: candidate }
    }
    if (attempt <= 2) {
      const places = anchor ? [{ room: roomId, next_to: anchor.id }, { room: roomId }] : [{ room: roomId }]
      if (tryAddCatalogPiece(candidate, filled, floor, room, 'floorlamp', places))
        return { label: `add accent floorlamp near focal point in "${roomId}"`, state: candidate }
    }
    return undefined
  }

  // bare_walls
  const wallPlaces = SIDES.map((against) => ({ room: roomId, against }))
  if (attempt === 0 && tryAddCatalogPiece(candidate, filled, floor, room, 'picture', wallPlaces)) {
    return { label: `hang framed picture on clear wall in "${roomId}"`, state: candidate }
  }
  if (attempt <= 1 && tryAddCatalogPiece(candidate, filled, floor, room, 'wallshelf', wallPlaces)) {
    return { label: `mount wall shelf on clear wall in "${roomId}"`, state: candidate }
  }
  if (attempt <= 2) {
    if (tryAddCatalogPiece(candidate, filled, floor, room, 'floorlamp', [{ room: roomId }])) {
      return { label: `add warm floorlamp in "${roomId}"`, state: candidate }
    }
    if (procedural) {
      const nextFull = snapTenth((effectiveMoodValue(candidate, room, 'full') ?? 0.6) + 0.2)
      setRoomMood(room, { full: nextFull })
      room.seed = nextSeed(room.seed, 1)
      return { label: `increase "${roomId}" fullness to ${nextFull} and re-seed`, state: candidate }
    }
  }
  return undefined
}

/**
 * Critique-guided local repair for one room in a house.
 * Never mutates the input `house`; returns the repaired `WrittenHouse` and full step trace.
 */
export async function repairRoom(
  house: WrittenHouse,
  roomId: string,
  decide: Decide,
  options: RepairRoomOptions = {},
): Promise<RepairResult<WrittenHouse, RoomDefect>> {
  const { files = {}, propsOptions, render, maxSteps, maxAttempts, minDrop, accept, signal } = options
  locateRoom(house, roomId)

  interface Prepared {
    filled: FilledHouse
    of?: FindProp
    propErrors: string[]
  }
  const cache = new WeakMap<WrittenHouse, Prepared>()
  let lastOf: FindProp | undefined

  async function prepare(candidate: WrittenHouse): Promise<Prepared> {
    const cached = cache.get(candidate)
    if (cached) return cached
    if (!namesProps(candidate)) {
      const prepared: Prepared = { filled: candidate as unknown as FilledHouse, propErrors: [] }
      cache.set(candidate, prepared)
      return prepared
    }
    const res = await fillProps(candidate, files, {
      ...propsOptions,
      ...(lastOf && { before: { of: lastOf } }),
      ...(signal && { signal }),
    })
    lastOf = res.of
    const propErrors = res.problems.filter(({ severity }) => severity === 'error').map(({ message }) => message)
    const prepared: Prepared = { filled: res.house, of: res.of, propErrors }
    cache.set(candidate, prepared)
    return prepared
  }

  function roomWarnings(candidate: WrittenHouse, filled: FilledHouse, of?: FindProp): Set<string> {
    const { floor, room } = locateRoom(candidate, roomId)
    const ids = new Set([roomId, ...objectsInRoom(filled, floor, room).map(({ id }) => id)])
    const problems = checkHouse(candidate, { ...(of && { props: of }) })
    return new Set(
      problems
        .filter(
          ({ severity, message }) =>
            severity === 'warning' && [...ids].some((id) => message.includes(`"${id}"`) || message.includes(id)),
        )
        .map(({ message }) => message),
    )
  }

  const initialPrepared = await prepare(house)
  let currentWarnings = roomWarnings(house, initialPrepared.filled, initialPrepared.of)

  return repairLoop<WrittenHouse, RoomDefect>({
    initial: house,
    maxSteps,
    maxAttempts,
    minDrop,
    accept,
    signal,
    diagnose: async (state, { signal: s }) => {
      const { filled } = await prepare(state)
      const text = describeHouse(filled, roomId)
      const free = freeFloor(filled, roomId)
      const spot = emptySpot(filled, roomId)
      const summary = `${text}\nMetrics: freeFloor=${free} (${Math.round(free * 100)}% free), emptySpot=${spot} m widest clear circle.`
      const image = render ? await render(filled, roomId) : undefined
      return diagnoseWithDecide<RoomDefect>({
        state: summary,
        image,
        instructions: `Inspect room "${roomId}". What is the single biggest furnishing or layout defect, if any?`,
        criteria: ROOM_DEFECT_CRITERIA,
        decide,
        signal: s,
      })
    },
    mutate: async (state, issue, attempt) => {
      const { filled, of } = await prepare(state)
      // Tighten warning baseline whenever the accepted state changes.
      currentWarnings = roomWarnings(state, filled, of)
      return mutateRoom(state, filled, roomId, issue, attempt)
    },
    check: async (candidate) => {
      const { filled, of, propErrors } = await prepare(candidate)
      if (propErrors.length) return { ok: false, reason: propErrors[0] }
      const problems = checkHouse(candidate, { ...(of && { props: of }) })
      const error = problems.find(({ severity }) => severity === 'error')
      if (error) return { ok: false, reason: error.message }
      const warnings = roomWarnings(candidate, filled, of)
      const added = [...warnings].filter((msg) => !currentWarnings.has(msg))
      if (added.length) return { ok: false, reason: `introduced new room warning: ${added[0]}` }
      return { ok: true }
    },
  })
}
