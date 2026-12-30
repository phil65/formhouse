/** Turn a subdivision into ordinary, editable walls and rooms. */
import { Ids } from '../../house/room-ops.js'
import { bounds } from '../../house/plan.js'
import {
  PLINTH,
  SLAB,
  type Floor,
  type House,
  type Opening,
  type P2,
  type Rect,
  type Room,
  type Wall,
} from '../../house/schema.js'
import { cm } from '../dice.js'
import {
  BATH,
  DINING,
  HALL as FOYER,
  KITCHEN,
  LANDING,
  LIVING,
  SITTING,
  STORE,
  type Purpose,
} from '../insides/purpose.js'
import { type Border, FLIGHT, HALL, length, outside, point, side, which } from './borders.js'
import { ENTRY, STAIR, RUN } from './divide.js'
import type { Arrangement, Choice } from './search.js'
import type { Brief } from './wishes.js'

const HEIGHT = 2.6
const EXTERIOR = 0.28
const rectangle = ([x, y, u, v]: Rect): P2[] => [
  [x, y],
  [u, y],
  [u, v],
  [x, v],
]

/** The hall can have arms along the row of rooms at the back. Follow its walls once around. */
function hallOf(borders: Border[]): P2[] {
  const next = new Map<string, P2>()
  for (const s of borders) {
    const hall = (id: number) => id === HALL || id === FLIGHT
    if (!hall(s.before) && !hall(s.after)) continue
    const a = point(s, s.start),
      b = point(s, s.end)
    if (hall(s.after) === (s.axis === 0)) next.set(String(a), b)
    else next.set(String(b), a)
  }
  const points: P2[] = []
  let p = next.values().next().value!
  while (next.has(String(p))) {
    points.push(p)
    const key = String(p)
    p = next.get(key)!
    next.delete(key)
  }
  return points.filter((_, i) => {
    const a = points.at(i - 1)!,
      b = points[(i + 1) % points.length]!
    return a[0] !== b[0] && a[1] !== b[1]
  })
}

function doorway(s: Border, { order }: Arrangement, open: boolean): Opening {
  const a = order[s.before],
    b = order[s.after]
  const passage = (a?.day && b?.day) || (open && (!a || !b) && (a ?? b)?.day)
  const span = length(s)
  const kitchen = a?.purpose === KITCHEN || b?.purpose === KITCHEN
  const wide = open && !kitchen ? 3.5 : 1.75
  const width = cm(Math.min(span - (span >= 1.2 ? 0.38 : 0.28), passage ? wide : 0.9))
  const id = (b ?? a)!.id
  // Leave the long stretch of wall free for furniture.
  const reverse = s.axis === 1 && s.start === 0 && Math.min(s.before, s.after) === HALL
  const offset = passage && !kitchen ? span / 2 : Math.min(span / 2, width / 2 + 0.24)
  const at = reverse ? span - offset : offset
  return {
    id: id + '-door',
    type: passage ? 'passage' : 'door',
    at: cm(at),
    width,
    height: passage ? 2.35 : 2.1,
    sill: 0,
    ...(!passage && { hinge: reverse ? 'left' : 'right' }),
  }
}

function windowIn(s: Border, plan: Arrangement, level: number, garden: number): Opening | undefined {
  const i = which(s),
    bay = plan.layout.bays[i]
  const room = plan.order[i]
  const span = length(s)
  if (span < 1.12) return
  if (!bay) {
    if (i === FLIGHT || span < 1.8) return
    return { id: 'hall-window', type: 'window', width: 0.85, height: 1.15, sill: 1.05, at: cm(span / 2) }
  }
  const bath = room!.purpose === BATH
  const large = room!.day && side(s) === garden
  const width = cm(Math.min(span - 0.6, bath ? 0.9 : large ? 2.5 : bay.size > 15 ? 1.8 : 1.4))
  const low = large && !level && room!.purpose !== KITCHEN
  const sill = bath ? 1.42 : low ? 0.34 : room!.purpose === KITCHEN ? 1.05 : 0.86
  return {
    id: room!.id + '-window',
    type: 'window',
    width,
    at: cm(span / 2),
    sill,
    height: cm(2.2 - sill),
    panes: width < 1 ? 1 : width < 2 ? 2 : 3,
  }
}

