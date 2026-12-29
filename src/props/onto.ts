/** Puts the parts of one piece onto another: they become parts of that one. */
import { exact } from '../house/cuts.js'
import { expanded, repeated } from '../house/expand.js'
import type { Cut, Joint, P2, P3, Part } from '../house/schema.js'

const round = (n: number) => Math.round(n * 1e4) / 1e4 + 0

/** These parts, turned and moved, each with the name of the thing before its own. A mirrored one becomes two or four. */
export function onto(parts: Part[], { id, at, turn }: { id: string; at: P3; turn: number }): Part[] {
  const angle = (turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const turned = (own: Part['rotate']): Pick<Part, 'rotate'> => {
    const [rx, ry, rz] = turnsOf(own)
    // More than a full turn is none: several on each other would come to more than a part may have.
    const way = round((rz + turn) % 360)
    return rx || ry ? { rotate: [rx, ry, way] } : way ? { rotate: way } : {}
  }
  return parts.flatMap((whole, i) => {
    const name = `${id}.${whole.name ?? i + 1}`
    // Copies become parts of their own, and an open ring the line it is where only that can be mirrored.
    const all = whole.mirror && whole.shape === 'ring' ? expanded(whole) : repeated(whole)
    return all.flatMap(copies)

    function copies(part: Part): Part[] {
      const { mirror = '', ...piece } = part
      return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
        [1, ...(mirror.includes('y') ? [-1] : [])].map((my): Part => {
          const { rotate: own, cut, joint, ...one } = mirrored(piece, mx, my)
          const moved = joint && jointOnto(joint, { id, at, turn })
          const [x, y, z] = one.at ?? [0, 0, 0]
          const there: P3 = [round(x * cos - y * sin + at[0]), round(x * sin + y * cos + at[1]), round(z + at[2])]
          return {
            ...one,
            name,
            at: there,
            ...turned(own),
            ...(cut && {
              cut: cut.map(({ rotate, ...hole }): Cut => {
                const [a, b, c] = (hole.at ?? [0, 0, 0]).map((v, k) => v - [x, y, z][k]!) as P3
                const place: P3 = [a * cos - b * sin, a * sin + b * cos, c]
                return { ...hole, at: place.map((v, k) => exact(v + there[k]!)) as P3, ...turned(rotate) }
              }),
            }),
            ...(moved && { joint: moved }),
          }
        }),
      )
    }
  })
}

/** Its joint there. One that lies can't point anywhere but along an axis: what stands askew keeps its lid shut. */
function jointOnto(joint: Joint, { id, at: [x, y, z], turn }: { id: string; at: P3; turn: number }): Joint | undefined {
  const angle = (turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const turned = ([a, b, c]: P3): P3 => [round(a * cos - b * sin), round(a * sin + b * cos), c]
  const { at, axis = 'z', by } = joint
  const name = `${id}.${joint.name}`
  if (by) return { ...joint, name, by: turned(by) }
  if (!at) return undefined
  const [a, b, c] = turned(at)
  const there: Joint = { ...joint, name, at: [round(a + x), round(b + y), round(c + z)] }
  if (axis === 'z') return there
  // Where its line points to now: along x or y, one way or the other.
  const [dx, dy] = turned(axis === 'x' ? [1, 0, 0] : [0, 1, 0])
  if (Math.min(Math.abs(dx), Math.abs(dy)) > 1e-3) return undefined
  return { ...there, axis: Math.abs(dx) > 0.5 ? 'x' : 'y', turn: joint.turn! * Math.sign(dx + dy) }
}

const turnsOf = (rotate: Part['rotate'] = 0): P3 => (typeof rotate === 'number' ? [0, 0, rotate] : rotate)

/** What a mirrored copy is as a part of its own, as `buildObject` draws it. */
function mirrored(part: Part, mx: number, my: number): Part {
  if (mx > 0 && my > 0) return part
  const { path, outline, holes, sections, flat, cut, profile, lines } = part
  const [x, y, z] = part.at ?? [0, 0, 0]
  const [rx, ry, rz] = turnsOf(part.rotate)
  // An outline that stands is as thick to the front as to the back.
  const [other, slopes] = [mx * my < 0, part.shape === 'roof' && part.form === 'shed']
  const back =
    slopes && (part.ridge === 'y' || (!part.ridge && (part.size?.[1] ?? 0) > (part.size?.[0] ?? 0)) ? mx : my) < 0
  const corners = (list: P2[]) => list.map(([a, b]): P2 => [a * mx, flat ? b * my : b])
  return {
    ...part,
    at: [x * mx, y * my, z],
    rotate: [rx * my, ry * mx, rz * mx * my + (back ? 180 : 0)],
    ...(path && { path: path.map(([a, b, c]): P3 => [a * mx, b * my, c]) }),
    ...(part.shape === 'tube' && profile && other && { profile: profile.map(([a, b]): P2 => [1 - a, b]) }),
    ...(lines && { lines: lines.map((one) => one.map(([a, b, c]): P3 => [a * mx, b * my, c])) }),
    ...(outline && { outline: corners(outline) }),
    ...(holes && { holes: holes.map(corners) }),
    ...(sections && { sections: sections.map(([up = 0, w = 0, d = 0, a = 0, b = 0]) => [up, w, d, a * mx, b * my]) }),
    ...(cut && { cut: cut.map((one) => mirrored(one, mx, my) as Cut) }),
  }
}
