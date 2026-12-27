/** Fences, garden furniture, vehicles and small buildings. */
import * as THREE from 'three'
import { restHeight } from '../../house/catalog.js'
import { parseColor } from '../materials.js'
import { blossom } from './garden.js'
import {
  blend,
  BRASS,
  type Builder,
  DARK,
  GLASS,
  gloss,
  type Kit,
  shade,
  shine,
  SNOW,
  spread,
  STEEL,
  type V3,
} from './kit.js'
import { chair } from './living.js'

/** A pointed picket. */
function picket(k: Kit, w: number, h: number, depth: number, at: V3): void {
  const tip = w * 0.55
  k.cutout(
    k.surface,
    [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, h - tip],
      [0, h],
      [-w / 2, h - tip],
    ],
    depth,
    at,
  )
  if (k.snowy) k.box(SNOW, [w * 0.8, 0.022, depth * 1.4], [at[0], at[1] + h - tip * 0.75, at[2]], { r: 0.01 })
}

function post(k: Kit, h: number, thick: number, at: V3): void {
  k.box(k.surface, [thick, h - 0.03, thick], at, { r: 0.006 })
  k.rod(k.surface, thick * 0.78, 0.004, 0.035, [at[0], at[1] + h - 0.035, at[2]], {
    sides: 4,
    rot: [0, Math.PI / 4, 0],
  })
  if (k.snowy) k.soft(SNOW, [thick * 1.1, 0.04, thick * 1.1], [at[0], at[1] + h - 0.03, at[2]], { n: 3, fine: 3 })
}

/** A gabled roof: ridge along z, its underside at `y` over the walls; returns the ridge's height. */
function gable(
  k: Kit,
  color: string,
  w: number,
  d: number,
  y: number,
  rise: number,
  thick: number,
  over: number,
): void {
  const half = w / 2 + over
  const slope = Math.atan2(rise, w / 2)
  const long = half / Math.cos(slope)
  k.box(color, [thick * 1.6, thick * 1.5, d + 2 * over], [0, y + rise - thick * 0.3, 0])

  for (const x of [-1, 1]) {
    k.place([0, y + rise, 0], [0, 0, x * -slope], () => {
      k.box(color, [long, thick, d + 2 * over], [(x * long) / 2, 0, 0])
      if (k.snowy)
        k.box(SNOW, [long - 0.03, thick * 0.9 + 0.025, d + 2 * over - 0.03], [(x * (long - 0.02)) / 2, thick, 0], {
          r: 0.02,
        })
    })
  }
}

/** A wheel around the x axis, about its centre. */
function wheel(k: Kit, r: number, wide: number, at: V3): void {
  const lie: V3 = [0, 0, Math.PI / 2]
  k.place(at, 0, () => {
    k.lathe(
      '#26262a',
      [
        [r * 0.6, -wide / 2],
        [r * 0.92, -wide / 2],
        [r, -wide * 0.32],
        [r, wide * 0.32],
        [r * 0.92, wide / 2],
        [r * 0.6, wide / 2],
      ],
      [0, 0, 0],
      { rot: lie, sides: 24 },
    )
    k.rod(STEEL, r * 0.62, r * 0.62, wide * 0.8, [(wide * 0.8) / 2, 0, 0], { rot: lie, sides: 18 })
    for (let i = 0; i < 5; i++) {
      k.place([0, 0, 0], [(i / 5) * Math.PI * 2, 0, 0], () =>
        k.box('#3a3b40', [wide * 0.84, r * 0.22, r * 0.12], [0, r * 0.26, 0]),
      )
    }
    k.rod(STEEL, r * 0.14, r * 0.14, wide * 0.9, [(wide * 0.9) / 2, 0, 0], { rot: lie, sides: 10 })
  })
}

/** A wide wheel on a rim with ten spokes, standing on the ground. */
function sportWheel(k: Kit, r: number, wide: number): void {
  const lie: V3 = [0, 0, Math.PI / 2]
  k.place([0, r, 0], 0, () => {
    k.lathe(
      '#1d1d20',
      [
        [r * 0.74, -wide / 2],
        [r * 0.95, -wide / 2],
        [r, -wide * 0.36],
        [r, wide * 0.36],
        [r * 0.95, wide / 2],
        [r * 0.74, wide / 2],
      ],
      [0, 0, 0],
      { rot: lie, sides: 28 },
    )
    k.rod('#2a2b2e', r * 0.74, r * 0.74, wide * 0.7, [(wide * 0.7) / 2, 0, 0], { rot: lie, sides: 28 })
    k.ring('#d5d8da', r * 0.735, 0.014, [wide * 0.47, 0, 0], { rot: [0, Math.PI / 2, 0], sides: 22 })
    for (let i = 0; i < 10; i++) {
      k.place([0, 0, 0], [(i / 10) * Math.PI * 2, 0, 0], () =>
        k.box('#cfd2d5', [wide * 0.9, r * 0.62, r * 0.1], [0, r * 0.12, 0]),
      )
    }
    k.rod('#cfd2d5', r * 0.17, r * 0.17, wide * 0.94, [(wide * 0.94) / 2, 0, 0], { rot: lie, sides: 12 })
  })
}

/**
 * A rounded hull along z: cross-sections [z, half width, bottom, top], each a soft box.
 */
