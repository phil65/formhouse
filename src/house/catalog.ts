import { HABITS, isSpecies } from '../scenery/species.js'
import { curved } from './curve.js'
import { aboveFoot, cutSingles, endWays, expanded, feetOf, sheetOf, stripOf, tubeOf } from './expand.js'
import type { HouseObject, P2, Part, Surface } from './schema.js'

/** What an object type is, without its looks (those are in `src/build/objects.ts`). */
export interface CatalogEntry {
  /** One line for the agent, where the name doesn't say it all. */
  about?: string
  /** Default width, depth, height in metres. */
  size: [number, number, number]
  /** wall: back to a wall; hung: on a wall, `lift` above the floor; ceiling: hangs down; free: anywhere. */
  stands: 'wall' | 'hung' | 'ceiling' | 'free'
  outdoor?: boolean
  lift?: number
  surface: Surface
  accent?: Surface
  /** Flat on the floor: other things may stand on it. */
  flat?: boolean
  /** Share of the usual height where things stand on it (seat, mattress, tabletop); default 1. `restHeight` knows it for any size. */
  top?: number
  /** Watts it usually takes when it runs. */
  power?: number
}

export const CATALOG: Record<string, CatalogEntry> = {
  // Inside
  sofa: {
    size: [2.1, 0.95, 0.85],
    stands: 'wall',
    surface: '#7d8c86',
    accent: '#e8dcc4',
    top: 0.53,
    about: 'accent = cushions',
  },
  armchair: { size: [0.85, 0.85, 0.9], stands: 'free', surface: '#b5654a', accent: 'wood', top: 0.52 },
  coffeetable: { size: [1.1, 0.6, 0.42], stands: 'free', surface: 'wood' },
  table: { size: [1.6, 0.9, 0.75], stands: 'free', surface: 'wood' },
  roundtable: { size: [1.1, 1.1, 0.75], stands: 'free', surface: 'wood' },
  chair: {
    size: [0.45, 0.5, 0.9],
    stands: 'free',
    surface: 'wood',
    accent: '#d8cbb0',
    top: 0.54,
    about: 'accent = seat',
  },
  bed: {
    size: [1.6, 2.1, 0.95],
    stands: 'wall',
    surface: 'wood',
    accent: '#dfe6ea',
    top: 0.59,
    about: 'head at the back; accent = blanket',
  },
  wardrobe: { size: [1.8, 0.6, 2.1], stands: 'wall', surface: '#efe9dd', accent: 'wood' },
  dresser: { size: [1.2, 0.45, 0.85], stands: 'wall', surface: 'wood' },
  shelf: { size: [1.0, 0.32, 2.0], stands: 'wall', surface: 'wood', about: 'bookshelf with books' },
  desk: { size: [1.4, 0.7, 0.75], stands: 'wall', surface: 'wood' },
  tv: { size: [1.3, 0.4, 1.2], stands: 'wall', surface: 'wood', about: 'on a low sideboard', power: 120 },
  rug: {
    size: [2.4, 1.6, 0.015],
    stands: 'free',
    surface: '#a8514a',
    accent: '#ecdcc0',
    flat: true,
    about: 'accent = border',
  },
  floorlamp: {
    size: [0.4, 0.4, 1.6],
    stands: 'free',
    surface: '#3a3a3a',
    accent: '#ffe2ad',
    about: 'accent = light',
    power: 10,
  },
  pendant: { size: [0.45, 0.45, 0.7], stands: 'ceiling', surface: '#e9dfca', accent: '#ffe2ad', power: 10 },
  plant: { size: [0.5, 0.5, 1.1], stands: 'free', surface: '#4f7f45', accent: '#c26b45', about: 'accent = pot' },
  picture: {
    size: [0.8, 0.04, 0.6],
    stands: 'hung',
    lift: 1.3,
    surface: '#c9b48a',
    accent: '#8fb0c0',
    about: 'surface = frame, accent = picture (may be one of the photo materials)',
  },
  mirror: { size: [0.6, 0.04, 0.9], stands: 'hung', lift: 1.0, surface: '#c9b48a' },
  wallshelf: { size: [0.9, 0.24, 0.35], stands: 'hung', lift: 1.4, surface: 'wood' },
  kitchen: {
    size: [2.4, 0.62, 2.1],
    stands: 'wall',
    surface: '#f1ede4',
    accent: 'wood',
    about: 'counter with sink and wall cupboards; accent = worktop',
  },
  counter: { size: [1.6, 0.8, 0.92], stands: 'free', surface: '#f1ede4', accent: 'wood', about: 'kitchen island' },
  stove: { size: [0.6, 0.62, 0.92], stands: 'wall', surface: '#d9d9d7', accent: '#1f1f1f', power: 10000 },
  fridge: { size: [0.65, 0.65, 1.9], stands: 'wall', surface: '#e6e8e8', power: 120 },
  basin: { size: [0.7, 0.48, 0.85], stands: 'wall', surface: '#ffffff', accent: 'wood' },
  toilet: { size: [0.38, 0.65, 0.8], stands: 'wall', surface: '#ffffff', top: 0.57 },
  bathtub: { size: [1.7, 0.78, 0.58], stands: 'wall', surface: '#ffffff', top: 0.66 },
  shower: { size: [0.9, 0.9, 2.0], stands: 'wall', surface: '#ffffff' },
  washer: { size: [0.6, 0.6, 0.85], stands: 'wall', surface: '#ffffff', power: 2200 },
  fireplace: {
    size: [1.2, 0.5, 1.2],
    stands: 'wall',
    surface: 'stone',
    accent: '#ff9a3c',
    about: 'with a fire; accent = fire',
  },
  tiledstove: { size: [0.9, 0.8, 1.9], stands: 'wall', surface: '#4d7a5b' },
  stairs: {
    size: [0.95, 3.2, 2.85],
    stands: 'wall',
    surface: 'wood',
    about: 'straight up from the front to the back',
  },
  cornerstairs: {
    size: [1.9, 2.5, 2.85],
    stands: 'wall',
    surface: 'wood',
    about: 'begin at the front right, go around the corner at the back, end at the left; turn: -90 = mirrored',
  },
  windingstairs: {
    size: [1.9, 2.1, 2.85],
    stands: 'wall',
    surface: 'wood',
    about: 'half a turn in little room: begin at the front right, end at the front left; turn: -180 = mirrored',
  },
  spiralstairs: {
    size: [1.8, 1.8, 2.85],
    stands: 'free',
    surface: 'wood',
    accent: '#3a3a3a',
    about:
      'around a pole, begin at the front right; turn: 90 to 360 degrees to the left, 270 without, negative = to the right; accent = pole',
  },
  piano: { size: [1.5, 0.6, 1.2], stands: 'wall', surface: '#241a15' },
  clock: { size: [0.35, 0.05, 0.35], stands: 'hung', lift: 1.8, surface: 'wood', accent: '#f6f2e6' },
  // Where the cables end
  socket: {
    size: [0.08, 0.012, 0.08],
    stands: 'hung',
    lift: 0.26,
    surface: '#f7f5ef',
    about: 'wider = more sockets side by side, 0.08 each; its middle is lift + 0.04',
  },
  lightswitch: { size: [0.08, 0.012, 0.08], stands: 'hung', lift: 1.01, surface: '#f7f5ef', about: 'beside a door' },
  lampoutlet: {
    size: [0.08, 0.08, 0.03],
    stands: 'ceiling',
    surface: '#f7f5ef',
    about: 'the cable for a ceiling lamp',
  },
  fusebox: { size: [0.4, 0.1, 0.6], stands: 'hung', lift: 1.2, surface: '#eceae4' },
  cat: { size: [0.25, 0.5, 0.32], stands: 'free', surface: '#c98645', accent: '#f3e6d2' },
  dog: { size: [0.3, 0.75, 0.6], stands: 'free', surface: '#8a5b36', accent: '#e8d8bf' },
  // Outside
  tree: { size: [4, 4, 6], stands: 'free', outdoor: true, surface: '#5d8a45', accent: 'bark' },
  conifer: { size: [2.6, 2.6, 6], stands: 'free', outdoor: true, surface: '#2f5d41', accent: 'bark' },
  bush: {
    size: [1.2, 1.2, 1.0],
    stands: 'free',
    outdoor: true,
    surface: '#527d40',
    accent: '#d77fa1',
    about: 'accent = blossoms',
  },
  hedge: { size: [4, 0.6, 1.2], stands: 'free', outdoor: true, surface: '#3f6b38' },
  flowerbed: {
    size: [2, 0.7, 0.35],
    stands: 'free',
    outdoor: true,
    surface: '#6b4a35',
    accent: '#e2577a',
    about: 'accent = flowers',
  },
  fence: { size: [4, 0.08, 1.0], stands: 'free', outdoor: true, surface: '#f2efe8' },
  gate: { size: [1.2, 0.08, 1.0], stands: 'free', outdoor: true, surface: '#f2efe8' },
  bench: { size: [1.5, 0.6, 0.85], stands: 'free', outdoor: true, surface: 'wood', top: 0.55 },
  gardentable: {
    size: [2.2, 2.0, 0.9],
    stands: 'free',
    outdoor: true,
    surface: 'wood',
    top: 0.82,
    about: 'table with four chairs',
  },
  parasol: { size: [2.6, 2.6, 2.4], stands: 'free', outdoor: true, surface: '#d9583b', accent: 'wood' },
  gardenshed: {
    size: [2.4, 1.9, 2.3],
    stands: 'free',
    outdoor: true,
    surface: 'planks',
    accent: '#5b4a40',
    about: 'accent = roof',
  },
  greenhouse: { size: [2.4, 1.8, 2.1], stands: 'free', outdoor: true, surface: '#e8eeee' },
  pond: { size: [2.6, 1.8, 0.1], stands: 'free', outdoor: true, surface: '#3f7f94', accent: 'stone', flat: true },
  car: { size: [1.8, 4.2, 1.5], stands: 'free', outdoor: true, surface: '#a03a35' },
  pickup: {
    size: [1.96, 5.5, 1.95],
    stands: 'free',
    outdoor: true,
    surface: '#17181b',
    accent: '#b9bdc1',
    about: 'double cab, open bed; accent = stripe along the side',
  },
  bicycle: { size: [0.5, 1.75, 1.05], stands: 'free', outdoor: true, surface: '#2f6f8f' },
  mailbox: { size: [0.35, 0.25, 1.2], stands: 'free', outdoor: true, surface: '#d8b13a' },
  birdhouse: { size: [0.35, 0.35, 1.7], stands: 'free', outdoor: true, surface: 'wood', accent: '#b5473c' },
  streetlamp: {
    size: [0.35, 0.35, 2.6],
    stands: 'free',
    outdoor: true,
    surface: '#2b2f2f',
    accent: '#ffdc9a',
    power: 10,
  },
  swing: { size: [2.4, 1.4, 2.2], stands: 'free', outdoor: true, surface: 'wood', accent: '#d9583b' },
  // Christmas
  christmastree: {
    size: [1.4, 1.4, 2.2],
    stands: 'free',
    surface: '#2a5a3b',
    accent: 'multi',
    about: 'inside or outside; accent = color of the lights, or "multi"',
    power: 20,
  },
  presents: { size: [0.9, 0.6, 0.4], stands: 'free', surface: '#b3322f', accent: '#e9c46a' },
  snowman: {
    size: [0.8, 0.8, 1.7],
    stands: 'free',
    outdoor: true,
    surface: '#ffffff',
    accent: '#b3322f',
    about: 'accent = scarf',
  },
  sled: { size: [0.45, 1.1, 0.35], stands: 'free', outdoor: true, surface: 'wood' },
  wreath: {
    size: [0.5, 0.12, 0.5],
    stands: 'hung',
    lift: 1.4,
    surface: '#2f5d41',
    accent: '#b3322f',
    about: 'for doors and walls',
  },
  candles: {
    size: [0.5, 0.14, 0.4],
    stands: 'free',
    surface: 'wood',
    accent: '#ffc46b',
    about: 'candle arch, for a table',
    power: 5,
  },
  reindeer: {
    size: [0.5, 1.4, 1.5],
    stands: 'free',
    outdoor: true,
    surface: '#fff0cf',
    accent: '#fff0cf',
    about: 'made of lights',
    power: 20,
  },
  // Anything else
  custom: { size: [1, 1, 1], stands: 'free', surface: '#cccccc', about: 'built from `parts`' },
}

