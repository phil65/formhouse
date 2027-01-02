/**
 * Procedural, tileable surface textures: plain pixel arrays, so they need no canvas and no DOM.
 * A texture is near white; the shader multiplies the surface's tint where the alpha channel says so
 * (mortar and joints keep their own color).
 */
import * as THREE from 'three'
import { atOnce, type Steps } from '../steps.js'
import { share } from './shared.js'

/** Texels per side. */
const SIZE = 512

/** What a painter returns for a point: color (sRGB, 0..1), how much the tint counts, relief in metres. */
interface Texel {
  r: number
  g: number
  b: number
  tint: number
  height: number
}

export interface Recipe {
  /** What one repetition covers, metres. */
  size: [number, number]
  roughness: number
  metalness?: number
  /** Strength of the relief; 1 = as steep as the heights say. */
  relief?: number
  /** Degrees the pattern is turned. */
  turn?: number
  /** Large, soft brightness changes that hide the repetition on big areas (0..1). */
  patches?: number
  /** Pile that is darker from the front and light at its rims (0..1): velvet, wool. */
  sheen?: number
  /** The alpha channel cuts holes; the tint counts everywhere. */
  holes?: boolean
  /** Where it runs out it does so evenly, and not between blades and grains: water. */
  even?: boolean
  /** Returns the painter; u, v in 0..1 across the texture, v up. */
  painter: () => (u: number, v: number, out: Texel) => void
}

// Noise -------------------------------------------------------------------------------------------

const ORDER = new Uint16Array(4096)
const RANDOM = new Float32Array(4096)
{
  let state = 20261224
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let i = 0; i < 4096; i++) ORDER[i] = i
  for (let i = 4095; i > 0; i--) {
    const k = Math.floor(next() * (i + 1))
    const swap = ORDER[i]!
    ORDER[i] = ORDER[k]!
    ORDER[k] = swap
  }
  for (let i = 0; i < 4096; i++) RANDOM[i] = next()
}

/** A stable pseudo-random number (0..1) for an integer cell; tables, since textures ask millions of times. */
export function hash(x: number, y: number, seed: number): number {
  return RANDOM[ORDER[(ORDER[(ORDER[seed & 4095]! + x) & 4095]! + y) & 4095]!]!
}

const wrap = (value: number, count: number) => (value >= 0 && value < count ? value : ((value % count) + count) % count)
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low))
  return t * t * (3 - 2 * t)
}

/** Value noise (0..1) that repeats after `nu` x `nv` cells. */
function noise(u: number, v: number, nu: number, nv: number, seed: number): number {
  const x = u * nu
  const y = v * nv
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const x0 = wrap(ix, nu)
  const x1 = wrap(ix + 1, nu)
  const y0 = wrap(iy, nv)
  const y1 = wrap(iy + 1, nv)
  return mix(mix(hash(x0, y0, seed), hash(x1, y0, seed), sx), mix(hash(x0, y1, seed), hash(x1, y1, seed), sx), sy)
}

function fbm(u: number, v: number, nu: number, nv: number, octaves: number, seed: number): number {
  let sum = 0
  let weight = 0.5
  let total = 0
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise(u, v, nu << i, nv << i, seed + i)
    total += weight
    weight /= 2
  }
  return sum / total
}

/** A slowly changing, repeating field, computed on a coarse grid once and read in between. */
function coarse(field: (u: number, v: number) => number, side = 128): (u: number, v: number) => number {
  const values = new Float32Array(side * side)
  for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++, i++) values[i] = field(x / side, y / side)
  return (u, v) => {
    const x = wrap(u, 1) * side
    const y = wrap(v, 1) * side
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const x0 = ix % side
    const x1 = (ix + 1) % side
    const y0 = (iy % side) * side
    const y1 = ((iy + 1) % side) * side
    return mix(mix(values[y0 + x0]!, values[y0 + x1]!, x - ix), mix(values[y1 + x0]!, values[y1 + x1]!, x - ix), y - iy)
  }
}

interface Cell {
  /** Distance to the border between the nearest two points, in cells. */
  edge: number
  /** Random number of the nearest point. */
  id: number
}

/** Voronoi cells around jittered grid points; repeats after nu x nv cells. */
function cells(u: number, v: number, nu: number, nv: number, jitter: number, seed: number, out: Cell): void {
  const x = u * nu
  const y = v * nv
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let near = 9
  let second = 9
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = wrap(ix + dx, nu)
      const cy = wrap(iy + dy, nv)
      const px = ix + dx + 0.5 + (hash(cx, cy, seed) - 0.5) * jitter
      const py = iy + dy + 0.5 + (hash(cx, cy, seed + 1) - 0.5) * jitter
      const distance = (px - x) * (px - x) + (py - y) * (py - y)
      if (distance < near) {
        second = near
        near = distance
        out.id = hash(cx, cy, seed + 2)
      } else if (distance < second) second = distance
    }
  }
  out.edge = Math.sqrt(second) - Math.sqrt(near)
}

// Painters ----------------------------------------------------------------------------------------

function put(out: Texel, r: number, g: number, b: number, tint: number, height: number): void {
  out.r = r
  out.g = g
  out.b = b
  out.tint = tint
  out.height = height
}

/** Wood grain along `along`: 0 = light, 1 = dark. `along` and `across` in 0..1. */
function grain(along: number, across: number, na: number, nc: number, seed: number): number {
  const bend = fbm(along, across, na, nc, 2, seed) * 2.2
  const rings = 0.5 + 0.5 * Math.sin((across * nc * 2 + bend) * Math.PI * 2)
  const fibres = noise(along, across, na * 5, nc * 28, seed + 7)
  return clamp(rings * rings * 0.45 + fibres * 0.5)
}

