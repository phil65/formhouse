/** Kitchen and bathroom. */
import { restHeight, sinkOf, wallCupboards } from '../../house/catalog.js'
import type { Surface } from '../../house/schema.js'
import { type Builder, DARK, GLASS, gloss, type Kit, shade, type Skin, spread, STEEL, type V3 } from './kit.js'

/** Cupboard fronts with bar handles in a row along x; `low`: handles near the bottom (wall cupboards). */
function doors(
  k: Kit,
  skin: Surface,
  w: number,
  h: number,
  at: V3,
  options: { low?: boolean; drawer?: boolean } = {},
): void {
  const count = Math.max(1, Math.round(w / 0.58))
  const each = w / count
  spread(count, at[0] - w / 2 + each / 2, at[0] + w / 2 - each / 2).forEach((x, i) => {
    const drawer = options.drawer ? Math.min(0.16, h * 0.25) : 0
    k.box(skin, [each - 0.008, h - drawer - 0.008, 0.02], [x, at[1] + 0.004, at[2]], { r: 0.006 })
    if (drawer) {
      k.box(skin, [each - 0.008, drawer - 0.006, 0.02], [x, at[1] + h - drawer, at[2]], { r: 0.006 })
      k.box(STEEL, [each * 0.4, 0.012, 0.014], [x, at[1] + h - drawer * 0.45, at[2] + 0.024], { r: 0.005 })
    }
    const side = i % 2 ? -1 : 1
    const y = options.low ? at[1] + 0.03 : at[1] + h - drawer - 0.2
    k.box(STEEL, [0.012, 0.15, 0.014], [x + side * (each / 2 - 0.045), y, at[2] + 0.024], { r: 0.005 })
  })
}

/** A curved tap on `at`, its spout towards +z. */
function tap(k: Kit, at: V3, h: number, reach: number): void {
  const [x, y, z] = at
  k.rod(STEEL, 0.022, 0.018, 0.02, at, { sides: 10 })
  k.tube(
    STEEL,
    [
      [x, y, z],
      [x, y + h * 0.75, z],
      [x, y + h, z + reach * 0.4],
      [x, y + h * 0.86, z + reach * 0.92],
      [x, y + h * 0.7, z + reach],
    ],
    0.011,
    {
      steps: 14,
    },
  )
  k.bar(STEEL, [x + 0.015, y + h * 0.35, z], [x + 0.07, y + h * 0.42, z], 0.007)
}

/** An open bowl: outside, rim and inside of one profile. */
function bowl(k: Kit, skin: Skin, r: number, h: number, at: V3, stretch: [number, number], wall = 0.025): void {
  k.lathe(
    skin,
    [
      [r * 0.45, 0],
      [r * 0.82, h * 0.28],
      [r * 0.97, h * 0.75],
      [r, h * 0.97],
      [r - wall * 0.4, h],
      [r - wall, h * 0.97],
      [r * 0.95 - wall, h * 0.7],
      [r * 0.7 - wall * 0.5, h * 0.34],
      [0, h * 0.25],
    ],
    at,
    { sides: 28, stretch },
  )
}

