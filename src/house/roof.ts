import { bounds, floorElevation } from './plan.js'
import type { Floor, House, P2, Rect, Roof, RoofItem } from './schema.js'

/** The underside of one roof slope: z = c + gx * x + gy * y. */
export interface RoofPlane {
  gx: number
  gy: number
  c: number
  /** For what is laid on it: metres along the slopes below it that its own, as wide as it is, does not have. */
  below?: number
}

export const ROOF_THICKNESS = 0.25

/** Roofs with a ridge from one gable to the other. */
export const hasRidge = ({ type }: Pick<Roof, 'type'>): boolean =>
  type === 'gable' || type === 'gambrel' || type === 'barrel'
/** Roofs that are steep at the eaves and flatter above. */
export const isKinked = ({ type }: Pick<Roof, 'type'>): boolean => type === 'mansard' || type === 'gambrel'
/** Those of several slopes above each other. */
const isBent = (roof: Pick<Roof, 'type'>): boolean => isKinked(roof) || roof.type === 'barrel'

const STEEP = 70
const KINK = 2.2
/** How far a steep roof comes down over its walls. */
const DROP = 0.25
/** Degrees that one slope of a barrel roof takes. */
const FACET = 8
/** Degrees at the eaves of a barrel roof, at least. */
const FLATTEST = 5
const round = (n: number) => Math.round(n * 100) / 100
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)

/** From the eaves to the middle, where it is highest. */
function halfSpan(roof: Roof): number {
  const [w, s, e, n] = roof.rect
  if (roof.type === 'mansard') return Math.min(e - w, n - s) / 2
  return (roofRidge(roof) === 'x' ? n - s : e - w) / 2
}

/** Where a mansard or gambrel roof turns flatter: how far in from the eaves, and how high above them. */
export function kinkOf(roof: Roof): P2 {
  const steep = tan(roof.steep ?? STEEP)
  const high = roof.kink ?? Math.min(KINK, 0.45 * halfSpan(roof) * steep)
  return [high / steep, high]
}

/** The corners of a slope from the eaves up, as [metres in from the eaves, metres above them]. */
function profileOf(roof: Roof): P2[] {
  const half = halfSpan(roof)
  if (roof.type !== 'barrel') {
    const [at, high] = kinkOf(roof)
    return [[0, 0], [at, high], [half, high + (half - at) * tan(roof.pitch)]] // prettier-ignore
  }
  // A part of a circle that begins as steep as the pitch.
  const pitch = Math.max(roof.pitch, FLATTEST)
  const radius = half / Math.sin((pitch * Math.PI) / 180)
  const count = Math.ceil(pitch / FACET)
  return Array.from({ length: count + 1 }, (_, i): P2 => {
    const angle = (pitch * (1 - i / count) * Math.PI) / 180
    return [half - radius * Math.sin(angle), radius * (Math.cos(angle) - Math.cos((pitch * Math.PI) / 180))]
  })
}

/** What is wrong with the two parts of a mansard or gambrel roof, or with a round one. */
export function roofFault(roof: Roof): [string, 'kink' | 'pitch'] | undefined {
  if (roof.type === 'barrel' && roof.pitch < FLATTEST)
    return [`a barrel roof is round from ${FLATTEST} degrees at the eaves on (60 is usual), got ${roof.pitch}: give it more, or take type "flat"`, 'pitch'] // prettier-ignore
  if (!isKinked(roof)) return undefined
  const { pitch, steep = STEEP } = roof
  if (pitch >= steep)
    return [`pitch is that of its upper part and has to be less than the ${steep} degrees of the lower one (steep), got ${pitch}`, 'pitch'] // prettier-ignore
  const [[at, high], half] = [kinkOf(roof), halfSpan(roof)]
  if (at < half - 0.1) return undefined
  const most = Math.floor((half - 0.1) * tan(steep) * 100) / 100
  return [`its lower part would go on beyond the middle: with ${steep} degrees over ${round(2 * half)} m kink is at most ${most}, got ${high}`, 'kink'] // prettier-ignore
}

function bentPlanes(roof: Roof): RoofPlane[] {
  const [w, s, e, n] = roof.rect
  const profile = profileOf(roof)
  const over = steepOverhang(roof)
  const sides = roof.type === 'mansard' ? 'snwe' : roofRidge(roof) === 'x' ? 'sn' : 'we'
  let below = 0
  let last = 0
  return profile.slice(1).flatMap(([to, high], i): RoofPlane[] => {
    const [from, low] = profile[i]!
    const g = (high - low) / (to - from)
    if (i) below += (from + over) * (last - Math.hypot(1, g))
    last = Math.hypot(1, g)
    const c = roof.eaves + low - g * from
    if (g < 1e-9) return [{ gx: 0, gy: 0, c }]
    return [
      ...(sides.includes('s') ? [{ gx: 0, gy: g, c: c - g * s, below }, { gx: 0, gy: -g, c: c + g * n, below }] : []), // prettier-ignore
      ...(sides.includes('w') ? [{ gx: g, gy: 0, c: c - g * w, below }, { gx: -g, gy: 0, c: c + g * e, below }] : []), // prettier-ignore
    ]
  })
}

