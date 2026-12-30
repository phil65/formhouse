import type { Place } from '../house/place.js'
import type { Rect } from '../house/schema.js'
import { fail } from '../sandbox/code.js'

export interface Spacing {
  width: number
  depth: number
  turn?: number
  forward?: number
  limit?: number
}

export interface Cell {
  zone: number
  column: number
  row: number
  columns: number
  rows: number
  place: Place
}

/** Space a whole group at a time. When the budget runs out, widen the tightest aisles first. */
export function roomGrid(rects: unknown, spacing: unknown): Cell[] {
  if (
    !Array.isArray(rects) ||
    rects.length > 24 ||
    !rects.every((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[2] > r[0] && r[3] > r[1])
  )
    throw fail('roomGrid needs up to 24 rectangles, e.g. where.zones.map(zone => zone.rect)')
  const keys = ['width', 'depth', 'turn', 'forward', 'limit']
  if (typeof spacing !== 'object' || !spacing || Object.keys(spacing).some((key) => !keys.includes(key)))
    throw fail('roomGrid takes settings with ' + keys.join(', '))
  const { width, depth, turn = 0, forward = 0, limit = 80 } = spacing as Spacing
  if (
    ![width, depth].every((n) => Number.isFinite(n) && n > 0) ||
    ![0, 90, 180, 270].includes(turn) ||
    !Number.isFinite(forward) ||
    !Number.isInteger(limit) ||
    limit < rects.length ||
    limit > 80
  )
    throw fail(
      'roomGrid needs positive width and depth, turn in quarter turns (0, 90, 180, 270), forward in metres and limit from the number of rectangles to 80',
    )
  const across = turn % 180 === 0
  const grids = (rects as Rect[]).map(([x, y, e, n], zone) => {
    const w = e - x,
      d = n - y
    const u = (across ? w : d) / width,
      v = (across ? d : w) / depth
    const count = (span: number) => Math.max(1, Math.min(limit, Math.floor(span)))
    return { zone, x, y, w, d, u, v, columns: count(u), rows: count(v) }
  })
  const density = (n: number, span: number) => (n > 1 ? n / span : -1)
  const tight = (g: (typeof grids)[number]) => Math.max(density(g.columns, g.u), density(g.rows, g.v))
  while (grids.reduce((sum, g) => sum + g.columns * g.rows, 0) > limit) {
    const g = grids.reduce((a, b) => (tight(a) >= tight(b) ? a : b))
    if (density(g.columns, g.u) >= density(g.rows, g.v)) g.columns--
    else g.rows--
  }
  return grids.flatMap(({ zone, x, y, w, d, columns, rows }) =>
    Array.from({ length: columns * rows }, (_, i): Cell => {
      const column = i % columns,
        row = Math.floor(i / columns)
      const [a, b, n, m] = across ? [column, row, columns, rows] : [row, column, rows, columns]
      const dx = turn === 90 ? forward : turn === 270 ? -forward : 0
      const dy = turn === 180 ? forward : turn === 0 ? -forward : 0
      const within: Rect = [
        x + dx + (w * a) / n,
        y + dy + (d * b) / m,
        x + dx + (w * (a + 1)) / n,
        y + dy + (d * (b + 1)) / m,
      ]
      return { zone, column, row, columns, rows, place: { within, center: true, turn } }
    }),
  )
}
