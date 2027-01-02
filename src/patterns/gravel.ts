/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  color: {
    type: 'string',
    format: 'color',
    default: '#b9b2a4',
  },
  grain: {
    type: 'number',
    minimum: 0.008,
    maximum: 0.06,
    default: 0.023,
    description: 'Typical width of a stone in metres',
  },
}

const text: string = `import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = {
  about: 'Loose pebbles, each of its own size and shade, for a path, a drive or a bed',
  roles: ['gravel'],
  tags: ['stone', 'garden'],
} as const

export const options = {
  color: { type: 'string', format: 'color', default: '#b9b2a4' },
  grain: {
    type: 'number',
    minimum: 0.008,
    maximum: 0.06,
    default: 0.023,
    description: 'Typical width of a stone in metres',
  },
} as const

type Point = [number, number]
const SIDE = 20
/** The cells around a stone, the nearest first, as [column, row]. */
const AROUND = Array.from({ length: 49 }, (_, i): Point => [(i % 7) - 3, Math.floor(i / 7) - 3])
  .filter(([a, b]) => a || b)
  .sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d)
const CELL = 32
const ALL = SIDE * CELL
// Laid over the color of the stones: shadow and light, rust and slate.
const shades = ['#000', '#000', '#fff', '#fff', '#8a4f22', '#3f5a78', '#fff', '#5b4632']
const strengths = [0.15, 0.06, 0.34, 0.6, 0.16, 0.13, 0, 0.13]

/** What is left of a stone on its own side of the line halfway to the next one. */
function cut(stone: Point[], [x, y]: Point, gap: number): Point[] {
  const far = Math.hypot(x, y)
  const over = ([a, b]: Point) => (a * x + b * y) / far - far / 2 + gap
  return stone.flatMap((a, i) => {
    const b = stone[(i + 1) % stone.length]!
    const [u, v] = [over(a), over(b)]
    const own: Point[] = u <= 0 ? [a] : []
    if (u > 0 !== v > 0) own.push([a[0] + ((b[0] - a[0]) * u) / (u - v), a[1] + ((b[1] - a[1]) * u) / (u - v)])
    return own
  })
}

/** Round through the middles of its edges. */
function outline(stone: Point[], x: number, y: number): string {
  const corners = stone.map(([a, b]): Point => [Math.round(x + a), Math.round(y + b)])
  const middle = ([a, b]: Point, [u, v]: Point): Point => [Math.round((a + u) / 2), Math.round((b + v) / 2)]
  let [u, v] = middle(corners.at(-1)!, corners[0]!)
  return corners.reduce((path, [a, b], i) => {
    const [c, d] = middle([a, b], corners[(i + 1) % corners.length]!)
    const bend = \`q\${a - u} \${b - v} \${c - u} \${d - v}\`
    u = c
    v = d
    return path + bend
  }, \`M\${u} \${v}\`)
}

export default function gravel(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const middles = Array.from({ length: SIDE * SIDE }, (_, i): Point => [
    (i % SIDE) * CELL + dice.between('x' + i, 2, 30),
    Math.floor(i / SIDE) * CELL + dice.between('y' + i, 2, 30),
  ])
  const paths = shades.map(() => '')
  middles.forEach(([x, y], i) => {
    let stone: Point[] = [
      [-40, -40],
      [40, -40],
      [40, 40],
      [-40, 40],
    ]
    const gap = dice.between('gap' + i, 0.5, 2)
    let reach = Infinity
    for (const [right, down] of AROUND) {
      const [column, row] = [(i % SIDE) + right, Math.floor(i / SIDE) + down]
      // The neighbors go on beyond each edge.
      const [u, v] = [(column + SIDE) % SIDE, (row + SIDE) % SIDE]
      const [a, b] = middles[v * SIDE + u]!
      const next: Point = [a + (column - u) * CELL - x, b + (row - v) * CELL - y]
      if (Math.hypot(...next) / 2 - gap > reach) continue
      stone = cut(stone, next, gap)
      reach = Math.max(...stone.map(([c, d]) => Math.hypot(c, d)))
    }
    const shade = dice.whole('shade' + i, 0, shades.length - 1)
    for (const u of [x - ALL, x, x + ALL])
      for (const v of [y - ALL, y, y + ALL])
        if (u > -50 && u < ALL + 50 && v > -50 && v < ALL + 50) paths[shade] += outline(stone, u, v)
  })
  const whole = \`x="-50" y="-50" width="\${ALL + 100}" height="\${ALL + 100}"\`
  const stones = \`<defs><g id="all">\${paths.map((path, i) => \`<path id="s\${i}" d="\${path}"/>\`).join('')}</g></defs>\`
  const ground = \`<rect width="\${ALL}" height="\${ALL}"\`
  return {
    // Darker towards the rim of each stone, with a fine grit over all of them.
    svg: \`<svg viewBox="0 0 \${ALL} \${ALL}">\${stones}
    <filter id="grit" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".2" numOctaves="2" seed="\${dice.whole('grit', 1, 9999)}" stitchTiles="stitch"/>
    <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.5 0 0 0 -.55"/></filter>
    \${ground} fill="\${set.color}"/>\${ground} opacity=".32"/><use href="#all" fill="\${set.color}"/>
    \${shades.map((shade, i) => \`<use href="#s\${i}" fill="\${shade}" fill-opacity="\${strengths[i]}"/>\`).join('')}
    <use href="#all" fill="none" stroke="#000" stroke-opacity=".07" stroke-width="5"/>
    \${ground} filter="url(#grit)" opacity=".16"/></svg>\`,
    size: [SIDE * set.grain, SIDE * set.grain],
    roughness: 0.95,
    relief: {
      svg: \`<svg viewBox="0 0 \${ALL} \${ALL}">\${stones}
    <filter id="dome" filterUnits="userSpaceOnUse" \${whole} color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="3.5"/></filter>
    <g filter="url(#dome)"><rect \${whole}/><use href="#all" fill="#fff" stroke="#000" stroke-width="3"/></g></svg>\`,
      depth: set.grain * 0.3,
    },
  }
}
`

export default text