interface Extent {
  size: [number, number, number]
  boxes: Box[]
}
const extents = new WeakMap<Part[], Extent>()

/**
 * The size of the parts of a house and the boxes they fill, remembered by the list of parts: a house never changes one in
 * place, it gets another list. While something is dragged, everything in the house is asked for at every move.
 */
export function extentOfParts(parts: Part[]): Extent {
  let extent = extents.get(parts)
  if (!extent) {
    const boxes = parts.flatMap(partBoxes)
    extent = { size: sizeOfBoxes(boxes), boxes }
    extents.set(parts, extent)
  }
  return extent
}

/** Of a prop whose program hasn't run, or gave nothing: a box each way. */
const UNKNOWN: [number, number, number] = [0.5, 0.5, 0.5]

/** Width, depth, height of an object, with the catalog's default. */
export function objectSize(
  object: Pick<HouseObject, 'type' | 'species' | 'size' | 'parts' | 'from'>,
): [number, number, number] {
  if (object.size) return object.size
  if (object.type === 'tree' && isSpecies(object.species)) {
    const { radius, height } = HABITS[object.species]
    return [2 * radius, 2 * radius, height]
  }
  if (object.type === 'custom' && object.parts?.length) return extentOfParts(object.parts).size
  if (object.from !== undefined) return UNKNOWN
  return CATALOG[object.type]?.size ?? [1, 1, 1]
}

