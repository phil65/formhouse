/** Christmas inside and outside. */
import * as THREE from 'three'
import { parseColor } from '../materials.js'
import { bulbs, conifer } from './garden.js'
import { flame } from './home.js'
import { blend, type Builder, gloss, type Kit, leaf, shade, shine, SNOW, spread, STEEL, type V3 } from './kit.js'

/** A star with five points in the x, y plane, about its centre. */
function star(r: number): [number, number][] {
  return Array.from({ length: 10 }, (_, i): [number, number] => {
    const a = (i / 10) * Math.PI * 2
    const far = i % 2 ? r * 0.45 : r
    return [Math.sin(a) * far, Math.cos(a) * far]
  })
}

/** A bow with two loops and two ends, looking towards +z. */
function bow(k: Kit, color: string, size: number, at: V3, rot: V3 = [0, 0, 0]): void {
  k.place(at, rot, () => {
    for (const x of [-1, 1]) {
      k.ball(color, [size * 0.36, size * 0.2, size * 0.12], [x * size * 0.36, size * 0.06, 0], {
        rot: [0, 0, x * 0.3],
        fine: 10,
      })
      k.ball(shade(color, 0.72), [size * 0.18, size * 0.09, size * 0.07], [x * size * 0.42, size * 0.07, size * 0.08], {
        rot: [0, 0, x * 0.3],
        fine: 8,
      })
      k.box(color, [size * 0.17, size * 0.62, size * 0.05], [x * size * 0.12, -size * 0.08, 0], {
        rot: [0, 0, Math.PI - x * 0.42],
        r: 0.004,
      })
    }
    k.ball(shade(color, 0.88), [size * 0.13, size * 0.14, size * 0.13], [0, size * 0.03, size * 0.05], { fine: 8 })
  })
}

