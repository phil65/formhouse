/** Furniture of the catalog with doors and drawers, and what is behind them. */
import { DRESSER_LEG, freezerOf, type Front, frontsOf } from '../../house/fronts.js'
import type { Surface } from '../../house/schema.js'
import { BRASS, type Builder, DARK, gloss, type Kit, shade, type Skin, spread, STEEL } from './kit.js'

type Range = [number, number]

/** Where a front is, in three's directions: its middle, its lower edge and its size. */
const placeOf = ({ box: { min, max } }: Front) => ({
  x: (min[0] + max[0]) / 2,
  y: min[2],
  wide: max[0] - min[0],
  tall: max[2] - min[2],
})

/** Draws each door or drawer, so that it moves where the thing opens, then goes on with what stands still. */
function onEach(
  k: Kit,
  { fronts, isOpen }: { fronts: Front[]; isOpen: boolean },
  draw: (front: Front, i: number) => void,
): void {
  for (const [i, front] of fronts.entries()) {
    k.hang(isOpen ? front.joint : undefined)
    draw(front, i)
  }
  k.hang()
}

/** Whether there is something behind the doors, and else one block that nobody looks into. */
function opened(k: Kit) {
  const { fronts, open } = frontsOf(k.object)
  return { fronts, isOpen: open && !k.isShut }
}

/** A box that is open to the front: two sides, a back, a floor and a top. */
function carcass(k: Kit, skin: Skin, [x0, x1]: Range, [y0, y1]: Range, [z0, z1]: Range, board: number): void {
  const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0]
  const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
  for (const side of [x0 + board / 2, x1 - board / 2]) k.box(skin, [board, h, d], [side, y0, z])
  for (const y of [y0, y1 - board]) k.box(skin, [w - 2 * board, board, d], [x, y, z])
  k.box(skin, [w - 2 * board, h - 2 * board, board / 2], [x, y0 + board, z0 + board / 4])
}

const CLOTHES = ['#5d6f8a', '#e4ddd0', '#8c4a3f', '#3f4a45', '#c9b28a', '#7d8f7a', '#ddd6cf', '#4a4458']

/** A rail from side to side with some clothes on it, under a shelf. */
function rail(k: Kit, [x0, x1]: Range, y: number, z: number, deep: number): void {
  k.box(k.surface, [x1 - x0, 0.02, deep], [(x0 + x1) / 2, y + 0.06, z])
  k.bar(STEEL, [x0, y, z], [x1, y, z], 0.012)
  const count = Math.floor((x1 - x0) / 0.11)
  for (const [i, x] of spread(count, x0 + 0.08, x1 - 0.08).entries()) {
    // Not from end to end: somebody has taken something out.
    if (i % 5 === 3) continue
    const long = Math.min(y - 0.2, 0.75 + (i % 3) * 0.13)
    k.box(CLOTHES[i % CLOTHES.length]!, [0.035, long, deep * 0.72], [x, y - 0.03 - long, z], { r: 0.012 })
  }
}

/** Boards one above the other. */
function shelves(k: Kit, [x0, x1]: Range, [y0, y1]: Range, z: number, deep: number): void {
  const count = Math.max(1, Math.round((y1 - y0) / 0.36))
  for (let i = 1; i < count; i++) {
    const y = y0 + ((y1 - y0) * i) / count
    k.box(k.surface, [x1 - x0, 0.02, deep], [(x0 + x1) / 2, y, z])
    k.box(CLOTHES[(i * 3) % CLOTHES.length]!, [0.28, 0.1, 0.3], [x0 + 0.2, y + 0.02, z], { r: 0.02 })
  }
}

