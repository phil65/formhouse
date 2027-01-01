/**
 * Concrete Critique-Guided Local Repair adapter for a furnished room: diagnoses room defects from `describeHouse` plus
 * concrete geometric diagnostics (`roomArea`, object count, `freeFloor`, `emptySpot`, spatial density cue) and an
 * optional host-supplied `render` picture, applies targeted local room mutations without duplicating existing pieces,
 * and gates every candidate on `checkHouse` plus defect probability reduction.
 */
import { describeHouse } from '../../agent/text.js'
import { checkHouse } from '../../house/check.js'
import type { Files } from '../../house/files.js'
import { findPlace, normalRotation, roomArea } from '../../house/place.js'
import { middleIn, pointInPolygon } from '../../house/plan.js'
import { type FilledHouse, type FindProp, namesProps, type WrittenHouse } from '../../house/props.js'
import { emptySpot, freeFloor } from '../../house/room-free.js'
import { idIn, isFurnished } from '../../house/rooms.js'
import type { Control, Floor, House, HouseObject, Look, P2, Room, Side } from '../../house/schema.js'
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
  /**
   * Optional host renderer returning a base64 PNG/JPEG or data URL for visual diagnosis alongside room text.
   * Strongly recommended for visual room defects (`bare_walls`, `poor_focal_point`, subtle balance).
   */
  render?: (house: FilledHouse, roomId: string) => Promise<string>
  /** Parallel `decide` calls averaged per diagnosis to dampen jitter. Default `3`. */
  samples?: number
  /** Maximum repair steps. Default `4`. */
  maxSteps?: number
  /** Maximum local mutation attempts per step. Default `3`. */
  maxAttempts?: number
  /** Minimum probability drop to accept a mutation. Default `0.1`. */
  minDrop?: number
  /** Maximum tolerated rise in overall `defectScore` when accepting a targeted drop. */
  maxDefectRise?: number
  /** Custom acceptance predicate overriding the default drop check. */
  accept?: RepairLoopOptions<WrittenHouse, RoomDefect>['accept']
  signal?: Stop
}

function locateRoom(house: House, roomId: string): { floor: Floor; room: Room } {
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
const snapTenth = (value: number): number => Math.max(0, Math.min(1, Math.round(value * 10) / 10))

/** Read effective numeric `full`/`tidy`, preferring resolved room controls (which include look files & defaults). */
function effectiveMoodValue(
  house: WrittenHouse,
  room: Room,
  key: string,
  controls?: readonly Control[],
): number | undefined {
  const ctrl = controls?.find((c) => c.name === key && c.kind === 'number')
  if (typeof ctrl?.value === 'number') return ctrl.value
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
 * Write snapped `full`/`tidy` values so they actually take effect: updates a fresh clone of `room.options` for keys
 * already pinned there (so shared `options` references on other rooms are never mutated and `room.options` never
 * shadows `room.look`), and writes to `room.look.values` otherwise.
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
    const pinnedUpdates = Object.entries(snapped).filter(([k]) => Object.hasOwn(room.options!, k))
    if (pinnedUpdates.length) {
      room.options = { ...room.options, ...Object.fromEntries(pinnedUpdates) }
    }
  }
}

/** Run ordered candidate factories and return the `attempt`-th applicable candidate without gaps or duplicates. */
function nthCandidate<T>(
  attempt: number,
  factories: readonly (() => MutationCandidate<T> | undefined)[],
): MutationCandidate<T> | undefined {
  let seen = 0
  for (const make of factories) {
    const next = make()
    if (!next) continue
    if (seen === attempt) return next
    seen++
  }
  return undefined
}

const objectsInRoom = (house: FilledHouse, floor: Floor, room: Room): HouseObject[] =>
  house.objects.filter((obj) => obj.floor === floor.id && pointInPolygon(obj.position, room.outline))

/** Semantic piece kind for catalog, custom (`as`), and prop-file (`from`) objects. */
const kindOf = (obj: HouseObject): string =>
  obj.type === 'custom'
    ? (obj.as ??
      obj.from
        ?.split('/')
        .at(-1)
        ?.replace(/\.prop\.ts$/, '') ??
      '')
    : obj.type

