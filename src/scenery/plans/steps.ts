/** The steps inside `growPlan` as plain building stones: rooms, empty layout, taste scores, and drawing. */
import { checkHouse } from '../../house/check.js'
import { openingRooms } from '../../house/place.js'
import { bounds } from '../../house/plan.js'
import { type Fault, type Problem, problemsIn } from '../../house/problem.js'
import { findWay, shutRooms } from '../../house/route.js'
import type { House, P2, Rect, Side } from '../../house/schema.js'
import { isRecord } from '../../house/shapes.js'
import { cm } from '../dice.js'
import { type KindName, kindOf } from '../homes/kinds.js'
import { type Border, FLIGHT, HALL, layoutOf, outside, point, side, which } from './borders.js'
import { type Division, divideFloor, ENTRY, RUN, type Shell, shellOf } from './divide.js'
import { draw } from './draw.js'
import { needsLight, type PlanGrowth, remarks } from './index.js'
import { connectAll, overlap, type PlanScore, scoreChoice } from './search.js'
import {
  type Brief,
  briefOf,
  CannotPlan,
  checkNames,
  checkWishes,
  compass,
  need,
  type Need,
  type PlanWishes,
  positions,
  purposeFor,
} from './wishes.js'

export type { PlanScore }

const FLOOR_IDS = ['ground', 'upper', 'second'] as const
const SPACE_PREFIX = ['g', 'u', 's'] as const
const TYPES: readonly NonNullable<PlanWishes['type']>[] = ['hall', 'corridor', 'open', 'shotgun', 'flat']
const TRIES = 160

export interface PlanRoom {
  id: string
  kind: KindName
  /** Storey where `growPlan` puts it ("ground", "upper", "second"). */
  floor: string
  /** Square metres between its walls: usual, least, and largest. */
  usual: number
  least: number
  most: number
  /** Shortest side in metres. */
  wide: number
  /** Day room: may be walked through to another room. */
  day: boolean
  sleeps: boolean
  wet: boolean
  /** Needs a window to the outside. */
  light: boolean
}

export interface PlanSpace {
  /** Stable id across steps, e.g. "g-1", "u-1". */
  id: string
  /** Rectangle [west, south, east, north] in metres (wall centres). */
  rect: Rect
  /** Net area in m² between its walls. */
  area: number
  /** Clear width (west to east) and depth (south to north) in metres between its walls. */
  size: P2
  /** Compass sides with an outer wall wide enough for a window (>= 1.12 m). */
  sides: Side[]
  /** Whether it touches the hall with room for a door (>= 1.06 m). */
  hall: boolean
  /** Ids of other spaces on this storey it shares a wall with wide enough for a door (>= 1.06 m). */
  doors: string[]
}

export interface PlanFloor {
  id: string
  /** Hall or landing rectangles [west, south, east, north] in metres; with stairs, the first is the stairwell. */
  hall: Rect[]
  spaces: PlanSpace[]
}

export interface PlanLayout {
  /** Outer boundary polygon in metres (counter-clockwise, wall centres). */
  outline: P2[]
  /** Bounding size [west to east, south to north] in metres (wall centres). */
  size: P2
  /** Cutout rectangle [west, south, east, north] for an L-wing or courtyard, if any. */
  cut?: Rect
  type: NonNullable<PlanWishes['type']>
  street: Side
  garden: Side
  sun: Side
  /** Midpoint of the front door on the street wall, in metres. */
  entry: P2
  /** Stairwell rectangle [west, south, east, north] in metres, for two or more storeys. */
  stairs?: Rect
  seed: number
  floors: PlanFloor[]
}

/** Which room id goes into each space id, e.g. `{ "g-1": "living", "g-2": "kitchen" }`. */
export type PlanAssignment = Record<string, string>

const spaceId = (level: number, index: number) => `${SPACE_PREFIX[level]}-${index + 1}`
const rectArea = ([x, y, u, v]: Rect) => (u - x) * (v - y)
const sameRect = (a: Rect, b: Rect) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-6)
const isCourtyard = ({ cut, width, depth }: Pick<Shell, 'cut' | 'width' | 'depth'>) =>
  cut !== undefined && cut[0] > 0 && cut[2] < width && cut[1] > 0 && cut[3] < depth

function turnPoint(w: number, d: number, turn: number, [x, y]: P2): P2 {
  switch (turn) {
    case 1:
      return [cm(d - y), cm(x)]
    case 2:
      return [cm(w - x), cm(d - y)]
    case 3:
      return [cm(y), cm(w - x)]
    default:
      return [cm(x), cm(y)]
  }
}