const woodColor = (out: Texel, dark: number, light: number, height: number) =>
  put(out, light * mix(1, 0.85, dark), light * mix(0.99, 0.79, dark), light * mix(0.97, 0.7, dark), 1, height)

/** Blocks in courses: brick, tiles, paving. */
function blocks(options: {
  columns: number
  rows: number
  /** Size of one repetition, metres. */
  size: [number, number]
  joint: number
  /** Course offset in blocks: 0 = grid, 0.5 = running bond. */
  offset: number
  bevel: number
  /** Differences in brightness between blocks. */
  tones: number
  rough: number
  mortar: [number, number, number]
  seed: number
}): (u: number, v: number, out: Texel) => void {
  const { columns, rows, size, joint, offset, bevel, tones, rough, mortar, seed } = options
  const width = size[0] / columns
  const height = size[1] / rows
  return (u, v, out) => {
    const row = Math.floor(v * rows)
    const x = u * columns + (row % 2) * offset
    const column = Math.floor(x)
    const wobble = (noise(u, v, columns * 8, rows * 6, seed) - 0.5) * rough * 0.004
    const dx = Math.min(x - column, column + 1 - x) * width
    const dy = Math.min(v * rows - row, row + 1 - v * rows) * height
    const inside = Math.min(dx, dy) - joint / 2 + wobble
    const cover = smooth(-0.0008, 0.0014, inside)
    const id = hash(wrap(column, columns), row, seed)
    const fine = fbm(u, v, columns * 12, rows * 10, 3, seed + 3)
    const light = clamp(1 - tones * id + (fine - 0.5) * 0.3 * rough)
    const warm = (hash(wrap(column, columns), row, seed + 9) - 0.5) * tones * 0.35
    put(
      out,
      mix(mortar[0], clamp(light + warm), cover),
      mix(mortar[1], light, cover),
      mix(mortar[2], clamp(light - warm), cover),
      cover,
      smooth(-0.001, bevel, inside) * bevel * 0.8 + fine * rough * 0.0025 * cover,
    )
  }
}

/** Short random strokes (grass blades), drawn into arrays first. */
function strokes(count: number, seed: number): (u: number, v: number, out: Texel) => void {
  const tone = new Float32Array(SIZE * SIZE).fill(0.4)
  const hue = new Float32Array(SIZE * SIZE).fill(0.5)
  let calls = 0
  const rand = () => hash(calls & 4095, calls++ >> 12, seed)
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2
    const length = 9 + rand() * 13
    const x = rand() * SIZE
    const y = rand() * SIZE
    const light = 0.62 + rand() * 0.38
    const color = rand()
    const curl = (rand() - 0.5) * 0.09
    let px = x
    let py = y
    for (let step = 0; step < length; step++) {
      const at = angle + curl * step
      px += Math.cos(at)
      py += Math.sin(at)
      const value = light * (0.62 + 0.38 * (step / length))
      const wide = step < length * 0.6 ? 2 : 1
      for (let k = 0; k < wide; k++) {
        const index = wrap(Math.floor(py), SIZE) * SIZE + wrap(Math.floor(px) + k, SIZE)
        tone[index] = value
        hue[index] = color
      }
    }
  }
  return (u, v, out) => {
    const index = Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)
    const patch = fbm(u, v, 3, 3, 3, seed + 5)
    const light = tone[index]! * (0.88 + patch * 0.24)
    const yellow = (hue[index]! - 0.5) * 0.3 + (patch - 0.5) * 0.25
    put(out, clamp(light * (1 + yellow)), clamp(light * 1.04), clamp(light * (0.9 - yellow * 0.5)), 1, light * 0.02)
  }
}

type Rgbt = [r: number, g: number, b: number, tint: number]

/** The unprinted ground of patterned cloth. */
const CREAM: Rgbt = [0.98, 0.925, 0.81, 0]

const cloth = { warp: true, column: 0, row: 0, light: 1, height: 0 }

/** Plain weave of nu x nv threads (even numbers); fills `cloth`: which thread is on top, light, relief. */
function weave(u: number, v: number, nu: number, nv: number, seed: number): void {
  const x = u * nu
  const y = v * nv
  const column = Math.floor(x)
  const row = Math.floor(y)
  const warp = ((column + row) & 1) === 0
  const across = 2 * (warp ? x - column : y - row) - 1
  const along = 2 * (warp ? y - row : x - column) - 1
  const lift = (1 - across * across) * (1 - 0.6 * along * along)
  // Threads differ, and each gets thicker and thinner on its way.
  const slub = warp ? noise(u, v, nu, 9, seed) : noise(u, v, 9, nv, seed + 1)
  cloth.warp = warp
  cloth.column = column
  cloth.row = row
  cloth.light = 0.7 + 0.2 * lift + 0.1 * slub
  cloth.height = lift * 0.0005
}

/** Printed cloth: `cover` of the pattern in the tint's color on cream, with the weave of `cloth`. */
function print(out: Texel, cover: number, light = cloth.light): void {
  put(
    out,
    mix(CREAM[0], 1, cover) * light,
    mix(CREAM[1], 1, cover) * light,
    mix(CREAM[2], 1, cover) * light,
    cover,
    cloth.height,
  )
}

/** Round spots in a staggered grid of `count` (even) rows; `radius` in rows. */
function spots(u: number, v: number, count: number, radius: number): number {
  const y = v * count
  const row = Math.floor(y)
  const x = u * count + (row % 2) * 0.5
  return 1 - smooth(radius - 0.03, radius + 0.03, Math.hypot(x - Math.floor(x) - 0.5, y - row - 0.5))
}

