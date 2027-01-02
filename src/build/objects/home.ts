/** Lamps, pictures, fireplaces and everything else that makes a room a home; and the pets. */
import { grid } from '../../house/fronts.js'
import * as THREE from 'three'
import { flightOf } from '../../house/stairs.js'
import type { P2 } from '../../house/schema.js'
import { blend, BRASS, type Builder, DARK, gloss, type Kit, leaf, shade, shine, spread, type V3 } from './kit.js'

/** A flame standing on `at`: a bright drop in a warmer one. */
export function flame(k: Kit, color: string, at: V3, height: number, power = k.power): void {
  if (k.off) return
  const drop = (r: number, h: number): [number, number][] => [
    [0, 0],
    [r * 0.75, h * 0.14],
    [r, h * 0.32],
    [r * 0.62, h * 0.62],
    [0, h],
  ]
  k.lathe(shine(color, power * 1.1), drop(height * 0.24, height), at, { sides: 8 })
}

/** The same profile as a smooth curve through its points. */
const rounded = (profile: [number, number][], steps: number): [number, number][] =>
  new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)))
    .getPoints(steps)
    .map(({ x, y }) => [Math.max(x, 0), y])

/** Stairs around a corner, back beside themselves or around a pole. */
function turning(k: Kit): void {
  const { h, surface } = k
  const flight = flightOf(k.object)
  const { length, bend, round, pivot, edge, tread } = flight
  const steps = Math.max(3, Math.round(h / 0.18))
  const rise = h / steps
  const run = length / steps
  const thick = round ? 0.05 : 0.036
  const at = ([x, y]: P2, z: number): V3 => [x, z, -y]
  for (let i = 0; i < steps; i++) {
    const y = (i + 1) * rise
    // Each lies a little under the next one.
    k.cutout(surface, tread(Math.max(0, i * run - 0.02), (i + 1) * run), thick, [0, y - thick / 2, 0], {
      rot: [-Math.PI / 2, 0, 0],
    })
    if (round) continue
    const [a, b] = edge(i * run)
    const middle: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    k.box('#f3ecdf', [Math.hypot(b[0] - a[0], b[1] - a[1]), rise - 0.03, 0.016], at(middle, y - rise), {
      rot: [0, Math.atan2(b[1] - a[1], b[0] - a[0]), 0],
    })
  }
  const heightAt = (s: number) => Math.min(h, (s / run + 1) * rise)
  const [rod, rail] = round ? [k.accent, surface] : [surface, surface]
  const banister = (points: { s: number; p: P2 }[]) => {
    for (const { s, p } of points) k.bar(rod, at(p, heightAt(s) - 0.03), at(p, heightAt(s) + 0.88), 0.011)
    k.tube(
      rail,
      points.map(({ s, p }) => at(p, heightAt(s) + 0.88)),
      0.024,
    )
  }
  const row = (from: number, to: number, where: (s: number) => P2, apart: number) => {
    const count = Math.round((to - from) / apart)
    if (count < 1) return
    const all = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
    banister(all.map((s) => ({ s, p: where(s) })))
  }
  if (round) {
    k.bar(rod, [0, 0, 0], [0, h + 0.95, 0], 0.055, 0.055, 16)
    k.ball(rail, 0.07, [0, h + 0.97, 0])
    row(run * 0.5, length - run * 0.3, (s) => edge(s)[1].map((n) => n * 0.965) as P2, run / 2)
    return
  }
  const [x, z] = at(pivot!, 0).filter((_, i) => i !== 1) as [number, number]
  k.box(surface, [0.09, heightAt(bend[1]) + 1, 0.09], [x, 0, z], { r: 0.008 })
  // Beside each other the lower flight has the upper one as its wall.
  if (k.object.type !== 'windingstairs') row(0.03, bend[0], (s) => edge(s)[0], 0.13)
  row(bend[1], length - 0.03, (s) => edge(s)[0], 0.13)
}

/** Light switches and sockets: as many frames side by side as fit. */
const plates = (k: Kit, inner: (x: number, r: number) => void): void => {
  const count = Math.max(1, Math.round(k.w / k.h))
  const wide = k.w / count
  k.box(gloss(k.surface), [k.w, k.h, k.d * 0.6], [0, 0, -k.d * 0.2], { r: 0.003 })
  for (let i = 0; i < count; i++) inner((i + 0.5) * wide - k.w / 2, Math.min(wide, k.h) / 2)
}