function unturnPoint(w: number, d: number, turn: number, [x, y]: P2): P2 {
  switch (turn) {
    case 1:
      return [cm(y), cm(d - x)]
    case 2:
      return [cm(w - x), cm(d - y)]
    case 3:
      return [cm(w - y), cm(x)]
    default:
      return [cm(x), cm(y)]
  }
}

const cornersOf = ([x, y, u, v]: Rect): P2[] => [
  [x, y],
  [u, y],
  [u, v],
  [x, v],
]

const toWorldRect = (w: number, d: number, turn: number, r: Rect): Rect =>
  bounds(cornersOf(r).map((p) => turnPoint(w, d, turn, p))).map(cm) as Rect

const toInternalRect = (w: number, d: number, turn: number, r: Rect): Rect =>
  bounds(cornersOf(r).map((p) => unturnPoint(w, d, turn, p))).map(cm) as Rect

function outlineOf(w: number, d: number, turn: number, cut?: Rect): P2[] {
  let poly: P2[] = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ]
  if (cut && !isCourtyard({ cut, width: w, depth: d })) {
    const [a, b, c, e] = cut
    if (a === 0 && e === d)
      poly = [
        [0, 0],
        [w, 0],
        [w, d],
        [c, d],
        [c, b],
        [0, b],
      ]
    else if (c === w && e === d)
      poly = [
        [0, 0],
        [w, 0],
        [w, b],
        [a, b],
        [a, d],
        [0, d],
      ]
    else if (a === 0 && b === 0)
      poly = [
        [c, 0],
        [w, 0],
        [w, d],
        [0, d],
        [0, e],
        [c, e],
      ]
    else if (c === w && b === 0)
      poly = [
        [0, 0],
        [a, 0],
        [a, e],
        [w, e],
        [w, d],
        [0, d],
      ]
  }
  return poly.map((p) => turnPoint(w, d, turn, p))
}

function roofsOf(w: number, d: number, cut?: Rect): Rect[] {
  if (!cut) return [[0, 0, w, d]]
  const [a, b, c, e] = cut
  if (a > 0 && c < w && b > 0 && e < d)
    return [
      [0, 0, w, b],
      [0, b, a, e],
      [c, b, w, e],
      [0, e, w, d],
    ]
  if (a === 0 && e === d && c < w && b > 0)
    return [
      [0, 0, w, b],
      [c, b, w, d],
    ]
  if (c === w && e === d && a > 0 && b > 0)
    return [
      [0, 0, w, b],
      [0, b, a, d],
    ]
  if (a === 0 && b === 0 && c < w && e < d)
    return [
      [0, e, w, d],
      [c, 0, w, e],
    ]
  if (c === w && b === 0 && a > 0 && e < d)
    return [
      [0, e, w, d],
      [0, 0, a, e],
    ]
  throw new CannotPlan('cut', 'cut must be an inner courtyard or a corner of the outline')
}

/** The list of rooms the wishes come to, with their usual, least and largest sizes in m². */
export function planRooms(wishes: PlanWishes = {}): PlanRoom[] {
  const brief = briefOf(wishes)
  return brief.levels.flatMap((list, level) =>
    list.map((n): PlanRoom => ({
      id: n.id,
      kind: n.purpose.id as KindName,
      floor: FLOOR_IDS[level]!,
      usual: cm(n.target),
      least: cm(n.low),
      most: cm(n.high),
      wide: cm(n.wide),
      day: n.day,
      sleeps: n.sleeps,
      wet: n.wet,
      light: needsLight(n.id),
    })),
  )
}