/** Exterior stairwell rectangle for a flat, centred on its front door along the street wall. */
export const flatStairwell = (entry: number, width: number): Rect => [
  cm(Math.max(0, entry - 0.6)),
  -3,
  cm(Math.min(width, entry + ENTRY + 0.6)),
  0,
]

/** Clips a street-side border of a flat against its exterior stairwell so window checks match what is drawn. */
export function flatWindowSpan(s: Border, entry: number, width: number): Border {
  if (!(outside(s) && side(s) === 0 && s.line === 0)) return s
  const [left, , right] = flatStairwell(entry, width)
  return s.start >= entry ? { ...s, start: Math.max(s.start, right) } : { ...s, end: Math.min(s.end, left) }
}

export function draw(brief: Brief, { shell, floors }: Choice): House {
  const { width: w, depth: d, stairs, type, entry } = shell
  const flat = type === 'flat'
  const turn = ([x, y]: P2): P2 => {
    switch (brief.turn) {
      case 1:
        return [cm(d - y), x]
      case 2:
        return [cm(w - x), cm(d - y)]
      case 3:
        return [y, cm(w - x)]
      default:
        return [x, y]
    }
  }
  const box = (r: Rect, by = 0): Rect => {
    const [x, y, u, v] = bounds(rectangle(r).map(turn))
    return [cm(x - by), cm(y - by), cm(u + by), cm(v + by)]
  }
  const house: House = {
    version: 1,
    name: flat ? 'Flat' : 'House',
    materials: {},
    objects: [],
    floors: [],
    roofs: [],
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: box([0, flat ? -3 : 0, w, d], 5),
      zones: [],
    },
  }
  const ids = new Ids(house)
  const name = (base: string) => ids.take(base)
  const stairwell = flatStairwell(entry, w)
  if (flat) house.building = { storey: 1, storeys: 3, rect: box([0, -3, w, d], EXTERIOR / 2) }
  else
    for (const roof of shell.roofs) {
      const hip = shell.roofs.length === 1
      house.roofs.push({
        id: name('roof'),
        type: hip ? 'hip' : 'flat',
        rect: box(roof, EXTERIOR / 2),
        eaves: cm(PLINTH + (HEIGHT + SLAB) * floors.length - 0.12),
        pitch: hip ? 25 : 0,
        overhang: hip ? 0.38 : 0.1,
        surface: hip ? 'rooftiles:#73534b' : '#67635f',
        items: [],
      })
    }
  const drawing = { brief, shell, floors, turn, name, stairwell }
  for (const [level, plan] of floors.entries()) {
    const floor = roomsOf(drawing, plan, level)
    house.floors.push(floor)
    if (stairs !== undefined && level < floors.length - 1)
      house.objects.push({
        id: name('stairs'),
        type: 'windingstairs',
        floor: floor.id,
        position: turn([cm(stairs + STAIR / 2), cm(RUN / 2 + 0.04)]),
        rotation: (180 + 90 * brief.turn) % 360,
        size: [1.84, 2.16, HEIGHT + SLAB],
      })
    drawWalls(drawing, plan, level, floor)
  }
  return house
}

interface Drawing extends Pick<Choice, 'shell' | 'floors'> {
  brief: Brief
  turn: (point: P2) => P2
  name: (base: string) => string
  stairwell: Rect
}

function roomsOf({ brief, shell, turn, name, stairwell }: Drawing, { layout, order }: Arrangement, level: number) {
  const floor: Floor = {
    id: ['ground', 'upper', 'second'][level]!,
    name: ['Ground floor', 'First floor', 'Second floor'][level]!,
    height: HEIGHT,
    rooms: [],
    walls: [],
  }
  const dining = order.some((n) => n.purpose === DINING)
  function add(id: string, p: Purpose, points: P2[]) {
    const tile = p === FOYER || p === BATH || p === KITCHEN || p === STORE || !p.from
    const room: Room = {
      id,
      name: p.name,
      outline: points.map(turn),
      walls: '#f5efe4',
      floor: tile ? 'tiles:#d6cdbf' : 'parquet:#c79b70',
    }
    if (p.from) {
      room.from = p.from
      room.seed = brief.seed + '/' + id
      if (p.options) room.options = { ...p.options }
    }
    if (dining && p === KITCHEN) room.options = { seats: 0 }
    if (dining && p === LIVING) room.options = { corner: 'reading' }
    if (p === SITTING) room.options = { seats: 2, corner: 'none' }
    floor.rooms.push(room)
  }
  const hall = level ? LANDING : FOYER
  add(name(hall.id), hall, hallOf(layout.borders))
  for (const [i, n] of order.entries()) add(n.id, n.purpose, rectangle(layout.rooms[i]!))
  if (shell.type === 'flat') add('stairwell', { name: 'Stairwell', id: 'stairwell' }, rectangle(stairwell))
  return floor
}