export const CUPBOARDS: Record<string, Builder> = {
  wardrobe(k) {
    const { w, d, h, surface, accent } = k
    const { fronts, isOpen } = opened(k)
    k.box(shade(surface, 0.7), [w - 0.06, 0.07, d - 0.06], [0, 0, -0.01])
    if (isOpen) {
      const board = 0.018
      const [left, right] = [0.01 - w / 2, w / 2 - 0.01]
      const [low, high] = [0.07, h - 0.05]
      const [back, front] = [-d / 2, d / 2 - 0.03]
      carcass(k, surface, [left, right], [low, high], [back, front], board)
      // Between every two doors a wall: clothes behind the first pair, shelves behind the next.
      const walls = fronts.slice(0, -1).flatMap(({ box }, i) => (i % 2 ? box.max[0] + 0.005 : []))
      for (const x of walls) k.box(surface, [board, high - low, front - back], [x, low, (front + back) / 2])
      const [deep, middle] = [front - back - 0.03, (front + back) / 2]
      for (const [i, x] of [left, ...walls].entries()) {
        const room: Range = [x + board / 2, (walls[i] ?? right) - board / 2]
        if (i % 2) shelves(k, room, [low, high], middle, deep)
        else rail(k, room, high - 0.32, middle, deep)
      }
    } else k.box(surface, [w - 0.02, h - 0.12, d - 0.03], [0, 0.07, -0.015], { r: 0.008 })
    k.box(accent, [w, 0.05, d], [0, h - 0.05, 0], { r: 0.012 })
    k.box(accent, [w, 0.03, d - 0.01], [0, 0.06, -0.005], { r: 0.01 })
    const z = d / 2 - 0.03
    onEach(k, { fronts, isOpen }, (front, i) => {
      const { x, y, wide, tall } = placeOf(front)
      k.box(surface, [wide, tall, 0.022], [x, y, z + 0.011], { r: 0.006 })
      // Raised panels.
      for (const [low, part] of [
        [0.06, 0.52],
        [0.64, 0.3],
      ] as const) {
        k.box(shade(surface, 1.03), [wide - 0.12, tall * part, 0.012], [x, y + tall * low, z + 0.024], { r: 0.006 })
      }
      const side = i % 2 ? -1 : 1
      k.box(accent, [0.014, 0.14, 0.016], [x + side * (wide / 2 - 0.027), h * 0.46, z + 0.034], { r: 0.006 })
    })
  },

  dresser(k) {
    const { w, d, h, surface } = k
    const { fronts, isOpen } = opened(k)
    const leg = DRESSER_LEG
    k.box(surface, [w, 0.03, d], [0, h - 0.03, 0], { r: 0.012 })
    if (isOpen) {
      const [back, front] = [0.01 - d / 2, d / 2 - 0.034]
      carcass(k, surface, [0.02 - w / 2, w / 2 - 0.02], [leg, h - 0.03], [back, front], 0.018)
      frames(k, fronts, [leg, h - 0.03], [back, front])
    } else k.box(surface, [w - 0.04, h - leg - 0.03, d - 0.04], [0, leg, -0.01], { r: 0.008 })
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) k.rod(surface, 0.014, 0.024, leg, [x * (w / 2 - 0.07), 0, z * (d / 2 - 0.07)])
    }
    const z = d / 2 - 0.024
    onEach(k, { fronts, isOpen }, (front) => {
      const { x, y, wide, tall } = placeOf(front)
      k.box(surface, [wide, tall, 0.02], [x, y, z], { r: 0.006 })
      for (const at of wide > 0.386 ? [-0.24, 0.24] : [0]) {
        k.ball(BRASS, 0.014, [x + at * (wide + 0.014), y + tall / 2 + 0.003, z + 0.022], { fine: 8 })
      }
      if (isOpen) tray(k, surface, [x, y + 0.015], [wide - 0.03, tall * 0.7], [0.03 - d / 2, z - 0.01])
    })
  },

  stove(k) {
    const { w, d, h, surface, accent } = k
    const { fronts, isOpen } = opened(k)
    const body = gloss(surface)
    k.box(DARK, [w - 0.03, 0.08, d - 0.08], [0, 0, -0.02])
    if (isOpen) oven(k, body, fronts[0]!)
    else k.box(body, [w - 0.004, h - 0.1, d - 0.04], [0, 0.08, -0.02], { r: 0.008 })
    k.box(gloss(accent), [w, 0.022, d], [0, h - 0.022, 0], { r: 0.008 })
    plates(k, accent)
    const z = d / 2 - 0.04
    k.box(gloss(shade(surface, 0.92)), [w - 0.01, 0.12, 0.03], [0, h - 0.15, z + 0.012], { r: 0.008 })
    for (const x of spread(5, -w * 0.36, w * 0.36)) {
      k.rod(gloss(accent), 0.02, 0.017, 0.022, [x, h - 0.09, z + 0.024], { rot: [Math.PI / 2, 0, 0], sides: 12 })
    }
    k.box(body, [w - 0.01, 0.1, 0.024], [0, 0.09, z + 0.01], { r: 0.008 })
    onEach(k, { fronts, isOpen }, (front) => {
      const { y, wide, tall } = placeOf(front)
      k.box(body, [wide, tall, 0.026], [0, y, z + 0.01], { r: 0.01 })
      k.box(gloss('#23211f'), [w * 0.72, h * 0.32, 0.006], [0, y + 0.06, z + 0.023], { r: 0.002 })
      if (isOpen) k.box(gloss('#23211f'), [w * 0.76, h * 0.38, 0.004], [0, y + 0.05, z - 0.004])
      k.bar(STEEL, [-w * 0.38, y + h * 0.47, z + 0.036], [w * 0.38, y + h * 0.47, z + 0.036], 0.009)
    })
  },

  fridge(k) {
    const { w, d, h, surface } = k
    const { fronts, isOpen } = opened(k)
    const [body, inner] = [gloss(surface), gloss(shade(surface, 0.9))]
    const split = freezerOf(h)
    k.box(DARK, [w - 0.06, 0.05, d - 0.08], [0, 0, -0.02])
    if (isOpen) cold(k, inner, split)
    else k.box(inner, [w - 0.006, h - 0.04, d - 0.07], [0, 0.04, -0.035], { r: 0.015 })
    const z = d / 2 - 0.03
    onEach(k, { fronts, isOpen }, (front, i) => {
      const { y, wide, tall } = placeOf(front)
      k.box(body, [wide, tall, 0.055], [0, y, z], { r: 0.022 })
      const x = -w / 2 + 0.06
      const [low, high] = i ? [split - 0.38, split - 0.08] : [split + 0.12, split + 0.5]
      k.bar(STEEL, [x, low, z + 0.045], [x, high, z + 0.045], 0.01)
      if (i) return
      notes(k, z + 0.0285)
      // For bottles and jars, on its inner side.
      if (isOpen) for (const share of [0.08, 0.45]) doorShelf(k, inner, y + tall * share, z - 0.0275)
    })
  },
}