/** One empty layout for these wishes and seed: outline, hall, and undivided spaces. No choosing by taste. */
export function planLayout(wishes: PlanWishes = {}): PlanLayout {
  const brief = briefOf(wishes)
  let shell: Shell | undefined
  let divisions: Division[] | undefined
  for (let i = 0; i < TRIES; i++) {
    const candidate = shellOf(brief, i)
    const floors: Division[] = []
    for (const [level, list] of brief.levels.entries()) {
      const divided = divideFloor(candidate, list.length, level, brief.seed, i)
      if (!divided) break
      floors.push(divided)
    }
    if (floors.length === brief.levels.length) {
      shell = candidate
      divisions = floors
      break
    }
  }
  if (!shell || !divisions) {
    const counts = brief.levels.map((l) => l.length).join(' / ')
    throw new CannotPlan(
      wishes.size ? 'size' : 'rooms',
      `could not divide the outline into ${counts} spaces for seed ${brief.seed}. Try more space, fewer rooms or another shape`,
    )
  }
  const { width: w, depth: d, cut, type, entry, stairs } = shell
  const { turn, seed } = brief
  const worldSize: P2 = turn % 2 ? [d, w] : [w, d]
  const compassSide = (s: number) => compass[(s + turn) % 4]!
  const floors: PlanFloor[] = divisions.map((div, level) => {
    const layout = layoutOf(div, stairs !== undefined)
    const spaces: PlanSpace[] = layout.bays.map((bay, i) => ({
      id: spaceId(level, i),
      rect: toWorldRect(w, d, turn, bay.box),
      area: cm(bay.size),
      size: turn % 2 ? [cm(bay.deep), cm(bay.across)] : [cm(bay.across), cm(bay.deep)],
      sides: [...new Set(bay.faces.map(compassSide))],
      hall: bay.hall !== undefined,
      doors: [
        ...new Set(
          layout.links.flatMap((s) =>
            s.before === i && s.after >= 0
              ? [spaceId(level, s.after)]
              : s.after === i && s.before >= 0
                ? [spaceId(level, s.before)]
                : [],
          ),
        ),
      ],
    }))
    return {
      id: FLOOR_IDS[level]!,
      hall: div.hall.map((r) => toWorldRect(w, d, turn, r)),
      spaces,
    }
  })
  return {
    outline: outlineOf(w, d, turn, cut),
    size: worldSize,
    ...(cut && { cut: toWorldRect(w, d, turn, cut) }),
    type,
    street: compass[turn]!,
    garden: compassSide(brief.garden),
    sun: compassSide(brief.sun),
    entry: turnPoint(w, d, turn, [cm(entry + ENTRY / 2), 0]),
    ...(stairs !== undefined && { stairs: toWorldRect(w, d, turn, [stairs, 0, entry, RUN]) }),
    seed,
    floors,
  }
}

function checkRect(value: unknown, field: string, what: string): Rect {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => typeof n === 'number' && Number.isFinite(n)))
    throw new CannotPlan(field, `${what} must be [west, south, east, north] in metres`)
  const [x, y, u, v] = value.map(cm) as Rect
  if (u - x < 0.4 || v - y < 0.4)
    throw new CannotPlan(field, `${what} must be at least 0.4 m wide and deep with west < east and south < north`)
  return [x, y, u, v]
}

function checkPoint(value: unknown, field: string, what: string): P2 {
  if (!Array.isArray(value) || value.length !== 2 || !value.every((n) => typeof n === 'number' && Number.isFinite(n)))
    throw new CannotPlan(field, `${what} must be [x, y] in metres`)
  return [cm(value[0]!), cm(value[1]!)]
}

function checkInside([x, y, u, v]: Rect, [w, d]: P2, field: string, what: string) {
  if (x < -1e-6 || y < -1e-6 || u > w + 1e-6 || v > d + 1e-6)
    throw new CannotPlan(
      field,
      `${what} lies outside the house size [0, 0, ${w}, ${d}]. Update layout.size or keep the rectangle inside it`,
    )
}

function validateHall(borders: Border[], floorId: string) {
  const next = new Map<string, P2>()
  const isHall = (id: number) => id === HALL || id === FLIGHT
  for (const s of borders) {
    if (!isHall(s.before) && !isHall(s.after)) continue
    const a = point(s, s.start),
      b = point(s, s.end)
    const [from, to] = isHall(s.after) === (s.axis === 0) ? [a, b] : [b, a]
    const key = String(from)
    if (next.has(key))
      throw new CannotPlan(
        'floors',
        `floor "${floorId}": hall rectangles meet only at a corner; join them along an edge`,
      )
    next.set(key, to)
  }
  if (!next.size) throw new CannotPlan('floors', `floor "${floorId}": hall has no outline`)
  let p = next.values().next().value!
  let count = 0
  while (next.has(String(p))) {
    const key = String(p)
    p = next.get(key)!
    next.delete(key)
    count++
  }
  if (next.size > 0 || count < 4)
    throw new CannotPlan(
      'floors',
      `floor "${floorId}": hall rectangles must form one connected shape without holes or separate parts`,
    )
}