/** Little roses with leaves and buds on cream, 30 cm wide; four values (Rgbt) per texel. */
function flowers(seed: number): Float32Array {
  const picture = new Float32Array(SIZE * SIZE * 4)
  for (let i = 0; i < picture.length; i++) picture[i] = CREAM[i & 3]!
  const dab = (cx: number, cy: number, reach: number, color: Rgbt, cover: (dx: number, dy: number) => number) => {
    for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const amount = cover(x + 0.5 - cx, y + 0.5 - cy)
        if (amount <= 0) continue
        const at = (wrap(y, SIZE) * SIZE + wrap(x, SIZE)) * 4
        for (let k = 0; k < 4; k++) picture[at + k] = mix(picture[at + k]!, color[k]!, amount)
      }
    }
  }
  const disc = (radius: number) => (dx: number, dy: number) =>
    1 - smooth(radius - 0.8, radius + 0.8, Math.hypot(dx, dy))
  const leaf = (x: number, y: number, angle: number, length: number, color: Rgbt) => {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    dab(x + (cos * length) / 2, y + (sin * length) / 2, length / 2 + 1, color, (dx, dy) => {
      const along = ((dx * cos + dy * sin) * 2) / length
      const across = Math.abs(dy * cos - dx * sin)
      return 1 - smooth(-0.8, 0.8, across - length * 0.24 * (1 - along * along))
    })
  }
  const flower = (x: number, y: number, radius: number, turn: number) => {
    const soft = 1.2 / radius
    const petal: Rgbt = [0, 0, 0, 0]
    dab(x, y, radius + 2, petal, (dx, dy) => {
      const far = Math.hypot(dx, dy) / radius
      if (far > 1.1) return 0
      const edge = 0.74 + 0.26 * Math.abs(Math.cos(2.5 * (Math.atan2(dy, dx) + turn)))
      // Deeper in color towards the middle and in the gaps between the petals.
      const deep = Math.max(1 - smooth(0.25, 1, far), 0.7 * (1 - smooth(0.76, 0.84, edge)))
      petal[0] = mix(1, 0.8, deep)
      petal[1] = petal[2] = mix(0.97, 0.75, deep)
      petal[3] = mix(0.62, 1, deep)
      return 1 - smooth(-soft, soft, far - edge)
    })
    dab(x, y, radius * 0.3, [0.87, 0.68, 0.3, 0], disc(radius * 0.17))
  }
  const green: Rgbt = [0.49, 0.56, 0.39, 0]
  const pale: Rgbt = [0.65, 0.7, 0.53, 0]
  const step = SIZE / 4
  for (let i = 0; i < 16; i++) {
    const random = (k: number) => hash(i, k, seed)
    const column = i % 4
    const x = (column + 0.5 + (random(0) - 0.5) * 0.3) * step
    const y = (Math.floor(i / 4) + (column % 2) * 0.5 + (random(1) - 0.5) * 0.3) * step
    const angle = random(2) * Math.PI * 2
    const large = (i + (i >> 2)) % 2 === 0
    const radius = large ? 34 : 25
    // A stem with a bud at its end, leaves beside the flower.
    const reach = radius + 26
    let bx = x
    let by = y
    for (let k = 0; k <= reach; k++) {
      const at = angle + (k / reach) * 0.7
      bx = x + Math.cos(at) * k
      by = y + Math.sin(at) * k
      dab(bx, by, 3, green, disc(1.3))
    }
    leaf(bx, by, angle + 1.7, 13, pale)
    flower(bx, by, 8, angle)
    for (const turn of [0.55, 2.3, 4.1]) {
      const at = angle + turn
      leaf(
        x + Math.cos(at) * radius * 0.7,
        y + Math.sin(at) * radius * 0.7,
        at + 0.25,
        radius * 1.05,
        turn > 2 && turn < 3 ? pale : green,
      )
    }
    flower(x, y, radius, random(3) * 6)
  }
  return picture
}

const near: Cell = { edge: 0, id: 0 }

