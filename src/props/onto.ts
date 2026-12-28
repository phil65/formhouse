/** Puts the parts of one piece onto another: they become parts of that one. */
import type { P2, P3, Part } from '../house/schema.js'

const round = (n: number) => Math.round(n * 1e4) / 1e4 + 0

/** These parts, turned and moved, each with the name of the thing before its own. A mirrored one becomes two or four. */
export function onto(parts: Part[], { id, at, turn }: { id: string; at: P3; turn: number }): Part[] {
  const angle = (turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return parts.flatMap((part, i) => {
    const { mirror = '', ...piece } = part
    const name = `${id}.${part.name ?? i + 1}`
    return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my): Part => {
        const { rotate: own, ...one } = mirrored(piece, mx, my)
        const [x, y, z] = one.at ?? [0, 0, 0]
        const [rx, ry, rz] = turnsOf(own)
        // More than a full turn is none: several on each other would come to more than a part may have.
        const way = round((rz + turn) % 360)
        const rotate: Part['rotate'] = rx || ry ? [rx, ry, way] : way
        return {
          ...one,
          name,
          at: [round(x * cos - y * sin + at[0]), round(x * sin + y * cos + at[1]), round(z + at[2])],
          ...(rotate === 0 ? {} : { rotate }),
        }
      }),
    )
  })
}

const turnsOf = (rotate: Part['rotate'] = 0): P3 => (typeof rotate === 'number' ? [0, 0, rotate] : rotate)

/** What a mirrored copy is as a part of its own, as `buildObject` draws it. */
function mirrored(part: Part, mx: number, my: number): Part {
  if (mx > 0 && my > 0) return part
  const { path, outline, holes, sections, flat } = part
  const [x, y, z] = part.at ?? [0, 0, 0]
  const [rx, ry, rz] = turnsOf(part.rotate)
  // An outline that stands is as thick to the front as to the back.
  const corners = (list: P2[]) => list.map(([a, b]): P2 => [a * mx, flat ? b * my : b])
  return {
    ...part,
    at: [x * mx, y * my, z],
    rotate: [rx * my, ry * mx, rz * mx * my],
    ...(path && { path: path.map(([a, b, c]): P3 => [a * mx, b * my, c]) }),
    ...(outline && { outline: corners(outline) }),
    ...(holes && { holes: holes.map(corners) }),
    ...(sections && { sections: sections.map(([up = 0, w = 0, d = 0, a = 0, b = 0]) => [up, w, d, a * mx, b * my]) }),
  }
}