/** Seats, mattresses and worktops stay at the height people need, however high the rest is. */
const RESTS: Record<string, (height: number) => number> = {
  chair: (h) => Math.min(0.5, h * 0.5 + 0.04),
  bed: (h) => Math.min(0.56, h * 0.6),
  bench: (h) => Math.min(0.468, h * 0.53 + 0.028),
  gardentable: (h) => Math.min(0.74, h * 0.83),
  toilet: (h) => Math.min(0.456, h * 0.54 + 0.036),
  kitchen: (h) => (wallCupboards(h) ? 0.92 : h),
}

/** Whether kitchen units of this height go up the wall, or end at the worktop. */
export const wallCupboards = (height: number): boolean => height > 1.5

/** How high above its lower edge things stand on a type that is this high: its builder takes it from here, too. */
export function restHeight(type: string, height: number): number {
  return RESTS[type]?.(height) ?? height * (CATALOG[type]?.top ?? 1)
}

/** The sink in kitchen units of this size, measured from the middle to the right and back. */
export function sinkOf(
  [w, d]: readonly number[],
  parts?: Part[],
): { at: number; back?: number; width: number; depth: number } {
  // A piece can put its bowl elsewhere, or be stretched to fit a wall.
  const hole = parts?.find((part) => part.name === 'worktop')?.cut?.[0]
  if (parts && hole?.size) {
    const [width, depth] = extentOfParts(parts).size
    const [x, y] = [w! / width, d! / depth]
    return {
      at: (hole.at?.[0] ?? 0) * x,
      back: (hole.at?.[1] ?? 0) * y,
      width: hole.size[0] * x,
      depth: hole.size[1] * y,
    }
  }
  return { at: w! * 0.16, width: Math.min(0.56, w! * 0.4), depth: Math.min(0.38, d! * 0.62) }
}

