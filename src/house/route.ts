/**
 * The way from one place in a house to another, for whoever walks there: a figure on a stage, an animal, a camera. It
 * comes out as plain data and without any time: how fast somebody goes is not the house's matter.
 */
import { label } from './building-check.js'
import { find } from './find.js'
import { isNearer, REACH, STEP } from './grid.js'
import { isFlight } from './meant.js'
import { footprint, roomFaces } from './place.js'
import { bounds, floorElevation, middleIn, pointInPolygon, roomAt, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, P2, Room } from './schema.js'
import { upStairs, wayUp } from './stairs.js'
import { type Climb, crossings, isWalkedThrough, isWalledOff, type Layer, type Terrain, terrainOf } from './terrain.js'
import { spotOn, type Walker } from './walk.js'
import { AT_DOOR, AT_THING, isBeside, isGoal, isLow, isSeat, sidesOf } from './ways.js'

/** A point of the plan on a storey, or outside; or the id of a room, a zone, a door or a thing. */
export type WayEnd = string | Pick<Walker, 'position' | 'floor'>

export interface Way {
  /** Straight from each to the next, with the storey and the height of the feet there. */
  points: Walker[]
  /** The doors on the way, in their order; `at`: metres from the beginning to the doorway. Passages don't open, so they are not told. */
  doors: { id: string; at: number }[]
  /** In metres. */
  length: number
  /** Where to look in the end: to the thing. */
  facing?: P2
}
export interface NoWay {
  /** Why there is none, in a sentence: what stands in it, or that no door leads there. */
  why: string
}

/** Close to walls and things one goes only where there is no room beside: that costs so much more, by squares away from them. */
const CLOSE = [1, 1.6, 1.3, 1.1]
const DIAGONAL = Math.SQRT2
/** Through a thing, to find out which one is in the way: rather once around the house. */
const THROUGH = 100
/** Stairs are longer than they look on the plan. */
const CLIMB = 1.5
/** From where somebody sits or lies the first step may be so long. */
const FIRST = 1
/** Beside a small thing, or one that hangs or stands on another, so near is near enough. */
const BESIDE = 1.2
/** One is out of the house so far behind its door. */
const OUT = 0.6

/** Squares to begin or end at: near these points, the earlier lists first. */
interface Place {
  groups: { point: P2; most: number }[][]
  floor: string | undefined
  /** Only in here. */
  within?: P2[]
  /** The very point, when it was one. */
  exact?: P2
  facing?: P2
  /** In a sentence. */
  name: string
  item?: HouseObject
}

/**
 * The way from one spot to another, around what stands there, through doors and over stairs. To a thing it ends before it,
 * or at another side of it, to a room or a zone in its middle, to a door on this side of it. Shut doors are no hindrance,
 * chairs are put aside, and so on: it goes by the same rules as the warnings about ways that are blocked. Stairs that are
 * no `stairs` of the catalog (a ladder made of parts) nobody climbs.
 */
export function findWay(house: House, from: WayEnd, to: WayEnd): Way | NoWay {
  const [start, end] = [placeOf(house, from), placeOf(house, to)]
  if ('why' in start) return start
  if ('why' in end) return end
  const spots = [start, end].flatMap(({ groups, floor }) => (floor === undefined ? groups.flat() : []))
  const look = { spots: spots.map(({ point }) => point) }
  // Around the house first: the whole plot takes longer.
  for (const wide of [false, true]) {
    const terrain = terrainOf(house, { ...look, wide })
    if (!layerIn(terrain, start.floor) || !layerIn(terrain, end.floor))
      return { why: reason(house, terrain, terrain, start, end) }
    const found = search(terrain, start, end)
    if (found) return wayAlong(house, terrain, found.squares, found.near, start, end)
    if (wide) return { why: reason(house, terrain, terrainOf(house, { ...look, wide, empty: true }), start, end) }
  }
  throw new Error('unreachable')
}

/**
 * The rooms nobody gets into who comes from here, on storeys to which stairs lead: one search for all of them. None when one
 * can't stand at the start.
 */