const rounded = (w: number, d: number, r: number, turns = 6): [number, number][] => {
  const points: [number, number][] = []
  for (const [cx, cy, start] of [
    [w / 2 - r, d / 2 - r, 0],
    [-w / 2 + r, d / 2 - r, 90],
    [-w / 2 + r, -d / 2 + r, 180],
    [w / 2 - r, -d / 2 + r, 270],
  ] as const) {
    for (let i = 0; i <= turns; i++) {
      const a = ((start + (i / turns) * 90) * Math.PI) / 180
      points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
  }
  return points
}

export const KITCHEN: Record<string, Builder> = {
  kitchen(k) {
    const { w, d, h, surface, accent } = k
    const wall = wallCupboards(h)
    const top = restHeight('kitchen', h)
    const plate = 0.038
    const cabinet = top - plate
    const front = d / 2 - 0.045
    k.box(DARK, [w - 0.02, 0.1, d - 0.1], [0, 0, -0.04])
    // The box ends below the sink; the fronts and sides go up to the worktop.
    k.box(surface, [w, cabinet - 0.3, d - 0.06], [0, 0.1, -0.02])
    for (const x of [-1, 1]) k.box(surface, [0.02, cabinet - 0.1, d - 0.06], [x * (w / 2 - 0.01), 0.1, -0.02])
    k.box(surface, [w - 0.02, 0.2, 0.02], [0, cabinet - 0.2, front - 0.02])
    doors(k, surface, w - 0.01, cabinet - 0.11, [0, 0.105, front], { drawer: true })
    // The worktop around the sink.
    const { at: sx, width: sw, depth: sd } = sinkOf([w, d])
    const [left, right] = [sx - sw / 2, sx + sw / 2]
    const piece = (x0: number, x1: number, z0: number, z1: number) =>
      k.box(accent, [x1 - x0, plate, z1 - z0], [(x0 + x1) / 2, cabinet, (z0 + z1) / 2])
    piece(-w / 2, left, -d / 2, d / 2)
    piece(right, w / 2, -d / 2, d / 2)
    piece(left, right, sd / 2, d / 2)
    piece(left, right, -d / 2, -sd / 2)
    k.place([sx, top, 0], [-Math.PI / 2, 0, 0], () =>
      k.cutout(STEEL, rounded(sw + 0.03, sd + 0.03, 0.05, 3), 0.008, [0, 0, 0.002], {
        holes: [rounded(sw - 0.02, sd - 0.02, 0.05, 3)],
      }),
    )
    k.box(gloss('#9ca3a7'), [sw, 0.01, sd], [sx, top - 0.17, 0])
    for (const x of [-1, 1]) k.box(gloss('#a9b0b4'), [0.008, 0.17, sd], [sx + (x * sw) / 2, top - 0.17, 0])
    for (const z of [-1, 1]) k.box(gloss('#a9b0b4'), [sw, 0.17, 0.008], [sx, top - 0.17, (z * sd) / 2])
    if (!wall) return
    tap(k, [sx, top, -d / 2 + 0.07], 0.28, 0.2)
    // Splashback and wall cupboards.
    const cupboard = Math.min(0.72, h - top - 0.42)
    const deep = Math.min(0.36, d * 0.6)
    k.box(shade(surface, 0.93), [w, h - top - 0.02, 0.012], [0, top, -d / 2 + 0.006])
    if (cupboard > 0.2) {
      k.box(surface, [w, cupboard, deep - 0.03], [0, h - cupboard, -d / 2 + (deep - 0.03) / 2])
      doors(k, surface, w - 0.004, cupboard - 0.004, [0, h - cupboard + 0.002, -d / 2 + deep - 0.02], { low: true })
    }
    // Things on the worktop.
    const x = -w / 2 + 0.2
    k.lathe(
      gloss('#b3423a'),
      [
        [0, 0],
        [0.085, 0],
        [0.088, 0.03],
        [0.07, 0.13],
        [0.03, 0.16],
        [0, 0.165],
      ],
      [x, top, -0.06],
      { sides: 16 },
    )
    k.ball(DARK, 0.013, [x, top + 0.175, -0.06], { fine: 6 })
    k.tube(
      DARK,
      [
        [x - 0.065, top + 0.1, -0.06],
        [x - 0.05, top + 0.21, -0.06],
        [x + 0.05, top + 0.21, -0.06],
        [x + 0.065, top + 0.1, -0.06],
      ],
      0.008,
      { steps: 10 },
    )
    k.bar(gloss('#b3423a'), [x + 0.05, top + 0.07, -0.06], [x + 0.125, top + 0.13, -0.06], 0.014, 0.009)
    k.box('wood', [0.26, 0.34, 0.02], [x + 0.32, top, -d / 2 + 0.07], { rot: [-0.13, 0, 0.04], r: 0.008 })
    for (const [i, color] of ['#e6dcc6', '#d9a441', '#7f9c78'].entries()) {
      const at = x + 0.54 + i * 0.095
      if (at > left - 0.05) break
      k.rod(color, 0.037, 0.037, 0.12 - i * 0.015, [at, top, -d / 2 + 0.08], { sides: 14 })
      k.rod('wood', 0.039, 0.039, 0.018, [at, top + 0.12 - i * 0.015, -d / 2 + 0.08], { sides: 14 })
    }
  },

  counter(k) {
    const { w, d, h, surface, accent } = k
    k.box(DARK, [w - 0.14, 0.1, d - 0.16], [0, 0, 0])
    k.box(surface, [w - 0.06, h - 0.14, d - 0.09], [0, 0.1, 0], { r: 0.006 })
    k.box(accent, [w, 0.042, d], [0, h - 0.042, 0], { r: 0.012 })
    doors(k, surface, w - 0.08, h - 0.16, [0, 0.11, d / 2 - 0.045], { drawer: true })
    k.place([0, 0, 0], Math.PI, () => {
      const panels = Math.max(1, Math.round(w / 0.6))
      const each = (w - 0.08) / panels
      for (const x of spread(panels, -w / 2 + 0.04 + each / 2, w / 2 - 0.04 - each / 2)) {
        k.box(shade(surface, 0.97), [each - 0.06, h - 0.28, 0.014], [x, 0.17, d / 2 - 0.045], { r: 0.005 })
      }
    })
  },

  stove(k) {
    const { w, d, h, surface, accent } = k
    const body = gloss(surface)
    k.box(DARK, [w - 0.03, 0.08, d - 0.08], [0, 0, -0.02])
    k.box(body, [w - 0.004, h - 0.1, d - 0.04], [0, 0.08, -0.02], { r: 0.008 })
    k.box(gloss(accent), [w, 0.022, d], [0, h - 0.022, 0], { r: 0.008 })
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
    const z = d / 2 - 0.04
    k.box(gloss(shade(surface, 0.92)), [w - 0.01, 0.12, 0.03], [0, h - 0.15, z + 0.012], { r: 0.008 })
    for (const x of spread(5, -w * 0.36, w * 0.36)) {
      k.rod(gloss(accent), 0.02, 0.017, 0.022, [x, h - 0.09, z + 0.024], { rot: [Math.PI / 2, 0, 0], sides: 12 })
    }
    k.box(body, [w - 0.01, h * 0.52, 0.026], [0, 0.2, z + 0.01], { r: 0.01 })
    k.box(gloss('#23211f'), [w * 0.72, h * 0.32, 0.006], [0, 0.26, z + 0.023], { r: 0.002 })
    k.bar(STEEL, [-w * 0.38, 0.2 + h * 0.47, z + 0.036], [w * 0.38, 0.2 + h * 0.47, z + 0.036], 0.009)
    k.box(body, [w - 0.01, 0.1, 0.024], [0, 0.09, z + 0.01], { r: 0.008 })
  },

  fridge(k) {
    const { w, d, h, surface } = k
    const body = gloss(surface)
    const split = h > 1.2 ? h * 0.36 : 0.03
    k.box(DARK, [w - 0.06, 0.05, d - 0.08], [0, 0, -0.02])
    k.box(gloss(shade(surface, 0.9)), [w - 0.006, h - 0.04, d - 0.07], [0, 0.04, -0.035], { r: 0.015 })
    const z = d / 2 - 0.03
    if (h > 1.2) k.box(body, [w, split - 0.055, 0.055], [0, 0.05, z], { r: 0.022 })
    k.box(body, [w, h - split - 0.008, 0.055], [0, split + 0.004, z], { r: 0.022 })
    const x = -w / 2 + 0.06
    k.bar(STEEL, [x, split + 0.12, z + 0.045], [x, split + 0.5, z + 0.045], 0.01)
    if (h > 1.2) k.bar(STEEL, [x, split - 0.38, z + 0.045], [x, split - 0.08, z + 0.045], 0.01)
    // Notes and magnets.
    const face = z + 0.0285
    k.box('#fff6c9', [0.1, 0.1, 0.002], [w * 0.14, h * 0.7, face], { rot: [0, 0, 0.06] })
    k.box('#cfe3ea', [0.12, 0.15, 0.002], [-w * 0.1, h * 0.65, face], { rot: [0, 0, -0.05] })
    k.box('#f2b9a6', [0.08, 0.08, 0.002], [w * 0.22, h * 0.61, face], { rot: [0, 0, -0.12] })
    k.ball('#b3322f', 0.012, [w * 0.14, h * 0.7 + 0.09, face], { fine: 6 })
    k.ball('#3e6b4a', 0.012, [-w * 0.1, h * 0.65 + 0.14, face], { fine: 6 })
    k.ball('#d9a441', 0.012, [w * 0.22, h * 0.61 + 0.07, face], { fine: 6 })
  },

  basin(k) {
    const { w, d, h, surface, accent } = k
    const rim = h - 0.05
    const white = gloss(surface)
    const cabinet = rim - 0.14
    k.box(accent, [w - 0.04, cabinet - 0.16, d - 0.05], [0, 0.16, -0.02], { r: 0.01 })
    for (const x of [-1, 1])
      for (const z of [-1, 1]) k.box(accent, [0.04, 0.17, 0.04], [x * (w / 2 - 0.06), 0, z * (d / 2 - 0.09)])
    const each = (w - 0.05) / 2
    for (const x of [-1, 1]) {
      k.box(accent, [each - 0.006, cabinet - 0.19, 0.016], [(x * each) / 2, 0.175, d / 2 - 0.04], { r: 0.005 })
      k.ball(STEEL, 0.013, [x * 0.04, cabinet * 0.72, d / 2 - 0.02], { fine: 8 })
    }
    k.box(white, [w, 0.03, d], [0, cabinet, 0], { r: 0.012 })
    const r = Math.min(w * 0.36, 0.34)
    bowl(k, white, r, rim - cabinet - 0.03, [0, cabinet + 0.03, 0.025], [1, Math.min(1, (d * 0.42) / r)])
    tap(k, [0, cabinet + 0.03, -d / 2 + 0.045], h - cabinet - 0.01, 0.13)
  },

  toilet(k) {
    const { w, d, h, surface } = k
    const white = gloss(surface)
    const seat = restHeight('toilet', h) - 0.036
    const tank = 0.17
    const front = d / 2
    const back = -d / 2
    const length = d - tank - 0.02
    const middle = front - length / 2
    k.soft(white, [w * 0.62, seat * 0.62, length * 0.86], [0, 0, middle - 0.05], { n: 3.6 })
    const r = w / 2 - 0.005
    const stretch: [number, number] = [1, length / 2 / r]
    bowl(k, white, r, seat * 0.62, [0, seat * 0.36, middle], stretch, 0.05)
    // The lid, closed.
    k.lathe(
      gloss(shade(surface, 0.985)),
      [
        [r * 0.98, seat - 0.02],
        [r * 1.0, seat],
        [r * 0.97, seat + 0.024],
        [r * 0.8, seat + 0.033],
        [0, seat + 0.036],
      ],
      [0, 0, middle],
      {
        sides: 28,
        stretch,
      },
    )
    k.box(white, [w * 0.7, seat, tank + 0.08], [0, 0, back + tank / 2 + 0.04], { r: 0.03 })
    k.box(white, [w, h - seat - 0.02, tank], [0, seat - 0.02, back + tank / 2], { r: 0.035 })
    k.box(white, [w + 0.008, 0.035, tank + 0.008], [0, h - 0.04, back + tank / 2 + 0.002], { r: 0.014 })
    k.rod(STEEL, 0.024, 0.024, 0.01, [0, h - 0.006, back + tank / 2], { sides: 16 })
  },

  bathtub(k) {
    const { w, d, h, surface } = k
    const white = gloss(surface)
    const wall = 0.07
    k.place([0, 0, 0], [-Math.PI / 2, 0, 0], () => {
      k.cutout(white, rounded(w, d, d * 0.24), h - 0.03, [0, 0, 0.03 + (h - 0.03) / 2], {
        holes: [rounded(w - 2 * wall, d - 2 * wall, d * 0.2)],
        r: 0.02,
      })
    })
    k.box(white, [w - 0.12, 0.12, d - 0.12], [0, 0, 0], { r: 0.03 })
    // Water with some foam.
    k.place([0, h * 0.66, 0], [-Math.PI / 2, 0, 0], () =>
      k.cutout(gloss('#a8d3dc'), rounded(w - 2 * wall + 0.01, d - 2 * wall + 0.01, d * 0.2), 0.01, [0, 0, 0]),
    )
    for (let i = 0; i < 13; i++) {
      const size = k.random(0.035, 0.075)
      k.ball('#fbfdfe', [size, size * 0.55, size], [w * k.random(-0.36, -0.12), h * 0.665, d * k.random(-0.24, 0.24)], {
        fine: 8,
      })
    }
    tap(k, [w / 2 - 0.035, h - 0.012, 0], 0.05, 0.01)
    k.bar(STEEL, [w / 2 - 0.04, h + 0.02, 0], [w / 2 - 0.16, h + 0.012, 0], 0.013)
    k.ball(gloss('#f0c23c'), [0.045, 0.032, 0.036], [w * 0.12, h * 0.66 + 0.03, 0.04], { fine: 10 })
    k.ball(gloss('#f0c23c'), 0.025, [w * 0.12 + 0.03, h * 0.66 + 0.072, 0.04], { fine: 10 })
    k.rod('#df7a2e', 0.009, 0.004, 0.02, [w * 0.12 + 0.05, h * 0.66 + 0.07, 0.04], {
      rot: [0, 0, -Math.PI / 2],
      sides: 6,
    })
  },

  shower(k) {
    const { w, d, h, surface } = k
    const white = gloss(surface)
    k.box(white, [w, 0.05, d], [0, 0, 0], { r: 0.015 })
    k.box(gloss(shade(surface, 0.93)), [w - 0.12, 0.004, d - 0.12], [0, 0.05, 0])
    k.rod(STEEL, 0.045, 0.045, 0.008, [0, 0.05, 0], { sides: 16 })
    const [x, z] = [w / 2 - 0.02, d / 2 - 0.02]
    // Glass in front (with a door) and at the right; the back and the left are walls.
    k.box(GLASS, [w - 0.05, h - 0.1, 0.008], [0, 0.06, z])
    k.box(GLASS, [0.008, h - 0.1, d - 0.05], [x, 0.06, 0])
    for (const [px, pz] of [
      [x, z],
      [-x, z],
      [x, -z],
    ] as const)
      k.box(STEEL, [0.026, h - 0.05, 0.026], [px, 0.05, pz], { r: 0.004 })
    k.box(STEEL, [w - 0.02, 0.026, 0.026], [0, h - 0.026, z], { r: 0.004 })
    k.box(STEEL, [0.026, 0.026, d - 0.02], [x, h - 0.026, 0], { r: 0.004 })
    k.box(STEEL, [0.018, h - 0.08, 0.018], [w * 0.1, 0.05, z])
    k.bar(STEEL, [w * 0.03, h * 0.45, z + 0.018], [w * 0.03, h * 0.58, z + 0.018], 0.009)
    // Rail, head and hose at the back.
    const back = -d / 2 + 0.035
    k.bar(STEEL, [0, h * 0.45, back], [0, h - 0.06, back], 0.01)
    k.bar(STEEL, [0, h - 0.07, back], [0, h - 0.07, back + 0.24], 0.01)
    k.rod(STEEL, 0.1, 0.03, 0.025, [0, h - 0.105, back + 0.24], { sides: 20 })
    k.box(STEEL, [0.2, 0.035, 0.04], [0, h * 0.48, back], { r: 0.012 })
    k.tube(
      STEEL,
      [
        [0.05, h * 0.48, back + 0.02],
        [0.13, h * 0.3, back + 0.05],
        [0.12, h * 0.55, back + 0.04],
        [0.02, h * 0.72, back + 0.04],
      ],
      0.006,
      { sides: 5 },
    )
    k.box('#5f9ea0', [0.05, 0.16, 0.035], [-w * 0.3, h * 0.48, back], { r: 0.012 })
    k.box('#d98a4b', [0.045, 0.13, 0.035], [-w * 0.3 + 0.06, h * 0.48, back], { r: 0.012 })
    k.box(STEEL, [0.18, 0.012, 0.07], [-w * 0.3 + 0.03, h * 0.48 - 0.012, back + 0.01])
  },

  washer(k) {
    const { w, d, h, surface } = k
    const white = gloss(surface)
    const front = d / 2 - 0.045
    k.box(DARK, [w - 0.06, 0.03, d - 0.1], [0, 0, 0])
    k.box(white, [w, h - 0.02, d - 0.045], [0, 0.02, -0.0225], { r: 0.014 })
    k.box(gloss(shade(surface, 0.9)), [w - 0.02, 0.12, 0.014], [0, h - 0.145, front + 0.003], { r: 0.006 })
    k.box(white, [w * 0.27, 0.085, 0.016], [-w * 0.31, h - 0.128, front + 0.008], { r: 0.006 })
    k.rod(STEEL, 0.03, 0.026, 0.026, [0, h - 0.085, front + 0.008], { rot: [Math.PI / 2, 0, 0], sides: 18 })
    k.box(gloss('#2b3a42'), [w * 0.24, 0.045, 0.004], [w * 0.29, h - 0.108, front + 0.012])
    const r = Math.min(w, h) * 0.3
    const centre: V3 = [0, h * 0.44, front]
    k.ring(STEEL, r, 0.028, [centre[0], centre[1], front + 0.01], { sides: 36 })
    k.ball(gloss('#4c6470'), [r * 0.93, r * 0.93, 0.03], [centre[0], centre[1], front + 0.004], { fine: 24 })
    k.ring(gloss('#8fb0bd'), r * 0.55, 0.008, [centre[0], centre[1], front + 0.028])
    k.box(STEEL, [0.022, 0.1, 0.02], [r * 0.98, centre[1] - 0.05, front + 0.024], { r: 0.008 })
  },
}
