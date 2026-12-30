/** The very same stretches of wall for judging the plan and for putting in its doors and windows. */
import type { P2, Rect } from '../../house/schema.js'
import { cm } from '../dice.js'
import type { Division } from './divide.js'

export const OUT = -3
export const FLIGHT = -2
export const HALL = -1
export const DOOR = 1.06

/** Along increasing x or y. Before and after are the neighbours on the low and high side of the line. */
export interface Border {
  axis: 0 | 1
  line: number
  start: number
  end: number
  before: number
  after: number
}
export const length = (s: Border) => cm(s.end - s.start)
export const outside = (s: Border) => s.before === OUT || s.after === OUT
export const which = (s: Border) => Math.max(s.before, s.after)
export const side = (s: Border) => (s.axis === 0 ? (s.before === OUT ? 0 : 2) : s.before === OUT ? 3 : 1)
export const point = (s: Border, t: number): P2 => (s.axis === 0 ? [t, s.line] : [s.line, t])

interface Face {
  start: number
  end: number
  id: number
  high: boolean
}

export function bordersOf({ hall, rooms }: Division, stairs: boolean): Border[] {
  const borders: Border[] = []
  for (const axis of [0, 1] as const) {
    const lines = new Map<number, Face[]>()
    function add(rect: Rect, id: number) {
      for (const high of [true, false]) {
        const line = rect[1 - axis + (high ? 0 : 2)]!
        let faces = lines.get(line)
        if (!faces) lines.set(line, (faces = []))
        faces.push({ start: rect[axis], end: rect[axis + 2]!, id, high })
      }
    }
    hall.forEach((rect, i) => add(rect, stairs && !i ? FLIGHT : HALL))
    rooms.forEach(add)
    for (const [line, faces] of lines) {
      const cuts = [...new Set(faces.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
      for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1]!,
          end = cuts[i]!
        let before = OUT,
          after = OUT
        for (const face of faces)
          if (face.start <= start && face.end >= end) {
            if (face.high) after = face.id
            else before = face.id
          }
        if (before === after || (before < 0 && after < 0 && before !== OUT && after !== OUT)) continue
        const last = borders.at(-1)
        if (
          last &&
          last.axis === axis &&
          last.line === line &&
          last.end === start &&
          last.before === before &&
          last.after === after
        )
          last.end = end
        else borders.push({ axis, line, start, end, before, after })
      }
    }
  }
  return borders
}

export interface Bay {
  box: Rect
  size: number
  across: number
  deep: number
  faces: number[]
  hall?: Border
}

export interface Layout extends Division {
  borders: Border[]
  bays: Bay[]
  links: Border[]
  circulation: number
}

export function layoutOf(floor: Division, stairs: boolean): Layout {
  const borders = bordersOf(floor, stairs)
  const links = borders.filter((s) => Math.min(s.before, s.after) >= HALL && length(s) >= DOOR)
  let circulation = 0
  for (const [x, y, u, v] of floor.hall) circulation += (u - x) * (v - y)
  const bays = floor.rooms.map((box, i) => {
    const [x, y, u, v] = box
    let across = u - x - 0.12,
      deep = v - y - 0.12
    const faces: number[] = []
    for (const s of borders)
      if (which(s) === i && outside(s)) {
        if (length(s) >= 1.12) faces.push(side(s))
        if (s.axis === 0) deep -= (0.08 * length(s)) / (u - x)
        else across -= (0.08 * length(s)) / (v - y)
      }
    const hall = links.find((s) => which(s) === i && Math.min(s.before, s.after) === HALL)
    return { box, size: across * deep, across, deep, faces, hall }
  })
  return { ...floor, borders, bays, links, circulation }
}