export const CHRISTMAS: Record<string, Builder> = {
  christmastree(k) {
    const { w, d, h, surface, accent } = k
    const [rx, rz] = [w / 2, d / 2]
    const foot = Math.min(0.2, h * 0.1)
    if (k.outside) k.rod('#6b4e38', h * 0.024, h * 0.018, h * 0.2, [0, 0, 0], { sides: 8 })
    else {
      // A stand with a red cloth.
      k.lathe(
        '#a5302c',
        [
          [0, foot * 0.75],
          [rx * 0.16, foot * 0.8],
          [rx * 0.34, foot * 0.32],
          [rx * 0.5, 0.012],
          [rx * 0.52, 0],
        ],
        [0, 0, 0],
        { sides: 18 },
      )
      k.ring('#f5ecdc', rx * 0.5, 0.014, [0, 0.016, 0], { rot: [Math.PI / 2, 0, 0], sides: 22 })
      k.rod('#6b4e38', h * 0.02, h * 0.018, foot + 0.1, [0, foot * 0.5, 0], { sides: 8 })
    }
    const top = h - Math.min(0.2, h * 0.1)
    const tips = conifer(k, {
      rx,
      rz,
      low: foot,
      high: top,
      color: surface,
      snow: k.snowy ? 0.8 : 0,
      tiers: Math.round(THREE.MathUtils.clamp(h * 4.5, 8, 15)),
      boughs: 16,
    })
    // Lights in spirals around the tree, a little inside the tips.
    const lights: V3[] = []
    const count = Math.round(THREE.MathUtils.clamp(h * 42, 40, 170))
    const turns = Math.round(THREE.MathUtils.clamp(h * 3, 5, 9))
    for (let i = 0; i < count; i++) {
      const t = 1 - Math.sqrt(1 - ((i + 0.5) / count) * 0.96)
      const a = t * turns * Math.PI * 2
      const reach = ((1 - t) ** 0.88 * 0.93 + 0.05) * k.random(0.8, 0.9)
      const y = foot + (top - foot) * (0.07 + 0.86 * t)
      lights.push([Math.sin(a) * reach * rx, y, Math.cos(a) * reach * rz])
    }
    const size = Math.min(0.026, 0.009 * h + 0.004)
    bulbs(k, accent, lights, size)
    // Baubles hang from the tips of the boughs.
    const colors = ['#c0392f', '#d9a63a', '#e9e4da', '#c0392f', '#4a7fa0']
    const round = Math.min(0.058, h * 0.021)
    const step = Math.max(2, Math.round(tips.length / 34))
    const places = tips
      .filter((tip, i) => i % step === 1 && tip[1] > foot + round * 2 && tip[1] < top * 0.93)
      .map(([x, y, z], i) => ({
        at: [x * 0.93, y - round * 0.9, z * 0.93] as V3,
        size: k.random(0.8, 1.15),
        color: colors[i % colors.length]!,
      }))
    k.copies(gloss('#ffffff'), new THREE.SphereGeometry(round, 12, 9), places)
    // The star.
    const s = Math.min(0.13, h * 0.062)
    k.cutout(shine('#ffd257', k.dark ? 1.25 : 0.95), star(s), s * 0.32, [0, h - s, 0], { r: s * 0.12 })
    k.light(accent === 'multi' ? '#ffc98a' : accent, [0, h + 0.15, 0], 1, 5)
  },

  presents(k) {
    const { w, d, h, surface, accent } = k
    const papers = [surface, '#3e6b4a', '#f2e8d5', '#3f6c84', blend(surface, '#ffffff', 0.55)]
    const gift = (index: number, [bw, bh, bd]: V3, [x, y, z]: V3, turn: number, tall: number) => {
      const paper = papers[index % papers.length]!
      const ribbon = index === 0 || index === 3 ? accent : index === 1 ? '#c0392f' : index === 2 ? surface : '#fdf8ee'
      k.place([x, y, z], turn, () => {
        k.box(paper, [bw, bh, bd], [0, 0, 0], { r: 0.004 })
        const wide = Math.min(0.035, bw * 0.16)
        k.box(ribbon, [wide, bh + 0.004, bd + 0.004], [bw * 0.02, 0, 0])
        k.box(ribbon, [bw + 0.004, bh + 0.004, wide], [0, 0, bd * 0.02])
        const size = Math.min(0.15, bw * 0.55, tall)
        bow(k, ribbon, size, [bw * 0.02, bh + size * 0.12, bd * 0.02], [-0.9, 0.3, 0])
      })
    }
    const top = h * 0.62
    gift(0, [w * 0.42, top, d * 0.56], [-w * 0.23, 0, -d * 0.16], 0.1, h * 0.35)
    gift(1, [w * 0.34, h * 0.42, d * 0.44], [w * 0.24, 0, -d * 0.2], -0.14, h * 0.3)
    gift(2, [w * 0.24, h * 0.28, d * 0.26], [w * 0.02, 0, d * 0.27], 0.35, h * 0.25)
    gift(3, [w * 0.2, h * 0.36, d * 0.24], [w * 0.33, 0, d * 0.26], -0.3, h * 0.25)
    gift(4, [w * 0.2, h * 0.2, d * 0.28], [w * 0.25, h * 0.42 + 0.005, -d * 0.2], 0.35, h * 0.2)
    if (w > 0.7) gift(4, [w * 0.22, h * 0.22, d * 0.26], [-w * 0.3, 0, d * 0.29], -0.12, h * 0.2)
  },

  snowman(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, d) / 2
    const coal = '#26242a'
    const hat = h * 0.14
    // Belly, chest, head: as wide as given, stretched to the height.
    const [a, b, head] = [r * 0.98, r * 0.76, r * 0.56]
    const f = (h - hat - head * 0.6) / (a * 1.5 + b * 1.36 + head * 0.7)
    const y1 = a * 0.9 * f
    const y2 = y1 + (a * 0.6 + b * 0.68) * f
    const y3 = y2 + (b * 0.68 + head * 0.7) * f
    k.ball(surface, [a, a * 0.92 * f, a], [0, y1, 0], { fine: 24 })
    k.ball(surface, [b, b * 0.95 * f, b], [0, y2, 0], { fine: 22 })
    k.ball(surface, head, [0, y3, 0], { fine: 20 })
    // Face: coal eyes and smile, a carrot.
    for (const x of [-1, 1]) k.ball(coal, head * 0.11, [x * head * 0.34, y3 + head * 0.24, head * 0.88], { fine: 8 })
    k.rod('#e2792c', head * 0.15, 0.004, head * 0.75, [0, y3 + head * 0.02, head * 0.9], {
      rot: [Math.PI / 2 - 0.08, 0, 0],
      sides: 9,
    })
    for (const t of [-2, -1, 0, 1, 2]) {
      const turn = t * 0.23
      k.ball(
        coal,
        head * 0.06,
        [Math.sin(turn) * head * 0.95, y3 - head * (0.42 - 0.045 * t * t), Math.cos(turn) * head * 0.88],
        { fine: 6 },
      )
    }
    for (const t of [0.42, 0.02, -0.38])
      k.ball(coal, b * 0.075, [0, y2 + b * t * f, b * Math.sqrt(1 - t * t) * 0.99], { fine: 8 })
    // Scarf.
    const neck = (y2 + b * 0.8 * f + y3 - head * 0.78) / 2
    k.add(accent, new THREE.TorusGeometry(head * 0.86, head * 0.23, 8, 22).rotateX(Math.PI / 2).scale(1, 0.85, 1), [
      0,
      neck,
      0,
    ])
    const stripe = blend(accent, '#ffffff', 0.75)
    k.place([head * 0.42, neck + 0.01, head * 0.98], [-0.42, 0.3, 0.1], () => {
      const long = b * 0.8
      k.box(accent, [head * 0.4, long, 0.035], [0, -long, 0], { r: 0.012 })
      for (const y of [0.06, 0.2]) k.box(stripe, [head * 0.41, long * 0.07, 0.038], [0, -long * (1 - y), 0])
      for (const x of spread(5, -head * 0.16, head * 0.16))
        k.box(accent, [0.012, long * 0.12, 0.012], [x, -long * 1.1, 0])
    })
    // Hat with a sprig.
    const brim = y3 + head * 0.72
    const tall = Math.max(0.05, h - brim)
    k.place([0, brim, 0], [0, 0, -0.06], () => {
      k.rod('#2f2d33', head * 0.92, head * 0.92, 0.024, [0, 0, 0], { sides: 22 })
      k.rod('#2f2d33', head * 0.6, head * 0.64, tall - 0.012, [0, 0, 0], { sides: 20 })
      k.rod(accent, head * 0.615, head * 0.625, tall * 0.24, [0, 0.024, 0], { sides: 20 })
      for (const x of [-1, 1])
        k.add(
          '#3f7a4c',
          leaf(head * 0.3, head * 0.17, 0.01),
          [head * 0.12, 0.024 + tall * 0.12, head * 0.62],
          [-1.2, 0, x * 0.9],
        )
      k.ball('#c0342b', head * 0.055, [head * 0.12, 0.03 + tall * 0.12, head * 0.67], { fine: 6 })
    })
    // Stick arms, reaching up.
    const twig = '#5c4330'
    for (const x of [-1, 1]) {
      const from: V3 = [x * b * 0.85, y2 + b * 0.25, b * 0.15]
      const elbow: V3 = [x * (r * 0.82), y2 + b * 0.5, b * 0.35]
      const hand: V3 = [x * (r * 0.95), y2 + b * (x < 0 ? 1.25 : 0.85), b * 0.42]
      k.bar(twig, from, elbow, 0.017, 0.013, 6)
      k.bar(twig, elbow, hand, 0.013, 0.009, 6)
      k.bar(twig, hand, [hand[0] - x * 0.055, hand[1] + 0.08, hand[2]], 0.008, 0.004, 5)
      k.bar(twig, hand, [hand[0] + x * 0.012, hand[1] + 0.095, hand[2]], 0.008, 0.004, 5)
      k.bar(twig, elbow, [elbow[0] - x * 0.03, elbow[1] + 0.09, elbow[2] + 0.03], 0.007, 0.004, 5)
    }
  },

  sled(k) {
    const { w, d, h, surface } = k
    const seat = h * 0.62
    const x = w / 2 - 0.045
    const [back, front] = [-d / 2, d / 2]
    for (const side of [-1, 1]) {
      // Runners that curl up in front.
      const runner: V3[] = [
        [side * x, 0.02, back + 0.03],
        [side * x, 0.02, 0],
        [side * x, 0.022, front - 0.26],
        [side * x, h * 0.2, front - 0.08],
        [side * x, h * 0.62, front - 0.025],
        [side * x, h * 0.92, front - 0.09],
        [side * x, h * 0.9, front - 0.15],
      ]
      k.tube(surface, runner, 0.018, { steps: 22, sides: 6 })
      k.tube(
        STEEL,
        runner.slice(0, 4).map(([a, b, c]): V3 => [a, b - 0.013, c + (b > 0.05 ? 0.01 : 0)]),
        0.009,
        { steps: 12, sides: 5 },
      )
      for (const z of [-0.3, 0.12])
        k.bar(surface, [side * x, 0.03, z * d], [side * (x - 0.03), seat - 0.02, z * d], 0.015)
      k.box(surface, [0.03, 0.03, d * 0.74], [side * (x - 0.03), seat - 0.035, -d * 0.08], { r: 0.006 })
    }
    for (const z of [-0.3, 0.12]) k.box(surface, [2 * x, 0.028, 0.035], [0, seat - 0.06, z * d])
    const slats = Math.max(4, Math.round((w - 0.06) / 0.075))
    for (const at of spread(slats, -x + 0.03, x - 0.03))
      k.box(surface, [0.05, 0.016, d * 0.78], [at, seat - 0.006, -d * 0.08], { r: 0.006 })
    k.bar(surface, [-x, h * 0.62, front - 0.03], [x, h * 0.62, front - 0.03], 0.014)
    k.tube(
      '#c0392f',
      [
        [-x, h * 0.64, front - 0.03],
        [-x * 0.5, seat + 0.03, front - 0.3],
        [0.02, seat + 0.025, front - 0.42],
        [x * 0.55, seat + 0.03, front - 0.28],
        [x, h * 0.64, front - 0.03],
      ],
      0.008,
      { sides: 5 },
    )
    if (k.snowy) k.soft(SNOW, [w * 0.6, 0.04, d * 0.4], [-0.02, seat + 0.004, -d * 0.2], { n: 4 })
  },

  wreath(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, h) / 2
    const z = -d / 2 + 0.045
    const ring = r * 0.68
    k.place([0, h / 2, z], 0, () => {
      k.ring(shade(surface, 0.55), ring, r * 0.13, [0, 0, 0])
      // Needle sprigs pointing around the ring.
      const sprigs = 84
      for (let i = 0; i < sprigs; i++) {
        const a = (i / sprigs) * Math.PI * 2
        const lane = (i % 3) - 1
        const far = ring + lane * r * 0.1
        const long = r * 0.36
        const color = shade(surface, k.random(0.85, 1.35))
        const tip = k.snowy && i % 4 === 0 ? blend(color, SNOW, 0.8) : color
        const depth = r * 0.12 * (1 - Math.abs(lane) * 0.5)
        k.place(
          [Math.sin(a) * far, Math.cos(a) * far, Math.min(depth, d * 0.6)],
          [0, 0, -a - Math.PI / 2 - lane * 0.55],
          () => {
            k.add(tip, leaf(long, long * 0.3, 0.02, 0.5), [0, 0, 0], [-Math.PI / 2, Math.PI, 0])
          },
        )
      }
      const front = Math.min(d - 0.05, r * 0.24)
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * Math.PI * 2
        if (Math.cos(a) < -0.86) continue
        for (const [da, dr] of [
          [0, 0],
          [0.09, 0.05],
          [-0.06, 0.09],
        ] as const) {
          const far = ring + dr * r - 0.03 * r
          if (i % 3 !== 2)
            k.ball(gloss('#c0342b'), r * 0.052, [Math.sin(a + da) * far, Math.cos(a + da) * far, front], { fine: 7 })
          else if (!da)
            k.ball(gloss('#d9a63a'), r * 0.11, [Math.sin(a) * ring, Math.cos(a) * ring, front], { fine: 10 })
        }
      }
      bow(k, accent, r * 0.72, [0, -ring * 0.86, front])
      const lights = Array.from({ length: 14 }, (_, i): V3 => {
        const a = ((i + 0.2) / 14) * Math.PI * 2
        const far = ring + (i % 2 ? 0.13 : -0.12) * r
        return [Math.sin(a) * far, Math.cos(a) * far, front * 0.85]
      })
      bulbs(k, '#ffd796', lights, r * 0.028)
    })
  },

  candles(k) {
    const { w, d, h, surface, accent } = k
    // A candle arch from the Ore Mountains: seven candles over a small village.
    const flameH = Math.min(0.045, h * 0.12)
    const candle = Math.min(0.07, h * 0.17)
    const top = h - flameH - candle - 0.012
    const base = 0.03
    const thick = 0.018
    k.box(surface, [w, base, d], [0, 0, 0], { r: 0.008 })
    const [rx, ry] = [w / 2 - 0.02, top - base]
    const arc = (scale: number, i: number, n: number): [number, number] => {
      const a = Math.PI - (i / n) * Math.PI
      return [Math.cos(a) * rx * scale, base + Math.sin(a) * ry * scale]
    }
    const n = 24
    const outer = Array.from({ length: n + 1 }, (_, i) => arc(1, i, n))
    const inner = Array.from({ length: n + 1 }, (_, i) => arc(0.88, n - i, n))
    k.cutout(surface, [...outer, ...inner].reverse() as [number, number][], thick, [0, 0, 0])
    const count = 7
    const places: V3[] = []
    for (let i = 0; i < count; i++) {
      const [x, y] = arc(0.97, 0.06 * n + (i / (count - 1)) * 0.88 * n, n)
      k.rod(surface, 0.013, 0.016, 0.012, [x, y, 0], { sides: 10 })
      k.rod('#fbf5e6', 0.0085, 0.0085, candle, [x, y + 0.01, 0], { sides: 9 })
      places.push([x, y + 0.01 + candle, 0])
    }
    for (const at of places) flame(k, accent, at, flameH, k.dark ? 1.1 : 0.95)
    // Silhouettes: fir trees, a church, houses.
    const dark = shade(surface, 0.62)
    const fir = (x: number, s: number, z: number) => {
      for (const [y, wide] of [
        [0.1, 0.36],
        [0.34, 0.28],
        [0.58, 0.19],
      ] as const) {
        k.cutout(
          dark,
          [
            [-wide * s, y * s],
            [wide * s, y * s],
            [0, (y + 0.42) * s],
          ],
          0.006,
          [x, base, z],
        )
      }
      k.box(dark, [s * 0.08, s * 0.12, 0.006], [x, base, z])
    }
    const s = ry * 0.62
    fir(-rx * 0.6, s * 0.7, 0.012)
    fir(-rx * 0.4, s * 0.92, -0.01)
    fir(rx * 0.58, s * 0.78, 0.004)
    const house = (x: number, wide: number, high: number, z: number, roof: number) => {
      k.cutout(
        dark,
        [
          [-wide / 2, 0],
          [wide / 2, 0],
          [wide / 2, high],
          [0, high + roof],
          [-wide / 2, high],
        ],
        0.008,
        [x, base, z],
      )
      for (const dx of wide > 0.08 ? [-0.22, 0.22] : [0])
        k.box(
          shine(accent, k.dark ? 1.2 : 0.85),
          [wide * 0.2, high * 0.3, 0.002],
          [x + dx * wide, base + high * 0.4, z + 0.005],
        )
    }
    house(-rx * 0.07, s * 0.34, s * 0.75, 0, s * 0.62)
    house(rx * 0.24, s * 0.62, s * 0.42, 0.012, s * 0.3)
    k.light(accent, [0, top, d / 2 + 0.2], 0.22, 3)
  },

  reindeer(k) {
    const { w, d, h, surface, accent } = k
    const wire = parseColor(surface) && !k.isPhoto(surface) ? blend(surface, '#8a8478', 0.35) : surface
    const lights: V3[] = []
    // Wire lines with bulbs along them.
    const line = (points: V3[], closed = false, gap = h * 0.037) => {
      k.tube(wire, points, 0.008, { closed, sides: 4, steps: points.length * 5 })
      const curve = new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(...p)),
        closed,
      )
      const count = Math.max(2, Math.round(curve.getLength() / gap))
      for (const p of curve.getSpacedPoints(count)) lights.push([p.x, p.y, p.z])
    }
    const [x, body, belly] = [w * 0.24, h * 0.6, h * 0.42]
    const at = (px: number, y: number, z: number): V3 => [px * w, y * h, z * d]
    // Hoops around the body.
    for (const [z, scale] of [
      [-0.36, 0.78],
      [-0.2, 1],
      [-0.02, 0.96],
      [0.14, 1.06],
    ] as const) {
      const [cy, ry] = [(body + belly) / 2, ((body - belly) / 2) * scale]
      line(
        Array.from({ length: 8 }, (_, i): V3 => {
          const a = (i / 8) * Math.PI * 2
          return [Math.sin(a) * x * scale, cy + Math.cos(a) * ry, z * d]
        }),
        true,
      )
    }
    // Back, neck, head; belly.
    line([
      at(0, 0.56, -0.4),
      at(0, 0.61, -0.2),
      at(0, 0.6, 0.05),
      at(0, 0.68, 0.2),
      at(0, 0.8, 0.27),
      at(0, 0.83, 0.32),
      at(0, 0.78, 0.42),
      at(0, 0.735, 0.485),
    ])
    line([
      at(0, 0.735, 0.485),
      at(0, 0.71, 0.46),
      at(0, 0.72, 0.36),
      at(0, 0.62, 0.31),
      at(0, 0.45, 0.22),
      at(0, 0.42, 0),
      at(0, 0.44, -0.3),
    ])
    line([at(0, 0.56, -0.4), at(0, 0.62, -0.46), at(0, 0.6, -0.48)])
    for (const side of [-1, 1]) {
      const s = side * 0.2
      line([
        at(s, 0.52, 0.18),
        at(s * 1.1, 0.3, 0.17),
        at(s * 1.15, 0.16, side > 0 ? 0.24 : 0.15),
        at(s * 1.15, 0.012, side > 0 ? 0.2 : 0.17),
      ])
      line([at(s, 0.52, -0.32), at(s * 1.1, 0.32, -0.34), at(s * 1.1, 0.2, -0.41), at(s * 1.1, 0.012, -0.38)])
      line([at(s * 0.9, 0.5, 0.18), at(s * 1.2, 0.51, -0.06), at(s * 0.9, 0.5, -0.36)])
      line([
        at(0.03 * side, 0.82, 0.29),
        at(side * 0.2, 0.87, 0.23),
        at(side * 0.34, 0.93, 0.24),
        at(side * 0.36, 0.985, 0.31),
      ])
      line([at(side * 0.2, 0.87, 0.23), at(side * 0.23, 0.92, 0.31)])
      line([at(side * 0.33, 0.92, 0.24), at(side * 0.44, 0.96, 0.17)])
      line([at(0.04 * side, 0.81, 0.28), at(side * 0.17, 0.79, 0.24)])
    }
    bulbs(k, accent, lights, 0.012)
    k.ball(shine('#ff4a35', k.dark ? 1.4 : 1), 0.03, at(0, 0.735, 0.488), { fine: 10 })
    // A red ribbon around the neck.
    k.ring('#b3322f', w * 0.17, 0.016, at(0, 0.66, 0.235), { rot: [-0.8, 0, 0], sides: 16 })
    k.light(accent, at(0, 0.6, 0.5), 0.6, 4)
  },
}
