/** Small pure formatting, compass, Mermaid, Markdown and JSON Canvas helpers shared by house and scenery views. */
import type { P2, Rect, Side } from './schema.js'

/** Qualitative position of a room or place inside a bounding box, or `full` when it covers almost the whole box. */
export type CompassZone = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'center' | 'full'

export const SIDE_ORDER: readonly Side[] = ['north', 'east', 'south', 'west']
export const SIDE_SHORT: Record<Side, string> = { north: 'N', east: 'E', south: 'S', west: 'W' }

/** Deterministic lexicographic comparator (avoids locale-dependent collation). */
export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Deterministic rounded number with `-0` normalized to `0`. */
export function roundTo(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor + (value >= 0 ? 1e-9 : -1e-9)) / factor + 0
}

/** Numbers as in a file, to a tenth of a millimetre: that is the same in every engine. */
export const rounded = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v)) ?? 'null',
  )

/** Format a number cleanly without trailing decimal zeroes. */
export const fmt = (value: number, digits = 2): string => String(roundTo(value, digits))

/** Qualitative compass sector of a point inside a bounding box `[west, south, east, north]`. */
export function compassPoint([x, y]: P2, [w, s, e, n]: Rect): CompassZone {
  const dx = e - w
  const dy = n - s
  const col = dx < 1e-6 ? 1 : x < w + dx / 3 ? 0 : x > w + (2 * dx) / 3 ? 2 : 1
  const row = dy < 1e-6 ? 1 : y < s + dy / 3 ? 0 : y > s + (2 * dy) / 3 ? 2 : 1
  const table: readonly (readonly CompassZone[])[] = [
    ['SW', 'S', 'SE'],
    ['W', 'center', 'E'],
    ['NW', 'N', 'NE'],
  ]
  return table[row]![col]!
}

/** Qualitative compass sector of a room/box inside a storey or site box; returns `full` when it covers most of it. */
export function compassBox(inner: Rect, outer: Rect): CompassZone {
  const [iw, is, ie, in_] = inner
  const [ow, os, oe, on] = outer
  const [odx, ody] = [oe - ow, on - os]
  if (odx > 1e-6 && ody > 1e-6 && (ie - iw) / odx > 0.75 && (in_ - is) / ody > 0.75) return 'full'
  return compassPoint([(iw + ie) / 2, (is + in_) / 2], outer)
}