/** The overhang at the eaves of a roof that is steep there: a wide one would hang far down in front of the windows. */
function steepOverhang(roof: Roof): number {
  const [[from, low], [to, high]] = profileOf(roof) as [P2, P2]
  return Math.min(roof.overhang, (DROP * (to - from)) / (high - low))
}

/** The slopes; the roof's underside is the lowest of them at every point. */
export function roofPlanes(roof: Roof): RoofPlane[] {
  if (isBent(roof)) return bentPlanes(roof)
  const [w, s, e, n] = roof.rect
  const t = roof.type === 'flat' ? 0 : Math.tan((roof.pitch * Math.PI) / 180)
  // Without a pitch all slopes would be the same one.
  if (t < 1e-9) return [{ gx: 0, gy: 0, c: roof.eaves }]
  const south = { gx: 0, gy: t, c: roof.eaves - t * s }
  const north = { gx: 0, gy: -t, c: roof.eaves + t * n }
  const west = { gx: t, gy: 0, c: roof.eaves - t * w }
  const east = { gx: -t, gy: 0, c: roof.eaves + t * e }
  switch (roof.type) {
    case 'shed':
      return [{ south, north, west, east }[roof.fall ?? 'south']]
    case 'hip':
      return [south, north, west, east]
    default:
      return roofRidge(roof) === 'x' ? [south, north] : [west, east]
  }
}

export function roofRidge(roof: Roof): 'x' | 'y' {
  const [w, s, e, n] = roof.rect
  return roof.ridge ?? (e - w >= n - s ? 'x' : 'y')
}

export function planeHeight(plane: RoofPlane, x: number, y: number): number {
  return plane.c + plane.gx * x + plane.gy * y
}

/** Height of the roof's underside above the ground. */
export function roofHeight(roof: Roof, x: number, y: number): number {
  return Math.min(...roofPlanes(roof).map((p) => planeHeight(p, x, y)))
}

/** Highest roof underside over a point inside a roof's footprint; undefined under the open sky. */
export function roofAt(house: House, x: number, y: number, slack = 0.02): number | undefined {
  let top: number | undefined
  for (const roof of house.roofs) {
    const [w, s, e, n] = roof.rect
    if (x < w - slack || x > e + slack || y < s - slack || y > n + slack) continue
    top = Math.max(top ?? -Infinity, roofHeight(roof, x, y))
  }
  return top
}

/** Footprint with the overhang. */
export function roofFootprint(roof: Roof): Rect {
  const [w, s, e, n] = roof.rect
  const o = roof.overhang
  if (!isBent(roof)) return [w - o, s - o, e + o, n + o]
  const eaves = steepOverhang(roof)
  if (roof.type === 'mansard') return [w - eaves, s - eaves, e + eaves, n + eaves]
  return roofRidge(roof) === 'x' ? [w - o, s - eaves, e + o, n + eaves] : [w - eaves, s - o, e + eaves, n + o]
}

/** The outline of every slope on the plan (counter-clockwise, overhang included). */
export function roofPolygons(roof: Roof): { plane: RoofPlane; outline: P2[] }[] {
  const planes = roofPlanes(roof)
  const [w, s, e, n] = roofFootprint(roof)
  return planes
    .map((plane) => {
      let outline: P2[] = [
        [w, s],
        [e, s],
        [e, n],
        [w, n],
      ]
      for (const other of planes) {
        if (other !== plane) outline = clip(outline, (p) => planeHeight(other, ...p) - planeHeight(plane, ...p))
      }
      return { plane, outline }
    })
    .filter(({ outline }) => outline.length >= 3)
}

/** Keeps the part of a convex polygon where the (linear) `inside` is not negative. */
export function clip(polygon: P2[], inside: (p: P2) => number): P2[] {
  const out: P2[] = []
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!
    const da = inside(a)
    const db = inside(b)
    if (da >= 0) out.push(a)
    if (da * db < 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  })
  return out
}