/**
 * Where something this wide and deep is put down on a thing: how far to the right of its middle and to the front. In a
 * kitchen beside the sink and before the wall cupboards, on others in the middle.
 */
export function restSpot(
  on: Pick<HouseObject, 'type' | 'as' | 'size' | 'parts' | 'from'>,
  [w, d]: readonly number[],
): [number, number] {
  if ((on.as ?? on.type) !== 'kitchen') return [0, 0]
  const size = objectSize(on)
  const { at, width } = sinkOf(size, on.parts)
  const end = size[0] / 2
  const [left, right] = [at - width / 2 - 0.02, at + width / 2 + 0.02]
  // At the left end stands the kettle.
  const x = w! <= end - right ? (right + end) / 2 : (left - end + (!on.as && wallCupboards(size[2]) ? 0.33 : 0)) / 2
  return [x, Math.max(0, (size[1] - d!) / 2 - 0.03)]
}

/** What the parts of a custom object fill, with its origin in the middle. */
export const partsSize = (parts: Part[]): [number, number, number] => sizeOfBoxes(parts.flatMap(partBoxes))

function sizeOfBoxes(boxes: Box[]): [number, number, number] {
  const size: [number, number, number] = [0.01, 0.01, 0.01]
  for (const { min, max } of boxes) {
    size[0] = Math.max(size[0], -2 * min[0], 2 * max[0])
    size[1] = Math.max(size[1], -2 * min[1], 2 * max[1])
    size[2] = Math.max(size[2], max[2])
  }
  return size.map((n) => Math.round(n * 1000) / 1000) as [number, number, number]
}