/** By their names in `TEXTURES`. */
export const RECIPES: Record<string, Recipe> = {
  plaster: {
    size: [1.6, 1.6],
    roughness: 0.95,
    patches: 0.12,
    painter: () => (u, v, out) => {
      const fine = fbm(u, v, 90, 90, 2, 11)
      const soft = fbm(u, v, 5, 5, 4, 12)
      const light = 0.94 + (fine - 0.5) * 0.1 + (soft - 0.5) * 0.06
      put(out, light, light, light, 1, fine * 0.0035 + soft * 0.002)
    },
  },
  brick: {
    size: [0.96, 0.98],
    roughness: 0.9,
    painter: () =>
      blocks({
        columns: 4,
        rows: 14,
        size: [0.96, 0.98],
        joint: 0.011,
        offset: 0.5,
        bevel: 0.005,
        tones: 0.32,
        rough: 1,
        mortar: [0.79, 0.76, 0.71],
        seed: 21,
      }),
  },
  wood: {
    size: [1.4, 0.5],
    roughness: 0.6,
    painter: () => (u, v, out) => {
      const dark = grain(u, v, 2, 5, 31)
      woodColor(out, dark, 0.95 + 0.05 * fbm(u, v, 2, 3, 2, 35), (1 - dark) * 0.0006)
    },
  },
  planks: {
    size: [2.4, 1.12],
    roughness: 0.72,
    painter: () => (u, v, out) => {
      const row = Math.floor(v * 8)
      const across = v * 8 - row
      const start = hash(row, 0, 41)
      const along = wrap(u + start, 1)
      const board = Math.floor(along * 2)
      const tone = hash(row, board, 42)
      const dark = grain(u, v, 3, 16, 43 + row)
      const gap = Math.min(
        Math.min(across, 1 - across) * 0.14,
        Math.min(along * 2 - board, board + 1 - along * 2) * 1.2,
      )
      const solid = smooth(0.0005, 0.0032, gap)
      woodColor(out, clamp(dark * 0.9 + (1 - solid) * 0.9), (0.8 + tone * 0.2) * mix(0.42, 1, solid), solid * 0.003)
    },
  },
  parquet: {
    size: [1.8, 1.8],
    roughness: 0.5,
    turn: 45,
    painter: () => (u, v, out) => {
      const x = u * 20
      const y = v * 20
      const ix = Math.floor(x)
      const iy = Math.floor(y)
      const step = wrap(ix - iy, 10)
      const flat = step < 5
      // Blocks of 1 x 5 cells, alternately along x and along y.
      const along = flat ? step + (x - ix) : 9 - step + (y - iy)
      const across = flat ? y - iy : x - ix
      const cx = flat ? wrap(ix - step, 20) : ix
      const cy = flat ? iy : wrap(iy - (9 - step), 20)
      const tone = hash(cx, cy, flat ? 51 : 52)
      const dark = flat ? grain(u, v, 4, 24, 53) : grain(v, u, 4, 24, 54)
      const gap = Math.min(across, 1 - across, along, 5 - along)
      const solid = smooth(0, 0.05, gap)
      woodColor(out, clamp(dark * 0.8 + (1 - solid) * 0.6), (0.78 + tone * 0.22) * mix(0.62, 1, solid), solid * 0.001)
    },
  },
  tiles: {
    size: [1.2, 1.2],
    roughness: 0.3,
    painter: () =>
      blocks({
        columns: 4,
        rows: 4,
        size: [1.2, 1.2],
        joint: 0.006,
        offset: 0,
        bevel: 0.004,
        tones: 0.07,
        rough: 0.12,
        mortar: [0.72, 0.7, 0.67],
        seed: 61,
      }),
  },
  rooftiles: {
    size: [1.2, 1.4],
    roughness: 0.82,
    patches: 0.15,
    painter: () => (u, v, out) => {
      const course = Math.floor(v * 4)
      const up = v * 4 - course
      const x = u * 4 + (course % 2) * 0.5
      const column = Math.floor(x)
      const across = x - column
      const tone = hash(wrap(column, 4), course, 71)
      const fine = fbm(u, v, 48, 56, 3, 72)
      // A roll at the left, a trough beside it; the lower edge lies on the course below.
      const roll =
        across < 0.36 ? Math.sin((across / 0.36) * Math.PI) : -0.28 * Math.sin(((across - 0.36) / 0.64) * Math.PI)
      const seam = smooth(0, 0.035, across) * smooth(0, 0.03, 1 - across)
      const shadow = smooth(0, 0.11, 1 - up) * smooth(-0.02, 0.03, up)
      const light = (0.8 + tone * 0.16 + (fine - 0.5) * 0.18 + roll * 0.07) * mix(0.5, 1, seam) * mix(0.34, 1, shadow)
      put(out, clamp(light * 1.02), clamp(light), clamp(light * 0.97), 1, roll * 0.022 + (1 - up) * 0.02 + fine * 0.002)
    },
  },
  stone: {
    size: [1.6, 1.4],
    roughness: 0.92,
    painter: () => (u, v, out) => {
      const bend = (fbm(u, v, 9, 9, 2, 81) - 0.5) * 0.035
      cells(u + bend, v + bend, 6, 10, 0.75, 82, near)
      const cover = smooth(0.05, 0.13, near.edge)
      const fine = fbm(u, v, 40, 40, 4, 83)
      const light = 0.68 + near.id * 0.3 + (fine - 0.5) * 0.3
      const warm = (wrap(near.id * 7.3, 1) - 0.5) * 0.14
      put(
        out,
        mix(0.66, clamp(light + warm), cover),
        mix(0.63, clamp(light), cover),
        mix(0.57, clamp(light - warm), cover),
        cover,
        smooth(0.03, 0.4, near.edge) * 0.022 + fine * 0.007 * cover,
      )
    },
  },
  paving: {
    size: [1.28, 1.28],
    roughness: 0.92,
    patches: 0.1,
    painter: () =>
      blocks({
        columns: 6,
        rows: 8,
        size: [1.28, 1.28],
        joint: 0.012,
        offset: 0.5,
        bevel: 0.014,
        tones: 0.3,
        rough: 1.1,
        mortar: [0.47, 0.44, 0.38],
        seed: 91,
      }),
  },
  gravel: {
    size: [1.1, 1.1],
    roughness: 0.95,
    patches: 0.1,
    painter: () => (u, v, out) => {
      cells(u, v, 44, 44, 0.95, 101, near)
      const dome = smooth(0, 0.5, near.edge)
      const light = (0.55 + near.id * 0.45) * mix(0.5, 1, smooth(0, 0.18, near.edge))
      const warm = (wrap(near.id * 9.1, 1) - 0.5) * 0.1
      put(out, clamp(light + warm), clamp(light), clamp(light - warm), 1, dome * 0.009)
    },
  },
  concrete: {
    size: [2.5, 2.5],
    roughness: 0.9,
    patches: 0.15,
    painter: () => (u, v, out) => {
      const cloud = fbm(u, v, 4, 4, 5, 111)
      const pore = smooth(0.93, 0.99, noise(u, v, 128, 128, 116))
      const light = 0.88 + (cloud - 0.5) * 0.22 - pore * 0.1
      put(out, light, light, light, 1, cloud * 0.003 - pore * 0.004)
    },
  },
  grass: {
    size: [2.2, 2.2],
    roughness: 1,
    relief: 0.45,
    patches: 0.24,
    painter: () => strokes(17000, 121),
  },
  sand: {
    size: [3.6, 3.6],
    roughness: 1,
    relief: 0.5,
    patches: 0.16,
    painter: () => (u, v, out) => {
      const cloud = fbm(u, v, 3, 3, 4, 261)
      // Ripples from the wind, coming and going.
      const ripple = Math.sin((v * 22 + (fbm(u, v, 4, 4, 3, 265) - 0.5) * 7) * Math.PI * 2)
      const blown = smooth(0.42, 0.68, noise(u, v, 4, 4, 269))
      const grains = noise(u, v, 256, 256, 271)
      const light = clamp(0.88 + (cloud - 0.5) * 0.18 + ripple * blown * 0.035 + (grains - 0.5) * 0.14)
      put(out, light, light * 0.99, light * 0.97, 1, ripple * blown * 0.006 + cloud * 0.03 + grains * 0.002)
    },
  },
  snow: {
    size: [3.2, 3.2],
    roughness: 0.85,
    patches: 0.05,
    painter: () => (u, v, out) => {
      const drift = fbm(u, v, 3, 3, 4, 131)
      const crystals = noise(u, v, 256, 256, 137)
      const sparkle = crystals > 0.94 ? 0.04 : 0
      const light = clamp(0.93 + (drift - 0.5) * 0.1 + sparkle)
      put(out, light * 0.985, light * 0.995, clamp(light * 1.02), 1, drift * 0.07 + crystals * 0.0016)
    },
  },
  water: {
    size: [9, 9],
    roughness: 0.4,
    relief: 0.55,
    patches: 0.1,
    even: true,
    painter: () => (u, v, out) => {
      // Waves from two sides, the small ones only here and there.
      const wide = fbm(u, v, 7, 4, 3, 311)
      const small = fbm(u + wide * 0.05, v, 34, 20, 2, 313)
      const wind = smooth(0.35, 0.7, noise(u, v, 3, 3, 317))
      const light = clamp(0.95 + (wide - 0.5) * 0.07 + (small - 0.5) * 0.05 * wind)
      put(out, light, light, light, 1, wide * 0.12 + small * 0.03 * (0.3 + wind))
    },
  },
  metal: {
    size: [0.8, 0.8],
    roughness: 0.38,
    metalness: 0.75,
    painter: () => (u, v, out) => {
      const brush = noise(u, v, 6, 256, 141) * 0.6 + noise(u, v, 20, 128, 142) * 0.4
      const light = 0.9 + brush * 0.1
      put(out, light, light, light, 1, brush * 0.0002)
    },
  },
  bark: {
    size: [0.7, 1.2],
    roughness: 1,
    painter: () => (u, v, out) => {
      const bend = fbm(u, v, 5, 6, 3, 151)
      const ridge = Math.abs(2 * noise(u + bend * 0.12, v, 16, 5, 154) - 1)
      const fine = fbm(u, v, 30, 16, 3, 156)
      const light = 0.62 + smooth(0, 0.6, ridge) * 0.28 + (fine - 0.5) * 0.35
      put(out, clamp(light), clamp(light * 0.98), clamp(light * 0.95), 1, smooth(0, 0.6, ridge) * 0.007 + fine * 0.006)
    },
  },
  fabric: {
    size: [0.3, 0.3],
    roughness: 1,
    painter: () => (u, v, out) => {
      weave(u, v, 72, 72, 171)
      const light = cloth.light * 1.08
      put(out, light, light * 0.99, light * 0.97, 1, cloth.height)
    },
  },
  velvet: {
    size: [0.9, 0.9],
    roughness: 0.9,
    sheen: 1,
    painter: () => {
      const brushed = coarse((u, v) => fbm(u, v, 4, 5, 3, 181))
      return (u, v, out) => {
        const lie = brushed(u, v)
        const pile = noise(u, v, 256, 170, 185)
        const light = 0.86 + (lie - 0.5) * 0.5 + (pile - 0.5) * 0.1
        put(out, light, light, light, 1, pile * 0.0004 + lie * 0.003)
      }
    },
  },
  knit: {
    size: [0.24, 0.24],
    roughness: 1,
    sheen: 0.35,
    painter: () => (u, v, out) => {
      // Columns of V-shaped stitches, 12 mm wide.
      const x = u * 20
      const side = Math.abs(2 * (x - Math.floor(x)) - 1)
      const y = v * 26 - side * 0.85
      const row = Math.floor(y)
      const strand = y - row
      const across = 1 - (2 * side - 1) * (2 * side - 1)
      const round = Math.sqrt(Math.max(0, across * (1 - (2 * strand - 1) * (2 * strand - 1))))
      const ply = 0.5 + 0.5 * Math.sin((strand * 2.2 + side * 2.6) * Math.PI * 2)
      const fuzz = noise(u, v, 170, 170, 191)
      const tone = hash(wrap(Math.floor(x), 20), wrap(row, 26), 192)
      const light = 0.6 + round * 0.32 + (ply - 0.5) * 0.07 * round + (fuzz - 0.5) * 0.12 + tone * 0.06
      put(out, light, light * 0.99, light * 0.97, 1, round * 0.0022 + fuzz * 0.0004)
    },
  },
  leather: {
    size: [0.4, 0.4],
    roughness: 0.42,
    painter: () => {
      const crease = coarse((u, v) => fbm(u, v, 7, 7, 2, 201))
      const worn = coarse((u, v) => fbm(u, v, 3, 3, 3, 206))
      return (u, v, out) => {
        const bend = crease(u, v)
        cells(u + bend * 0.03, v - bend * 0.03, 90, 90, 0.9, 203, near)
        const pebble = smooth(0, 0.4, near.edge)
        const light = 0.76 + pebble * 0.12 + near.id * 0.04 + (worn(u, v) - 0.5) * 0.3
        put(out, light * 1.02, light, light * 0.97, 1, pebble * 0.0005 + bend * 0.002)
      }
    },
  },
  wicker: {
    size: [0.24, 0.24],
    roughness: 0.65,
    painter: () => (u, v, out) => {
      // Strands 7.5 mm high run in front of and behind stakes every 3 cm.
      const y = v * 32
      const row = Math.floor(y)
      const across = 2 * (y - row) - 1
      const round = Math.sqrt(1 - across * across)
      const front = 0.5 + 0.5 * Math.cos((u * 8 + row) * Math.PI)
      const fibre = noise(u, v, 12, 256, 211)
      const tone = hash(row, Math.floor(wrap(u * 8 + row, 8) / 2), 212)
      const light = (0.38 + 0.54 * smooth(0, 0.55, front) * (0.45 + 0.55 * round)) * (0.86 + tone * 0.16) + fibre * 0.07
      put(out, light, light * 0.97, light * 0.9, 1, front * 0.004 + round * 0.0025)
    },
  },
  cane: {
    size: [0.144, 0.144],
    roughness: 0.6,
    holes: true,
    painter: () => (u, v, out) => {
      const x = Math.abs(u * 8 - Math.floor(u * 8) - 0.5)
      const y = Math.abs(v * 8 - Math.floor(v * 8) - 0.5)
      // Pairs of strands upright and level, single ones both ways across.
      const pair = (d: number) => 0.062 - Math.abs(0.5 - d - 0.09)
      const upright = pair(x)
      const level = pair(y)
      const cross = 0.055 - Math.abs(x + y - 0.5) * 0.707
      const inside = Math.max(upright, level, cross)
      const cover = smooth(-0.016, 0.016, inside)
      const top = cross > 0 ? 1 : 0.86
      const light = top * (0.74 + 0.26 * smooth(0, 0.045, inside)) - noise(u, v, 90, 90, 221) * 0.08
      put(out, light, light * 0.98, light * 0.93, cover, smooth(0, 0.05, inside) * 0.0008 + (cross > 0 ? 0.0006 : 0))
    },
  },
  marble: {
    size: [1.2, 1.2],
    roughness: 0.22,
    painter: () => {
      const bend = coarse((u, v) => fbm(u, v, 3, 3, 4, 231), 256)
      const cloud = coarse((u, v) => fbm(u, v, 3, 4, 3, 236))
      const crack = (n: number, wide: number) => 1 - smooth(0, wide, Math.abs(n - 0.5))
      return (u, v, out) => {
        const way = bend(u, v)
        const soft = cloud(u + way * 0.3, v)
        const far = noise(u + way * 0.5, v + way * 0.35, 4, 3, 240)
        // Sharp cracks with a pale haze around them, coming and going.
        const strong = smooth(0.35, 0.6, soft)
        const large = Math.max(crack(far, 0.022) * 0.85, crack(far, 0.12) * 0.22) * strong
        const small = crack(noise(u - way * 0.6, v + way * 0.7, 7, 7, 245), 0.022) * 0.35
        const vein = Math.max(large, small)
        const light = 0.92 + (soft - 0.5) * 0.2
        // Veins stay grey on a dark stone too.
        put(out, mix(light, 0.52, vein), mix(light, 0.52, vein), mix(light, 0.53, vein), 1 - vein * 0.75, 0)
      }
    },
  },
  cork: {
    size: [0.3, 0.3],
    roughness: 0.95,
    painter: () => (u, v, out) => {
      cells(u, v, 52, 52, 1, 251, near)
      const fine = noise(u, v, 128, 128, 255)
      const dark = near.id > 0.9 ? 0.45 : 1
      const light = (0.72 + wrap(near.id * 5.3, 1) * 0.28) * dark * mix(0.8, 1, smooth(0, 0.2, near.edge))
      put(out, light + fine * 0.06, light * 0.97 + fine * 0.05, light * 0.92, 1, dark * 0.0006 + fine * 0.0003)
    },
  },
  checked: {
    size: [0.3, 0.3],
    roughness: 1,
    painter: () => (u, v, out) => {
      weave(u, v, 72, 72, 261)
      // Six threads of a color: squares of 25 mm.
      const thread = cloth.warp ? cloth.column : cloth.row
      print(out, thread % 12 < 6 ? 1 : 0, cloth.light * 1.08)
    },
  },
  stripes: {
    size: [0.3, 0.3],
    roughness: 1,
    painter: () => (u, v, out) => {
      weave(u, v, 72, 72, 271)
      // A wide stripe between two thin ones, every 75 mm.
      const x = Math.abs(u * 4 - Math.floor(u * 4) - 0.5)
      const wide = 1 - smooth(0.185, 0.2, x)
      const thin = 1 - smooth(0.022, 0.034, Math.abs(x - 0.285))
      print(out, Math.max(wide, thin), cloth.light * 1.08)
    },
  },
  dots: {
    size: [0.3, 0.3],
    roughness: 1,
    painter: () => (u, v, out) => {
      weave(u, v, 72, 72, 281)
      print(out, spots(u, v, 10, 0.24), cloth.light * 1.08)
    },
  },
  floral: {
    size: [0.3, 0.3],
    roughness: 1,
    painter: () => {
      const picture = flowers(291)
      return (u, v, out) => {
        weave(u, v, 72, 72, 292)
        const at = (Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)) * 4
        const light = cloth.light * 1.08
        put(
          out,
          picture[at]! * light,
          picture[at + 1]! * light,
          picture[at + 2]! * light,
          picture[at + 3]!,
          cloth.height,
        )
      }
    },
  },
  patchwork: {
    size: [0.6, 0.6],
    roughness: 1,
    painter: () => {
      const picture = flowers(301)
      const blue: Rgbt = [0.55, 0.64, 0.72, 0]
      const green: Rgbt = [0.62, 0.67, 0.52, 0]
      const ochre: Rgbt = [0.87, 0.72, 0.46, 0]
      const full: Rgbt = [1, 1, 1, 1]
      // Ground and pattern of each kind of patch; 1 and 8 have flowers.
      const colors: [Rgbt, Rgbt][] = [
        [full, full],
        [CREAM, full],
        [blue, CREAM],
        [CREAM, full],
        [green, green],
        [full, CREAM],
        [CREAM, full],
        [blue, CREAM],
        [CREAM, full],
        [ochre, ochre],
      ]
      return (u, v, out) => {
        // Patches of 12 cm; no two neighbours are alike.
        const x = u * 5
        const y = v * 5
        const column = Math.floor(x)
        const row = Math.floor(y)
        const kind = ((column + 2 * row) % 5) + (hash(column, row, 302) > 0.5 ? 5 : 0)
        const [ground, ink] = colors[kind]!
        let cover = 0
        if (kind === 2) cover = spots(u, v, 40, 0.18)
        else if (kind === 3) cover = ((x * 5) % 1 < 0.5 ? 0.5 : 0) + ((y * 5) % 1 < 0.5 ? 0.5 : 0)
        else if (kind === 5) cover = spots(u, v, 40, 0.2)
        else if (kind === 6) cover = (x * 7) % 1 < 0.5 ? 1 : 0
        else if (kind === 7) cover = (y * 8) % 1 < 0.35 ? 1 : 0
        const flowery = kind === 8 || kind === 1
        const at = flowery ? (Math.floor(wrap(v * 2, 1) * SIZE) * SIZE + Math.floor(wrap(u * 2, 1) * SIZE)) * 4 : 0
        const fx = Math.min(x - column, column + 1 - x) * 0.12
        const fy = Math.min(y - row, row + 1 - y) * 0.12
        const edge = Math.min(fx, fy)
        const along = fx < fy ? v : u
        // Quilting stitches run beside the seams.
        const stitch = Math.abs(edge - 0.009) < 0.0011 && (along * 75) % 1 < 0.6 ? 1 : 0
        const light = (0.88 + 0.12 * noise(u, v, 150, 150, 303)) * mix(0.62, 1, smooth(0, 0.004, edge))
        const puff = smooth(0, 0.03, edge) * 0.005 - (1 - smooth(0, 0.004, Math.abs(edge - 0.009))) * 0.0012
        const r = flowery ? picture[at]! : ground[0]
        const g = flowery ? picture[at + 1]! : ground[1]
        const b = flowery ? picture[at + 2]! : ground[2]
        const tint = flowery ? picture[at + 3]! : ground[3]
        put(
          out,
          mix(mix(r, ink[0], cover), CREAM[0], stitch) * light,
          mix(mix(g, ink[1], cover), CREAM[1], stitch) * light,
          mix(mix(b, ink[2], cover), CREAM[2], stitch) * light,
          mix(mix(tint, ink[3], cover), CREAM[3], stitch),
          puff,
        )
      }
    },
  },
}