interface ParsedPlan {
  brief: Brief
  shell: Shell
  floors: { layout: ReturnType<typeof layoutOf>; order: Need[]; doors: Border[]; unreachable: string[] }[]
}

function readPlan(layout: PlanLayout, rooms: PlanAssignment, wishes?: PlanWishes): ParsedPlan {
  if (!isRecord(layout)) throw new CannotPlan('layout', 'give a layout from planLayout(wishes)')
  if (!isRecord(rooms))
    throw new CannotPlan('rooms', 'give an object mapping each space id to a room id, such as { "g-1": "living" }')
  if (wishes !== undefined) checkWishes(wishes)

  if (
    !Array.isArray(layout.size) ||
    layout.size.length !== 2 ||
    !layout.size.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 2.5 && n <= 40)
  )
    throw new CannotPlan('size', 'give [width, depth] in metres, each 2.5 to 40')
  const worldSize: P2 = [cm(layout.size[0]!), cm(layout.size[1]!)]

  for (const key of ['street', 'garden', 'sun'] as const)
    if (!compass.includes(layout[key])) throw new CannotPlan(key, 'choose ' + compass.join(', '))
  if (!TYPES.includes(layout.type)) throw new CannotPlan('type', 'choose ' + TYPES.join(', '))
  const seed = layout.seed ?? 1
  if (!Number.isSafeInteger(seed) || seed < 0) throw new CannotPlan('seed', 'give a whole number from 0')

  if (!Array.isArray(layout.floors) || layout.floors.length < 1 || layout.floors.length > 3)
    throw new CannotPlan('floors', 'give 1 to 3 storeys')
  if ((layout.type === 'flat' || layout.type === 'shotgun') && layout.floors.length > 1)
    throw new CannotPlan('floors', `a ${layout.type} plan has one storey`)

  const turn = compass.indexOf(layout.street)
  const w = turn % 2 ? worldSize[1] : worldSize[0]
  const d = turn % 2 ? worldSize[0] : worldSize[1]

  let cut: Rect | undefined
  if (layout.cut !== undefined) {
    const worldCut = checkRect(layout.cut, 'cut', 'cut')
    checkInside(worldCut, worldSize, 'cut', 'cut')
    cut = toInternalRect(w, d, turn, worldCut)
  }
  const roofs = roofsOf(w, d, cut)

  const worldEntry = checkPoint(layout.entry, 'entry', 'entry')
  const [entryX, entryY] = unturnPoint(w, d, turn, worldEntry)
  if (Math.abs(entryY) > 0.01 || entryX < 0.5 || entryX > w - 0.5)
    throw new CannotPlan(
      'entry',
      `the front door at [${worldEntry.join(', ')}] must lie on the ${layout.street} wall at least 0.5 m from either corner`,
    )
  const entry = cm(entryX - ENTRY / 2)

  let stairs: number | undefined
  let worldStairs: Rect | undefined
  if (layout.floors.length > 1) {
    worldStairs = checkRect(layout.stairs, 'stairs', 'stairs')
    checkInside(worldStairs, worldSize, 'stairs', 'stairs')
    const box = toInternalRect(w, d, turn, worldStairs)
    if (Math.abs(box[1]) > 0.01 || box[2] - box[0] < 1.9 || box[3] - box[1] < 2.2)
      throw new CannotPlan('stairs', `stairs must touch the ${layout.street} wall and be at least 1.9 by 2.2 m`)
    stairs = box[0]
  } else if (layout.stairs !== undefined) {
    throw new CannotPlan('stairs', 'only a house with two or more storeys has stairs')
  }

  const shell: Shell = {
    width: w,
    depth: d,
    type: layout.type,
    roofs,
    ...(cut && { cut }),
    ...(stairs !== undefined && { stairs }),
    entry,
    front: 0,
  }

  const targetArea = w * d - (cut ? rectArea(cut) : 0)
  const seenSpaces = new Set<string>()
  const seenRooms = new Set<string>()
  const seenFloors = new Set<string>()
  const floorData: { layout: ReturnType<typeof layoutOf>; roomIds: string[] }[] = []

  for (const [level, floor] of layout.floors.entries()) {
    if (!isRecord(floor)) throw new CannotPlan('floors', `storey ${level} must be an object with id, hall and spaces`)
    if (typeof floor.id !== 'string' || !floor.id.trim())
      throw new CannotPlan('floors', `storey ${level} needs a non-empty id`)
    if (seenFloors.has(floor.id)) throw new CannotPlan('floors', `duplicate floor id "${floor.id}"`)
    seenFloors.add(floor.id)
    if (!Array.isArray(floor.hall) || !floor.hall.length)
      throw new CannotPlan('floors', `floor "${floor.id}": hall must list at least one rectangle`)
    if (!Array.isArray(floor.spaces) || !floor.spaces.length)
      throw new CannotPlan('floors', `floor "${floor.id}": spaces must list at least one space`)

    const labeled: { label: string; rect: Rect }[] = []
    const hallRects: Rect[] = []
    for (const [k, raw] of floor.hall.entries()) {
      const worldRect = checkRect(raw, 'floors', `floor "${floor.id}" hall[${k}]`)
      checkInside(worldRect, worldSize, 'floors', `floor "${floor.id}" hall[${k}]`)
      if (worldStairs && k === 0 && !sameRect(worldRect, worldStairs))
        throw new CannotPlan('stairs', `floor "${floor.id}": hall[0] must match layout.stairs`)
      const box = toInternalRect(w, d, turn, worldRect)
      if (cut && overlap(box, cut) > 1e-4)
        throw new CannotPlan('floors', `floor "${floor.id}" hall[${k}] reaches into the cutout`)
      hallRects.push(box)
      labeled.push({ label: `hall[${k}]`, rect: box })
    }

    const spaceRects: Rect[] = []
    const roomIds: string[] = []
    for (const [k, sp] of floor.spaces.entries()) {
      if (!isRecord(sp) || typeof sp.id !== 'string' || !sp.id.trim())
        throw new CannotPlan('floors', `floor "${floor.id}" space ${k} needs a non-empty string id`)
      if (seenSpaces.has(sp.id)) throw new CannotPlan('floors', `duplicate space id "${sp.id}"`)
      seenSpaces.add(sp.id)
      const worldRect = checkRect(sp.rect, 'floors', `space "${sp.id}"`)
      checkInside(worldRect, worldSize, 'floors', `space "${sp.id}"`)
      const box = toInternalRect(w, d, turn, worldRect)
      if (cut && overlap(box, cut) > 1e-4) throw new CannotPlan('floors', `space "${sp.id}" reaches into the cutout`)
      spaceRects.push(box)
      labeled.push({ label: `space "${sp.id}"`, rect: box })

      const roomId = rooms[sp.id]
      if (typeof roomId !== 'string' || !roomId.trim())
        throw new CannotPlan('rooms', `space "${sp.id}" has no room id assigned`)
      if (seenRooms.has(roomId)) throw new CannotPlan('rooms', `room "${roomId}" is assigned to more than one space`)
      if (!kindOf(roomId))
        throw new CannotPlan(
          'rooms',
          `unknown room kind "${roomId}" for space "${sp.id}"; use living, kitchen, dining, bedroom, children, guestroom, bath, study, sitting, storeroom, library, workshop, toilet, dressing, pantry or utility (with -2, -3 for repeats)`,
        )
      seenRooms.add(roomId)
      roomIds.push(roomId)
    }

    for (let a = 0; a < labeled.length; a++)
      for (let b = a + 1; b < labeled.length; b++)
        if (overlap(labeled[a]!.rect, labeled[b]!.rect) > 1e-4)
          throw new CannotPlan(
            'floors',
            `floor "${floor.id}": ${labeled[a]!.label} and ${labeled[b]!.label} overlap; move the shared edge on both so they meet`,
          )

    const covered = labeled.reduce((s, item) => s + rectArea(item.rect), 0)
    if (Math.abs(covered - targetArea) > 0.02)
      throw new CannotPlan(
        'floors',
        `floor "${floor.id}": hall and spaces cover ${cm(covered)} m² of ${cm(targetArea)} m² (a gap of ${cm(Math.abs(targetArea - covered))} m²); move the shared edge on both sides when resizing a space`,
      )

    const internalLayout = layoutOf({ hall: hallRects, rooms: spaceRects }, stairs !== undefined)
    validateHall(internalLayout.borders, floor.id)
    if (level === 0) {
      const hasEntry = internalLayout.borders.some(
        (s) =>
          outside(s) &&
          side(s) === 0 &&
          s.line === 0 &&
          which(s) === HALL &&
          s.start <= entryX - 0.5 + 1e-6 &&
          s.end >= entryX + 0.5 - 1e-6,
      )
      if (!hasEntry)
        throw new CannotPlan(
          'entry',
          `the front door at [${worldEntry.join(', ')}] must lie on the ${layout.street} wall of the ground floor hall with room for a 1 m door`,
        )
    }
    floorData.push({ layout: internalLayout, roomIds })
  }

  for (const key of Object.keys(rooms))
    if (!seenSpaces.has(key))
      throw new CannotPlan('rooms', `no space "${key}" in layout; spaces are ${[...seenSpaces].join(', ')}`)

  const allRoomIds = [...seenRooms]
  if (wishes) checkNames(wishes, allRoomIds)

  const levels: Need[][] = floorData.map(({ roomIds }) =>
    roomIds.map((id) => need(purposeFor(kindOf(id)!), id, wishes?.sizes?.[id])),
  )
  const relative = (s: Side) => (compass.indexOf(s) - turn + 4) % 4
  const brief: Brief = {
    wishes: wishes ?? {},
    levels,
    area: wishes?.area ?? cm(targetArea * layout.floors.length * 0.88),
    garden: relative(layout.garden),
    sun: relative(layout.sun),
    ...(wishes?.kitchen && { kitchen: positions.indexOf(wishes.kitchen) }),
    turn,
    seed,
  }
  const floors = floorData.map(({ layout: fl }, level) => {
    const order = levels[level]!
    const { doors, unreachable } = connectAll(fl, order, shell.type === 'open')
    return { layout: fl, order, doors, unreachable }
  })
  return { brief, shell, floors }
}

