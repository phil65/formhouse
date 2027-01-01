/** Around a house: a path from the way to its door, a border with a gate, and a bed behind it. */
import type { P2 } from '../../house/schema.js'
import { farFrom } from '../box.js'
import type { Steps } from '../../steps.js'
import { chance, cm, mm, pick, reach, within } from '../dice.js'
import { hedgeEnds } from '../layouts/bends.js'
import { nearestOn } from '../ground.js'
import type { GroundKind } from '../kinds.js'
import type { Field, Garden } from '../schema.js'
import { LEVEL } from '../stand.js'
import { lengthOf } from '../ways.js'
import type { Around } from './around.js'
import type { Site } from './site.js'
import type { OutsideWords } from './words.js'

type Border = NonNullable<Garden['border']>
type Kind = Border['kind']

const STEP = 0.1
/** No path is longer. */
const LONGEST = 16
const PATH = 1.2
/** Before the gate of a barn. */
const DRIVE = 2.6
/** From the edge of a way to a border: lamps stand between them. */
const OFF = 0.85
/** With less than this between border and house there is no garden in front of it. */
const FRONT = 0.9
/** A border is this far inside its plot. */
const INSET = 0.12
/** Up to so far apart two neighbours have one border between them. */
const SHARED = 4.6
/** Shorter pieces of a border are left out. */
const SHORTEST = 0.8

/** One of each, by the seed of the house: none is a garden without a border. */
const MIXED: readonly (Kind | 'open')[] = ['hedge', 'hedge', 'hedge', 'fence', 'fence', 'fence', 'wall', 'open']
/** Fences of a village are white or of wood that has turned grey. */
const WOODS = ['#f0ece2', '#f0ece2', '#a08a6c', '#8b7a63']

/** What a garden has been given, for its neighbours. */
interface Made {
  around: Around
  garden: Garden
  /** The corners of its border, from the front left one around to the right; none without a border. */
  corners?: readonly [P2, P2, P2, P2]
}

/** The path from the door to where one walks already; none when it would lead through something. */
function pathOf({ door, isBlocked, isYard, toPlan }: Around, site: Site): Garden['path'] {
  if (!door) return undefined
  const { at, out, isGarage } = door
  const wide = isGarage ? Math.min(DRIVE, door.wide) : Math.min(PATH, door.wide + 0.2)
  // From a door in a side wall one step aside, and then to the street.
  const first: P2 = out[1] < -0.5 ? at : [at[0] + out[0] * (wide / 2 + 0.3), at[1]]
  let start = first
  for (let far = STEP; far < LONGEST; far += STEP) {
    const p: P2 = [first[0], first[1] - far]
    const on = toPlan(p)
    const isThere = site.onStreet(on) || site.isPaved(on) || site.isOnWay(on, LEVEL)
    if (isThere) {
      if (start[1] - p[1] < 0.4) return undefined
      const line = start === first && first !== at ? [at, first, p] : [start, p]
      return { line: line.map((one) => toPlan(one).map(mm) as P2), wide }
    }
    if (isYard(p)) start = p
    // The step before the door is no obstacle.
    else if (far > 0.7 && [-0.4, 0, 0.4].some((aside) => isBlocked([p[0] + aside * wide, p[1]], 0))) return undefined
  }
  return undefined
}

/** Between which of its neighbours on the same side of the way, or around the square, there is one border for two. */
const isBeside = (a: Around, b: Around): boolean => {
  // A site and a plot of a drawing may have a name without a number.
  const [one, other] = [a.plot, b.plot].map(({ id }) => /^(.*?)(\d+)$/.exec(id))
  return !!one && !!other && one[1] === other[1] && Math.abs(Number(one[2]) - Number(other[2])) === 1
}