// Pixels and textures -----------------------------------------------------------------------------

/** Color (alpha = how much the tint counts) and normal map of a recipe, RGBA, first row = bottom. */
type Painting = { size: number; color: Uint8Array; normal: Uint8Array }

export function paint(recipe: Recipe): Painting {
  const work = painting(recipe)
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

/** Stops after every few rows, so that something else can happen in between. */
function* painting(recipe: Recipe): Generator<undefined, Painting> {
  const color = new Uint8Array(SIZE * SIZE * 4)
  const height = new Float32Array(SIZE * SIZE)
  const texel: Texel = { r: 0, g: 0, b: 0, tint: 1, height: 0 }
  const painter = recipe.painter()
  for (let y = 0, i = 0; y < SIZE; y++) {
    if (y % 8 === 0) yield
    for (let x = 0; x < SIZE; x++, i++) {
      painter((x + 0.5) / SIZE, (y + 0.5) / SIZE, texel)
      color[i * 4] = clamp(texel.r) * 255
      color[i * 4 + 1] = clamp(texel.g) * 255
      color[i * 4 + 2] = clamp(texel.b) * 255
      color[i * 4 + 3] = clamp(texel.tint) * 255
      height[i] = texel.height
    }
  }
  const normal = yield* normals(height, recipe.size, recipe.relief)
  return { size: SIZE, color, normal }
}

/** Central differences in metres, across the join between two repetitions as well. */
function* normals(height: Float32Array, size: [number, number], relief = 1): Steps<Uint8Array> {
  const normal = new Uint8Array(SIZE * SIZE * 4)
  const strength = relief * SIZE * 0.5
  for (let y = 0, i = 0; y < SIZE; y++) {
    if (y % 32 === 0) yield
    for (let x = 0; x < SIZE; x++, i++) {
      const row = y * SIZE
      const nx = ((height[row + wrap(x - 1, SIZE)]! - height[row + wrap(x + 1, SIZE)]!) * strength) / size[0]
      const ny = ((height[wrap(y - 1, SIZE) * SIZE + x]! - height[wrap(y + 1, SIZE) * SIZE + x]!) * strength) / size[1]
      const length = Math.hypot(nx, ny, 1)
      normal[i * 4] = (nx / length) * 127.5 + 127.5
      normal[i * 4 + 1] = (ny / length) * 127.5 + 127.5
      normal[i * 4 + 2] = (1 / length) * 127.5 + 127.5
      normal[i * 4 + 3] = 255
    }
  }
  return normal
}

/** The first row of a data texture is the bottom of the picture. */
export function paintRelief(
  image: HTMLImageElement,
  size: [number, number],
  depth: number,
  texture: THREE.DataTexture,
): void {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.translate(0, SIZE)
  context.scale(1, -1)
  context.drawImage(image, 0, 0, SIZE, SIZE)
  const { data } = context.getImageData(0, 0, SIZE, SIZE)
  const heights = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < heights.length; i++) heights[i] = (data[4 * i]! * data[4 * i + 3]! * depth) / (255 * 255)
  texture.image = { data: atOnce(normals(heights, size)), width: SIZE, height: SIZE }
  texture.needsUpdate = true
}