/** Our own taste on a layout and room assignment, as named numbers rather than one sum. */
export function scorePlan(layout: PlanLayout, rooms: PlanAssignment, wishes?: PlanWishes): PlanScore {
  const { brief, shell, floors } = readPlan(layout, rooms, wishes)
  return scoreChoice(brief, shell, floors)
}

function troubles(house: House, shell: Shell, wishes: PlanWishes): { errors: Problem[]; warnings: Problem[] } {
  const checked = checkHouse(house)
  const errors = checked.filter((p) => p.severity === 'error')
  if (errors.length) return { errors, warnings: [] }
  const warnings = checked.filter((p) => p.severity === 'warning')
  const faults: Fault[] = []
  const note = (key: string, message: string) => faults.push({ item: wishes, key, message, kind: 'plan' })
  if (isCourtyard(shell) && !house.floors[0]!.walls.some((w) => w.openings.some((o) => o.id === 'court-door')))
    note('shape', 'no room for a door from the hall into the court')
  const shut = shutRooms(house, 'front-door')
  const shutIds = new Set(shut.map((r) => r.id))
  for (const room of shut) note('rooms', 'no way into ' + room.id + ' from the front door')
  const top = house.floors.at(-1)!
  const probe =
    top.rooms.slice(1).find((r) => !shutIds.has(r.id)) ?? (shutIds.has(top.rooms[0]!.id) ? undefined : top.rooms[0])
  if (probe) {
    const way = findWay(house, 'front-door', probe.id)
    if ('why' in way) note('rooms', way.why)
  }
  for (const floor of house.floors) {
    const lit = new Set(
      floor.walls.flatMap((wall) =>
        wall.openings.flatMap((o) => (o.type === 'window' ? openingRooms(floor, wall, o) : [])),
      ),
    )
    for (const room of floor.rooms) if (needsLight(room.id) && !lit.has(room)) note('rooms', room.id + ' has no window')
  }
  return { errors: [], warnings: [...warnings, ...problemsIn(wishes, faults, 'warning')] }
}

/** A house from an empty layout and a room assignment. Only what can't be drawn at all is an error; the rest are warnings. */
export function drawPlan(layout: PlanLayout, rooms: PlanAssignment, wishes?: PlanWishes): PlanGrowth {
  try {
    const { brief, shell, floors } = readPlan(layout, rooms, wishes)
    const choice = {
      shell,
      floors: floors.map(({ layout: fl, order, doors }) => ({ layout: fl, order, doors, cost: 0 })),
      cost: 0,
    }
    const house = draw(brief, choice)
    const { errors, warnings } = troubles(house, shell, brief.wishes)
    if (errors.length) return { problems: errors }
    const all = [...warnings, ...remarks(brief, choice, house)]
    const unique = [...new Map(all.map((p) => [p.message, p])).values()]
    return { house, problems: unique }
  } catch (error) {
    if (!(error instanceof CannotPlan)) throw error
    const item = wishes ?? layout ?? {}
    return {
      problems: problemsIn(item, [{ item, key: error.field, message: error.message }], 'error'),
    }
  }
}