/** The parts of a line where a border can stand. */
function open(line: P2[], isShut: (p: P2) => boolean): P2[][] {
  const parts: P2[][] = []
  let part: P2[] | undefined
  for (const [i, b] of line.entries()) {
    const a = line[i - 1]
    if (!a) continue
    const long = reach(b[0] - a[0], b[1] - a[1])
    const steps = Math.max(1, Math.ceil(long / (2 * STEP)))
    let last = a
    if (part) part.push(a)
    for (let k = 0; k <= steps; k++) {
      const p: P2 = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
      if (isShut(p)) {
        part?.push(last)
        part = undefined
      } else if (!part) parts.push((part = [p]))
      last = p
    }
  }
  part?.push(line.at(-1)!)
  return parts
    .map((points) =>
      points
        .map((p) => p.map(mm) as P2)
        .filter((p, i, all) => !i || reach(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) > 0.01),
    )
    .filter((points) => lengthOf(points) >= SHORTEST)
}

function borderOf(
  around: Around,
  path: Garden['path'],
  {
    kind,
    color,
    site,
    before,
    ends,
  }: { ends?: { left?: P2; right?: P2 }; kind: Kind; color: string | undefined; site: Site; before: readonly Made[] },
): Pick<Garden, 'border' | 'gate'> & Pick<Made, 'corners'> {
  const { ground, walls, toPlan, fromPlan, isBlocked, isYard, plot } = around
  const [left, right] = [ground[0] + INSET, ground[2] - INSET]
  const back = ground[3] - INSET
  const across = [0, 0.25, 0.5, 0.75, 1].map((t) => left + (right - left) * t)
  const isOff = (y: number) =>
    across.every(
      (x) => site.offWays(toPlan([x, y])) >= OFF && !site.onStreet(toPlan([x, y])) && !site.isPaved(toPlan([x, y])),
    )
  const verge = site.layout.streets?.frontage === 'garden'
  let front = verge ? ground[1] + INSET : ground[1] - 2
  while (!verge && front < walls[1] && !isOff(front)) front += STEP
  const hasFront = plot.way !== undefined && path !== undefined && walls[1] - front >= FRONT
  // Else it goes from the house to both sides, a little behind its front.
  if (!hasFront) front = walls[1] + 0.5
  const corners = [
    [left, front],
    [left, back],
    [right, back],
    [right, front],
  ].map((p) => toPlan(p as P2)) as [P2, P2, P2, P2]
  if (ends?.left) corners[1] = ends.left
  if (ends?.right) corners[2] = ends.right
  /** The border of the neighbour on this side, if it stands for both. */
  const shared = ([a, b]: readonly [P2, P2]): [P2, P2] | undefined => {
    const middle: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    for (const { around: other, corners: own } of before) {
      if (!own || !isBeside(around, other)) continue
      for (const [c, d] of [[own[0], own[1]] as const, [own[3], own[2]] as const])
        if (nearestOn([c, d], middle).far < SHARED) return [nearestOn([c, d], a).at, nearestOn([c, d], b).at]
    }
    return undefined
  }
  const [west, east] = [shared([corners[0], corners[1]]), shared([corners[3], corners[2]])]
  const [frontLeft, backLeft, backRight, frontRight] = corners
  const sides = [west ? west[1] : frontLeft, backLeft, backRight, east ? east[1] : frontRight]
  const along = [...(east ? [east[0]] : []), frontRight, frontLeft, ...(west ? [west[0]] : [])]
  const gateAt = path && fromPlan(path.line.at(-1)!)[0]
  const isDrive = path !== undefined && path.wide > 1.5
  const gap = path ? path.wide / 2 + 0.06 : 0
  const isShut = (p: P2) => {
    const own = fromPlan(p)
    return (
      isBlocked(own, 0.1) ||
      isYard(own) ||
      !site.isInside(p, 1) ||
      !site.isDry(p) ||
      site.offWays(p) < 0.5 ||
      site.meetsStreet({ at: p, rotation: 0, half: [0.3, 0.3] }) ||
      site.isPaved(p) ||
      site.isAtHouse(p, 0.1, around) ||
      (path !== undefined && nearestOn(path.line, p).far < gap)
    )
  }
  const ahead = open(along, isShut)
  const lines = [...open(sides, isShut), ...ahead]
  if (!lines.length) return {}
  const gateway = gateAt === undefined ? undefined : toPlan([gateAt, front])
  // It hangs between two pieces of the border, not by itself.
  const isHeld = gateway && ahead.some((line) => nearestOn(line, gateway).far < gap + 0.4)
  const gate =
    hasFront && !isDrive && isHeld
      ? { at: gateway.map(mm) as P2, rotation: plot.rotation, half: [cm(path!.wide / 2), 0.04] as P2 }
      : undefined
  return { border: { kind, ...(color && { color }), lines }, ...(gate && { gate }), corners }
}

