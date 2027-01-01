/** Where houses may stand: around the square and on both sides of the ways, each with an id. */
import type { P2 } from '../house/schema.js'
import { aheadOf, corners, meet, onPlan } from './box.js'
import { chance, cm, mm, reach, towards, within } from './dice.js'
import { type Heights, nearestOn } from './ground.js'
import type { Layout, Lie } from './layout.js'
import type { Plot, Way } from './schema.js'
import { firstPlace, PLACES, type Round, TAKEN } from './square.js'
import type { Edge, Room, StylePlot } from './style.js'
import { along, crossOf } from './ways.js'

/** Between two houses, at least. */
export const GAP = 1.8
/** More than this a plot isn't dug into the hill or raised above it. */
const DEEPEST = 1.5
/** The houses beside the ways begin behind those at the square. */
const FIRST = 17
/** What is nearer than this lies beside a plot; further on it is open. */
const BESIDE = 8
/** What is further away isn't told: as far as a house is concerned there is nothing. */
const OPEN = 20
/** From where nothing stands any more at some water to a plot: its ground runs out before the bank begins. */
const BANK = 4
/** Water that is nearer than this on a side of a plot lies beside it. */
const SEEN = 40
/** So far beyond a plot its ground has run out into the hill. */
const BEYOND = 5

/** How far a plot counts as from the square: in this order they get their houses. */
export type Found = Plot & { far: number }

/** In the order in which they get their houses. */
export const inOrder = (all: Found[]): Plot[] => all.sort((a, b) => a.far - b.far).map(({ far: _, ...plot }) => plot)

