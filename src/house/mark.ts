/** What lies inside a line the person has drawn around something in their picture, in words for the agent. */
import { CATALOG } from './catalog.js'
import { find } from './find.js'
import { area, bounds, floorElevation, wallDirection } from './plan.js'
import type { House, P2, View, P3 } from './schema.js'

/** A point inside the line: what is there (null = the ground outside), and where. */
export interface MarkedSpot {
  id: string | null
  at: P3
}

const n = (value: number) => String(Math.round(value * 10) / 10)
const span = (values: number[]) => [Math.min(...values), Math.max(...values)] as const

/** `whole`: the ids of things that are inside with their middle, not only with an edge. */
export function describeMark(house: House, view: View, spots: MarkedSpot[], whole: ReadonlySet<string>): string[] {
  const enough = Math.max(2, spots.length * 0.04)
  const things = new Map<string, number>()
  const rooms = new Map<string, number>()
  const walls = new Map<string, P3[]>()
  const roofs = new Map<string, P2[]>()
  const ground: P2[] = []
  const add = <T>(map: Map<string, T[]>, id: string, value: T) => map.set(id, [...(map.get(id) ?? []), value])
  const count = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1)
  for (const { id, at } of spots) {
    const flat: P2 = [at[0], at[1]]
    const found = id === null ? undefined : find(house, id)
    // The rest of the building a flat is in.
    if (!found && at[2] > 0.3) continue
    if (!found || found.kind === 'room' || found.kind === 'zone') {
      ground.push(flat)
      count(rooms, found?.id ?? 'the garden')
    } else if (found.kind === 'wall') add(walls, found.id, at)
    else if (found.kind === 'opening') {
      add(walls, found.wall.id, at)
      count(things, found.id)
    } else if (found.kind === 'roof') add(roofs, found.id, flat)
    else count(things, found.id)
  }

  const lines: string[] = []
  const named = [...things].sort((a, b) => b[1] - a[1]).filter(([id, hits]) => whole.has(id) || hits >= enough)
  if (ground.length >= enough) {
    // What stands there hides the floor beneath it.
    for (const [id] of named) {
      const found = find(house, id, 'object')
      const stands = CATALOG[found?.item.type ?? '']?.stands
      if (found && whole.has(id) && stands !== 'hung' && stands !== 'ceiling') ground.push(found.item.position)
    }
    const outline = hull(ground)
    const [w, s, e, north] = bounds(outline)
    const where = [...rooms].sort((a, b) => b[1] - a[1]).filter(([, hits]) => hits >= enough)
    const corners = outline.map(([x, y]) => `[${n(x)}, ${n(y)}]`).join(', ')
    lines.push(
      `on the floor or ground${where.length ? ` (${where.map(([id]) => id).join(', ')})` : ''}: outline [${corners}], ${n(e - w)} x ${n(north - s)} m, ${n(area(outline))} m²`,
    )
  }
  for (const [id, points] of walls) {
    const { item: wall, floor } = find(house, id, 'wall')!
    const [dx, dy] = wallDirection(wall)
    const [from, to] = span(points.map(([x, y]) => (x - wall.from[0]) * dx + (y - wall.from[1]) * dy))
    const [low, high] = span(points.map(([, , z]) => z - floorElevation(house, floor.id)))
    // Only its top edge, where the house is cut open.
    if (points.length < enough || high - low < 0.15) continue
    lines.push(
      `on the wall ${id}: ${n(from)} to ${n(to)} m along it (as \`at\`), ${n(low)} to ${n(high)} m above the floor`,
    )
  }
  for (const [id, points] of roofs) {
    if (points.length < enough) continue
    const [w, s, e, north] = bounds(points)
    lines.push(`on the roof ${id}: x ${n(w)} to ${n(e)}, y ${n(s)} to ${n(north)}`)
  }
  if (named.length)
    lines.push(`things in it: ${named.map(([id]) => (whole.has(id) ? id : `${id} (a part)`)).join(', ')}`)
  return [`seen in the view "${view}"`, ...lines]
}

/** The outline around points, counter-clockwise, with few corners. */
function hull(points: P2[]): P2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: P2[]) => {
    const out: P2[] = []
    for (const p of list) {
      while (out.length > 1 && cross(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop()
      out.push(p)
    }
    return out.slice(0, -1)
  }
  const outline = [...half(sorted), ...half(sorted.reverse())]
  while (outline.length > 8) {
    const loss = outline.map((p, i) => cross(outline.at(i - 1)!, p, outline[(i + 1) % outline.length]!))
    outline.splice(loss.indexOf(Math.min(...loss)), 1)
  }
  return outline
}

/** A point inside the line around a piece on the bench: the part there ('' = one without a name, null = beside the piece), in the piece's metres. */
export interface PieceSpot {
  part: string | null
  at: P3
}

const cm = (value: number) => String(Math.round(value * 100) / 100)

/** The same for the cabinet maker. `whole`: the parts that are inside with their middle. */
export function describePieceMark(spots: PieceSpot[], whole: ReadonlySet<string>): string[] {
  const enough = Math.max(2, spots.length * 0.04)
  const region = (points: P3[]) =>
    (['x', 'y', 'z'] as const)
      .map((axis, i) => {
        const [from, to] = span(points.map((p) => p[i]!))
        return `${axis} ${cm(from)} to ${cm(to)}`
      })
      .join(', ')
  const parts = new Map<string, PieceSpot[]>()
  for (const spot of spots) if (spot.part !== null) parts.set(spot.part, [...(parts.get(spot.part) ?? []), spot])
  const named = [...parts]
    .filter(([name, inside]) => whole.has(name) || inside.length >= enough)
    .sort((a, b) => b[1].length - a[1].length)
  const lines: string[] = []
  if (named.length) {
    lines.push(
      `parts in it: ${named.map(([name]) => (!name ? 'a part without a name' : whole.has(name) ? name : `${name} (a piece of it)`)).join(', ')}`,
    )
    lines.push(`the surface seen in it: ${region(named.flatMap(([, inside]) => inside.map((spot) => spot.at)))}`)
  }
  const beside = spots.filter((spot) => spot.part === null)
  if (beside.length > spots.length * 0.3)
    lines.push(`empty space in it, level with the middle of the piece: ${region(beside.map((spot) => spot.at))}`)
  return [...lines, 'metres; x right, y back, z up']
}

/** The same for a pattern. `spots` lie on its tiles side by side, from the top left of the first; `box`: the viewBox. */
export function describePatternMark(
  spots: { element: string | null; at: P2 }[],
  [left, top, width, height]: readonly [number, number, number, number],
): string[] {
  const names = new Set(spots.flatMap((spot) => spot.element ?? []))
  const along = (values: number[], start: number, size: number) => {
    const [from, to] = span(values)
    if (to - from >= size) return null
    const first = start + from - Math.floor(from / size) * size
    return { text: `${n(first)} to ${n(first + to - from)}`, over: first + to - from > start + size }
  }
  const x = along(
    spots.map(({ at }) => at[0]),
    left,
    width,
  )
  const y = along(
    spots.map(({ at }) => at[1]),
    top,
    height,
  )
  const over = x?.over || y?.over ? ' (past the edge of the tile it goes on at the opposite one)' : ''
  return [
    `in the viewBox: x ${x?.text ?? 'all of it'}, y ${y?.text ?? 'all of it'}${over}`,
    ...(names.size ? [`elements in it: ${[...names].slice(0, 12).join('; ')}`] : []),
  ]
}