/** What a front has behind it when it is a drawer: a floor, two sides and a back, open at the top. */
function tray(k: Kit, skin: Skin, [x, y]: Range, [wide, tall]: Range, [back, front]: Range): void {
  const [deep, z] = [front - back, (front + back) / 2]
  k.box(skin, [wide, 0.01, deep], [x, y, z])
  for (const side of [-1, 1]) k.box(skin, [0.012, tall, deep], [x + side * (wide / 2 - 0.006), y, z])
  k.box(skin, [wide, tall, 0.012], [x, y, back + 0.006])
}

/** Boards behind the gaps between drawers: under each row and between the columns. */
function frames(k: Kit, fronts: Front[], [low, high]: Range, [back, front]: Range): void {
  const [deep, z] = [front - back, (front + back) / 2]
  const places = fronts.map(placeOf)
  for (const y of new Set(places.map((one) => one.y))) {
    if (y - low > 0.05) k.box(k.surface, [k.w - 0.06, 0.01, deep], [0, y - 0.012, z])
  }
  for (const [x, wide] of new Map(places.map((one) => [one.x, one.wide]))) {
    const edge = x + wide / 2 + 0.007
    if (edge < k.w / 2 - 0.05) k.box(k.surface, [0.01, high - low, deep], [edge, low, z])
  }
}

/** The hot plates and their rings. */
function plates(k: Kit, accent: Surface): void {
  const { w, d, h } = k
  for (const [x, z, r] of [
    [-0.24, 0.2, 0.17],
    [0.24, 0.2, 0.13],
    [-0.24, -0.22, 0.13],
    [0.24, -0.22, 0.17],
  ] as const) {
    const radius = r * w
    for (const [size, color] of [
      [1, '#9c9a96'],
      [0.92, accent],
      [0.62, '#8f4438'],
      [0.55, accent],
    ] as const) {
      k.rod(color, radius * size, radius * size, 0.002 + (1 - size) * 0.004, [x * w, h, z * d], { sides: 26 })
    }
  }
}