/** Repeating, sharp at grazing angles; `size` = what the picture covers in metres. */
export function setUpTexture(texture: THREE.Texture, size: [number, number], turn = 0): void {
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1 / size[0], 1 / size[1])
  texture.rotation = (turn * Math.PI) / 180
  texture.anisotropy = 8
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
}

/** In the place of a picture whose file is not there: a framed cross, as large as the picture would be. */
export function missingPicture(): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y)
      const line = edge < 6 || Math.min(Math.abs(x - y), Math.abs(x + y - size + 1)) < 4
      data.set(line ? [196, 92, 74, 255] : [232, 228, 220, 255], (y * size + x) * 4)
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

interface Textures {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
}

/** Every recipe is painted once, whoever shows it. */
const painted = new Map<Recipe, Textures>()
const waiting: { textures: Textures; work: Generator<undefined, Painting> }[] = []
/** Called when a texture is done: time to draw again. */
export const onPainted = new Set<() => void>()
/** How long the page may be busy with painting at a stretch, ms. */
const STINT = 10

/**
 * The textures of a recipe. In a page they are plain at first and painted between the frames: the house is
 * there at once and gets its bricks and grain a moment later.
 */
export function paintTextures(recipe: Recipe): Textures {
  let textures = painted.get(recipe)
  if (textures) return textures
  textures = {
    map: share(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)),
    normalMap: share(new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)),
  }
  textures.map.colorSpace = THREE.SRGBColorSpace
  for (const texture of [textures.map, textures.normalMap]) {
    setUpTexture(texture, recipe.size, recipe.turn)
    texture.needsUpdate = true
  }
  painted.set(recipe, textures)
  waiting.push({ textures, work: painting(recipe) })
  if (typeof document === 'undefined') finishPainting()
  else if (waiting.length === 1) setTimeout(paintOn)
  return textures
}