type P3 = [number, number, number]
export interface Box {
  min: P3
  max: P3
}

/** What a part fills, one box for every copy; a wheel has one for each of its spokes. */
export function partBoxes(part: Part): Box[] {
  const all = expanded(part)
  return all.length === 1 ? boxesOf(all[0]!) : all.flatMap(boxesOf)
}

function boxesOf(part: Part): Box[] {
  const { mirror = '' } = part
  // Most timbers and panels already lie along the axes. Their opposite corners give the whole box.
  if (part.shape === 'box' && !part.rotate && !mirror && !part.cut?.length && part.top === undefined) {
    const [w, d, h] = partSize(part)
    const [x, y, z] = part.at ?? [0, 0, 0]
    if (w > 0 && d > 0 && h > 0) {
      return [{ min: [x - w / 2, y - d / 2, z + 0], max: [x + w / 2, y + d / 2, z + h] }]
    }
  }
  const { min, max } = withinCuts(part, boxAround(cornersOf(part).map((p) => turnedPart(part, p))))
  const side = (low: number, high: number, by: number) => (by < 0 ? [-high, -low] : [low, high]) as [number, number]
  return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
    [1, ...(mirror.includes('y') ? [-1] : [])].map((my): Box => {
      const [[west, east], [front, back]] = [side(min[0], max[0], mx), side(min[1], max[1], my)]
      return { min: [west, front, min[2]], max: [east, back, max[2]] }
    }),
  )
}
function boxAround(points: P3[]): Box {
  const box: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  for (const point of points)
    for (const [i, v] of point.entries()) {
      box.min[i] = Math.min(box.min[i]!, v)
      box.max[i] = Math.max(box.max[i]!, v)
    }
  return box
}
/** Of a part with cuts it is still the whole box, but for those of which only the inside stays. */
function withinCuts({ cut = [] }: Part, box: Box): Box {
  for (const one of cut.flatMap(cutSingles)) {
    if (!one.keep) continue
    const own = boxAround(cornersOf(one).map((p) => turnedPart(one, p)))
    const both: Box = {
      min: box.min.map((v, i) => Math.max(v, own.min[i]!)) as P3,
      max: box.max.map((v, i) => Math.min(v, own.max[i]!)) as P3,
    }
    // That nothing is left is told elsewhere.
    if (both.min.every((v, i) => v < both.max[i]!)) box = both
  }
  return box
}

/** The size of a part that has one; a piece brings its own. */
export function partSize(part: Part): P3 {
  return part.size ?? (part.piece === undefined ? undefined : CATALOG[part.piece]?.size) ?? [0.1, 0.1, 0.1]
}