export function shutRooms(house: House, from: WayEnd): Room[] {
  const start = placeOf(house, from)
  if ('why' in start) return []
  const terrain = terrainOf(house, { spots: start.groups.flat().map(({ point }) => point) })
  const seen = reachable(terrain, start)
  if (!seen) return []
  return terrain.layers.flatMap(({ floor, isStreet, grid, first }) => {
    const isLed = (square: number) => square >= first && square < first + grid.count
    if (!floor || !(isStreet || terrain.climbs.some(({ low, high }) => isLed(low) || isLed(high)))) return []
    return floor.rooms.filter(({ outline, open }) => {
      if (open) return false
      for (const i of grid.within(bounds(outline)))
        if (seen[first + i] && pointInPolygon(grid.at(i), outline)) return false
      return true
    })
  })
}

// ---------------------------------------------------------------- from where, to where

function placeOf(house: House, spot: WayEnd): Place | NoWay {
  if (typeof spot !== 'string') {
    const { position, floor } = spot
    if (!position.every(Number.isFinite)) return { why: `${position.join(', ')} is no point of the plan` }
    if (floor !== undefined && !house.floors.some(({ id }) => id === floor))
      return { why: `there is no storey "${floor}"` }
    const below = house.floors[house.floors.findIndex(({ id }) => id === floor) - 1]?.id
    const stairs = house.objects.find(
      (one) =>
        isFlight(one) &&
        (one.floor === floor || (one.floor && one.floor === below)) &&
        upStairs(one, position) !== undefined,
    )
    if (stairs)
      return { why: `${position.map(cm).join(', ')} is on ${label(stairs)}: take a point before or behind them` }
    const room = roomAt(
      house.floors.find(({ id }) => id === floor) ?? ({ rooms: [] as Floor['rooms'] } as Floor),
      position,
    )
    return {
      groups: [[{ point: position, most: FIRST }]],
      floor,
      exact: position,
      name: room ? label(room) : position.map(cm).join(', '),
    }
  }
  const found = find(house, spot, 'object', 'opening', 'room', 'zone')
  if (!found) return { why: `there is no thing, door, room or zone "${spot}"` }
  if (found.kind === 'room' || found.kind === 'zone') {
    const { outline } = found.item
    const [w, s, e, n] = bounds(outline)
    const middle = { point: middleIn(outline), most: Math.hypot(e - w, n - s) }
    const floor = found.kind === 'room' ? found.floor.id : undefined
    return { groups: [[middle]], within: outline, floor, name: label(found.item) }
  }
  if (found.kind === 'opening') {
    const { wall, item, floor } = found
    if (!isWalkedThrough(item)) return { why: `nobody walks through ${spot}` }
    const off = wall.thickness / 2 + 0.4
    const sides = [off, -off].map((by) => ({ point: wallPoint(wall, item.at, by), most: AT_DOOR }))
    return { groups: [sides], floor: floor.id, name: label(item) }
  }
  return thingPlace(house, found.item)
}

function thingPlace(house: House, thing: HouseObject): Place {
  const floor = house.floors.find(({ id }) => id === thing.floor)
  const room = floor && roomAt(floor, thing.position)
  const faces = room ? roomFaces(floor, room) : []
  const near = (points: P2[]) => points.map((point) => ({ point, most: AT_THING }))
  const [before, others] = sidesOf(thing, faces)
  const groups = [near(before.slice(0, 1)), near(before.slice(1)), near(others)]
  // One gets to a table by the chairs around it.
  if (isLow(thing))
    for (const one of house.objects)
      if (one.floor === thing.floor && one !== thing && isSeat(house, one) && isBeside(thing, one))
        groups.push(near(sidesOf(one, faces).flat()))
  if (!isGoal(house, thing))
    groups.push([{ point: thing.position, most: BESIDE + Math.hypot(...footprintSize(thing)) / 2 }])
  return {
    groups,
    floor: thing.floor,
    ...(room && { within: room.outline }),
    facing: thing.position,
    name: label(thing),
    item: thing,
  }
}

function footprintSize(thing: HouseObject): P2 {
  const [w, s, e, n] = bounds(footprint(thing))
  return [e - w, n - s]
}