/** Paints what is still waiting, now: for pictures that must not show half a house. */
export const finishPainting = (): void => atOnce(paintSteps())

/** The same, step by step. */
export function* paintSteps(): Steps {
  while (waiting.length) {
    paintStep()
    yield
  }
}

function paintOn(): void {
  const until = performance.now() + STINT
  while (waiting.length && performance.now() < until) paintStep()
  if (waiting.length) setTimeout(paintOn)
}

function paintStep(): void {
  const { textures, work } = waiting[0]!
  const step = work.next()
  if (!step.done) return
  waiting.shift()
  const { size, color, normal } = step.value
  for (const [texture, data] of [
    [textures.map, color],
    [textures.normalMap, normal],
  ] as const) {
    // Another size needs another place on the card.
    texture.dispose()
    texture.image = { data, width: size, height: size }
    texture.needsUpdate = true
  }
  for (const listener of onPainted) listener()
}

/** A small sky for reflections in glass, metal and glossy paint. */
export function skyTexture(): THREE.Texture {
  const width = 256
  const height = 128
  const data = new Uint8Array(width * height * 4)
  for (let y = 0, i = 0; y < height; y++) {
    const up = y / height
    for (let x = 0; x < width; x++, i++) {
      const cloud = smooth(0.48, 0.75, fbm(x / width, up, 6, 5, 4, 161)) * smooth(0.5, 0.62, up)
      const sky = smooth(0.49, 0.52, up)
      const high = smooth(0.5, 1, up)
      data[i * 4] = mix(mix(112, 122, up), mix(mix(226, 118, high), 250, cloud), sky)
      data[i * 4 + 1] = mix(mix(108, 124, up), mix(mix(236, 166, high), 252, cloud), sky)
      data[i * 4 + 2] = mix(mix(96, 112, up), mix(mix(244, 216, high), 255, cloud), sky)
      data[i * 4 + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(data, width, height)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/** A room with bright windows for reflections in polished furniture: a sky alone leaves upright faces dull. */
export function roomTexture(): THREE.Texture {
  const width = 256
  const height = 128
  const data = new Uint16Array(width * height * 4)
  const half = THREE.DataUtils.toHalfFloat
  for (let y = 0, i = 0; y < height; y++) {
    const up = (y + 0.5) / height
    const floor = 1 - smooth(0.45, 0.47, up)
    const ceiling = smooth(0.7, 0.74, up)
    for (let x = 0; x < width; x++, i++) {
      // Four windows around, each with a bar in the middle.
      const beside = Math.abs(wrap((x / width) * 4 + 0.2, 1) - 0.5)
      const pane = smooth(0.012, 0.03, beside) * (1 - smooth(0.17, 0.19, beside))
      const window = pane * smooth(0.5, 0.515, up) * (1 - smooth(0.655, 0.67, up))
      const wall = mix(0.34, 0.7, ceiling)
      // Their light lies on the floor: seen from above, upright faces mirror that.
      const pool = pane * smooth(0.12, 0.42, up) * 1.1
      const light = mix(mix(wall, mix(0.3, 0.16, up * 2) + pool, floor), 2.6, window)
      const warm = 0.1 * (1 - window)
      data[i * 4] = half(light * (1 + warm))
      data[i * 4 + 1] = half(light)
      data[i * 4 + 2] = half(light * (1 - warm))
      data[i * 4 + 3] = half(1)
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