/** Logs with flames unless it is off, `w` wide, standing on `at`. */
function fire(k: Kit, w: number, h: number, at: V3): void {
  const [x, y, z] = at
  k.bar('#5a3b28', [x - w * 0.42, y + 0.045, z + 0.05], [x + w * 0.4, y + 0.045, z + 0.02], 0.04)
  k.bar('#6b4830', [x - w * 0.36, y + 0.045, z - 0.06], [x + w * 0.42, y + 0.045, z - 0.05], 0.038)
  k.bar('#4a3021', [x - w * 0.3, y + 0.11, z - 0.03], [x + w * 0.3, y + 0.12, z + 0.03], 0.036)
  if (k.off) return
  for (const [dx, dz, size] of [
    [-0.24, 0, 0.62],
    [-0.08, 0.03, 1],
    [0.1, -0.03, 0.82],
    [0.25, 0.01, 0.55],
  ] as const) {
    k.lathe(
      shine(k.accent, k.power),
      [
        [0, 0],
        [w * 0.1 * size, h * 0.12],
        [w * 0.115 * size, h * 0.28 * size],
        [w * 0.06 * size, h * 0.66 * size],
        [0, h * size],
      ],
      [x + dx * w, y + 0.06, z + dz],
      { sides: 7, stretch: [1, 0.7] },
    )
    k.lathe(
      shine('#ffe08a', k.power * 1.15),
      [
        [0, 0],
        [w * 0.06 * size, h * 0.12],
        [w * 0.05 * size, h * 0.28 * size],
        [0, h * 0.55 * size],
      ],
      [x + dx * w, y + 0.07, z + dz + w * 0.05],
      { sides: 7, stretch: [1, 0.7] },
    )
  }
  k.light(k.accent, [x, y + h * 0.7, z + 0.3], 1.4, 5)
}

/** Raised ceramic tiles on a wall that faces `turn`; bottom left corner at x, y of the local wall. */
function tileWall(k: Kit, color: string, w: number, h: number, size: number, at: V3, turn: number): void {
  const [columns, rows] = grid([w, h], [size, size], 2000)
  const [tw, th] = [w / columns, h / rows]
  const depth = 0.016
  const inset = 0.014
  const data: number[] = []
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < rows; r++) {
      const [x0, y0] = [-w / 2 + c * tw + 0.003, r * th + 0.003]
      const [x1, y1] = [x0 + tw - 0.006, y0 + th - 0.006]
      const low = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ] as const
      const top = [
        [x0 + inset, y0 + inset],
        [x1 - inset, y0 + inset],
        [x1 - inset, y1 - inset],
        [x0 + inset, y1 - inset],
      ] as const
      const quad = (a: V3, b: V3, c2: V3, d: V3) => data.push(...a, ...b, ...c2, ...a, ...c2, ...d)
      quad([...top[0], depth], [...top[1], depth], [...top[2], depth], [...top[3], depth])
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        quad([...low[i]!, 0], [...low[j]!, 0], [...top[j]!, depth], [...top[i]!, depth])
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data), 3))
  geometry.computeVertexNormals()
  k.add(gloss(color), geometry, at, [0, turn, 0])
}

