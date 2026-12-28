/** Where houses may stand: around the square and on both sides of the ways, each with an id. */
import type { P2 } from '../house/schema.js'
import { aheadOf, corners, meet, onPlan } from './box.js'
import { chance, cm, mm, reach, towards, within } from './dice.js'
import { type Heights, nearestOn, SQUARE } from './ground.js'
import type { Plot, Way } from './schema.js'
import type { PlotFacts, Style } from './style.js'
import { along, firstPlace, PLACES, TAKEN } from './ways.js'

/** Between two houses, at least. */
const GAP = 1.8
/** More than this a plot isn't dug into the hill or raised above it. */
const DEEPEST = 1.5
/** The houses beside the ways begin behind those at the square. */
const FIRST = 17
/** A place at the square is so wide, between its neighbours. */
const AT_SQUARE = 10.6

/** How far a plot counts as from the square: in this order they get their houses. */
type Found = Plot & { far: number }

const turned = (degrees: number) => cm(((degrees % 360) + 360) % 360)

/** A plot by the middle of its front and the direction one looks from there into the house, in degrees. */
function plotFrom(front: P2, into: number, [wide, deep]: P2): Pick<Plot, 'at' | 'rotation' | 'half'> {
  const [c, s] = towards(into)
  const at: P2 = [mm(front[0] + (c * deep) / 2), mm(front[1] + (s * deep) / 2)]
  // At rotation 0 one looks north into it.
  return { at, rotation: turned(into - 90), half: [mm(wide / 2), mm(deep / 2)] }
}

/** All ten around the square, also where a way leaves it. */
function aroundSquare(seed: number, { room }: Style): Found[] {
  return Array.from({ length: PLACES }, (_, i) => {
    const id = `square-${i}`
    // None is turned: neighbours that lean towards each other would have no room for their roofs.
    const into = firstPlace(seed) + i * (360 / PLACES)
    const [c, s] = towards(into)
    const r = SQUARE + within([0.4, 2], seed, id, 'setback')
    return { id, far: i / PLACES, height: 0, ...plotFrom([c * r, s * r], into, [AT_SQUARE, room.deep]) }
  })
}

function besideWay(seed: number, way: Way, style: Style, fits: (plot: Plot, before?: Plot) => boolean, hills: Heights) {
  const { deep, wide, setback } = style.room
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
export function plotsOf(seed: number, size: number, ways: readonly Way[], hills: Heights, style: Style): Plot[] {
  const square = aroundSquare(seed, style)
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
      corners(plot).every(
        ([x, y]) =>
          Math.max(Math.abs(x), Math.abs(y)) < size / 2 - 3 && Math.abs(hills([x, y]) - plot.height) <= DEEPEST,
      ) &&
      clear(plot, way) &&
      !(before && meet(plot, before, GAP)) &&
      !square.some((other) => meet(plot, other, GAP))
    const beside = besideWay(seed, way, style, fits, hills)
    all.push(
      ...beside.filter(
        (plot) =>
          ways.every((other) => other === way || clear(plot, other)) &&
          !all.some((other) => other.way !== way.id && meet(plot, other, GAP)),
      ),
      // One across the way in a narrow bend can't meet it: the way is between them.
    )
  }
  return all.sort((a, b) => a.far - b.far).map(({ far: _, ...plot }) => plot)
}

/** What a house may know of the plot it stands on. */
export function factsOf(plot: Plot, plots: readonly Plot[]): PlotFacts {
  const [w, d] = plot.half
  // Anything further away than this says nothing.
  const near = plots.filter((other) => other !== plot && reach(other.at[0] - plot.at[0], other.at[1] - plot.at[1]) < 45)
  const free = (spots: P2[], [dx, dy]: P2) => {
    const [middle, ahead] = [onPlan(plot, [0, 0]), onPlan(plot, [dx, dy])]
    const step: P2 = [ahead[0] - middle[0], ahead[1] - middle[1]]
    const seen = spots.flatMap((spot) => near.flatMap((other) => aheadOf(other, onPlan(plot, spot), step) ?? []))
    return cm(Math.min(20, ...seen))
  }
  const side = (x: number): P2[] => [-0.9, 0, 0.9].map((y) => [x, y * d])
  return {
    id: plot.id,
    at: plot.way ? 'way' : 'square',
    number: Number(/\d+$/.exec(plot.id)![0]),
    room: [w * 2, d * 2],
    free: {
      left: free(side(-w), [-1, 0]),
      right: free(side(w), [1, 0]),
      back: free(
        [-0.9, 0, 0.9].map((x) => [x * w, d]),
        [0, 1],
      ),
    },
  }
}

/** The paving reaches to the fronts around the square. */
export const paving = (seed: number): P2[] =>
  Array.from({ length: PLACES }, (_, i) => {
    const [c, s] = towards(firstPlace(seed) + i * (360 / PLACES))
    const [r, half] = [SQUARE + 0.5, AT_SQUARE / 2]
    return [
      [mm(c * r + s * half), mm(s * r - c * half)],
      [mm(c * r - s * half), mm(s * r + c * half)],
    ] as P2[]
  }).flat()