/** What a thing on a roof covers, seen from above: a chimney stands upright, the others lie on the slope. */
export function roofItemBounds(roof: Roof, item: RoofItem): Rect {
  const [x, y] = item.position
  if (item.type === 'chimney') {
    const [w, d] = item.size
    return [x - w / 2, y - d / 2, x + w / 2, y + d / 2]
  }
  const corners = itemCorners(item, planeUnder(roof, item.position))
  const [xs, ys] = [corners.map((p) => p[0]), corners.map((p) => p[1])]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** The slope at a point. */
const planeUnder = (roof: Roof, [x, y]: P2): RoofPlane =>
  roofPlanes(roof).reduce((a, b) => (planeHeight(b, x, y) < planeHeight(a, x, y) ? b : a))

function itemCorners({ position: [x, y], size }: RoofItem, plane: RoofPlane): P2[] {
  const steep = Math.hypot(plane.gx, plane.gy)
  const up: P2 = steep < 1e-9 ? [0, 1] : [plane.gx / steep, plane.gy / steep]
  const side: P2 = [up[1], -up[0]]
  const [half, rise] = [size[0] / 2, size[1] / 2 / Math.hypot(1, steep)]
  return [-1, 1].flatMap((a) =>
    [-1, 1].map((b): P2 => [x + a * side[0] * half + b * up[0] * rise, y + a * side[1] * half + b * up[1] * rise]),
  )
}

/** How far a skylight or solar panel sticks out over a ridge/hip or past the roof edge (metres). */
export function roofItemOverhang(roof: Roof, item: RoofItem): { ridge: number; edge: number } {
  const plane = planeUnder(roof, item.position)
  const [w, s, e, n] = roofFootprint(roof)
  let ridge = 0
  let edge = 0
  for (const [cx, cy] of itemCorners(item, plane)) {
    ridge = Math.max(ridge, planeHeight(plane, cx, cy) - roofHeight(roof, cx, cy))
    edge = Math.max(edge, w - cx, cx - e, s - cy, cy - n)
  }
  return { ridge, edge }
}

/** The floor a roof lies over, going by its height: the highest one that begins below its eaves. */
export const floorUnder = (roof: Roof, elevations: number[]): number =>
  elevations.findLastIndex((elevation) => elevation <= roof.eaves + 0.05)

/**
 * After a floor was taken out: what lay over it comes down onto the walls of the one below, what lies over higher ones
 * goes with them. Changes the roofs of `house`; the ids of those that moved.
 */
export function lowerRoofs(before: House, house: House, gone: Floor): string[] {
  const [old, now] = [before, house].map((one) => one.floors.map((floor) => floorElevation(one, floor.id))) as [
    number[],
    number[],
  ]
  const index = before.floors.findIndex((floor) => floor.id === gone.id)
  const below = house.floors[index - 1]
  return house.roofs.flatMap((roof) => {
    const over = floorUnder(roof, old)
    let { eaves } = roof
    if (over > index) eaves += now[over - 1]! - old[over]!
    else if (over === index && below && coversRoom(roof, gone)) {
      // As far above the walls as it was; one that began lower than the ceiling lies on them.
      const above = Math.max(0, eaves - (old[index]! + gone.height))
      eaves = Math.min(eaves, now[index - 1]! + below.height + above)
    }
    eaves = Math.round(eaves * 100) / 100
    if (Math.abs(eaves - roof.eaves) < 0.005) return []
    roof.eaves = eaves
    return [roof.id]
  })
}

/** Whether a roof lies over a room of a floor, more than over the thickness of its walls. */
function coversRoom(roof: Roof, floor: Floor): boolean {
  const [w, s, e, n] = roof.rect
  return floor.rooms.some((room) => {
    const [x0, y0, x1, y1] = bounds(room.outline)
    return Math.min(e, x1) - Math.max(w, x0) > 0.5 && Math.min(n, y1) - Math.max(s, y0) > 0.5
  })
}

/** Shifts eaves of roofs that sit over `floorIndex` (or over unpinned floors above it) when that floor's height changes; their ids. */
export function shiftRoofsForFloor(
  roofs: Roof[],
  oldElevs: number[],
  newElevs: number[],
  floorIndex: number,
  delta: number,
): string[] {
  const shifted: string[] = []
  const round2 = (v: number) => Math.round(v * 100) / 100 + 0
  for (const roof of roofs) {
    const over = floorUnder(roof, oldElevs)
    if (over < floorIndex) continue
    // In a flat the floor itself goes up, too: all storeys below it are as high.
    const shift = newElevs[over]! - oldElevs[over]! + (over === floorIndex ? delta : 0)
    if (Math.abs(shift) < 1e-6) continue
    roof.eaves = round2(roof.eaves + shift)
    shifted.push(roof.id)
  }
  return shifted
}