/** Points that a part reaches to, before it is turned and put in its place. */
function cornersOf(part: Part): P3[] {
  const around = ([x, y, z]: P3, w: number, d: number, h: number): P3[] =>
    [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c): P3 => [x + a * w, y + b * d, z + c * h])))
  const { thick = 0.02 } = part
  switch (part.shape) {
    case 'tube': {
      const strip = stripOf(part)
      if (strip) return strip.flat()
      const { closed = false } = part
      const { line: path, size, shares } = tubeOf(part)
      const widest = part.widths || part.foot ? shares : undefined
      const feet = feetOf(part, path)
      const ends = closed || path.length < 2 ? undefined : endWays(part, path)
      return path.flatMap((p, i) => {
        // Round across the direction it goes in, so an upright leg ends where its path does.
        const [a, b] = [path[i - 1] ?? (closed ? path.at(-1)! : p), path[i + 1] ?? (closed ? path[0]! : p)]
        const half = (Math.max(...size) / 2) * (widest?.[i] ?? 1)
        const end = i === 0 ? ends?.[0] : i === path.length - 1 ? ends?.[1] : undefined
        const way = end ?? p.map((_, k) => b[k]! - a[k]!)
        const length = Math.hypot(...way) || 1
        const [along, back, up] = way.map((v) => v / length) as P3
        const level = Math.hypot(along, back)
        // A strip lies on its width as far as it can, as it is drawn: a wide one reaches no deeper than it is high.
        if (Array.isArray(thick) && level > 0.45) {
          const [w, h] = size.map((v) => (v / 2) * (widest?.[i] ?? 1)) as [number, number]
          const [wx, wy] = [Math.abs(back / level) * w, Math.abs(along / level) * w]
          const [hx, hy] = [Math.abs((up * along) / level) * h, Math.abs((up * back) / level) * h]
          return aboveFoot(around(p, wx + hx, wy + hy, level * h), p, half, feet)
        }
        const [x, y, z] = way.map((v) => half * Math.sqrt(Math.max(0, 1 - (v / length) ** 2))) as P3
        return aboveFoot(around(p, x, y, z), p, half, feet)
      })
    }
    case 'outline': {
      const deep = Array.isArray(thick) ? thick[0] : thick
      const { outline = [], smooth } = part
      return ((smooth ? curved(outline, true, 240) : outline) as P2[]).flatMap(([a, b]): P3[] =>
        part.flat
          ? [
              [a, b, 0],
              [a, b, deep],
            ]
          : [
              [a, -deep / 2, b],
              [a, deep / 2, b],
            ],
      )
    }
    case 'sheet': {
      const { rows, thick: cloth } = sheetOf(part)
      return rows.flat().flatMap((p) => around(p, cloth / 2, cloth / 2, cloth / 2))
    }
    case 'hull':
      return part.points ?? []
    case 'body':
      return (part.sections ?? []).flatMap(([z = 0, w = 0, d = 0, x = 0, y = 0]) => around([x, y, z], w / 2, d / 2, 0))
    default: {
      const [w, d, h] = partSize(part)
      const by = part.shape === 'box' || part.shape === 'cylinder' ? Math.max(1, part.top ?? 1) : 1
      return [...around([0, 0, 0], w / 2, d / 2, 0), ...around([0, 0, h], (w / 2) * by, (d / 2) * by, 0)]
    }
  }
}

/** Where a point of a part is in the piece, once the part is turned and in its place. */
export function turnedPart({ at = [0, 0, 0], rotate }: Part, point: P3): P3 {
  const [x, y, z] = tilted(point, rotate)
  return [x + at[0], y + at[1], z + at[2]]
}

/** Turned around x, then y, then z. */
function tilted([x, y, z]: P3, rotate: Part['rotate'] = 0): P3 {
  const [a, b, c] = (typeof rotate === 'number' ? [0, 0, rotate] : rotate).map((deg) => (deg * Math.PI) / 180)
  ;[y, z] = [y * Math.cos(a!) - z * Math.sin(a!), y * Math.sin(a!) + z * Math.cos(a!)]
  ;[x, z] = [x * Math.cos(b!) + z * Math.sin(b!), z * Math.cos(b!) - x * Math.sin(b!)]
  ;[x, y] = [x * Math.cos(c!) - y * Math.sin(c!), x * Math.sin(c!) + y * Math.cos(c!)]
  return [x, y, z]
}