function countKind(objects: readonly HouseObject[], ...kinds: string[]): number {
  const set = new Set(kinds)
  return objects.filter((obj) => set.has(kindOf(obj))).length
}

const hasRepairPiece = (objects: readonly HouseObject[], roomId: string, type: string): boolean =>
  objects.some((obj) => obj.id.startsWith(`${roomId}-${type}-`))

/** Prevent duplicate or excessive additions of the same piece type/role across repair steps. */
function canAddPiece(inRoom: readonly HouseObject[], roomId: string, type: string): boolean {
  if (hasRepairPiece(inRoom, roomId, type)) return false
  switch (type) {
    case 'coffeetable':
      return countKind(inRoom, 'coffeetable') === 0
    case 'rug':
      return countKind(inRoom, 'rug') === 0
    case 'armchair':
      return countKind(inRoom, 'armchair') < 2 && countKind(inRoom, 'armchair', 'chair') < 4
    case 'floorlamp':
      return countKind(inRoom, 'floorlamp') === 0
    case 'picture':
      return countKind(inRoom, 'picture') === 0 && countKind(inRoom, 'picture', 'mirror') < 2
    case 'wallshelf':
      return countKind(inRoom, 'wallshelf') === 0
    case 'shelf':
      return countKind(inRoom, 'shelf') === 0
    default:
      return countKind(inRoom, type) === 0
  }
}