/** The body of a stove around its oven, with a rack and a tray in it. */
function oven(k: Kit, body: Skin, door: Front): void {
  const { w, d, h } = k
  const { y, tall } = placeOf(door)
  const [back, front] = [-d / 2, d / 2 - 0.04]
  const [deep, z] = [front - back, (front + back) / 2]
  const [low, high] = [y + 0.04, y + tall - 0.03]
  const wide = w - 0.004
  k.box(body, [wide, low - 0.08, deep], [0, 0.08, z])
  k.box(body, [wide, h - 0.02 - high, deep], [0, high, z])
  const side = 0.05
  for (const x of [-1, 1]) k.box(body, [side, high - low, deep], [x * (wide / 2 - side / 2), low, z])
  k.box(body, [wide - 2 * side, high - low, 0.03], [0, low, back + 0.015])
  // Enamel, a little inside the front.
  const inner = wide - 2 * side
  carcass(k, '#4b4846', [-inner / 2, inner / 2], [low, high], [back + 0.03, front - 0.01], 0.008)
  for (const share of [0.3, 0.62]) {
    const at = low + (high - low) * share
    for (const bar of spread(7, back + 0.08, front - 0.05)) {
      k.box(STEEL, [inner - 0.02, 0.005, 0.005], [0, at, bar])
    }
  }
  k.box(DARK, [inner - 0.05, 0.02, deep * 0.7], [0, low + (high - low) * 0.3 + 0.006, z], { r: 0.006 })
}

/** The inside of a fridge over that of its freezer, with some food. */
function cold(k: Kit, skin: Skin, split: number): void {
  const { w, d, h } = k
  const half = (w - 0.006) / 2
  const [back, front] = [-d / 2, d / 2 - 0.07]
  const [z, deep] = [(front + back) / 2, front - back - 0.08]
  const board = 0.035
  const low = h > 1.2 ? split : 0.04
  carcass(k, skin, [-half, half], [low, h], [back, front], board)
  const count = Math.max(2, Math.round((h - low) / 0.3))
  const wide = 2 * (half - board)
  for (let i = 1; i < count; i++) {
    const y = low + ((h - low) * i) / count
    k.box('#dfe9ec', [wide, 0.01, deep], [0, y, z])
    k.box(['#e8c25a', '#b9563f', '#7f9a5b'][i % 3]!, [0.13, 0.07, 0.1], [-wide * 0.24, y + 0.01, z + 0.03], { r: 0.01 })
    k.rod(['#f3efe4', '#9db7c4'][i % 2]!, 0.035, 0.03, 0.13, [wide * 0.2, y + 0.01, z + 0.05])
  }
  if (h <= 1.2) return
  carcass(k, skin, [-half, half], [0.04, split], [back, front], board)
  for (const share of [0.36, 0.68]) k.box('#dfe9ec', [wide, 0.12, deep], [0, 0.04 + (split - 0.04) * share - 0.06, z])
}

function doorShelf(k: Kit, skin: Skin, y: number, z: number): void {
  const wide = k.w - 0.14
  k.box(skin, [wide, 0.012, 0.08], [0, y, z - 0.04])
  k.box(skin, [wide, 0.06, 0.008], [0, y, z - 0.076])
  for (const [i, x] of [-0.3, -0.12, 0.1].entries()) {
    k.rod(['#6f8f5a', '#c9d6da', '#a8452f'][i]!, 0.028, 0.022, 0.2, [x * wide, y + 0.012, z - 0.04], { sides: 10 })
  }
}

/** Notes and magnets. */
function notes(k: Kit, face: number): void {
  const { w, h } = k
  k.box('#fff6c9', [0.1, 0.1, 0.002], [w * 0.14, h * 0.7, face], { rot: [0, 0, 0.06] })
  k.box('#cfe3ea', [0.12, 0.15, 0.002], [-w * 0.1, h * 0.65, face], { rot: [0, 0, -0.05] })
  k.box('#f2b9a6', [0.08, 0.08, 0.002], [w * 0.22, h * 0.61, face], { rot: [0, 0, -0.12] })
  k.ball('#b3322f', 0.012, [w * 0.14, h * 0.7 + 0.09, face], { fine: 6 })
  k.ball('#3e6b4a', 0.012, [-w * 0.1, h * 0.65 + 0.14, face], { fine: 6 })
  k.ball('#d9a441', 0.012, [w * 0.22, h * 0.61 + 0.07, face], { fine: 6 })
}