/** Group items by key into `{ key, count }` sorted by count descending then key ascending. */
export function countBy<T>(items: readonly T[], keyOf: (item: T) => string): { key: string; count: number }[] {
  const map = new Map<string, number>()
  for (const item of items) {
    const k = keyOf(item)
    map.set(k, (map.get(k) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || cmp(a.key, b.key))
}

/** Compact count summary like `chair×4, table, sofa` with optional cap. */
export function countsLine(items: readonly { key: string; count: number }[], max = 6): string {
  if (!items.length) return ''
  const shown = items.slice(0, max).map(({ key, count }) => (count > 1 ? `${key}×${count}` : key))
  const rest = items.slice(max).reduce((sum, { count }) => sum + count, 0)
  return rest ? `${shown.join(', ')}, +${rest} more` : shown.join(', ')
}

/** Collapse whitespace and truncate a note to one clean line. */
export function shortNote(note: string | undefined, max = 80): string | undefined {
  if (!note) return undefined
  const flat = note.replace(/\s+/g, ' ').trim()
  if (!flat) return undefined
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

// ---------------------------------------------------------------- Mermaid escaping

const MERMAID_RESERVED = new Set([
  'end',
  'subgraph',
  'graph',
  'flowchart',
  'class',
  'classDef',
  'style',
  'click',
  'linkStyle',
  'default',
  'direction',
])

/** Guaranteed-valid, collision-free Mermaid node or subgraph identifier. */
export function mermaidId(prefix: string, raw: string, used: Set<string>): string {
  const cleaned =
    raw
      .replace(/[^A-Za-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'x'
  let base = `${prefix}_${cleaned}`
  if (MERMAID_RESERVED.has(base)) base = `${base}_n`
  let id = base
  let n = 2
  while (used.has(id)) id = `${base}_${n++}`
  used.add(id)
  return id
}

/** Escape one line of text for a double-quoted Mermaid label (`["..."]` or `subgraph id ["..."]`). */
export function mermaidText(text: string): string {
  return text
    .replace(/[\r\n\t\p{Cc}]+/gu, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, "'")
    .trim()
}

/** Escape text for a Mermaid edge label (`-->|"..."|`), additionally avoiding bare pipe characters. */
export function mermaidEdge(text: string): string {
  return mermaidText(text).replace(/\|/g, '/')
}

/** Join multiple lines inside a double-quoted Mermaid node label. */
export const mermaidLines = (lines: readonly string[]): string => lines.filter(Boolean).map(mermaidText).join('<br/>')

// ---------------------------------------------------------------- Markdown escaping

/** Wrap text in Markdown strong emphasis (`**...**`). */
export const mdBold = (text: string): string => `**${text}**`

/** Escape a value for a GitHub-Flavored Markdown table cell. */
export function mdCell(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim()
}

/** Render a GitHub-Flavored Markdown table from headers and rows. */
export function mdTable(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const head = `| ${headers.map(mdCell).join(' | ')} |`
  const sep = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${row.map(mdCell).join(' | ')} |`)
  return [head, sep, ...body].join('\n')
}

// ---------------------------------------------------------------- JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/)

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left'
export type CanvasColor = '1' | '2' | '3' | '4' | '5' | '6' | `#${string}`

export interface CanvasTextNode {
  id: string
  type: 'text'
  x: number
  y: number
  width: number
  height: number
  text: string
  color?: CanvasColor
}

export interface CanvasGroupNode {
  id: string
  type: 'group'
  x: number
  y: number
  width: number
  height: number
  label?: string
  color?: CanvasColor
}

export type CanvasNode = CanvasTextNode | CanvasGroupNode

export interface CanvasEdge {
  id: string
  fromNode: string
  toNode: string
  fromSide?: CanvasSide
  toSide?: CanvasSide
  fromEnd?: 'none' | 'arrow'
  toEnd?: 'none' | 'arrow'
  color?: CanvasColor
  label?: string
}

export interface CanvasDocument {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
}

/** Pick clean exit/entry sides for an edge between two canvas boxes based on their relative center vector. */
export function edgeSides(
  a: Pick<CanvasTextNode, 'x' | 'y' | 'width' | 'height'>,
  b: Pick<CanvasTextNode, 'x' | 'y' | 'width' | 'height'>,
): { fromSide: CanvasSide; toSide: CanvasSide } {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2)
  const dy = b.y + b.height / 2 - (a.y + a.height / 2)
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: 'right', toSide: 'left' } : { fromSide: 'left', toSide: 'right' }
  }
  return dy >= 0 ? { fromSide: 'bottom', toSide: 'top' } : { fromSide: 'top', toSide: 'bottom' }
}

/** Minimum readable canvas card size `[width, height]` estimated from its Markdown text lines. */
export function cardMinSize(text: string, minW = 120, minH = 64, maxW = 300): [number, number] {
  const raw = text.split('\n')
  const longest = raw.reduce((m, line) => Math.max(m, line.replace(/\*\*/g, '').length), 0)
  const width = Math.min(maxW, Math.max(minW, Math.ceil(longest * 7.5) + 32))
  // Estimate wrapped lines using available text columns (~7.5 px per char).
  const cols = Math.max(12, Math.floor((width - 32) / 7.5))
  const visualLines = raw.reduce(
    (sum, line) => sum + Math.max(1, Math.ceil(line.replace(/\*\*/g, '').length / cols)),
    0,
  )
  const height = Math.max(minH, visualLines * 22 + 28)
  return [width, height]
}

/** Push overlapping canvas boxes apart deterministically while preserving relative spatial order and adding `gap` px. */
export function separateBoxes(
  boxes: { x: number; y: number; width: number; height: number }[],
  gap = 24,
  maxPasses = 80,
): void {
  const n = boxes.length
  if (n < 2) return
  for (let pass = 0; pass < maxPasses; pass++) {
    let moved = false
    for (let i = 0; i < n; i++) {
      const a = boxes[i]!
      for (let j = i + 1; j < n; j++) {
        const b = boxes[j]!
        const ox = Math.min(a.x + a.width, b.x + b.width) + gap - Math.max(a.x, b.x)
        if (ox <= 0) continue
        const oy = Math.min(a.y + a.height, b.y + b.height) + gap - Math.max(a.y, b.y)
        if (oy <= 0) continue
        moved = true
        if (ox <= oy) {
          const push = Math.ceil(ox / 2)
          const ac = a.x + a.width / 2
          const bc = b.x + b.width / 2
          if (ac <= bc) {
            a.x -= push
            b.x += ox - push
          } else {
            b.x -= push
            a.x += ox - push
          }
        } else {
          const push = Math.ceil(oy / 2)
          const ac = a.y + a.height / 2
          const bc = b.y + b.height / 2
          if (ac <= bc) {
            a.y -= push
            b.y += oy - push
          } else {
            b.y -= push
            a.y += oy - push
          }
        }
      }
    }
    if (!moved) break
  }
}

/** Serialize a JSON Canvas 1.0 document deterministically. */
export const serializeCanvas = (doc: CanvasDocument, indent = 2): string => JSON.stringify(doc, null, indent)