function prunableRank(obj: HouseObject): number {
  return PRUNE_PRIORITY.indexOf(kindOf(obj) as (typeof PRUNE_PRIORITY)[number])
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
  inRoom: readonly HouseObject[],
  type: string,
  places: Parameters<typeof findPlace>[2],
): boolean {
  if (!canAddPiece(inRoom, room.id, type)) return false
  const id = uniqueId(candidate, `${room.id}-${type}`)
  try {
    // Pass a neutral judge so findPlace checks all candidate places for a clean (wrong === 0) spot
    // instead of stopping at the first wall with a mild penalty (e.g. partial window overlap).
    const { spot, wrong } = findPlace(filled, { id, type, floor: floor.id }, places, undefined, () => true)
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

/** Concrete geometric summary so text-only models see room size, object density, clearance, and wall decor. */
export function describeRoomGeometry(filled: FilledHouse, roomId: string): string {
  const { floor, room } = locateRoom(filled, roomId)
  const area = Math.round(roomArea(filled, floor, room) * 10) / 10
  const inRoom = objectsInRoom(filled, floor, room)
  const free = freeFloor(filled, roomId)
  const freePct = Math.round(free * 100)
  const spot = emptySpot(filled, roomId)
  const wallDecor = countKind(inRoom, 'picture', 'mirror', 'wallshelf', 'clock')
  const focalCount = inRoom.filter((obj) => FOCAL_TYPES.has(kindOf(obj))).length
  const cue =
    free < 0.45 || (area >= 10 && (free < 0.55 || spot <= 1.1))
      ? 'crowded (tight clearance and low free floor)'
      : inRoom.length <= 2 || free >= 0.85 || (area >= 16 && free >= 0.8 && spot >= 2.8) || spot >= 3.5
        ? 'sparse (large empty floor area)'
        : 'moderate density'
  return [
    `Room geometry: ${area} m², ${inRoom.length} piece${inRoom.length === 1 ? '' : 's'}, ${freePct}% free floor (freeFloor=${free}), ${spot} m largest empty circle (emptySpot=${spot}).`,
    `Spatial summary: ${cue}; wall decor: ${wallDecor === 0 ? 'none' : wallDecor}; focal furniture: ${focalCount === 0 ? 'none' : focalCount}.`,
  ].join('\n')
}

function mutateRoom(
  house: WrittenHouse,
  filled: FilledHouse,
  roomId: string,
  issue: RoomDefect,
  attempt: number,
  controls?: readonly Control[],
): MutationCandidate<WrittenHouse> | undefined {
  const { floor: origFloor, room: origRoom } = locateRoom(house, roomId)
  const inRoom = objectsInRoom(filled, origFloor, origRoom)
  const procedural = isFurnished(origRoom)
  const prefix = idIn(origRoom, '')

  const fresh = () => {
    const candidate = structuredClone(house)
    const { floor, room } = locateRoom(candidate, roomId)
    return { candidate, floor, room }
  }

  if (issue === 'empty_center') {
    if (procedural) {
      return nthCandidate(attempt, [
        () => {
          const { candidate, room } = fresh()
          const current = effectiveMoodValue(candidate, room, 'full', controls) ?? 0.6
          const nextFull = snapTenth(current + 0.3)
          if (Math.abs(nextFull - current) < 1e-6) return undefined
          setRoomMood(room, { full: nextFull })
          return { label: `raise "${roomId}" fullness to ${nextFull}`, state: candidate }
        },
        () => {
          const { candidate, room } = fresh()
          room.seed = nextSeed(room.seed, 1)
          setRoomMood(room, { full: 0.9 })
          return { label: `re-seed "${roomId}" (${room.seed}) with full=0.9`, state: candidate }
        },
        () => {
          const { candidate, room } = fresh()
          room.seed = nextSeed(room.seed, 2)
          setRoomMood(room, { full: 1 })
          return { label: `re-seed "${roomId}" (${room.seed}) with full=1`, state: candidate }
        },
      ])
    }
    return nthCandidate(attempt, [
      () => {
        if (!canAddPiece(inRoom, roomId, 'coffeetable')) return undefined
        const { candidate, floor, room } = fresh()
        if (
          !tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'coffeetable', [
            { room: roomId, center: true },
            { room: roomId },
          ])
        )
          return undefined
        return { label: `place centered coffeetable in "${roomId}"`, state: candidate }
      },
      () => {
        if (!canAddPiece(inRoom, roomId, 'rug')) return undefined
        const { candidate, floor, room } = fresh()
        if (
          !tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'rug', [
            { room: roomId, center: true },
            { room: roomId },
          ])
        )
          return undefined
        return { label: `add centered rug in "${roomId}"`, state: candidate }
      },
      () => {
        if (!canAddPiece(inRoom, roomId, 'armchair')) return undefined
        const { candidate, floor, room } = fresh()
        if (
          !tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'armchair', [
            { room: roomId, center: true },
            { room: roomId },
          ])
        )
          return undefined
        return { label: `add accent armchair in "${roomId}"`, state: candidate }
      },
    ])
  }

  if (issue === 'too_cramped') {
    const prunable = inRoom
      .map((obj) => ({ obj, rank: prunableRank(obj) }))
      .filter(({ rank }) => rank >= 0)
      .sort((a, b) => a.rank - b.rank)

    if (procedural) {
      return nthCandidate(attempt, [
        () => {
          const { candidate, room } = fresh()
          const current = effectiveMoodValue(candidate, room, 'full', controls) ?? 0.6
          const nextFull = snapTenth(current - 0.3)
          if (Math.abs(nextFull - current) < 1e-6) return undefined
          setRoomMood(room, { full: nextFull, tidy: 0.9 })
          return { label: `reduce "${roomId}" fullness to ${nextFull} and tidy to 0.9`, state: candidate }
        },
        () => {
          if (!prunable.length) return undefined
          const { candidate, room } = fresh()
          const target = prunable[0]!.obj
          if (target.id.startsWith(prefix)) {
            const pieceName = target.id.slice(prefix.length)
            room.changes = { ...room.changes, [pieceName]: 'none' }
            return { label: `prune non-essential "${pieceName}" from "${roomId}"`, state: candidate }
          }
          candidate.objects = candidate.objects.filter(({ id }) => id !== target.id)
          return { label: `remove non-essential "${target.id}" from "${roomId}"`, state: candidate }
        },
        () => {
          const { candidate, room } = fresh()
          const current = effectiveMoodValue(candidate, room, 'full', controls) ?? 0.6
          const nextFull = snapTenth(Math.min(current, 0.2))
          room.seed = nextSeed(room.seed, 1)
          setRoomMood(room, { full: nextFull, tidy: 1 })
          return { label: `re-seed "${roomId}" (${room.seed}) with full=${nextFull}, tidy=1`, state: candidate }
        },
      ])
    }
    const target = prunable[attempt]?.obj
    if (!target) return undefined
    const { candidate } = fresh()
    const removeIds = new Set([target.id])
    if (attempt === 1 && prunable.length > 1) removeIds.add(prunable[0]!.obj.id)
    candidate.objects = candidate.objects.filter(({ id }) => !removeIds.has(id))
    return { label: `remove ${[...removeIds].join(', ')} from "${roomId}"`, state: candidate }
  }

  if (issue === 'poor_focal_point') {
    if (procedural) {
      return nthCandidate(attempt, [
        () => {
          const { candidate, room } = fresh()
          room.seed = nextSeed(room.seed, 1)
          setRoomMood(room, { tidy: 0.9 })
          return { label: `re-seed "${roomId}" (${room.seed}) for cleaner focal grouping`, state: candidate }
        },
        () => {
          const { candidate, room } = fresh()
          room.seed = nextSeed(room.seed, 2)
          setRoomMood(room, { tidy: 0.8 })
          return { label: `re-seed "${roomId}" (${room.seed}) with tidy=0.8`, state: candidate }
        },
        () => {
          const { candidate, room } = fresh()
          room.seed = nextSeed(room.seed, 3)
          setRoomMood(room, { full: 0.8, tidy: 0.9 })
          return { label: `re-seed "${roomId}" (${room.seed}) with full=0.8, tidy=0.9`, state: candidate }
        },
      ])
    }
    const anchor = inRoom.find((o) => FOCAL_TYPES.has(kindOf(o)))
    const focus: P2 = anchor?.position ?? middleIn(origRoom.outline)
    return nthCandidate(attempt, [
      () => {
        const { candidate, floor, room } = fresh()
        let rotated = 0
        for (const obj of candidate.objects) {
          if (obj.floor !== floor.id || !pointInPolygon(obj.position, room.outline)) continue
          if (!SECONDARY_SEATS.has(kindOf(obj)) || obj.id === anchor?.id) continue
          const nextRot = rotationFacing(obj.position, focus)
          const delta = Math.abs(((((nextRot - obj.rotation) % 360) + 540) % 360) - 180)
          if (delta > 5) {
            obj.rotation = nextRot
            rotated++
          }
        }
        return rotated > 0
          ? { label: `turn ${rotated} seat(s) toward focal point in "${roomId}"`, state: candidate }
          : undefined
      },
      () => {
        if (!canAddPiece(inRoom, roomId, 'rug')) return undefined
        const { candidate, floor, room } = fresh()
        const places = anchor
          ? [
              { room: roomId, beneath: anchor.id },
              { room: roomId, center: true },
            ]
          : [{ room: roomId, center: true }]
        if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'rug', places)) return undefined
        return { label: `anchor focal area with rug in "${roomId}"`, state: candidate }
      },
      () => {
        if (!canAddPiece(inRoom, roomId, 'floorlamp')) return undefined
        const { candidate, floor, room } = fresh()
        const places = anchor ? [{ room: roomId, next_to: anchor.id }, { room: roomId }] : [{ room: roomId }]
        if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'floorlamp', places)) return undefined
        return { label: `add accent floorlamp near focal point in "${roomId}"`, state: candidate }
      },
    ])
  }

  // bare_walls
  const wallPlaces = SIDES.map((against) => ({ room: roomId, against }))
  return nthCandidate(attempt, [
    () => {
      if (!canAddPiece(inRoom, roomId, 'picture')) return undefined
      const { candidate, floor, room } = fresh()
      if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'picture', wallPlaces)) return undefined
      return { label: `hang framed picture on clear wall in "${roomId}"`, state: candidate }
    },
    () => {
      if (!canAddPiece(inRoom, roomId, 'wallshelf')) return undefined
      const { candidate, floor, room } = fresh()
      if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'wallshelf', wallPlaces)) return undefined
      return { label: `mount wall shelf on clear wall in "${roomId}"`, state: candidate }
    },
    () => {
      if (!canAddPiece(inRoom, roomId, 'shelf')) return undefined
      const { candidate, floor, room } = fresh()
      if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'shelf', wallPlaces)) return undefined
      return { label: `place bookshelf against clear wall in "${roomId}"`, state: candidate }
    },
    () => {
      if (!canAddPiece(inRoom, roomId, 'floorlamp')) return undefined
      const { candidate, floor, room } = fresh()
      if (!tryAddCatalogPiece(candidate, filled, floor, room, inRoom, 'floorlamp', [{ room: roomId }])) return undefined
      return { label: `add warm floorlamp in "${roomId}"`, state: candidate }
    },
    () => {
      if (!procedural) return undefined
      const { candidate, room } = fresh()
      const current = effectiveMoodValue(candidate, room, 'full', controls) ?? 0.6
      const nextFull = snapTenth(current + 0.2)
      setRoomMood(room, { full: nextFull })
      room.seed = nextSeed(room.seed, 1)
      return { label: `increase "${roomId}" fullness to ${nextFull} and re-seed`, state: candidate }
    },
  ])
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
  const {
    files = {},
    propsOptions,
    render,
    samples,
    maxSteps,
    maxAttempts,
    minDrop,
    maxDefectRise,
    accept,
    signal,
  } = options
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

  /** Normalize warnings so shrinking `"there was no room for a, b"` to `"there was no room for a"` is not treated as new. */
  function warningTokens(message: string): string[] {
    const match = /^(.*?\bthere was no room for )(.+)$/i.exec(message)
    if (!match) return [message]
    const prefix = match[1]!
    return match[2]!
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => `${prefix}${item}`)
  }

  function roomDiagnosticsBaseline(
    candidate: WrittenHouse,
    filled: FilledHouse,
    of: FindProp | undefined,
    propErrors: readonly string[],
  ): { errors: Set<string>; warnings: Set<string> } {
    const { floor, room } = locateRoom(candidate, roomId)
    const ids = new Set([roomId, ...objectsInRoom(filled, floor, room).map(({ id }) => id)])
    const problems = checkHouse(candidate, { ...(of && { props: of }) })
    const errors = new Set<string>([
      ...propErrors,
      ...problems.filter(({ severity }) => severity === 'error').map(({ message }) => message),
    ])
    const warnings = new Set<string>()
    for (const { severity, message } of problems) {
      if (severity !== 'warning') continue
      if (![...ids].some((id) => message.includes(`"${id}"`) || message.includes(id))) continue
      for (const token of warningTokens(message)) warnings.add(token)
    }
    return { errors, warnings }
  }

  const initialPrepared = await prepare(house)
  let baseline = roomDiagnosticsBaseline(house, initialPrepared.filled, initialPrepared.of, initialPrepared.propErrors)

  return repairLoop<WrittenHouse, RoomDefect>({
    initial: house,
    maxSteps,
    maxAttempts,
    minDrop,
    maxDefectRise,
    accept,
    signal,
    diagnose: async (state, { signal: s }) => {
      const { filled } = await prepare(state)
      const text = describeHouse(filled, roomId)
      const summary = `${text}\n${describeRoomGeometry(filled, roomId)}`
      const image = render ? await render(filled, roomId) : undefined
      return diagnoseWithDecide<RoomDefect>({
        state: summary,
        image,
        instructions: `Inspect room "${roomId}". What is the single biggest furnishing or layout defect, if any?`,
        criteria: ROOM_DEFECT_CRITERIA,
        decide,
        samples,
        signal: s,
      })
    },
    mutate: async (state, issue, attempt) => {
      const { filled, of, propErrors } = await prepare(state)
      // Tighten error/warning baseline whenever the accepted state changes.
      baseline = roomDiagnosticsBaseline(state, filled, of, propErrors)
      const { room } = locateRoom(state, roomId)
      const controls = of?.room?.(state, room)?.controls
      return mutateRoom(state, filled, roomId, issue, attempt, controls)
    },
    check: async (candidate) => {
      const { filled, of, propErrors } = await prepare(candidate)
      const next = roomDiagnosticsBaseline(candidate, filled, of, propErrors)
      const addedError = [...next.errors].find((msg) => !baseline.errors.has(msg))
      if (addedError) return { ok: false, reason: addedError }
      const addedWarning = [...next.warnings].find((msg) => !baseline.warnings.has(msg))
      if (addedWarning) return { ok: false, reason: `introduced new room warning: ${addedWarning}` }
      return { ok: true }
    },
  })
}