function hull(sections: [number, number, number, number][], n: number, around = 20): THREE.BufferGeometry {
  const points: number[] = []
  const index: number[] = []
  for (const [z, half, low, high] of sections) {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2 + Math.PI / 4
      const [c, s] = [Math.cos(a), Math.sin(a)]
      const f = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n)
      points.push(c * f * half, (low + high) / 2 + (s * f * (high - low)) / 2, z)
    }
  }
  const rings = sections.length
  for (let r = 0; r < rings - 1; r++) {
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around
      const [a, b] = [r * around, (r + 1) * around]
      index.push(a + i, a + j, b + j, a + i, b + j, b + i)
    }
  }
  for (let i = 1; i < around - 1; i++) {
    index.push(0, i + 1, i)
    const last = (rings - 1) * around
    index.push(last, last + i, last + i + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

export const OUTDOOR: Record<string, Builder> = {
  fence(k) {
    const { w, d, h, surface } = k
    const thick = Math.min(0.09, d)
    const posts = Math.max(2, Math.ceil(w / 2.1) + 1)
    for (const x of spread(posts, -w / 2 + thick / 2, w / 2 - thick / 2)) post(k, h, thick, [x, 0, 0])
    for (const y of [0.24, 0.72]) k.box(surface, [w - thick, 0.06, 0.025], [0, h * y, -0.012])
    const free = w - 2 * thick
    const count = Math.max(1, Math.round(free / 0.125))
    const each = free / count
    for (const x of spread(count, -free / 2 + each / 2, free / 2 - each / 2))
      picket(k, 0.075, h * 0.88, 0.018, [x, 0.05, 0.013])
  },

  gate(k) {
    const { w, d, h, surface } = k
    const thick = Math.min(0.1, Math.max(0.08, d))
    for (const x of [-1, 1]) post(k, h, thick, [x * (w / 2 - thick / 2), 0, 0])
    const free = w - 2 * thick - 0.03
    const count = Math.max(3, Math.round(free / 0.115))
    const arch = (x: number) => h * (0.78 + 0.14 * Math.cos((x / free) * Math.PI))
    for (const x of spread(count, -free / 2 + 0.036, free / 2 - 0.036))
      picket(k, 0.07, arch(x), 0.018, [x, 0.06, 0.016])
    for (const y of [0.24, 0.64]) k.box(surface, [free, 0.06, 0.024], [0, h * y, -0.01])
    const brace = Math.hypot(free, h * 0.4)
    k.box(surface, [brace - 0.05, 0.05, 0.022], [0, h * 0.44 + 0.03, -0.01], { rot: [0, 0, Math.atan2(h * 0.4, free)] })
    for (const y of [0.27, 0.67]) k.box(DARK, [0.16, 0.022, 0.006], [-free / 2 + 0.07, h * y, 0.03])
    k.box(DARK, [0.1, 0.02, 0.02], [free / 2 - 0.02, h * 0.67, 0.03], { r: 0.006 })
    k.ball(
      DARK,
      0.02,
      [free / 2 - 0.06, h * 0.68, 0.045].map((v, i) => (i === 2 ? Math.min(v, d / 2 + 0.02) : v)) as V3,
      { fine: 8 },
    )
  },

  bench(k) {
    const { w, d, h, surface } = k
    const seat = restHeight('bench', h) - 0.028
    const iron = '#33383a'
    const frames = Math.max(2, Math.ceil(w / 1.7) + 1)
    for (const x of spread(frames, -w / 2 + 0.09, w / 2 - 0.09)) {
      k.bar(iron, [x, 0, d / 2 - 0.05], [x, seat - 0.02, d / 2 - 0.09], 0.017)
      k.bar(iron, [x, 0, -d / 2 + 0.05], [x, seat, -d / 2 + 0.14], 0.017)
      k.bar(iron, [x, seat, -d / 2 + 0.14], [x, h - 0.03, -d / 2 + 0.03], 0.017)
      k.bar(iron, [x, seat - 0.02, d / 2 - 0.09], [x, seat - 0.02, -d / 2 + 0.13], 0.015)
      k.tube(
        iron,
        [
          [x, seat, d / 2 - 0.09],
          [x, seat + 0.19, d / 2 - 0.05],
          [x, seat + 0.22, d / 2 - 0.13],
          [x, seat + 0.21, -d / 2 + 0.1],
        ],
        0.014,
        { sides: 6 },
      )
    }
    for (const z of spread(5, d / 2 - 0.06, -d / 2 + 0.17))
      k.box(surface, [w, 0.028, 0.075], [0, seat, z], { r: 0.008 })
    for (const t of [0.3, 0.58, 0.86]) {
      const y = seat + (h - seat) * t - 0.03
      k.box(surface, [w, 0.075, 0.024], [0, y, -d / 2 + 0.155 - 0.11 * t], { rot: [-0.22, 0, 0], r: 0.008 })
    }
    if (k.snowy) {
      k.soft(SNOW, [w - 0.02, 0.075, d - 0.24], [0, seat + 0.02, 0.05], { n: 7, fine: 5 })
      k.soft(SNOW, [w - 0.02, 0.05, 0.05], [0, h - 0.035, -d / 2 + 0.05], { n: 4, fine: 3 })
    }
  },

  gardentable(k) {
    const { w, d, h, surface } = k
    const high = restHeight('gardentable', h)
    const [tw, td] = [w * 0.92, d * 0.42]
    const slats = Math.max(4, Math.round(td / 0.12))
    const each = td / slats
    for (const z of spread(slats, -td / 2 + each / 2, td / 2 - each / 2)) {
      k.box(surface, [tw, 0.028, each - 0.01], [0, high - 0.028, z], { r: 0.006 })
    }
    for (const x of [-1, 1]) {
      const at = x * tw * 0.36
      k.box(surface, [0.06, 0.05, td - 0.08], [at, high - 0.078, 0])
      for (const z of [-1, 1])
        k.bar(surface, [at, 0.02, z * td * 0.42], [at, high - 0.06, z * -td * 0.2], 0.03, 0.03, 4)
    }
    k.box(surface, [tw * 0.72, 0.05, 0.04], [0, high * 0.5, 0])
    const pairs = Math.max(2, Math.round(w / 1.1))
    for (const x of spread(pairs, -tw / 2 + tw / (2 * pairs), tw / 2 - tw / (2 * pairs))) {
      for (const side of [-1, 1]) {
        const deep = 0.48
        k.place([x, 0, side * (d / 2 - deep / 2)], side > 0 ? Math.PI : 0, () => {
          chair(k, [0.46, deep, h], surface, k.snowy ? SNOW : '#7f9c8f')
        })
      }
    }
    if (k.snowy) k.soft(SNOW, [tw - 0.02, 0.1, td - 0.02], [0, high - 0.012, 0], { n: 7, fine: 6 })
    else {
      k.lathe(
        '#e8e0cf',
        [
          [0, 0],
          [0.05, 0],
          [0.07, 0.06],
          [0.04, 0.12],
          [0.05, 0.14],
        ],
        [0, high, 0],
        { sides: 12 },
      )
      for (let i = 0; i < 6; i++) {
        const way = new THREE.Vector3(Math.sin(i * 1.05) * 0.8, 1, Math.cos(i * 1.05) * 0.8)
        if (high + 0.2 < h + 0.04)
          blossom(
            k,
            i % 2 ? '#d9708f' : '#f4e7c8',
            new THREE.Vector3(way.x * 0.06, high + 0.155, way.z * 0.06),
            way,
            0.04,
          )
      }
    }
  },

  parasol(k) {
    const { w, d, h, surface, accent } = k
    k.lathe(
      '#8d8a84',
      [
        [0, 0],
        [0.26, 0],
        [0.26, 0.05],
        [0.05, 0.09],
        [0, 0.09],
      ],
      [0, 0, 0],
      { sides: 20 },
    )
    k.rod(accent, 0.022, 0.02, h - 0.04, [0, 0.05, 0], { sides: 8 })
    const panels = 8
    const [rx, rz] = [w / 2, d / 2]
    const rim = h * 0.76
    const pale = blend(surface, '#fff8ea', 0.86)
    const p = (i: number, far: number): V3 => {
      const a = ((i + 0.5) / panels) * Math.PI * 2
      // The canvas hangs through a little between tip and rim.
      const y = rim + (h - 0.05 - rim) * (1 - far) - 0.05 * Math.sin(far * Math.PI)
      return [Math.sin(a) * rx * far, y, Math.cos(a) * rz * far]
    }
    for (let i = 0; i < panels; i++) {
      const data: number[] = []
      // From above, and a little further in from below: a fabric is drawn from one side.
      const inner = ([x, y, z]: V3): V3 => [x * 0.996, y - 0.004, z * 0.996]
      const quad = (a: V3, b: V3, c: V3, e: V3) => {
        data.push(...a, ...b, ...c, ...a, ...c, ...e)
        const [a2, b2, c2, e2] = [inner(a), inner(b), inner(c), inner(e)]
        data.push(...a2, ...c2, ...b2, ...a2, ...e2, ...c2)
      }
      const steps = [0, 0.33, 0.66, 1]
      for (let s = 0; s < 3; s++)
        quad(p(i, steps[s]!), p(i, steps[s + 1]!), p(i + 1, steps[s + 1]!), p(i + 1, steps[s]!))
      const low = ([x, y, z]: V3): V3 => [x, y - 0.12, z]
      quad(p(i, 1), low(p(i, 1)), low(p(i + 1, 1)), p(i + 1, 1))
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data), 3))
      geometry.computeVertexNormals()
      k.add(i % 2 ? pale : surface, geometry)
      k.bar(accent, [0, h * 0.72, 0], p(i, 0.7), 0.008, 0.008, 4)
    }
    k.ball(accent, 0.03, [0, h - 0.03, 0], { fine: 8 })
    if (k.snowy)
      k.lathe(
        SNOW,
        [
          [rx * 0.8, rim + (h - 0.05 - rim) * 0.2 - 0.02],
          [rx * 0.6, rim + (h - rim) * 0.4],
          [rx * 0.2, h - 0.05],
          [0, h - 0.01],
        ],
        [0, 0, 0],
        { sides: 8, stretch: [1, rz / rx], rot: [0, Math.PI / 8, 0] },
      )
  },

  gardenshed(k) {
    const { w, d, h, surface, accent } = k
    const over = 0.12
    const [bw, bd] = [w - 2 * over - 0.02, d - 2 * over - 0.02]
    const rise = Math.min(0.62, h * 0.27)
    const snow = k.snowy ? 0.09 : 0
    const wall = h - rise - 0.07 - snow
    // Gable to the front.
    k.cutout(
      surface,
      [
        [-bw / 2, 0],
        [bw / 2, 0],
        [bw / 2, wall],
        [0, wall + rise * 0.97],
        [-bw / 2, wall],
      ],
      bd,
      [0, 0, 0],
    )
    gable(k, accent, bw, bd, wall, rise * 0.98, 0.05, over)
    const trim = '#f4efe4'
    const z = bd / 2
    for (const x of [-1, 1])
      for (const side of [-1, 1]) k.box(trim, [0.07, wall, 0.07], [x * (bw / 2 - 0.02), 0, side * (z - 0.02)])
    // Door and window with a warm light in the evening.
    const door = Math.min(0.8, bw * 0.4)
    const tall = Math.min(1.75, wall * 0.98)
    const dx = -bw * 0.2
    k.box(trim, [door + 0.12, tall + 0.06, 0.03], [dx, 0, z + 0.005])
    k.box(accent, [door, tall, 0.03], [dx, 0.02, z + 0.015])
    for (const y of [0.16, 0.8]) k.box(shade(accent, 1.25), [door - 0.08, 0.08, 0.02], [dx, tall * y, z + 0.032])
    k.ball(BRASS, 0.025, [dx + door * 0.38, tall * 0.52, z + 0.045], { fine: 8 })
    const pane = Math.min(0.55, bw * 0.28)
    const wx = bw * 0.27
    const y = wall * 0.48
    k.box(trim, [pane + 0.1, pane + 0.1, 0.03], [wx, y - 0.05, z + 0.005])
    k.box(k.dark ? shine('#ffc46b', 0.9) : gloss('#6f8f9e'), [pane, pane, 0.02], [wx, y, z + 0.014])
    k.box(trim, [0.025, pane, 0.02], [wx, y, z + 0.024])
    k.box(trim, [pane, 0.025, 0.02], [wx, y + pane / 2, z + 0.024])
    k.box(accent, [pane + 0.08, 0.12, 0.13], [wx, y - 0.2, z + 0.07], { r: 0.01 })
    for (const x of spread(4, wx - pane * 0.42, wx + pane * 0.42)) {
      if (k.scene.season === 'winter')
        k.ball(k.snowy ? SNOW : '#4d7347', [0.07, 0.045, 0.05], [x, y - 0.075, z + 0.07], { fine: 7 })
      else blossom(k, '#d9566f', new THREE.Vector3(x, y - 0.03, z + 0.08), new THREE.Vector3(0, 0.7, 1), 0.055)
    }
    // A heart in the gable.
    const s = 0.07
    k.cutout(
      trim,
      [
        [0, -s],
        [s, 0.1 * s],
        [s * 0.95, s * 0.75],
        [s * 0.5, s],
        [0, s * 0.55],
        [-s * 0.5, s],
        [-s * 0.95, s * 0.75],
        [-s, 0.1 * s],
      ],
      0.02,
      [0, wall + rise * 0.42, z + 0.008],
    )
  },

  greenhouse(k) {
    const { w, d, h, surface } = k
    const frame = parseColor(surface) ? gloss(surface) : surface
    const rise = h * 0.25
    const wall = h - rise - 0.02
    const [x, z] = [w / 2 - 0.02, d / 2 - 0.02]
    const bars = Math.max(2, Math.round(d / 0.6))
    // Ridge along z, door in front.
    for (const side of [-1, 1]) {
      for (const at of spread(bars + 1, -z, z)) {
        k.bar(frame, [side * x, 0, at], [side * x, wall, at], 0.016, 0.016, 4)
        k.bar(frame, [side * x, wall, at], [0, h - 0.02, at], 0.014, 0.014, 4)
      }
      for (const y of [0.03, wall * 0.5, wall]) k.bar(frame, [side * x, y, -z], [side * x, y, z], 0.016, 0.016, 4)
      for (const y of [0.03, wall]) k.bar(frame, [-x, y, side * z], [x, y, side * z], 0.016, 0.016, 4)
      k.box(GLASS, [0.006, wall - 0.05, 2 * z], [side * x, 0.03, 0])
      const slope = Math.atan2(rise, x)
      const long = Math.hypot(rise, x)
      k.box(GLASS, [long, 0.006, 2 * z], [(side * x) / 2, wall + rise / 2, 0], { rot: [0, 0, -side * slope] })
      if (k.snowy)
        k.soft(SNOW, [long * 0.86, 0.06, 2 * z - 0.05], [side * x * 0.48, wall + rise * 0.53, 0], {
          rot: [0, 0, -side * slope],
          n: 7,
        })
      k.cutout(
        GLASS,
        [
          [-x, 0.03],
          [x, 0.03],
          [x, wall],
          [0, h - 0.03],
          [-x, wall],
        ],
        0.006,
        [0, 0, side * z],
      )
    }
    k.bar(frame, [0, h - 0.02, -z], [0, h - 0.02, z], 0.018, 0.018, 4)
    const door = Math.min(0.75, w * 0.36)
    for (const side of [-1, 1])
      k.bar(frame, [(side * door) / 2, 0, z], [(side * door) / 2, wall + rise * 0.6, z], 0.02, 0.02, 4)
    k.bar(frame, [-door / 2, wall * 0.5, z], [door / 2, wall * 0.5, z], 0.014, 0.014, 4)
    k.ball(DARK, 0.022, [door * 0.36, wall * 0.54, z + 0.015], { fine: 8 })
    // Beds with tomatoes on both sides.
    const bed = (w - door) / 2 - 0.1
    for (const side of [-1, 1]) {
      const bx = side * (x - bed / 2 - 0.04)
      k.box('#8b6a4c', [bed, 0.26, 2 * z - 0.1], [bx, 0, 0], { r: 0.01 })
      k.box('#4d3a2d', [bed - 0.05, 0.02, 2 * z - 0.15], [bx, 0.25, 0])
      for (const pz of spread(Math.max(2, Math.round(d / 0.55)), -z + 0.28, z - 0.28)) {
        const top = wall * k.random(0.7, 0.92)
        k.bar('#b08a5b', [bx, 0.25, pz], [bx, top, pz], 0.008, 0.008, 4)
        for (let i = 0; i < 7; i++) {
          const y = 0.4 + ((top - 0.45) * i) / 6
          k.ball(
            shade('#5f8f47', k.random(0.85, 1.2)),
            [bed * k.random(0.2, 0.32), k.random(0.07, 0.12), k.random(0.09, 0.15)],
            [bx + k.random(-0.07, 0.07), y, pz + k.random(-0.08, 0.08)],
            { fine: 7 },
          )
          if (i % 2)
            k.ball(gloss('#cf3b2c'), 0.032, [bx - side * bed * 0.28, y + 0.05, pz + k.random(-0.1, 0.1)], { fine: 7 })
        }
      }
    }
  },

  pond(k) {
    const { w, d, h, surface, accent } = k
    const ice = k.snowy
    const water = ice ? blend(surface, '#e3f0f5', 0.72) : surface
    const edge = (scale: number): [number, number][] =>
      Array.from({ length: 36 }, (_, i) => {
        const a = (i / 36) * Math.PI * 2
        const wave = 0.93 + 0.05 * Math.sin(a * 2 + 0.6) + 0.02 * Math.sin(a * 5)
        return [Math.cos(a) * wave * (w / 2) * scale, Math.sin(a) * wave * (d / 2) * scale]
      })
    const flat = (color: Parameters<Kit['cutout']>[0], scale: number, y: number, thick: number) =>
      k.place([0, y, 0], [-Math.PI / 2, 0, 0], () => k.cutout(color, edge(scale), thick, [0, 0, thick / 2]))
    flat('#5b5348', 0.96, 0, h * 0.28)
    flat(gloss(water), 0.9, 0, h * 0.42)
    // Stones around it.
    const ring = edge(0.93)
    const stones = Math.round((w + d) * 7.5)
    const textured = parseColor(accent) ? accent : '#a49b8c'
    for (let i = 0; i < stones; i++) {
      const [x, z] = ring[Math.floor((i / stones) * ring.length)]!
      const size = k.random(0.07, 0.115)
      k.ball(
        shade(textured, k.random(0.82, 1.15)),
        [size, Math.min(h * 0.5, size * 0.6), size * 0.8],
        [x * 0.985, h * 0.42, z * 0.985],
        { fine: 8, rot: [0, k.random(0, 3), 0] },
      )
      if (ice) k.ball(SNOW, [size * 0.8, h * 0.2, size * 0.65], [x * 0.985, h * 0.8, z * 0.985], { fine: 6 })
    }
    if (ice) {
      // Skating tracks, on the ice in a long pond, too.
      const wide = Math.min(w, d * 1.45)
      for (const [r, x] of [
        [0.2, -0.1],
        [0.14, 0.16],
      ] as const)
        k.ring('#ffffff', wide * r, 0.004, [w * x, h * 0.42, 0], { rot: [Math.PI / 2, 0, 0] })
      return
    }
    for (const [x, z, r] of [
      [-0.22, 0.1, 0.13],
      [-0.13, -0.12, 0.1],
      [0.2, 0.16, 0.12],
      [0.27, 0, 0.08],
    ] as const) {
      const leafy = Array.from({ length: 15 }, (_, i): [number, number] => {
        const a = 0.3 + (i / 14) * 5.7
        return [Math.cos(a) * r, Math.sin(a) * r]
      })
      k.place([x * w, h * 0.42, z * d], [-Math.PI / 2, 0, 0], () =>
        k.cutout(shade('#5c8f4e', 0.9 + r * 2), [[0, 0], ...leafy], 0.008, [0, 0, 0.006]),
      )
    }
    for (const [x, z] of [
      [-0.2, 0.08],
      [0.22, 0.14],
    ] as const) {
      const at = new THREE.Vector3(x * w, h * 0.42 + 0.02, z * d)
      blossom(k, '#f3b8cc', at, new THREE.Vector3(0, 1, 0), 0.075)
      blossom(k, '#fbe3ea', at.setY(at.y + 0.012), new THREE.Vector3(0.05, 1, 0.1), 0.05)
    }
  },

  car(k) {
    const { w, d, h, surface } = k
    const paint = parseColor(surface) ? gloss(surface) : surface
    const f = d / 4.2
    const r = Math.min(0.33, h * 0.22)
    const half = w / 2 - 0.07
    const low = r * 0.62
    const belt = h * 0.6
    const snow = k.snowy ? 0.05 : 0
    // Lower body, from the back to the front.
    k.add(
      paint,
      hull(
        [
          [-2.08 * f, half * 0.8, low + 0.12, belt * 0.88],
          [-1.98 * f, half * 0.93, low + 0.03, belt * 0.97],
          [-1.5 * f, half, low, belt],
          [0, half, low, belt * 1.02],
          [0.75 * f, half, low, belt],
          [1.45 * f, half * 0.98, low, belt * 0.93],
          [1.9 * f, half * 0.92, low + 0.03, belt * 0.82],
          [2.08 * f, half * 0.78, low + 0.12, belt * 0.7],
        ],
        5,
        28,
      ),
    )
    // The cabin: dark glass with a painted roof and pillars.
    const roof = h - snow
    const cabin: [number, number, number, number][] = [
      [-1.72 * f, half * 0.78, belt - 0.1, belt + 0.03],
      [-1.35 * f, half * 0.82, belt - 0.1, roof - 0.16],
      [-1.02 * f, half * 0.8, belt - 0.1, roof - 0.035],
      [-0.3 * f, half * 0.8, belt - 0.1, roof - 0.012],
      [0.2 * f, half * 0.8, belt - 0.1, roof - 0.05],
      [0.9 * f, half * 0.85, belt - 0.1, belt + 0.02],
    ]
    k.add(gloss('#2c3d49'), hull(cabin, 6, 24))
    k.add(
      paint,
      hull(
        [
          [-1.3 * f, half * 0.74, roof - 0.15, roof - 0.1],
          [-1.02 * f, half * 0.8, roof - 0.1, roof - 0.018],
          [-0.3 * f, half * 0.81, roof - 0.085, roof],
          [0.18 * f, half * 0.79, roof - 0.12, roof - 0.03],
          [0.26 * f, half * 0.76, roof - 0.13, roof - 0.07],
        ],
        4,
        24,
      ),
    )
    for (const x of [-1, 1]) {
      const [top, base] = [half * 0.77, half * 0.86]
      k.bar(paint, [x * base, belt - 0.02, 0.86 * f], [x * top, roof - 0.09, 0.2 * f], 0.03, 0.028, 6)
      k.bar(paint, [x * base, belt - 0.02, -0.38 * f], [x * top, roof - 0.07, -0.36 * f], 0.034, 0.03, 6)
      k.bar(paint, [x * base * 0.97, belt - 0.02, -1.66 * f], [x * top * 0.97, roof - 0.12, -1.24 * f], 0.05, 0.045, 6)
      // Door lines, handles, mirrors.
      const side = x * (half + 0.001)
      for (const z of [0.72, -0.38, -1.12]) k.box(DARK, [0.006, belt * 0.58, 0.008], [side, low + 0.07, z * f])
      for (const z of [-0.2, -0.94]) k.box(STEEL, [0.024, 0.022, 0.13], [side, belt * 0.86, z * f], { r: 0.008 })
      k.soft(paint, [0.13, 0.1, 0.09], [x * (half - 0.01), belt + 0.03, 0.66 * f], { n: 3.4, fine: 3 })
      k.box(DARK, [0.02, 0.07, d * 0.4], [side, low + 0.02, 0], { r: 0.008 })
      for (const z of [-1.3, 1.32]) {
        // Arches and wheels.
        k.rod('#1d1d20', r * 1.17, r * 1.17, 0.02, [x * half + 0.015, r * 1.18, z * f], {
          rot: [0, 0, Math.PI / 2],
          sides: 24,
        })
        wheel(k, r, 0.19, [x * (half - 0.055), r, z * f])
      }
      // Lamps.
      const lit = k.dark && k.outside ? 0.8 : 0.4
      k.ball(shine('#fff0c4', lit), [0.13, 0.085, 0.05], [x * half * 0.63, belt * 0.68, 2.035 * f], { fine: 12 })
      k.soft(gloss('#b5241f'), [0.16, 0.11, 0.05], [x * half * 0.66, belt * 0.7, -2.07 * f], { n: 4, fine: 3 })
    }
    k.box('#2b2b2e', [half * 1.02, 0.1, 0.04], [0, low + 0.13, 2.065 * f], { r: 0.015 })
    for (const z of [-1, 1]) {
      k.box(STEEL, [half * 1.62, 0.06, 0.05], [0, low + 0.06, z * 2.062 * f], { r: 0.022 })
      k.box('#f7f5ee', [0.42, 0.095, 0.012], [0, low + (z > 0 ? 0.135 : 0.19), z * 2.095 * f], { r: 0.004 })
    }
    k.ball(STEEL, 0.035, [0, belt * 0.72, 2.075 * f], { fine: 8 })
    if (k.snowy) {
      k.soft(SNOW, [half * 1.44, 0.085, 1.4 * f], [0, roof - 0.04, -0.5 * f], { n: 5, fine: 5 })
      k.soft(SNOW, [half * 1.62, 0.09, 0.95 * f], [0, belt * 0.895, 1.36 * f], { rot: [0.13, 0, 0], n: 5, fine: 5 })
    }
  },

  /** A lowered double-cab van with an open steel bed instead of its rear: roll bar, stripe, tailgate down. */
  pickup(k) {
    const { w, d, h, surface, accent } = k
    const paint = parseColor(surface) ? gloss(surface) : surface
    const stripe = parseColor(accent) ? gloss(accent) : accent
    const glass = gloss('#20282e')
    const plate = '#a4a9ad'
    const f = d / 5.5
    const s = h / 1.95
    const r = 0.345 * s
    const half = w / 2 - 0.09
    const low = 0.27 * s
    const belt = 1.12 * s
    const [back, wall] = [-2.18 * f, -0.56 * f]
    const [rear, front] = [-1.12 * f, 1.86 * f]

    // The cab up to the windows, with its short bonnet.
    k.add(
      paint,
      hull(
        [
          [wall, half, low, belt],
          [1.4 * f, half, low, belt],
          [2.08 * f, half * 0.99, low, belt * 0.99],
          [2.46 * f, half * 0.97, low, belt * 0.92],
          [2.67 * f, half * 0.93, low + 0.02, belt * 0.84],
          [2.74 * f, half * 0.86, low + 0.07, belt * 0.76],
        ],
        11,
        40,
      ),
    )
    // Dark windows all around, the roof with its long ribs.
    k.add(
      glass,
      hull(
        [
          [wall - 0.02, half * 0.85, belt - 0.12, h - 0.13],
          [wall + 0.08, half * 0.9, belt - 0.12, h - 0.06],
          [1.08 * f, half * 0.9, belt - 0.12, h - 0.06],
          [1.42 * f, half * 0.89, belt - 0.12, h - 0.17],
          [2.16 * f, half * 0.93, belt - 0.12, belt + 0.01],
        ],
        8,
        32,
      ),
    )
    k.add(
      paint,
      hull(
        [
          [wall - 0.05, half * 0.8, h - 0.13, h - 0.05],
          [wall + 0.04, half * 0.87, h - 0.15, h - 0.012],
          [1.03 * f, half * 0.87, h - 0.14, h - 0.012],
          [1.32 * f, half * 0.85, h - 0.17, h - 0.06],
          [1.44 * f, half * 0.8, h - 0.17, h - 0.12],
        ],
        7,
        32,
      ),
    )
    for (let i = -3; i <= 3; i++) {
      k.box(blend(surface, '#ffffff', 0.3), [0.05, 0.012, 1.3 * f], [i * half * 0.22, h - 0.014, 0.16 * f])
    }

    // The bed: two walls, a steel floor, the dark inside, the tailgate that lies open.
    const long = wall - back
    const middle = (wall + back) / 2
    const inner = 2 * half - 0.24
    const floor = 0.6 * s
    k.box('#1b1c1f', [2 * half - 0.1, floor - low - 0.03, long], [0, low + 0.03, middle])
    k.box(plate, [inner, 0.02, long], [0, floor, middle])
    k.box('#222326', [inner, belt - floor, 0.03], [0, floor, wall - 0.02])
    k.box(paint, [2 * half - 0.06, 0.07, 0.52 * f], [0, floor - 0.06, back - 0.26 * f], { r: 0.02 })
    k.box(plate, [inner, 0.012, 0.48 * f], [0, floor + 0.009, back - 0.25 * f])
    k.box(STEEL, [2 * half - 0.1, 0.05, 0.05], [0, belt - 0.12, wall - 0.12])
    k.box(STEEL, [half * 1.5, 0.05, 0.05], [0, low + 0.02, back - 0.02], { r: 0.02 })

    for (const x of [-1, 1]) {
      k.box(paint, [0.11, belt - low, long + 0.02], [x * (half - 0.055), low, middle], { r: 0.03 })
      k.box(plate, [0.02, 0.15, long + 0.3 * f], [x * (inner / 2 - 0.02), floor + 0.02, middle - 0.15 * f])
      k.bar(
        STEEL,
        [x * (half - 0.1), floor + 0.32, back + 0.1],
        [x * (half - 0.08), floor + 0.02, back - 0.42 * f],
        0.008,
      )
      // Tail lamps: red with a clear band, and the round ones on the tailgate.
      k.box(gloss('#b8201c'), [0.13, 0.42 * s, 0.05], [x * (half - 0.066), belt - 0.52 * s, back - 0.005])
      k.box(gloss('#eadfda'), [0.134, 0.11 * s, 0.052], [x * (half - 0.066), belt - 0.33 * s, back - 0.006])
      for (const [i, color] of ['#b8201c', '#b8201c', '#e9e4dc'].entries()) {
        k.ball(gloss(color), [0.024, 0.024, 0.01], [x * (half - 0.32 + i * 0.09), floor - 0.025, back - 0.522 * f], {
          fine: 8,
        })
      }
      // The stripe: panels from the tail to the front door.
      const side = x * (half + 0.002)
      const panels = 11
      const step = (1.75 * f - back - 0.06) / panels
      for (let i = 0; i < panels; i++) {
        k.box(stripe, [0.01, 0.15 * s, step - 0.022], [side, belt - 0.2 * s, back + 0.06 + step * (i + 0.5)])
      }
      // Pillars, door lines, handles, mirrors, the sill.
      const [top, base] = [half * 0.86, half * 0.945]
      k.bar(paint, [x * base, belt - 0.04, 2.08 * f], [x * top, h - 0.1, 1.32 * f], 0.036, 0.032, 6)
      for (const [z, thick] of [
        [0.72, 0.04],
        [-0.12, 0.05],
        [-0.5, 0.075],
      ] as const) {
        k.bar(paint, [x * base, belt - 0.04, z * f], [x * top, h - 0.08, z * f], thick, thick * 0.9, 6)
      }
      for (const z of [1.62, 0.72, -0.3]) k.box(DARK, [0.006, belt * 0.66, 0.008], [side, low + 0.08, z * f])
      for (const z of [0.86, -0.12]) k.box(STEEL, [0.026, 0.024, 0.16], [side, belt - 0.05, z * f])
      k.soft(paint, [0.13, 0.2, 0.1], [x * (half + 0.03), belt + 0.02, 1.68 * f], { n: 4, fine: 3 })
      k.box(DARK, [0.03, 0.06, front - rear - 2.5 * r], [side, low - 0.01, (front + rear) / 2])
      for (const z of [rear, front]) {
        k.rod('#101113', r * 1.13, r * 1.13, 0.02, [x * half + 0.012, r * 1.13, z], {
          rot: [0, 0, Math.PI / 2],
          sides: 28,
        })
        k.place([x * (half - 0.07), 0, z], x < 0 ? Math.PI : 0, () => sportWheel(k, r, 0.24))
      }
      const lit = k.dark && k.outside ? 0.8 : 0.4
      k.box(shine('#fff0c4', lit), [0.26, 0.2 * s, 0.06], [x * half * 0.7, belt * 0.6, 2.735 * f], { r: 0.03 })
      // The roll bar's braces.
      k.bar(
        STEEL,
        [x * half * 0.78, h - 0.16, wall - 0.13],
        [x * (half - 0.06), belt, back + 0.62 * f],
        0.032,
        0.032,
        10,
      )
      k.box(STEEL, [0.09, 0.02, 0.14], [x * (half - 0.055), belt - 0.004, back + 0.6 * f])
    }
    const [foot, high] = [half - 0.06, h - 0.045]
    k.tube(
      STEEL,
      [
        [-foot, belt, wall - 0.2],
        [-half * 0.82, high - 0.2, wall - 0.13],
        [-half * 0.7, high, wall - 0.12],
        [0, high + 0.008, wall - 0.12],
        [half * 0.7, high, wall - 0.12],
        [half * 0.82, high - 0.2, wall - 0.13],
        [foot, belt, wall - 0.2],
      ],
      0.036,
      { steps: 32, sides: 8 },
    )
    k.box('#1f2023', [half * 1.15, 0.16 * s, 0.03], [0, belt * 0.6, 2.735 * f])
    k.box('#1f2023', [half * 1.3, 0.09, 0.03], [0, low + 0.09, 2.735 * f])
    if (k.snowy) {
      k.soft(SNOW, [half * 1.6, 0.09, 1.7 * f], [0, h - 0.05, 0.25 * f], { n: 6, fine: 4 })
      k.soft(SNOW, [half * 1.6, 0.07, 0.5 * f], [0, belt * 0.93, 2.28 * f], { rot: [0.24, 0, 0], n: 5, fine: 4 })
      k.soft(SNOW, [inner * 0.94, 0.07, long * 0.92], [0, floor + 0.01, middle], { n: 6, fine: 4 })
    }
  },

  bicycle(k) {
    const { w, d, h, surface } = k
    const f = d / 1.75
    const r = Math.min(0.33 * f, h * 0.32)
    const [back, front] = [-d / 2 + r + 0.005, d / 2 - r - 0.005]
    const paint = parseColor(surface) ? gloss(surface) : surface
    const turn: V3 = [0, Math.PI / 2, 0]
    for (const z of [back, front]) {
      k.ring('#232326', r - 0.018, 0.018, [0, r, z], { rot: turn, sides: 32 })
      k.ring(STEEL, r - 0.042, 0.007, [0, r, z], { rot: turn, sides: 28 })
      k.bar(STEEL, [-0.05, r, z], [0.05, r, z], 0.016)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI
        const [y, dz] = [Math.sin(a) * (r - 0.04), Math.cos(a) * (r - 0.04)]
        k.bar(STEEL, [0, r - y, z - dz], [0, r + y, z + dz], 0.002, 0.002, 3, true)
      }
      const guard = Array.from({ length: 8 }, (_, i): V3 => {
        const a = (z < 0 ? 0.5 : -0.1) + (i / 7) * 2.6
        return [0, r + Math.sin(a) * (r + 0.02), z + Math.cos(a) * (r + 0.02)]
      })
      k.tube(paint, guard, 0.012, { sides: 5 })
    }
    const crank: V3 = [0, r * 0.88, back + d * 0.27]
    const saddle: V3 = [0, h * 0.8, back + d * 0.17]
    const head: V3 = [0, h * 0.82, front - d * 0.13]
    const neck: V3 = [0, h * 0.62, front - d * 0.1]
    k.bar(paint, crank, saddle, 0.016)
    k.bar(paint, crank, neck, 0.018)
    k.bar(paint, [0, h * 0.62, back + d * 0.2], [0, h * 0.72, front - d * 0.115], 0.016)
    k.bar(paint, head, neck, 0.019)
    for (const x of [-1, 1]) {
      k.bar(paint, [x * 0.04, r, back], [x * 0.015, crank[1], crank[2]], 0.009)
      k.bar(paint, [x * 0.04, r, back], [x * 0.012, h * 0.66, back + d * 0.19], 0.008)
      k.bar(paint, [x * 0.045, r, front], [x * 0.03, h * 0.62, front - d * 0.095], 0.011)
      k.bar(STEEL, [x * 0.05, crank[1], crank[2]], [x * 0.07, crank[1] - x * 0.13, crank[2] + 0.07], 0.008)
      k.box(DARK, [0.08, 0.02, 0.07], [x * 0.11, crank[1] - x * 0.13 - 0.01, crank[2] + 0.07], { r: 0.006 })
      k.tube(
        STEEL,
        [
          [0, h * 0.94, front - d * 0.15],
          [x * w * 0.25, h * 0.96, front - d * 0.14],
          [x * (w / 2 - 0.03), h * 0.95, front - d * 0.25],
        ],
        0.01,
        { sides: 5 },
      )
      k.bar(
        '#7a4a2c',
        [x * (w / 2 - 0.028), h * 0.95, front - d * 0.23],
        [x * (w / 2 - 0.018), h * 0.945, front - d * 0.31],
        0.017,
      )
    }
    k.bar(STEEL, head, [0, h * 0.94, front - d * 0.15], 0.012)
    k.ring(STEEL, 0.075, 0.008, crank, { rot: turn })
    k.bar(STEEL, saddle, [0, h * 0.87, back + d * 0.16], 0.012)
    k.soft('#7a4a2c', [0.17, 0.06, 0.15], [0, h * 0.87, back + d * 0.13], { n: 3, fine: 3 })
    k.soft('#7a4a2c', [0.07, 0.05, 0.2], [0, h * 0.875, back + d * 0.2], { n: 3, fine: 3 })
    // A basket and a lamp in front, a rack at the back.
    const basket: V3 = [0, h * 0.74, front + 0.02]
    k.lathe(
      '#b98d5c',
      [
        [0, 0],
        [0.1, 0],
        [0.14, 0.17],
        [0.13, 0.17],
        [0.09, 0.01],
      ],
      basket,
      { sides: 14, stretch: [1.1, 0.8] },
    )
    k.ring('#96683c', 0.14, 0.01, [0, basket[1] + 0.17, basket[2]], { rot: [Math.PI / 2, 0, 0] })
    k.ball(k.dark ? shine('#fff0c4', 1.1) : STEEL, 0.035, [0, h * 0.68, front + 0.02], { fine: 10 })
    k.box(STEEL, [0.11, 0.012, d * 0.2], [0, r * 2 + 0.04, back - 0.02], { r: 0.004 })
  },

  mailbox(k) {
    const { w, d, h, surface } = k
    const box = Math.min(0.34, h * 0.32)
    const y = h - box - 0.03
    const paint = parseColor(surface) ? gloss(surface) : surface
    k.box('#5c4736', [0.08, y + 0.05, 0.08], [0, 0, -d * 0.1], { r: 0.008 })
    k.cutout(
      paint,
      [
        [-w / 2 + 0.01, 0],
        [w / 2 - 0.01, 0],
        [w / 2 - 0.01, box * 0.72],
        [w * 0.36, box * 0.9],
        [w * 0.16, box],
        [-w * 0.16, box],
        [-w * 0.36, box * 0.9],
        [-w / 2 + 0.01, box * 0.72],
      ],
      d - 0.03,
      [0, y, -0.015],
      { r: 0.012 },
    )
    const z = d / 2 - 0.03
    k.box('#fdf8ec', [w * 0.5, 0.11, 0.004], [0.01, y + box * 0.56, z + 0.012], { rot: [0.12, 0, 0.06] })
    k.box(paint, [w * 0.76, 0.05, 0.03], [0, y + box * 0.66, z + 0.004], { r: 0.012, rot: [0.3, 0, 0] })
    k.box(shade(surface, 0.7), [w * 0.62, 0.02, 0.006], [0, y + box * 0.3, z + 0.001])
    k.ball(STEEL, 0.014, [0, y + box * 0.16, z + 0.004], { fine: 8 })
    // A posthorn, simplified.
    k.ring(DARK, 0.03, 0.006, [0, y + box * 0.45, z + 0.002], { sides: 14 })
    if (k.snowy) k.soft(SNOW, [w * 0.92, 0.07, d - 0.02], [0, h - 0.055, -0.01], { n: 4 })
  },

  birdhouse(k) {
    const { w, d, h, surface, accent } = k
    const [bw, bd] = [w * 0.62, d * 0.62]
    const box = Math.min(0.24, h * 0.17)
    const rise = 0.12
    const y = h - box - rise - 0.06
    k.box(surface, [0.07, y, 0.07], [0, 0, 0], { r: 0.006 })
    for (const x of [-1, 1]) k.bar(surface, [x * 0.02, y - 0.16, 0], [x * bw * 0.42, y, 0], 0.014, 0.014, 4)
    k.box(surface, [w * 0.86, 0.02, d * 0.92], [0, y, 0], { r: 0.006 })
    k.cutout(
      surface,
      [
        [-bw / 2, 0],
        [bw / 2, 0],
        [bw / 2, box],
        [0, box + rise],
        [-bw / 2, box],
      ],
      bd,
      [0, y + 0.02, 0],
    )
    gable(k, accent, bw, bd, y + 0.02 + box, rise, 0.018, 0.045)
    const z = bd / 2
    k.rod('#1f1a17', 0.036, 0.036, 0.008, [0, y + box * 0.72, z - 0.001], { rot: [Math.PI / 2, 0, 0], sides: 18 })
    k.bar(surface, [0, y + box * 0.42, z], [0, y + box * 0.42, z + 0.07], 0.007)
    // A robin on the board.
    const at: V3 = [w * 0.27, y + 0.052, z + 0.025]
    k.ball('#8a6a4e', [0.03, 0.032, 0.042], at, { fine: 9, rot: [-0.4, 0, 0] })
    k.ball('#d9632f', [0.024, 0.024, 0.024], [at[0], at[1] + 0.004, at[2] + 0.022], { fine: 8 })
    k.ball('#8a6a4e', 0.022, [at[0], at[1] + 0.037, at[2] + 0.018], { fine: 8 })
    k.rod('#e0a030', 0.006, 0.001, 0.016, [at[0], at[1] + 0.036, at[2] + 0.038], { rot: [Math.PI / 2, 0, 0], sides: 5 })
    k.box('#6d523b', [0.022, 0.006, 0.05], [at[0], at[1] + 0.004, at[2] - 0.055], { rot: [0.3, 0, 0] })
    for (const x of [-1, 1]) k.ball(DARK, 0.0045, [at[0] + x * 0.014, at[1] + 0.042, at[2] + 0.034], { fine: 5 })
  },

  streetlamp(k) {
    const { w, d, h, surface, accent } = k
    const r = Math.min(w, d) / 2
    const lantern = Math.min(0.46, h * 0.2)
    const y = h - lantern - 0.12
    k.lathe(
      surface,
      [
        [0, 0],
        [r * 0.72, 0],
        [r * 0.72, 0.06],
        [r * 0.5, 0.12],
        [r * 0.42, 0.34],
        [r * 0.24, 0.42],
        [r * 0.19, y * 0.6],
        [r * 0.3, y * 0.62],
        [r * 0.17, y * 0.65],
        [r * 0.15, y - 0.06],
        [r * 0.4, y],
        [0, y],
      ],
      [0, 0, 0],
      { sides: 14 },
    )
    // A six-sided lantern, wider at the top.
    const pane = (t: number, i: number, far = 1): V3 => {
      const a = (i / 6) * Math.PI * 2
      const reach = r * (0.5 + 0.36 * t) * far
      return [Math.sin(a) * reach, y + t * lantern, Math.cos(a) * reach]
    }
    for (let i = 0; i < 6; i++) k.bar(surface, pane(0, i), pane(1, i), 0.011, 0.011, 4)
    k.rod(k.dark ? shine(accent, k.power) : shine(accent, 0.6), r * 0.44, r * 0.78, lantern - 0.02, [0, y + 0.01, 0], {
      sides: 6,
    })
    k.lathe(
      surface,
      [
        [r * 0.98, h - 0.13],
        [r * 0.9, h - 0.1],
        [r * 0.3, h - 0.035],
        [r * 0.12, h - 0.03],
        [0, h],
      ],
      [0, 0, 0],
      { sides: 6 },
    )
    if (k.snowy)
      k.lathe(
        SNOW,
        [
          [r * 0.86, h - 0.1],
          [r * 0.7, h - 0.06],
          [r * 0.25, h - 0.012],
          [0, h - 0.004],
        ],
        [0, 0, 0],
        { sides: 12 },
      )
    k.light(accent, [0, y + lantern / 2, r + 0.25], 2, 8)
  },

  swing(k) {
    const { w, d, h, surface, accent } = k
    const [x, z] = [w / 2 - 0.08, d / 2 - 0.05]
    const beam = h - 0.06
    k.bar(surface, [-w / 2, beam, 0], [w / 2, beam, 0], 0.055, 0.055, 10)
    for (const side of [-1, 1]) {
      for (const front of [-1, 1])
        k.bar(surface, [side * x, 0, front * z], [side * (x - 0.03), beam, front * 0.03], 0.045, 0.04, 9)
      const t = 0.42
      k.bar(surface, [side * (x - 0.01), h * t, z * (1 - t)], [side * (x - 0.01), h * t, -z * (1 - t)], 0.03)
    }
    const seats = Math.max(1, Math.floor((w - 0.7) / 0.75))
    const rope = '#d9c69c'
    for (const at of spread(seats, (-(seats - 1) * 0.8) / 2, ((seats - 1) * 0.8) / 2)) {
      const sway = seats > 1 ? k.random(-0.16, 0.16) : 0.1
      const low = 0.48
      k.box(accent, [0.46, 0.035, 0.19], [at, low, sway], { r: 0.012, rot: [-sway * 0.4, 0, 0] })
      for (const side of [-1, 1]) {
        k.bar(rope, [at + side * 0.2, low + 0.02, sway], [at + side * 0.2, beam, 0], 0.008, 0.008, 5)
        k.ring(STEEL, 0.06, 0.008, [at + side * 0.2, beam, 0], { rot: [0, Math.PI / 2, 0], sides: 12 })
      }
      if (k.snowy) k.soft(SNOW, [0.43, 0.045, 0.17], [at, low + 0.03, sway], { n: 5, fine: 3 })
    }
    if (k.snowy) k.soft(SNOW, [w - 0.02, 0.05, 0.08], [0, h - 0.025, 0], { n: 4, fine: 3 })
  },
}
