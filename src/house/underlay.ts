/** Pictures that lie to scale under a floor or on the plot, to draw over. */
import type { House, P2, Underlay } from './schema.js'

/** How much of it shows when it doesn't say. */
export const UNDERLAY_OPACITY = 0.6

/** Width and height in metres: its own, or what its material covers. */
export function underlaySize(house: House, { size, surface }: Underlay): P2 {
  if (size) return size
  return Object.hasOwn(house.materials, surface) ? house.materials[surface]!.size : [1, 1]
}

/** Two points of a picture and what is known about them. */
export interface Fit {
  /** Width and height of the picture in which the points were measured, in pixels or any other unit. */
  picture: P2
  /** Counted from its upper left corner, to the right and down. */
  points: [P2, P2]
  /** Where they are on the plan, … */
  onto?: [P2, P2]
  /** … or only how far they are apart. */
  metres?: number
}

/** How a picture has to lie so that two of its points come to where they belong; with `metres` only its size. */
export function fitUnderlay({ picture: [width, height], points: [a, b], onto, metres }: Fit) {
  const step: P2 = [b[0] - a[0], a[1] - b[1]]
  const across = onto && ([onto[1][0] - onto[0][0], onto[1][1] - onto[0][1]] as const)
  const scale = (across ? Math.hypot(...across) : metres!) / Math.hypot(...step)
  const size: P2 = [round(width * scale, 1000), round(height * scale, 1000)]
  if (!across) return { size }
  const turn = Math.atan2(across[1], across[0]) - Math.atan2(step[1], step[0])
  // From the first point to the middle.
  const [x, y] = [(width / 2 - a[0]) * scale, (a[1] - height / 2) * scale]
  const position: P2 = [
    round(onto[0][0] + x * Math.cos(turn) - y * Math.sin(turn), 1000),
    round(onto[0][1] + x * Math.sin(turn) + y * Math.cos(turn), 1000),
  ]
  const degrees = round((turn * 180) / Math.PI, 100)
  return { size, position, rotation: degrees > 180 ? degrees - 360 : degrees <= -180 ? degrees + 360 : degrees }
}

const round = (value: number, by: number) => Math.round(value * by) / by + 0

/** What `fitUnderlay` needs, out of what somebody wrote; throws with what is wrong. */
export function readFit({ picture, points, onto, metres }: Record<string, unknown>): Fit {
  const isPoint = (value: unknown): value is P2 =>
    Array.isArray(value) && value.length === 2 && value.every((one) => Number.isFinite(one))
  const isPair = (value: unknown): value is [P2, P2] =>
    Array.isArray(value) && value.length === 2 && value.every(isPoint) && String(value[0]) !== String(value[1])
  if (!isPoint(picture) || !(picture[0] > 0 && picture[1] > 0)) {
    throw new Error('picture must be [width, height] of the picture in pixels, as you measured the points')
  }
  if (!isPair(points)) throw new Error('points must be two different points of the picture, [[x, y], [x, y]] in pixels')
  if (isPair(onto)) return { picture, points, onto }
  if (onto === undefined && typeof metres === 'number' && metres > 0 && Number.isFinite(metres))
    return { picture, points, metres }
  throw new Error(
    'onto must be where the two points are on the plan, [[x, y], [x, y]] in metres; or metres, how far apart',
  )
}