/** Whether the land lets a house stand there: neither the edge, nor a slope, nor water is in the way. */
export const isOnLand = (plot: Plot, size: number, { hills, water }: Lie, deepest = DEEPEST): boolean =>
  corners(plot).every(
    ([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < size / 2 - 3 && Math.abs(hills([x, y]) - plot.height) <= deepest,
  ) && !water?.isNear(plot, BANK, 1)

const turned = (degrees: number) => cm(((degrees % 360) + 360) % 360)

/** A plot by the middle of its front and the direction one looks from there into the house, in degrees. */
export function plotFrom(front: P2, into: number, [wide, deep]: P2): Pick<Plot, 'at' | 'rotation' | 'half'> {
  const [c, s] = towards(into)
  const at: P2 = [mm(front[0] + (c * deep) / 2), mm(front[1] + (s * deep) / 2)]
  // At rotation 0 one looks north into it.
  return { at, rotation: turned(into - 90), half: [mm(wide / 2), mm(deep / 2)] }
}

/** All ten around the square, also where a way leaves it. */
function aroundSquare(seed: number, { radius, wide }: Round, { deep }: Room): Found[] {
  return Array.from({ length: PLACES }, (_, i) => {
    const id = `square-${i}`
    // None is turned: neighbours that lean towards each other would have no room for their roofs.
    const into = firstPlace(seed) + i * (360 / PLACES)
    const [c, s] = towards(into)
    const r = radius + within([0.4, 2], seed, id, 'setback')
    return { id, far: i / PLACES, height: 0, ...plotFrom([c * r, s * r], into, [wide, deep]) }
  })
}

function besideWay(seed: number, way: Way, room: Room, fits: (plot: Plot, before?: Plot) => boolean, hills: Heights) {
  const { deep, wide, setback } = room
  return [1, -1].flatMap((side) => {
    const found: Found[] = []
    const name = `${way.id}-${side > 0 ? 'l' : 'r'}`
    let metres = FIRST
    for (let tries = 0; ; tries++) {
      const breadth = within(wide, seed, name, found.length, 'wide')
      const [a, b] = [along(way.line, metres), along(way.line, metres + breadth)]
      if (!a || !b) return found
      const into = cm((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) + side * 90
      const [c, s] = towards(into)
      const off = way.wide / 2 + within(setback, seed, name, found.length, 'setback')
      const middle: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const base = plotFrom([middle[0] + c * off, middle[1] + s * off], into, [breadth, deep])
      const height = hills(nearestOn(way.line, middle).at)
      const plot = { id: `${name}${found.length + 1}`, way: way.id, far: metres, height, ...base }
      if (fits(plot, found.at(-1))) {
        found.push(plot)
        metres += breadth + GAP + 1.6 * chance(seed, name, found.length, 'gap')
      } else metres += 2
    }
  })
}

/**
 * All plots, in the order in which they get their houses. What a way has beside it depends on this way and the hills;
 * only then those go that are on another way or on a plot of a way before it. So one more way moves no plot.
 */
export function plotsOf({
  seed,
  size,
  room,
  roomAt,
  square: around,
  ...lie
}: Lie & { seed: number; size: number; room: Room; roomAt: (way: string) => Room; square: Round }): Plot[] {
  const { ways, hills } = lie
  const square = aroundSquare(seed, around, room)
  const taken = TAKEN.slice(0, ways.length)
  const clear = (plot: Plot, way: Way) => {
    const { at, half, rotation } = plot
    const wider = { at, rotation, half: [half[0] + way.wide / 2 + 0.3, half[1] + way.wide / 2 + 0.3] as P2 }
    return way.line.slice(1).every((q, i) => {
      const p = way.line[i]!
      const ahead = aheadOf(wider, p, [q[0] - p[0], q[1] - p[1]])
      return ahead === undefined || ahead > 1
    })
  }
  const all: Found[] = square.filter((_, i) => !taken.includes(i))
  for (const way of ways) {
    const fits = (plot: Plot, before?: Plot) =>
      isOnLand(plot, size, lie) &&
      clear(plot, way) &&
      !(before && meet(plot, before, GAP)) &&
      !square.some((other) => meet(plot, other, GAP))
    const beside = besideWay(seed, way, roomAt(way.id), fits, hills)
    all.push(
      ...beside.filter(
        (plot) =>
          ways.every((other) => other === way || clear(plot, other)) &&
          !all.some((other) => other.way !== way.id && meet(plot, other, GAP)),
      ),
      // One across the way in a narrow bend can't meet it: the way is between them.
    )
  }
  return inOrder(all)
}

/** What a house may know of the plot it stands on. */
export function factsOf(
  plot: Plot,
  { plots, ways, hills, water, central, streets, seed, free: ground }: Layout,
): StylePlot {
  const [w, d] = plot.half
  // Plots further away than this can't be within the range of `free`.
  const near = plots.filter(
    (other) =>
      !other.free &&
      other !== plot &&
      reach(other.at[0] - plot.at[0], other.at[1] - plot.at[1]) < OPEN + reach(w, d) + reach(...other.half),
  )
  const free = (spots: P2[], [dx, dy]: P2) => {
    const [middle, ahead] = [onPlan(plot, [0, 0]), onPlan(plot, [dx, dy])]
    const step: P2 = [ahead[0] - middle[0], ahead[1] - middle[1]]
    const seen = spots.flatMap((spot) => near.flatMap((other) => aheadOf(other, onPlan(plot, spot), step) ?? []))
    if (!plot.free && ground)
      for (const spot of spots) {
        const start = onPlan(plot, spot)
        const end: P2 = [start[0] + step[0] * OPEN, start[1] + step[1] * OPEN]
        for (const region of ground.regions)
          for (const [a, b] of region.edges) {
            const hit = crossOf(start, end, a, b)
            if (hit) seen.push(hit[0] * OPEN)
          }
      }
    return cm(Math.min(OPEN, ...seen))
  }
  const thirds = [-0.9, 0, 0.9]
  const sides = {
    left: thirds.map((y): P2 => [-w, y * d]),
    right: thirds.map((y): P2 => [w, y * d]),
    back: thirds.map((x): P2 => [x * w, d]),
  }
  const room = { left: free(sides.left, [-1, 0]), right: free(sides.right, [1, 0]), back: free(sides.back, [0, 1]) }
  // Beside its own way it has its front; another one makes it a house at the corner.
  const others = ways.filter(({ id }) => id !== plot.way)
  const middle = onPlan(plot, [0, 0])
  const edge = (side: keyof typeof sides, [dx, dy]: P2): Edge => {
    if (room[side] < BESIDE) return 'neighbour'
    const ahead = onPlan(plot, [dx, dy])
    const spots = sides[side].map((spot) => onPlan(plot, spot))
    const near = others.some(({ line, wide }) =>
      spots.some(([x, y]) => {
        const { far, at } = nearestOn(line, [x, y])
        // Out of this side, not round the corner on the next one.
        const out = (at[0] - x) * (ahead[0] - middle[0]) + (at[1] - y) * (ahead[1] - middle[1])
        return far < BESIDE + wide / 2 && out > far * 0.7
      }),
    )
    if (near) return 'street'
    // Before it is no other house on this side.
    const step: P2 = [ahead[0] - middle[0], ahead[1] - middle[1]]
    const most = room[side] < OPEN ? room[side] : SEEN
    for (let far = 2; water && far < most; far += 2)
      if (spots.some(([x, y]) => water.isWet([x + step[0] * far, y + step[1] * far]))) return 'water'
    return 'open'
  }
  const slope = (spot: P2) => cm(hills(onPlan(plot, spot)) - plot.height)
  const onWay = Boolean(plot.way && ways.some(({ id }) => id === plot.way))
  return {
    id: plot.id,
    ...(!plot.free &&
      (streets?.frontage === 'garden'
        ? { street: chance(seed, 'street', plot.way ?? '') }
        : streets && { row: true as const })),
    at: plot.free ? 'free' : onWay ? 'way' : 'square',
    number: Number(/\d+$/.exec(plot.id)?.[0] ?? 1),
    wide: w * 2,
    deep: d * 2,
    edges: {
      front: plot.free ? 'open' : onWay ? 'street' : 'square',
      right: edge('right', [1, 0]),
      back: edge('back', [0, 1]),
      left: edge('left', [-1, 0]),
    },
    free: room,
    slope: {
      front: slope([0, -d - BEYOND]),
      right: slope([w + BEYOND, 0]),
      back: slope([0, d + BEYOND]),
      left: slope([-w - BEYOND, 0]),
    },
    central: central(plot.at),
  }
}