const SOILS = ['sand:#7a5a40', 'sand:#856446']
const GROWS = ['#5f8f45', '#7a9a4e', '#4f7d43', '#8a9a4c', '#7f5a66']

/** Rows of vegetables behind the house, where nothing stands yet. */
function bedOf(around: Around, site: Site, seed: string): Field | undefined {
  const { ground, walls, toPlan, isBlocked, isYard, plot } = around
  const deep = Math.min(4.2, ground[3] - walls[3] - 2.4)
  if (deep < 2 || chance(seed, 'bed') > 0.65) return undefined
  const wide = Math.min(within([3, 5.2], seed, 'bed', 'wide'), mm(ground[2] - ground[0] - 2.2))
  if (wide < 2) return undefined
  const sides = chance(seed, 'bed', 'side') < 0.5 ? [-1, 1] : [1, -1]
  for (const side of sides) {
    const x = side < 0 ? ground[0] + 1.1 + wide / 2 : ground[2] - 1.1 - wide / 2
    const y = ground[3] - 1 - deep / 2
    const spots = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j): P2 => [x + (i * wide) / 2, y + (j * deep) / 2]))
    const isBad = (p: P2) =>
      isBlocked(p, 0.3) ||
      isYard(p) ||
      !site.isDry(toPlan(p), 0.3) ||
      site.offWays(toPlan(p)) < 1 ||
      site.isAtHouse(toPlan(p), 0.4, around)
    if (spots.some(isBad)) continue
    const at = toPlan([x, y]).map(mm) as P2
    const half: P2 = [mm(wide / 2), mm(deep / 2)]
    const bed = { at, rotation: plot.rotation, half }
    if (site.meetsStreet(bed) || site.trees.some((tree) => farFrom(bed, tree.at) < 0.8)) continue
    const rows = Math.round(wide / 0.55)
    const soil = pick(SOILS, seed, 'soil')
    const strips = Array.from({ length: 2 * rows + 1 }, (_, i) =>
      i % 2
        ? { surface: pick(GROWS, seed, 'row', i), high: within([0.18, 0.42], seed, 'row', i, 'high') }
        : { surface: soil, high: 0.06 },
    )
    return { ...bed, strips }
  }
  return undefined
}

/** Of all houses, in the order they stand there: one more house has its border from the ones before it. */
export function* gardensOf(
  site: Site,
  {
    gardens,
    ground,
    wood,
    kindAt,
  }: {
    gardens: OutsideWords['gardens']
    ground: GroundKind
    /** The color of fences, if a look has one. */
    wood: string | undefined
    kindAt: (id: string) => OutsideWords['gardens'] | undefined
  },
): Steps<Garden[]> {
  const made: Made[] = []
  const ends = hedgeEnds(site.layout)
  for (const around of site.arounds) {
    yield
    const { id } = around.plot
    const seed = `${site.layout.seed}|${id}|garden`
    const said = kindAt(id) ?? gardens
    if (said === 'none') continue
    const kind = said === 'mixed' ? pick(MIXED, seed, 'kind') : said
    const path = pathOf(around, site)
    const color = kind === 'fence' ? (wood ?? pick(WOODS, seed, 'wood')) : undefined
    // Some styles have fences and hedges of their own.
    const isOpen = kind === 'open' || around.isFenced
    const { corners, ...border }: ReturnType<typeof borderOf> = isOpen
      ? {}
      : borderOf(around, path, { kind, color, site, before: made, ends: ends.get(around.plot) })
    const bed = kind !== 'open' && (ground === 'meadow' || ground === 'heath') ? bedOf(around, site, seed) : undefined
    const garden = { id, ...(path && { path }), ...border, ...(bed && { bed }) }
    if (!path && !border.border) continue
    made.push({ around, garden, ...(border.border && corners && { corners }) })
  }
  return made.map(({ garden }) => garden)
}