function drawWalls(
  { brief, shell, floors, turn, name, stairwell }: Drawing,
  plan: Arrangement,
  level: number,
  floor: Floor,
) {
  const { layout, doors } = plan
  const { width: w, entry, type } = shell
  const flat = type === 'flat'
  function wall(from: P2, to: P2, exterior: boolean): Wall {
    const one: Wall = {
      id: name(floor.id + '-wall'),
      from: turn(from),
      to: turn(to),
      thickness: exterior ? EXTERIOR : 0.12,
      exterior,
      openings: [],
      ...(exterior && { surface: 'plaster:#eee3cf' }),
    }
    floor.walls.push(one)
    return one
  }
  if (flat) {
    const [a, b, c, e] = rectangle(stairwell)
    wall(e!, a!, false)
    wall(a!, b!, false)
    wall(b!, c!, false)
  }
  const cut = shell.cut
  const toCourt =
    cut &&
    cut[0] > 0 &&
    cut[2] < w &&
    layout.borders.find(
      (s) => outside(s) && s.axis === 0 && s.line === cut[1] && which(s) === HALL && length(s) >= 1.25,
    )
  // Split a flat's street-side hall border at the exterior stairwell edges so any overhang stays an exterior wall.
  const borders = flat
    ? layout.borders.flatMap((s) => {
        const front = outside(s) && side(s) === 0 && s.line === 0
        if (!front || which(s) !== HALL || s.end <= stairwell[0] || s.start >= stairwell[2]) return [s]
        const pieces: Border[] = []
        if (s.start < stairwell[0]) pieces.push({ ...s, end: stairwell[0] })
        pieces.push({ ...s, start: Math.max(s.start, stairwell[0]), end: Math.min(s.end, stairwell[2]) })
        if (s.end > stairwell[2]) pieces.push({ ...s, start: stairwell[2] })
        return pieces
      })
    : layout.borders
  // A wall that runs through several rooms is still one wall.
  let last: Border | undefined
  let current: Wall | undefined
  for (const s of borders) {
    const front = outside(s) && side(s) === 0 && s.line === 0
    const entryWall = !level && front && which(s) === HALL && s.start <= entry + ENTRY / 2 && s.end >= entry + ENTRY / 2
    const exterior = outside(s) && !(flat && entryWall)
    if (
      !last ||
      !current ||
      last.axis !== s.axis ||
      last.line !== s.line ||
      last.end !== s.start ||
      current.exterior !== exterior
    )
      current = wall(point(s, s.start), point(s, s.end), exterior)
    else current.to = turn(point(s, s.end))
    last = s
    let opening: Opening | undefined
    let start = s.start
    if (level === floors.length - 1 && level && front && which(s) === FLIGHT)
      opening = {
        id: 'stairs-window',
        type: 'window',
        at: cm(length(s) / 2),
        width: 1,
        height: 1.25,
        sill: 0.95,
        panes: 2,
      }
    else if (entryWall)
      opening = {
        id: 'front-door',
        type: 'door',
        at: cm(entry + ENTRY / 2 - start),
        width: 1,
        height: 2.1,
        sill: 0,
        surface: 'wood:#85543a',
      }
    else if (s === toCourt && !level)
      opening = {
        id: 'court-door',
        type: 'glassdoor',
        at: cm(length(s) / 2),
        width: cm(Math.min(1.9, length(s) - 0.4)),
        height: 2.2,
        sill: 0,
        panes: 2,
      }
    else if (exterior) {
      const span = flat ? flatWindowSpan(s, entry, w) : s
      start = span.start
      opening = windowIn(span, plan, level, brief.garden)
    } else if (doors.includes(s)) opening = doorway(s, plan, type === 'open')
    if (opening) {
      const [x, y] = turn(point(s, start))
      opening.at = cm(opening.at + Math.abs(x - current.from[0]) + Math.abs(y - current.from[1]))
      opening.id = name(opening.id)
      current.openings.push(opening)
    }
  }
}