/** The storey a place is on: what is outside is on that at the street. */
const layerIn = ({ layers }: Terrain, floor: string | undefined): Layer | undefined =>
  layers.find((layer) => (floor === undefined ? layer.isStreet : layer.floor?.id === floor))

/** Whether a straight line goes over an edge of an outline. */
function goesThrough(a: P2, b: P2, outline: P2[]): boolean {
  const side = ([ax, ay]: P2, [bx, by]: P2, [x, y]: P2) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
  return outline.some((c, i) => {
    const d = outline[(i + 1) % outline.length]!
    return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
  })
}

/** Of the squares that may be, those nearest to the points of the first list that has any. */
function squaresAt(terrain: Terrain, place: Place, may: (square: number) => boolean): number[] {
  const layer = layerIn(terrain, place.floor)
  if (!layer) return []
  const { floor, grid, first, free, things } = layer
  const { exact } = place
  // Out of a seat or a bed one gets, but not through what stands next to it.
  const beside = exact && things.filter(({ column }) => isNearer(exact, column.outline, FIRST) && !pointInPolygon(exact, column.outline)) // prettier-ignore
  for (const group of place.groups) {
    const found = group
      .map(({ point, most }) =>
        // In the same room, or at least with no wall between.
        grid.near(
          free,
          point,
          most,
          (i) =>
            may(first + i) &&
            !beside?.some(({ column }) => goesThrough(point, grid.at(i), column.outline)) &&
            (place.within ? pointInPolygon(grid.at(i), place.within) : !isWalledOff(floor, point, grid.at(i))),
        ),
      )
      .filter((i) => i >= 0)
    if (found.length) return found.map((i) => first + i)
  }
  return []
}

// ---------------------------------------------------------------- the search

function layerIndex(layers: readonly Layer[], square: number): number {
  let k = layers.length - 1
  while (k > 0 && layers[k]!.first > square) k--
  return k
}

function stairsOf(climbs: readonly Climb[]): Map<number, { to: number; cost: number }[]> {
  const stairs = new Map<number, { to: number; cost: number }[]>()
  for (const { stairs: one, low, high } of climbs) {
    const line = wayUp(one)
    const cost = CLIMB * line.slice(1).reduce((sum, p, i) => sum + distance(line[i]!, p), 0)
    for (const [a, b] of [
      [low, high],
      [high, low],
    ] as const)
      // prettier-ignore
      stairs.set(a, [...(stairs.get(a) ?? []), { to: b, cost }])
  }
  return stairs
}

/** Squares reachable from `start` without costs, for `shutRooms`. Diagonal moves never cut corners, so 4-neighbour BFS reaches the same set. */
function reachable(terrain: Terrain, start: Place): Uint8Array | undefined {
  const starts = squaresAt(terrain, start, () => true)
  if (!starts.length) return undefined
  const { layers, climbs } = terrain
  const last = layers.at(-1)!
  const count = last.first + last.grid.count
  const seen = new Uint8Array(count)
  const queue = new Uint32Array(count)
  let end = 0
  const add = (square: number) => {
    if (seen[square]) return
    seen[square] = 1
    queue[end++] = square
  }
  for (const square of starts) add(square)
  const stairs = stairsOf(climbs)
  for (let head = 0; head < end; head++) {
    const square = queue[head]!
    const { first, free, grid } = layers[layerIndex(layers, square)]!
    const { across, up } = grid
    const i = square - first
    const x = i % across
    const y = (i - x) / across
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = AROUND[d]!
      const nx = x + dx
      const ny = y + dy
      if (nx >= 0 && nx < across && ny >= 0 && ny < up && free[i + dx + dy * across]) add(square + dx + dy * across)
    }
    const hops = stairs.size ? stairs.get(square) : undefined
    if (hops) for (const { to } of hops) add(to)
  }
  return seen
}

