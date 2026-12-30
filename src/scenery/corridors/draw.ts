/** Corridors and rooms as ordinary walls, doors and windows with ids: all of it can be changed one by one afterwards. */
import { bounds } from '../../house/plan.js'
import { Ids } from '../../house/room-ops.js'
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
import { type Border, bordersOf, length, outside, point, which } from '../plans/borders.js'
import type { Plan } from './offers.js'
import type { Brief } from './wishes.js'

const EXTERIOR = 0.36
const THIN = 0.2
/** Around the building, to the edge of its plot. */
const AROUND = 8
/** So far the roof of a wing lies over the roof of the bar: far enough to end at its edge, overhang and all. */
const LAP = 1
const DOOR = { type: 'door', height: 2.1, sill: 0 } as const
const rectangle = ([x, y, u, v]: Rect): P2[] => [
  [x, y],
  [u, y],
  [u, v],
  [x, v],
]

/** Windows in a row along an outer wall, one every two and a half metres. */
function band(id: string, span: number): Opening[] {
  if (span < 1.3) return []
  const count = Math.max(1, Math.round((span - 0.8) / 2.5))
  const width = cm(Math.min(1.8, span - 0.7))
  const window = { id, type: 'window', width, height: 1.6, sill: 0.9, panes: 2 } as const
  return Array.from({ length: count }, (_, i) => ({ ...window, at: cm(((i + 0.5) * span) / count) }))
}

/** What a stretch of wall has in it, counted from its beginning. */
function openingsIn(s: Border, { building }: Brief, { lanes, rooms }: Plan, ids: string[]): Opening[] {
  const span = length(s)
  const middle = cm(span / 2)
  const isLane = (i: number) => i >= 0 && i < lanes.length
  const kindOf = (i: number) => rooms[i - lanes.length]!.kind
  if (outside(s)) {
    const i = which(s)
    if (isLane(i)) return span < 1.6 ? [] : [{ ...DOOR, id: 'exit', at: middle, width: 1.2 }]
    if (kindOf(i) === building.entrance)
      return s.axis || s.after !== i ? [] : [{ ...DOOR, id: 'front-door', at: middle, width: 1.8 }]
    if (building.rooms[kindOf(i)]!.light) return band(ids[i] + '-window', span)
    if (span < 1.5) return []
    return [{ id: ids[i] + '-window', type: 'window', at: middle, width: 0.9, height: 0.6, sill: 1.7 }]
  }
  const [lane, other] = isLane(s.before) ? [s.before, s.after] : [s.after, s.before]
  if (!isLane(lane) || span < 1.2) return []
  const wide = { id: ids[other] + '-door', type: 'passage', at: middle, height: 2.4, sill: 0 } as const
  if (isLane(other)) return [{ ...wide, width: cm(span - 0.6) }]
  if (rooms[other - lanes.length]!.lane !== lane) return []
  if (kindOf(other) === building.entrance) return [{ ...wide, width: cm(Math.min(4, span - 0.8)) }]
  if (building.rooms[kindOf(other)]!.at === 'end')
    return [{ ...DOOR, id: ids[other] + '-door', at: middle, width: cm(Math.min(1.8, span - 0.6)) }]
  // At the corner of the room: the long stretch of wall stays free for a board.
  return [{ ...DOOR, id: ids[other] + '-door', at: Math.min(middle, 0.85), width: 1, hinge: 'right' }]
}

export function draw(brief: Brief, plan: Plan): House {
  const { building, seed } = brief
  const { lanes, rooms, parts } = plan
  const [west, south, east, north] = bounds(parts.flatMap(rectangle))
  const [wide, deep] = [east - west, north - south]
  const turn = ([a, b]: P2): P2 => {
    const [x, y] = [cm(a - west), cm(b - south)]
    switch (brief.turn) {
      case 1:
        return [cm(deep - y), x]
      case 2:
        return [cm(wide - x), cm(deep - y)]
      case 3:
        return [y, cm(wide - x)]
      default:
        return [x, y]
    }
  }
  const box = (r: Rect, by: number): Rect => {
    const [x, y, u, v] = bounds(rectangle(r).map(turn))
    return [cm(x - by), cm(y - by), cm(u + by), cm(v + by)]
  }
  const house: House = {
    version: 1,
    name: building.name,
    materials: {},
    objects: [],
    floors: [],
    roofs: [],
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: box([west, south, east, north], AROUND),
      zones: [],
    },
  }
  const taken = new Ids(house)
  const name = (base: string) => taken.take(base)
  for (const [i, [w, s, e, n]] of parts.entries())
    house.roofs.push({
      id: name('roof'),
      type: 'flat',
      rect: box([w, i ? cm(s - LAP) : s, e, n], EXTERIOR / 2),
      eaves: cm(PLINTH + building.height + SLAB - 0.12),
      pitch: 0,
      overhang: 0.1,
      surface: '#67635f',
      items: [],
    })
  const floor: Floor = { id: 'ground', name: 'Ground floor', height: building.height, rooms: [], walls: [] }
  house.floors.push(floor)
  const room = (id: string, title: string, rect: Rect, soft: boolean): Room => {
    const one: Room = {
      id: name(id),
      name: title,
      outline: rectangle(rect).map(turn),
      walls: '#f5efe4',
      floor: soft ? 'parquet:#c79b70' : 'tiles:#d6cdbf',
    }
    floor.rooms.push(one)
    return one
  }
  for (const lane of lanes) room('corridor', 'Corridor', lane, false)
  for (const { id, kind, rect } of rooms) {
    const { name: title, from, options, light } = building.rooms[kind]!
    const one = room(id, title, rect, light === true)
    if (from === undefined) continue
    one.from = from
    one.seed = seed + '/' + one.id
    if (options) one.options = { ...options }
  }
  const ids = floor.rooms.map(({ id }) => id)

  // A wall that runs past several rooms is still one wall.
  let last: Border | undefined
  let current: Wall | undefined
  let begin = 0
  for (const s of bordersOf({ hall: [], rooms: [...lanes, ...rooms.map(({ rect }) => rect)] }, false)) {
    const exterior = outside(s)
    if (
      !last ||
      !current ||
      last.axis !== s.axis ||
      last.line !== s.line ||
      last.end !== s.start ||
      current.exterior !== exterior
    ) {
      begin = s.start
      current = {
        id: name('ground-wall'),
        from: turn(point(s, s.start)),
        to: turn(point(s, s.end)),
        thickness: exterior ? EXTERIOR : THIN,
        exterior,
        openings: [],
        ...(exterior && { surface: 'brick:#b5654a' }),
      }
      floor.walls.push(current)
    } else current.to = turn(point(s, s.end))
    last = s
    for (const opening of openingsIn(s, brief, plan, ids))
      current.openings.push({ ...opening, id: name(opening.id), at: cm(opening.at + s.start - begin) })
  }
  return house
}