export const HOME: Record<string, Builder> = {
  socket(k) {
    plates(k, (x, r) => {
      const [y, z] = [k.h / 2, k.d * 0.1]
      k.bar(gloss(k.surface), [x, y, z], [x, y, z + k.d * 0.35], r * 0.68, r * 0.68, 20)
      k.bar('#d9d5ca', [x, y, z], [x, y, z + k.d * 0.38], r * 0.55, r * 0.55, 20)
      for (const side of [-1, 1])
        k.bar(DARK, [x + side * r * 0.24, y, z], [x + side * r * 0.24, y, z + k.d * 0.41], r * 0.07)
    })
  },
  lightswitch(k) {
    plates(k, (x, r) =>
      k.box(gloss(k.surface), [r * 1.4, r * 1.4, k.d * 0.45], [x, k.h / 2 - r * 0.7, k.d * 0.2], {
        r: 0.003,
        rot: [0.05, 0, 0],
      }),
    )
  },
  lampoutlet(k) {
    k.rod(gloss(k.surface), k.w * 0.38, k.w / 2, k.h, [0, -k.h, 0], { sides: 18 })
    for (const [x, color] of [
      [-0.12, '#6b4a2f'],
      [0.12, '#3f74b8'],
    ] as const)
      k.bar(color, [x * k.w, -k.h, 0], [x * 2.2 * k.w, -k.h - 0.035, 0], 0.003)
  },
  fusebox(k) {
    const { w, d, h, surface } = k
    k.box(surface, [w, h, d * 0.9], [0, 0, -d * 0.05], { r: 0.008 })
    k.box(gloss(surface), [w - 0.04, h - 0.04, d * 0.1], [0, 0.02, d * 0.42], { r: 0.006 })
    k.box(DARK, [0.012, 0.05, 0.006], [w / 2 - 0.045, h / 2 - 0.025, d * 0.47])
    k.box('#e0a100', [0.05, 0.05, 0.002], [0, h * 0.72, d * 0.48], { rot: [0, 0, Math.PI / 4] })
  },
  tv(k) {
    const { w, d, h, surface } = k
    const low = Math.min(0.5, h * 0.4)
    k.box(surface, [w, 0.026, d], [0, low - 0.026, 0], { r: 0.01 })
    k.box(surface, [w - 0.03, low - 0.13, d - 0.03], [0, 0.11, -0.01], { r: 0.008 })
    for (const x of [-1, 1])
      for (const z of [-1, 1]) k.rod('#3b3431', 0.012, 0.018, 0.12, [x * (w / 2 - 0.09), 0, z * (d / 2 - 0.08)])
    const doors = Math.max(2, Math.round(w / 0.5))
    const each = (w - 0.05) / doors
    for (const x of spread(doors, -w / 2 + 0.025 + each / 2, w / 2 - 0.025 - each / 2)) {
      k.box(surface, [each - 0.01, low - 0.16, 0.018], [x, 0.125, d / 2 - 0.022], { r: 0.005 })
      k.ball(BRASS, 0.012, [x + each * 0.36, low * 0.62, d / 2], { fine: 8 })
    }
    const tall = h - low - 0.06
    const wide = Math.min(w * 0.94, tall * 1.78)
    k.box('#1b1c1e', [Math.min(0.5, wide * 0.4), 0.012, 0.2], [0, low, -0.02], { r: 0.005 })
    k.box('#1b1c1e', [0.07, 0.08, 0.025], [0, low, -0.04])
    k.box('#17181a', [wide, tall, 0.035], [0, low + 0.06, -0.02], { r: 0.008 })
    const on = k.dark
    k.box(on ? shine('#7fb0d8', 0.9) : gloss('#26323d'), [wide - 0.025, tall - 0.03, 0.006], [0, low + 0.077, 0], {
      r: 0.001,
    })
    if (on) k.light('#9cc4e6', [0, low + tall / 2, d / 2 + 0.3], 0.6, 4)
  },

  rug(k) {
    const { w, d, h, surface, accent } = k
    const border = Math.min(0.12, w * 0.08, d * 0.08)
    const fringe = 0.05
    const field = [w - 2 * fringe, d] as const
    k.box(accent, [field[0], h * 0.6, d], [0, 0, 0])
    k.box(surface, [field[0] - border, h * 0.72, d - border], [0, 0, 0])
    k.box(accent, [field[0] - border * 2, h * 0.8, d - border * 2], [0, 0, 0])
    k.box(surface, [field[0] - border * 2.4, h * 0.88, d - border * 2.4], [0, 0, 0])
    // Diamonds down the middle.
    const size = Math.min(d * 0.42, w * 0.3)
    const count = Math.max(1, Math.floor((field[0] - border * 3) / (size * 1.45)))
    for (const x of spread(count, (-(count - 1) * size * 1.42) / 2, ((count - 1) * size * 1.42) / 2)) {
      for (const [scale, color, y] of [
        [1, accent, 0.92],
        [0.72, blend(surface, DARK, 0.45), 0.96],
        [0.4, accent, 1],
      ] as const) {
        k.rod(color, (size * scale) / Math.SQRT2, (size * scale) / Math.SQRT2, h * y, [x, 0, 0], { sides: 4 })
      }
    }
    const tassels = Math.round(d / 0.05)
    for (const side of [-1, 1]) {
      for (const z of spread(tassels, -d / 2 + 0.02, d / 2 - 0.02)) {
        k.box(accent, [fringe, 0.005, 0.014], [side * (w / 2 - fringe / 2), 0, z], { rot: [0, k.random(-0.2, 0.2), 0] })
      }
    }
  },

  floorlamp(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, d) / 2
    const shade0 = Math.min(0.32, h * 0.22)
    k.lathe(
      surface,
      [
        [0, 0],
        [r * 0.72, 0],
        [r * 0.72, 0.018],
        [r * 0.2, 0.034],
        [0, 0.036],
      ],
      [0, 0, 0],
      { sides: 24 },
    )
    k.rod(surface, 0.012, 0.01, h - shade0 * 0.6, [0, 0.02, 0], { sides: 8 })
    const bottom = h - shade0
    // The shade is open at the top, and what shines is drawn from one side: each layer has another one inside or above.
    const sheet: [number, number][] = [
      [r, bottom],
      [r * 0.66, h - 0.004],
    ]
    k.lathe(shine(accent, k.power), sheet, [0, 0, 0], { sides: 28 })
    const inside = sheet.map(([x, y]): [number, number] => [x - 0.004, y]).toReversed()
    k.lathe(shine(accent, k.power), inside, [0, 0, 0], { sides: 28 })
    const disc: [number, number][] = [
      [0, bottom + 0.02],
      [r * 0.94, bottom + 0.02],
    ]
    k.lathe(shine('#fff3d6', k.power), disc, [0, 0, 0], { sides: 20 })
    k.lathe(shine('#fff3d6', k.power), disc.toReversed(), [0, 0.004, 0], { sides: 20 })
    k.ring(surface, r * 0.66, 0.005, [0, h - 0.005, 0], { rot: [Math.PI / 2, 0, 0] })
    k.ring(surface, r - 0.002, 0.005, [0, bottom, 0], { rot: [Math.PI / 2, 0, 0] })
    k.light(accent, [0, bottom - 0.12, 0], 1.1, 5)
  },

  pendant(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, d) / 2
    const tall = Math.min(h * 0.5, r * 1.1)
    const low = -h
    k.lathe(
      surface,
      [
        [0, -0.03],
        [0.05, -0.028],
        [0.05, 0],
        [0, 0],
      ],
      [0, 0, 0],
      { sides: 14 },
    )
    k.rod('#33302d', 0.004, 0.004, h - tall * 0.9, [0, -h + tall * 0.9, 0], { sides: 5 })
    const bell: [number, number][] = [
      [r, low],
      [r * 0.97, low + tall * 0.24],
      [r * 0.78, low + tall * 0.58],
      [r * 0.4, low + tall * 0.86],
      [r * 0.14, low + tall],
      [0, low + tall],
    ]
    k.lathe(surface, rounded(bell, 24), [0, 0, 0], { sides: 48 })
    k.ball(shine(accent, k.power * 1.1), r * 0.34, [0, low + r * 0.36, 0])
    k.lathe(
      shine(accent, k.power * 0.9),
      [
        [r * 0.3, low + 0.03],
        [r * 0.95, low + 0.03],
      ],
      [0, 0, 0],
      { sides: 48 },
    )
    k.light(accent, [0, low - 0.1, 0], 1.3, 5)
  },

  plant(k) {
    const { w, d, h, surface, accent } = k
    const reach = Math.min(w, d) / 2
    const pot = Math.min(0.34, h * 0.3)
    const r = reach * 0.62
    k.lathe(
      accent,
      [
        [0, 0],
        [r * 0.7, 0],
        [r * 0.94, pot * 0.86],
        [r, pot * 0.86],
        [r, pot],
        [r * 0.88, pot],
        [r * 0.86, pot * 0.88],
        [0, pot * 0.88],
      ],
      [0, 0, 0],
    )
    k.lathe(
      '#4a382c',
      [
        [r * 0.87, pot * 0.89],
        [0, pot * 0.9],
      ],
      [0, 0, 0],
      { sides: 14 },
    )
    const leaves = 26
    for (let i = 0; i < leaves; i++) {
      // From low and wide to high and steep.
      const t = i / (leaves - 1)
      const turn = i * 2.4 + k.random(-0.3, 0.3)
      const long = Math.min(0.36, h * 0.3) * (1.1 - t * 0.4)
      const out = reach * 0.3 * (1 - t * 0.6)
      const y = pot + (h - pot) * (0.14 + 0.62 * t)
      const stem: V3 = [Math.sin(turn) * out, y, Math.cos(turn) * out]
      k.bar(shade(surface, 0.8), [0, pot * 0.88, 0], stem, 0.005, 0.003, 4)
      const fit = Math.min(long, reach - out)
      k.add(shade(surface, k.random(0.88, 1.2)), leaf(fit, fit * 0.42, -fit * 0.28), stem, [0, turn, 0])
      k.add(shade(surface, k.random(0.95, 1.3)), leaf(fit * 0.86, fit * 0.36, -fit * 0.12), stem, [0, turn + 1, 0])
    }
    for (let i = 0; i < 6; i++) {
      const long = Math.min(0.32, h * 0.26)
      k.place([0, h - long * 0.94, 0], i * 1.05, () =>
        k.add(shade(surface, 1.2), leaf(long, long * 0.38, -0.03), [0, 0, 0], [-1.05 - (i % 2) * 0.25, 0, 0]),
      )
    }
  },

  picture(k) {
    const { w, d, h, surface, accent } = k
    const bar = Math.min(0.05, w * 0.09, h * 0.09)
    const depth = d * 0.9
    for (const side of [-1, 1]) {
      k.box(surface, [w, bar, depth], [0, side < 0 ? 0 : h - bar, 0], { r: 0.008 })
      k.box(surface, [bar, h - bar, depth], [side * (w / 2 - bar / 2), bar / 2, 0], { r: 0.008 })
    }
    const [pw, ph] = [w - bar * 1.6, h - bar * 1.6]
    const z = -d / 2 + 0.012
    const canvas = new THREE.PlaneGeometry(pw, ph)
    const material = k.material(accent)
    const map = material instanceof THREE.MeshStandardMaterial ? material.map : null
    if (map) {
      // A photo fills the frame, whatever size it has as a surface.
      k.photo(accent, canvas.translate(0, h / 2, z + 0.003), map)
      return
    }
    canvas.dispose()
    // A small landscape in the picture's color: sky, sun, hills, a house.
    const [x0, y0] = [-pw / 2, h / 2 - ph / 2]
    k.box(blend(accent, '#ffffff', 0.25), [pw, ph, 0.004], [0, y0, z])
    k.rod('#fbe3a4', ph * 0.1, ph * 0.1, 0.002, [pw * 0.22, y0 + ph * 0.72, z + 0.005], {
      rot: [Math.PI / 2, 0, 0],
      sides: 20,
    })
    const hill = (color: string, base: number, height: number, phase: number, layer: number) => {
      const outline: [number, number][] = [[x0, y0]]
      for (let i = 0; i <= 14; i++) {
        const t = i / 14
        outline.push([x0 + t * pw, y0 + ph * (base + height * (0.5 + 0.5 * Math.sin(t * 5 + phase)))])
      }
      outline.push([x0 + pw, y0])
      outline.reverse()
      k.cutout(color, outline, 0.002, [0, 0, z + 0.005 + layer * 0.002])
    }
    hill(blend(accent, '#5b7f8f', 0.55), 0.3, 0.2, 0.4, 1)
    hill(blend(accent, '#6f9160', 0.75), 0.18, 0.2, 2.6, 2)
    hill('#4f7350', 0.08, 0.13, 4.4, 3)
    const s = ph * 0.13
    const [hx, hy, hz] = [-pw * 0.2, y0 + ph * 0.2, z + 0.013]
    k.box('#f4ecdc', [s * 1.3, s, 0.002], [hx, hy, hz])
    k.cutout(
      '#b5533f',
      [
        [-s * 0.85, 0],
        [s * 0.85, 0],
        [0, s * 0.75],
      ],
      0.003,
      [hx, hy + s, hz],
    )
  },

  mirror(k) {
    const { w, d, h, surface } = k
    const bar = Math.min(0.045, w * 0.1)
    const oval = (rw: number, rh: number): [number, number][] =>
      Array.from({ length: 40 }, (_, i) => {
        // Between a box and an oval, like old mirrors.
        const a = (i / 40) * Math.PI * 2
        const soft = (value: number) => Math.sign(value) * Math.abs(value) ** 0.62
        return [soft(Math.cos(a)) * rw, h / 2 + soft(Math.sin(a)) * rh]
      })
    k.cutout(surface, oval(w / 2, h / 2), d * 0.85, [0, 0, -d * 0.05], {
      r: 0.008,
      holes: [oval(w / 2 - bar, h / 2 - bar)],
    })
    k.cutout(gloss('#c3d5dd'), oval(w / 2 - bar * 0.7, h / 2 - bar * 0.7), 0.006, [0, 0, -d / 2 + 0.012])
    // Two streaks of light.
    for (const [x, wide] of [
      [-0.1, 0.05],
      [0.02, 0.02],
    ] as const) {
      k.box(gloss('#eef6f9'), [w * wide, h * 0.42, 0.001], [w * x + w * 0.1, h * 0.32, -d / 2 + 0.016], {
        rot: [0, 0, 0.45],
      })
    }
  },

  fireplace(k) {
    const { w, d, h, surface } = k
    const mantel = 0.07
    const side = w * 0.21
    const opening = w - 2 * side
    const [low, tall] = [0.09, Math.min(h * 0.58, opening * 0.95)]
    const body = h - mantel
    const z = -0.03
    // The surround with an arched opening.
    const arch: [number, number][] = [[-opening / 2, low]]
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI - (i / 12) * Math.PI
      arch.push([(Math.cos(a) * opening) / 2, low + tall * 0.62 + Math.sin(a) * tall * 0.38])
    }
    arch.push([opening / 2, low])
    const wall = d - 0.1
    k.cutout(
      surface,
      [
        [-w / 2 + 0.03, 0],
        [w / 2 - 0.03, 0],
        [w / 2 - 0.03, body],
        [-w / 2 + 0.03, body],
      ],
      wall,
      [0, 0, -d / 2 + wall / 2],
      {
        holes: [arch],
      },
    )
    k.box('#2a2320', [opening + 0.02, tall + 0.1, 0.02], [0, low - 0.02, -d / 2 + 0.012])
    k.box('#4a403a', [opening, 0.02, wall - 0.03], [0, low - 0.012, -d / 2 + wall / 2])
    k.box('#8d8577', [w, low * 0.7, d], [0, 0, 0], { r: 0.012 })
    k.box('wood', [w, mantel, d - 0.03], [0, body, -0.015], { r: 0.012 })
    for (const x of [-1, 1])
      k.box('wood', [0.07, 0.1, 0.07], [x * (w / 2 - 0.13), body - 0.1, d / 2 - 0.13], { r: 0.01 })
    fire(k, opening * 0.86, tall * 0.72, [0, low, z])
    if (k.scene.season === 'winter') {
      // Stockings for Christmas.
      const count = Math.max(2, Math.round(w / 0.5))
      for (const [i, x] of spread(count, -w * 0.36, w * 0.36).entries()) {
        const color = ['#b3322f', '#3e6b4a', '#c98a3b'][i % 3]!
        const [y, front] = [body - 0.012, d / 2 - 0.058]
        k.place([x, y, front], [0, 0, (i % 2 ? 1 : -1) * 0.06], () => {
          k.soft(color, [0.085, 0.2, 0.05], [0, -0.21, 0], { n: 4, fine: 3 })
          k.soft(color, [0.15, 0.08, 0.05], [0.032, -0.245, 0], { n: 3, fine: 3 })
          k.soft('#f7f1e6', [0.105, 0.05, 0.065], [0, -0.045, 0], { n: 4, fine: 3 })
        })
      }
    }
  },

  tiledstove(k) {
    const { w, d, h, surface } = k
    const lower = h * 0.52
    const [uw, ud] = [w * 0.76, d * 0.74]
    const joint = shade(surface, 0.55)
    const back = -d / 2
    k.box(gloss(shade(surface, 0.8)), [w, 0.1, d], [0, 0, 0], { r: 0.02 })
    k.box(joint, [w - 0.06, lower - 0.1, d - 0.05], [0, 0.1, -0.02])
    k.box(gloss(surface), [w, 0.07, d], [0, lower, 0], { r: 0.03 })
    k.box(joint, [uw - 0.03, h - lower - 0.18, ud - 0.03], [0, lower + 0.07, back + ud / 2])
    k.box(gloss(surface), [uw + 0.05, 0.05, ud + 0.02], [0, h - 0.11, back + ud / 2 + 0.01], { r: 0.022 })
    k.box(gloss(shade(surface, 1.1)), [uw - 0.03, 0.06, ud - 0.04], [0, h - 0.06, back + ud / 2], { r: 0.028 })
    const size = 0.19
    const front = d / 2 - 0.046
    tileWall(k, surface, w - 0.07, lower - 0.1, size, [0, 0.1, front], 0)
    tileWall(k, surface, uw - 0.04, h - lower - 0.18, size, [0, lower + 0.07, back + ud - 0.016], 0)
    for (const x of [-1, 1]) {
      const turn = (x * Math.PI) / 2
      tileWall(k, surface, d - 0.06, lower - 0.1, size, [x * (w / 2 - 0.031), 0.1, -0.02], turn)
      tileWall(k, surface, ud - 0.04, h - lower - 0.18, size, [x * (uw / 2 - 0.016), lower + 0.07, back + ud / 2], turn)
    }
    // The iron door; the fire shows through its slots.
    const [dw, dh] = [w * 0.36, lower * 0.42]
    const y = 0.17
    k.box('#33302e', [dw + 0.05, dh + 0.05, 0.03], [0, y - 0.025, front + 0.012], { r: 0.008 })
    k.box('#24211f', [dw, dh, 0.03], [0, y, front + 0.022], { r: 0.012 })
    for (const t of [0.3, 0.48, 0.66])
      k.box(shine('#ff9a3c', k.power), [dw * 0.62, 0.016, 0.006], [0, y + dh * t, front + 0.036])
    k.ball(BRASS, 0.02, [dw * 0.4, y + dh * 0.5, front + 0.045], { fine: 8 })
    k.light('#ff9a3c', [0, y + dh / 2, d / 2 + 0.2], 0.7, 3.5)
  },

  stairs(k) {
    const { w, d, h, surface } = k
    const steps = Math.max(2, Math.round(h / 0.18))
    const rise = h / steps
    const run = d / steps
    const cheek = 0.045
    const riser = '#f3ecdf'
    for (let i = 0; i < steps; i++) {
      const y = (i + 1) * rise
      const z = d / 2 - i * run
      k.box(surface, [w - 2 * cheek, 0.036, run + (i ? 0.03 : 0)], [0, y - 0.036, z - run / 2 + (i ? 0.015 : 0)], {
        r: 0.01,
      })
      k.box(riser, [w - 2 * cheek, rise - 0.03, 0.016], [0, y - rise, z - 0.022])
    }
    for (const x of [-1, 1]) {
      const cover = 0.06
      const outline: [number, number][] = [
        [-d / 2, 0],
        [-d / 2 + run * 1.3, 0],
        [d / 2, h - rise * 1.6],
        [d / 2, h],
        [d / 2 - run + 0.02, h],
        [-d / 2, rise + cover],
      ]
      // The outline runs along the stairs: turned so that its x points to the back.
      k.cutout(surface, outline, cheek, [x * (w / 2 - cheek / 2), 0, 0], { rot: [0, Math.PI / 2, 0], r: 0.006 })
    }
  },

  cornerstairs: turning,
  windingstairs: turning,
  spiralstairs: turning,

  piano(k) {
    const { w, d, h, surface } = k
    const black = gloss(surface)
    const key = h * 0.58
    const body = d * 0.52
    const back = -d / 2 + body / 2
    k.box(black, [w, h - 0.05, body], [0, 0.03, back], { r: 0.015 })
    k.box(black, [w, 0.03, body + 0.03], [0, h - 0.03, back + 0.01], { r: 0.012 })
    const front = d / 2
    k.box(black, [w, 0.09, d - body + 0.02], [0, key - 0.09, front - (d - body) / 2 - 0.01], { r: 0.02 })
    for (const x of [-1, 1]) {
      k.box(black, [0.07, 0.17, d - body], [x * (w / 2 - 0.035), key - 0.08, front - (d - body) / 2 - 0.005], {
        r: 0.025,
      })
      k.box(black, [0.07, key - 0.08, 0.07], [x * (w / 2 - 0.035), 0, front - 0.06], { r: 0.015 })
      k.box(black, [0.07, 0.05, d], [x * (w / 2 - 0.035), 0, 0], { r: 0.015 })
    }
    // Keys.
    const wide = w - 0.18
    const keys = Math.max(14, Math.round(wide / 0.034))
    const each = wide / keys
    const z = front - 0.1
    k.box('#8f8a80', [wide, 0.012, 0.15], [0, key, z])
    for (let i = 0; i < keys; i++) {
      const x = -wide / 2 + (i + 0.5) * each
      k.box('#fbf8f0', [each - 0.003, 0.014, 0.145], [x, key + 0.004, z])
      if ([0, 1, 3, 4, 5].includes(i % 7) && i < keys - 1)
        k.box('#151312', [each * 0.55, 0.014, 0.09], [x + each / 2, key + 0.016, z - 0.026])
    }
    // Sheet music, the raised panel, pedals.
    k.box(black, [w * 0.72, h - key - 0.2, 0.012], [0, key + 0.12, -d / 2 + body], { r: 0.005 })
    k.box(BRASS, [w * 0.4, 0.012, 0.035], [0, key + 0.12, -d / 2 + body + 0.018])
    for (const x of [-1, 1])
      k.box('#fbf6ea', [0.2, 0.27, 0.004], [x * 0.105, key + 0.13, -d / 2 + body + 0.022], {
        rot: [-0.08, x * -0.08, 0],
      })
    for (const y of [0.05, 0.1, 0.15, 0.2]) {
      for (const x of [-1, 1])
        k.box('#5a544c', [0.15, 0.003, 0.002], [x * 0.105, key + 0.14 + y, -d / 2 + body + 0.024 - y * 0.08], {
          rot: [-0.08, x * -0.08, 0],
        })
    }
    for (const x of [-0.06, 0.06]) k.box(BRASS, [0.03, 0.014, 0.12], [x, 0.05, -d / 2 + body + 0.04], { r: 0.006 })
  },

  clock(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, h) / 2
    const face = -d / 2 + d * 0.5
    k.place([0, h / 2, 0], 0, () => {
      k.rod(surface, r * 0.98, r * 0.98, d * 0.6, [0, 0, -d / 2], { rot: [Math.PI / 2, 0, 0], sides: 36 })
      k.ring(surface, r - r * 0.09, r * 0.09, [0, 0, face], { sides: 36 })
      k.rod(accent, r * 0.86, r * 0.86, 0.008, [0, 0, face], { rot: [Math.PI / 2, 0, 0], sides: 32 })
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const long = i % 3 ? r * 0.08 : r * 0.15
        k.place([0, 0, 0], [0, 0, a], () => k.box(DARK, [r * 0.035, long, 0.003], [0, r * 0.78 - long, face + 0.008]))
      }
      k.box(DARK, [r * 0.07, r * 0.46, 0.003], [0, 0, face + 0.011], { rot: [0, 0, 1.03] })
      k.box(DARK, [r * 0.05, r * 0.68, 0.003], [0, 0, face + 0.014], { rot: [0, 0, -1.05] })
      k.rod(BRASS, r * 0.06, r * 0.06, 0.008, [0, 0, face + 0.012], { rot: [Math.PI / 2, 0, 0], sides: 10 })
    })
  },

  cat(k) {
    const { w, d, h, surface, accent } = k
    const dark = blend(surface, '#3a2415', 0.45)
    // Lying like a loaf, head up at the front, the tail around it.
    const long = d * 0.74
    k.soft(surface, [w * 0.86, h * 0.6, long], [0, 0, -d * 0.09], { n: 2.6, fine: 6 })
    k.soft(accent, [w * 0.5, h * 0.42, 0.12], [0, 0.005, d * 0.2], { n: 2.6 })
    for (const x of [-1, 1]) {
      k.soft(accent, [w * 0.2, h * 0.13, d * 0.24], [x * w * 0.17, 0, d * 0.32], { n: 3, fine: 3 })
      k.soft(surface, [w * 0.24, h * 0.42, d * 0.32], [x * w * 0.34, 0, -d * 0.2], { n: 2.5 })
    }
    const head: V3 = [0, h * 0.68, d * 0.27]
    const r = w * 0.29
    k.ball(surface, [r, r * 0.86, r * 0.84], head, { fine: 16 })
    for (const x of [-1, 1]) {
      const ear: V3 = [x * r * 0.58, head[1] + r * 0.55, head[2] - r * 0.05]
      k.rod(surface, r * 0.36, 0.002, r * 0.62, ear, { rot: [0, 0, x * -0.28], sides: 4 })
      k.rod('#e8a99a', r * 0.2, 0.001, r * 0.42, [ear[0], ear[1] + r * 0.05, ear[2] + r * 0.16], {
        rot: [0.05, 0, x * -0.28],
        sides: 4,
      })
      k.ball(gloss('#7fa04a'), r * 0.15, [x * r * 0.38, head[1] + r * 0.14, head[2] + r * 0.72], { fine: 8 })
      k.ball(gloss('#141210'), [r * 0.06, r * 0.13, r * 0.06], [x * r * 0.38, head[1] + r * 0.14, head[2] + r * 0.84], {
        fine: 6,
      })
      for (const tilt of [-0.12, 0.1]) {
        k.bar(
          '#fffaf0',
          [x * r * 0.25, head[1] - r * 0.25, head[2] + r * 0.82],
          [x * r * 1.05, head[1] - r * (0.22 - tilt), head[2] + r * 0.75],
          0.0012,
          0.0008,
          3,
        )
      }
    }
    k.ball(accent, [r * 0.36, r * 0.24, r * 0.26], [0, head[1] - r * 0.24, head[2] + r * 0.7], { fine: 10 })
    k.ball('#c9756b', r * 0.08, [0, head[1] - r * 0.1, head[2] + r * 0.93], { fine: 6 })
    for (const z of [-0.2, -0.09, 0.02]) {
      k.ring(dark, w * 0.3, h * 0.035, [0, h * 0.31, d * z], { rot: [0, 0, 0], sides: 14 })
    }
    const tail: V3[] = [
      [0.02, h * 0.16, -d * 0.45],
      [w * 0.34, h * 0.1, -d * 0.42],
      [w * 0.43, h * 0.09, -d * 0.12],
      [w * 0.4, h * 0.09, d * 0.16],
    ]
    k.tube(surface, tail, h * 0.075, { sides: 7, steps: 14 })
    k.ball(accent, h * 0.085, tail[3]!, { fine: 8 })
  },

  dog(k) {
    const { w, d, h, surface, accent } = k
    const leg = h * 0.4
    const top = h * 0.72
    k.soft(surface, [w * 0.72, h * 0.36, d * 0.6], [0, leg * 0.92, -d * 0.06], { n: 3, fine: 6 })
    k.soft(accent, [w * 0.52, h * 0.32, d * 0.17], [0, leg * 0.93, d * 0.18], { n: 2.6 })
    for (const x of [-1, 1]) {
      for (const z of [0.15, -0.26]) {
        k.rod(surface, w * 0.1, w * 0.14, leg * 1.15, [x * w * 0.22, 0.01, d * z], { sides: 9 })
        k.soft(accent, [w * 0.23, h * 0.09, d * 0.13], [x * w * 0.22, 0, d * z + 0.02], { n: 3, fine: 3 })
      }
    }
    k.bar(surface, [0, leg + h * 0.18, d * 0.16], [0, h * 0.8, d * 0.27], w * 0.24, w * 0.2, 12)
    const collar: V3 = [0, h * 0.67, d * 0.235]
    k.ring('#b3322f', w * 0.225, w * 0.035, collar, { rot: [0.42 - Math.PI / 2, 0, 0], sides: 16 })
    k.ball(BRASS, w * 0.05, [0, collar[1] - w * 0.12, collar[2] + w * 0.23], { fine: 8 })
    const head: V3 = [0, h * 0.84, d * 0.3]
    const r = w * 0.3
    k.ball(surface, [r * 0.94, r * 0.82, r], head, { fine: 16 })
    k.soft(accent, [r * 0.95, r * 0.72, r * 1.15], [0, head[1] - r * 0.68, head[2] + r * 0.62], { n: 2.8 })
    k.ball(gloss('#1a1614'), [r * 0.19, r * 0.15, r * 0.14], [0, head[1] - r * 0.1, head[2] + r * 1.14], { fine: 8 })
    for (const x of [-1, 1]) {
      k.ball(gloss('#1a1614'), r * 0.12, [x * r * 0.38, head[1] + r * 0.22, head[2] + r * 0.84], { fine: 8 })
      k.soft(
        shade(surface, 0.68),
        [r * 0.24, r * 1.15, r * 0.7],
        [x * r * 0.92, head[1] - r * 0.75, head[2] - r * 0.12],
        { rot: [0, 0, x * 0.14], n: 3 },
      )
    }
    k.tube(
      surface,
      [
        [0, top * 0.96, -d * 0.33],
        [0, h * 0.86, -d * 0.42],
        [0, h * 0.97, -d * 0.44],
      ],
      w * 0.055,
      { sides: 7 },
    )
    k.ball(accent, w * 0.065, [0, h * 0.97, -d * 0.44], { fine: 8 })
  },
}