/** What it costs to get to each square, and from which one. Where `filled` has a thing one goes only if one must. */
function spread(
  terrain: Terrain,
  start: Place,
  filled?: Terrain,
  stop?: Set<number>,
): { cost: Float64Array; before: Int32Array; near: (Uint8Array | undefined)[] } {
  const { layers, climbs } = terrain
  const last = layers.at(-1)!
  const count = last.first + last.grid.count
  const cost = new Float64Array(count).fill(Infinity)
  const before = new Int32Array(count).fill(-1)
  const near: (Uint8Array | undefined)[] = Array.from({ length: layers.length })
  const starts = squaresAt(terrain, start, () => true)
  if (!starts.length) return { cost, before, near }
  const next = new Heap()
  // One found twice goes in twice: which of several equally long ways is taken depends on it.
  for (const square of starts) {
    cost[square] = 0
    next.push(square, 0)
  }
  const stairs = stairsOf(climbs)
  const reach = (from: number, to: number, by: number) => {
    const all = cost[from]! + by
    if (all >= cost[to]! - 1e-9) return
    cost[to] = all
    before[to] = from
    next.push(to, all)
  }
  for (let square = next.pop(); square !== undefined; square = next.pop()) {
    if (next.cost > cost[square]!) continue
    if (stop && stop.delete(square) && !stop.size) break
    const k = layerIndex(layers, square)
    const layer = layers[k]!
    const { first, free, grid } = layer
    const { across, up } = grid
    const close = (near[k] ??= closeness(layer))
    const filledFree = filled?.layers[k]!.free
    const i = square - first
    const x = i % across
    const y = (i - x) / across
    const east = x + 1 < across && free[i + 1] === 1
    const west = x > 0 && free[i - 1] === 1
    const north = y + 1 < up && free[i + across] === 1
    const south = y > 0 && free[i - across] === 1
    const step = (to: number, factor: number) =>
      reach(square, first + to, STEP * factor * CLOSE[close[to]!]! * (filledFree && !filledFree[to] ? THROUGH : 1))
    if (east) step(i + 1, 1)
    if (west) step(i - 1, 1)
    if (north) step(i + across, 1)
    if (south) step(i - across, 1)
    // Not past a corner.
    if (east && north && free[i + 1 + across] === 1) step(i + 1 + across, DIAGONAL)
    if (east && south && free[i + 1 - across] === 1) step(i + 1 - across, DIAGONAL)
    if (west && north && free[i - 1 + across] === 1) step(i - 1 + across, DIAGONAL)
    if (west && south && free[i - 1 - across] === 1) step(i - 1 - across, DIAGONAL)
    const hops = stairs.size ? stairs.get(square) : undefined
    if (hops) for (const { to, cost: by } of hops) reach(square, to, by)
  }
  return { cost, before, near }
}

/** The squares from one to the other; nothing if there is no way. */
function search(
  terrain: Terrain,
  start: Place,
  end: Place,
  filled?: Terrain,
): { squares: number[]; near: (Uint8Array | undefined)[] } | undefined {
  const goal = squaresAt(terrain, end, () => true)
  if (!goal.length) return undefined
  // Stop once every candidate of the best goal group is settled; if any is unreachable, fall back to all costs.
  const stop = new Set(goal)
  const { cost, before, near } = spread(terrain, start, filled, stop)
  const ends = stop.size ? squaresAt(terrain, end, (square) => cost[square]! < Infinity) : goal
  if (!ends.length) return undefined
  const squares = [ends.reduce((a, b) => (cost[b]! < cost[a]! ? b : a))]
  while (before[squares.at(-1)!]! >= 0) squares.push(before[squares.at(-1)!]!)
  return { squares: squares.toReversed(), near }
}
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const // prettier-ignore
const distance = ([ax, ay]: P2, [bx, by]: P2) => Math.hypot(bx - ax, by - ay)

/** 1 to 3: so many squares from where one can't stand; 0: further off. */
function closeness({ free, grid: { across, up } }: Layer): Uint8Array {
  const near = new Uint8Array(free.length)
  const isShut = (x: number, y: number) => x < 0 || y < 0 || x >= across || y >= up || !free[y * across + x]
  let edge: number[] = []
  for (let i = 0; i < free.length; i++) {
    const [x, y] = [i % across, Math.floor(i / across)]
    if (free[i] && AROUND.some(([dx, dy]) => isShut(x + dx, y + dy))) {
      near[i] = 1
      edge.push(i)
    }
  }
  for (let far = 2; far <= 3; far++) {
    const next: number[] = []
    for (const i of edge) {
      const [x, y] = [i % across, Math.floor(i / across)]
      for (const [dx, dy] of AROUND) {
        const to = i + dx + dy * across
        if (isShut(x + dx, y + dy) || near[to]) continue
        near[to] = far
        if (far < 3) next.push(to)
      }
    }
    edge = next
  }
  return near
}

/** Squares by what it costs to get there, the cheapest first. */
class Heap {
  readonly #squares: number[] = []
  readonly #costs: number[] = []
  /** The cost of the square returned by the last `pop()`. */
  cost = 0

  push(square: number, cost: number): void {
    let i = this.#squares.length
    while (i > 0) {
      const up = (i - 1) >> 1
      if (this.#costs[up]! <= cost) break
      this.#set(i, this.#squares[up]!, this.#costs[up]!)
      i = up
    }
    this.#set(i, square, cost)
  }

  pop(): number | undefined {
    const top = this.#squares[0]
    if (top === undefined) return undefined
    this.cost = this.#costs[0]!
    const square = this.#squares.pop()!
    const cost = this.#costs.pop()!
    const count = this.#squares.length
    if (!count) return top
    let i = 0
    for (;;) {
      let down = 2 * i + 1
      if (down + 1 < count && this.#costs[down + 1]! < this.#costs[down]!) down++
      if (down >= count || this.#costs[down]! >= cost) break
      this.#set(i, this.#squares[down]!, this.#costs[down]!)
      i = down
    }
    this.#set(i, square, cost)
    return top
  }

  #set(i: number, square: number, cost: number): void {
    this.#squares[i] = square
    this.#costs[i] = cost
  }
}

// ---------------------------------------------------------------- the way as points

function wayAlong(
  house: House,
  { layers, climbs }: Terrain,
  squares: number[],
  near: (Uint8Array | undefined)[],
  start: Place,
  end: Place,
): Way {
  const layerOf = (square: number) => layers.findLast(({ first }) => first <= square)!
  const points: Walker[] = []
  const opened: { id: string; point: Walker }[] = []
  let leg: number[] = []
  if (start.exact && end.exact && start.floor === end.floor && distance(start.exact, end.exact) < STEP) {
    const [from, to] = [start.exact, end.exact].map((point) => spotOn(house, start.floor, point)) as [Walker, Walker]
    return { points: [from, to], doors: [], length: cm(distance(from.position, to.position)) }
  }
  /** The steps of the stairs one comes from and goes to: a door may be right behind the last one. */
  let off: P2 | undefined
  const walked = (layer: Layer, isLast: boolean, onto?: P2) => {
    const corners = straightened(
      layer,
      leg.map((square) => square - layer.first),
      near[layers.indexOf(layer)],
    )
    // The first and the last step may be from a seat or onto it.
    if (!points.length && start.exact) corners.splice(0, distance(start.exact, corners[0]!) < STEP ? 1 : 0, start.exact)
    if (isLast && end.exact) {
      if (corners.length > 1 && distance(end.exact, corners.at(-1)!) < STEP) corners.pop()
      corners.push(end.exact)
    }
    const line = throughDoors(house, layer, [...(off ? [off] : []), ...corners, ...(onto ? [onto] : [])], opened)
    points.push(...line.slice(off ? 1 : 0, onto ? -1 : undefined))
    leg = []
  }
  for (const [i, square] of squares.entries()) {
    leg.push(square)
    const [layer, to] = [layerOf(square), squares[i + 1]]
    if (to !== undefined && layerOf(to) === layer) continue
    if (to === undefined) {
      walked(layer, true)
      break
    }
    const climb = climbs.find(({ low, high }) => (low === square && high === to) || (high === square && low === to))!
    const up = stepsUp(house, climb, layers)
    const steps = climb.low === square ? up : up.toReversed()
    walked(layer, false, steps[0]!.position)
    points.push(...steps)
    off = steps.at(-1)!.position
  }
  const line = withoutIdle(points, new Set(opened.map(({ point }) => point)))
  let length = 0
  const doors: Way['doors'] = []
  for (const [i, point] of line.entries()) {
    const last = line[i - 1]
    if (last) length += Math.hypot(distance(last.position, point.position), point.height - last.height)
    for (const door of opened) if (door.point === point) doors.push({ id: door.id, at: cm(length) })
  }
  const rounded = line.map(({ position: [x, y], floor, height }) => ({
    position: [cm(x), cm(y)] as P2,
    floor,
    height: cm(height),
  }))
  return { points: rounded, doors, length: cm(length), ...(end.facing && { facing: end.facing }) }
}
const cm = (metres: number) => Math.round(metres * 100) / 100 + 0

/** The corners that are left when one goes straight wherever that is no detour and not closer to things. */
function straightened(layer: Layer, squares: number[], near?: Uint8Array): P2[] {
  const { grid, free } = layer
  const points = squares.map((i) => grid.at(i))
  if (points.length < 2) return points
  const close = near ?? closeness(layer)
  const costOf = (a: P2, b: P2): number => {
    const far = distance(a, b)
    const count = Math.max(1, Math.ceil(far / (STEP / 2)))
    let sum = 0
    for (let i = 0; i <= count; i++) {
      const cell = grid.cell([a[0] + ((b[0] - a[0]) * i) / count, a[1] + ((b[1] - a[1]) * i) / count])
      if (cell < 0 || !free[cell]) return Infinity
      sum += CLOSE[close[cell]!]!
    }
    return (sum / (count + 1)) * far
  }
  const so = [0]
  for (let i = 1; i < points.length; i++) so.push(so.at(-1)! + costOf(points[i - 1]!, points[i]!))
  const corners = [points[0]!]
  for (let i = 0; i < points.length - 1;) {
    let to = points.length - 1
    while (to > i + 1 && costOf(points[i]!, points[to]!) > (so[to]! - so[i]!) * 1.02 + 1e-6) to--
    corners.push(points[to]!)
    i = to
  }
  return corners
}

/** With a point in each doorway, and one before or behind a door to the outside, where the ground is lower. */
function throughDoors(
  house: House,
  { floor, isStreet }: Layer,
  corners: P2[],
  opened: { id: string; point: Walker }[],
): Walker[] {
  const stand = (point: P2) => spotOn(house, floor && (!isStreet || roomAt(floor, point)) ? floor.id : undefined, point)
  const so = [0]
  for (let i = 1; i < corners.length; i++) so.push(so[i - 1]! + distance(corners[i - 1]!, corners[i]!))
  const all = so.at(-1)!
  /** So many metres along the corners. */
  const at = (metres: number): P2 => {
    const i = Math.max(
      1,
      so.findIndex((far) => far >= metres),
    )
    const [a, b] = [corners[i - 1]!, corners[i]!]
    const share = (metres - so[i - 1]!) / (so[i]! - so[i - 1]! || 1)
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
  }
  const doors = corners
    .slice(1)
    .flatMap((corner, i) =>
      floor
        ? crossings(floor, corners[i]!, corner).flatMap(({ metres, door }) =>
            door ? [{ metres: so[i]! + metres, id: door.id, opens: door.type !== 'passage' }] : [],
          )
        : [],
    )
  const marks = corners.flatMap((corner, i) => {
    const isEnd = i === 0 || i === corners.length - 1
    const isDoor = doors.some(({ metres }) => Math.abs(metres - so[i]!) < STEP)
    return isDoor && !isEnd ? [] : [{ metres: so[i]!, point: stand(corner) }]
  })
  // Up onto a terrace and down again; a door is one step.
  if (isStreet)
    for (let metres = STEP, last = stand(corners[0]!); metres < all; metres += STEP) {
      const next = stand(at(metres))
      const isAtDoor = doors.some((door) => Math.abs(door.metres - metres) < OUT + STEP)
      if (
        !isAtDoor &&
        next.floor === undefined &&
        last.floor === undefined &&
        Math.abs(next.height - last.height) > 0.005
      )
        marks.push({ metres: metres - STEP, point: last }, { metres, point: next })
      last = next
    }
  for (const [i, { metres, id, opens }] of doors.entries()) {
    const point = spotOn(house, floor!.id, at(metres))
    if (opens) opened.push({ id, point })
    marks.push({ metres, point })
    // Not beyond the next door.
    const [before, behind] = [doors[i - 1]?.metres ?? -Infinity, doors[i + 1]?.metres ?? Infinity]
    for (const near of [Math.max(metres - OUT, (before + metres) / 2), Math.min(metres + OUT, (metres + behind) / 2)]) {
      if (near <= 0 || near >= all) continue
      const beside = stand(at(near))
      if (beside.floor === undefined) marks.push({ metres: near, point: beside })
    }
  }
  return marks.sort((one, other) => one.metres - other.metres).map(({ point }) => point)
}

/** From the foot of stairs to their head. */
function stepsUp(house: House, { stairs, low, high }: Climb, layers: Layer[]): Walker[] {
  const floorOf = (square: number) => layers.findLast(({ first }) => first <= square)!.floor?.id
  const [lower, upper] = [stairs.floor === undefined ? undefined : floorOf(low), floorOf(high)]
  const line = wayUp(stairs).slice(1, -1)
  const [bottom, top] = [spotOn(house, lower, line[0]!).height, floorElevation(house, upper!)]
  const far = line.map(() => 0)
  for (let i = 1; i < line.length; i++) far[i] = far[i - 1]! + distance(line[i - 1]!, line[i]!)
  return line.map((position, i) => {
    const share = far[i]! / (far.at(-1)! || 1)
    return { position, floor: share < 0.5 ? lower : upper, height: bottom + (top - bottom) * share }
  })
}

/** Without points that lie between their neighbours anyway. */
function withoutIdle(points: Walker[], keep: ReadonlySet<Walker>): Walker[] {
  const out: Walker[] = []
  for (const [i, point] of points.entries()) {
    const [last, next] = [out.at(-1), points[i + 1]]
    if (last && distance(last.position, point.position) < 0.01 && !keep.has(point) && next) continue
    if (last && next && !keep.has(point) && last.floor === point.floor && point.floor === next.floor) {
      const [a, b] = [distance(last.position, point.position), distance(point.position, next.position)]
      const share = a / (a + b || 1)
      const [x, y] = [0, 1].map((k) => last.position[k]! + (next.position[k]! - last.position[k]!) * share) as P2
      const height = last.height + (next.height - last.height) * share
      if (distance([x, y], point.position) < 0.01 && Math.abs(height - point.height) < 0.01) continue
    }
    out.push(point)
  }
  return out
}

// ---------------------------------------------------------------- why there is none

function reason(house: House, terrain: Terrain, empty: Terrain, start: Place, end: Place): string {
  if (!layerIn(terrain, start.floor) || !layerIn(terrain, end.floor))
    return "one doesn't get outside from here: it is a flat upstairs"
  const found = search(empty, start, end, terrain)
  if (found) {
    for (const square of found.squares) {
      const layer = terrain.layers.findLast(({ first }) => first <= square)!
      if (layer.free[square - layer.first]) continue
      const point = layer.grid.at(square - layer.first)
      const things = layer.things
        .filter(({ column }) => isNearer(point, column.outline, REACH))
        .map(({ object }) => object)
      const thing = things.find((one) => one !== end.item && one !== start.item) ?? things[0]
      if (thing) return `${label(thing)} is in the way from ${start.name} to ${end.name}: leave 60 cm to walk`
    }
    return `it is too narrow somewhere between ${start.name} and ${end.name}: leave 60 cm to walk`
  }
  const isNowhere = (place: Place) => !squaresAt(empty, place, () => true).length
  const nowhere = [start, end].find(isNowhere)
  if (nowhere) return `there is nowhere to stand at ${nowhere.name}`
  return `no door, passage or stairs lead from ${start.name} to ${end.name}`
}
