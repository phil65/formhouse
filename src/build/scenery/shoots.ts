/** Tiers around a leader, a fountain of fronds, a stand of canes and the fluted arms of a cactus. */
import * as THREE from 'three'
import { towards } from '../../scenery/dice.js'
import { BRUSH, type Brush, type Growth } from '../../scenery/species.js'
import { type Branches, out, type Point, slots, up } from './branches.js'
import type { Plant } from './growth.js'

/** A folded spray with a ridge down the middle. */
function blade(wood: Branches, a: Point, b: Point, angle: number, wide: number, fold: number, color: THREE.Color) {
  const mid = a.clone().lerp(b, 0.54)
  const l = wood.point(out(mid, angle + 90, wide, -fold), color, 0.77)
  const r = wood.point(out(mid, angle - 90, wide, -fold), color, 0.63)
  const first = wood.point(a, color, 0.62)
  const m = wood.point(mid, color, 1.18)
  const end = wood.point(b, color)
  wood.blades.push([l, out(up(0.65), angle, 1).normalize()])
  wood.faces.push(first, l, m, m, l, end, first, m, r, m, end, r)
}

export function whorls(plant: Plant, habit: Growth & { form: 'whorl' }) {
  const { root, angle, height, start, trunk, radius, wood, leaves, bark, roll, close, bare, snow } = plant
  const tip = root.clone().add(up(height))
  plant.timber.limb(root.clone().sub(up(0.3)), tip, trunk, 0.012, bark, close ? 9 : 5)
  const [c, s] = towards(habit.angle)
  const step = (height - start) / habit.tiers
  const white = new THREE.Color('#f3f5ff')
  for (let i = 0; i < habit.tiers; i++) {
    const t = i / habit.tiers
    const width = radius * (1 - t) * (1 + 4 * t * (habit.middle - 0.5))
    const turn = angle + roll(i, 30) * 360
    for (const [k, slot] of slots(7, (j) => roll(i, 31 + j)).entries()) {
      const bough = root.clone().add(up(start + (i + (slot.t - 0.5) * 0.45) * step))
      const a = turn + slot.angle
      const length = width * (0.78 + 0.31 * roll(i, k + 10))
      const rise = Math.min(height + root.y - bough.y, (length * s) / c)
      const end = out(bough, a, length, rise)
      if (close || bare) plant.timber.limb(bough, end, trunk * 0.19 * (1 - t), 0.009, bark, 3)
      if (bare) {
        if (close)
          for (let j = 1; j <= 6; j++) {
            const side = a + (j % 2 ? 47 : -47)
            const base = bough.clone().lerp(end, j / 7)
            plant.timber.limb(base, out(base, side, width * 0.37, step * 0.15), 0.018, 0.004, bark, 3)
          }
        continue
      }
      const upright = habit.angle > 45
      const from = bough.clone().add(up(upright ? -step * 0.59 : Math.min(step * 1.6, tip.y - bough.y)))
      blade(wood, from, end, a, length * 0.55, step * 0.56, leaves)
      if (upright)
        blade(
          wood,
          end,
          bough.clone().add(up(Math.min(step * 3, tip.y - bough.y))),
          a,
          length * 0.7,
          -step * 0.16,
          leaves,
        )
      if (snow)
        blade(
          wood,
          from.clone().add(up(0.07)),
          end.clone().lerp(from, 0.18).add(up(0.13)),
          a,
          length * 0.38,
          step * 0.48,
          white,
        )
      if (close)
        for (let j = 1; j <= 6; j++) {
          const along = from.clone().lerp(end, j / 7)
          const side = a + (j % 2 ? 54 : -54)
          const bud = out(along, side, width * (upright ? 0.24 : 0.45), rise * 0.34 - step * 0.35)
          blade(wood, along, bud, side, width * 0.17, step * 0.32, snow ? white : leaves)
          plant.sprays?.spray(
            bud,
            out(up(0.27), a, 1),
            Math.min(step * 0.4, width * 0.38),
            j * 113,
            snow ? white : leaves,
            1,
          )
        }
    }
  }
}

export function fronds(plant: Plant) {
  const { root, angle, height, start, trunk, radius, wood, leaves, bark, roll, close } = plant
  const lean = radius * (0.2 + 0.45 * roll(1))
  const stem = (t: number) => out(root, angle, lean * t * t, start * t)
  const n = close ? 22 : 5
  for (let i = 0; i < n; i++) {
    const t = i / n
    const r = trunk * (1 - 0.45 * t)
    plant.timber.limb(stem(i ? t : -0.04), stem((i + 1) / n), r, r * (close ? 1.12 : 0.94), bark, close ? 9 : 6, true)
  }
  for (const [i, slot] of slots(17, (j) => roll(20, j)).entries()) {
    const a = angle + slot.angle
    const long = radius * (0.78 + roll(i) * 0.27)
    const rise = (height - start) * (0.35 + 1.6 * slot.t)
    const at = (t: number) => out(stem(1), a, long * t, 2 * rise * t - (rise + long * 0.6) * t * t * t)
    const cuts = close ? 11 : 4
    for (let j = 0; j < cuts; j++) {
      const t = j / cuts,
        u = (j + 1) / cuts
      const half = (v: number) => long * (0.02 + 0.11 * 4 * v * (1 - v))
      const first = wood.point(at(t), leaves)
      const last = wood.point(at(u), leaves, 1.12)
      for (const side of [-1, 1]) {
        const edge = (v: number) => wood.point(out(at(v), a + side * 90, half(v), -half(v) * 0.65), leaves, 0.62)
        if (close) {
          const x = edge(t + 0.15 / cuts)
          const b = wood.point(out(at(u), a + side * 90, half(u) * 1.32, -half(u)), leaves, 0.8)
          if (side < 0) wood.strip(first, last, b, x)
          else wood.strip(first, x, b, last)
        } else if (side < 0) wood.strip(first, last, edge(u), edge(t))
        else wood.strip(first, edge(t), edge(u), last)
      }
    }
  }
}

export function canes(plant: Plant) {
  const { root, angle, height, start, trunk, radius, wood, leaves, bark, roll, close } = plant
  for (let i = 0; i < 7; i++) {
    const a = angle + i * 137.5
    const h = height * (0.72 + roll(i) * 0.28)
    const stem = (t: number) => out(root, a, (radius * (0.24 + t * t * 0.58) * i) / 7, h * t)
    for (let j = 0; j < 3; j++)
      wood.limb(
        stem(j ? j / 3 : -0.04),
        stem((j + 1) / 3),
        trunk * (1 - 0.17 * j),
        trunk * (0.83 - 0.17 * j),
        bark,
        4,
        true,
      )
    if (close)
      for (let j = 1; j < 16; j++) {
        const r = trunk * (1.16 - (0.6 * j) / 16)
        wood.limb(stem(j / 16), stem(j / 16 + 0.005), r, r, leaves, 6)
      }
    for (let j = 0; j < 9; j++) {
      const t = start / height + ((1 - start / height) * j) / 9
      const side = a + j * 151
      const from = stem(t)
      const end = out(from, side, radius * (0.26 + 0.35 * roll(i, j)), h * 0.077)
      if (close) wood.limb(from, end, trunk * 0.32, 0.01, bark, 3)
      for (let k = 0; k < (close ? 7 : 2); k++) {
        const turn = side + roll(i, 10 + j * 7 + k) * 108 - 54
        const base = from.clone().lerp(end, close ? k / 7 : 0)
        blade(
          wood,
          base,
          out(end, turn, radius * 0.41, -0.19 * radius),
          turn,
          radius * (close ? 0.09 : 0.2),
          radius * 0.17,
          leaves,
        )
      }
    }
  }
}

export function ribs({ wood, root, height, radius, start, trunk, angle, bark, roll, close }: Plant) {
  const sides = close ? 32 : 10
  /** Rings normal to a stem that may turn from horizontal to upright. */
  function arm(a: number, rings: [Point, number, number][]) {
    for (const [k, [p, r, tilt]] of rings.entries()) {
      const [c, s] = towards(tilt)
      const first = wood.positions.length / 3
      if (!r) {
        const peak = wood.point(p, bark)
        for (let i = 0; i < sides; i++) wood.faces.push(first - sides + i, first - sides + ((i + 1) % sides), peak)
        continue
      }
      for (let i = 0; i < sides; i++) {
        const size = r * (i % 2 ? 1 : 0.88)
        const [u, v] = towards((-360 * i) / sides)
        wood.point(out(out(p, a, u * size * c, -u * size * s), a + 90, v * size), bark, i % 2 ? 1.24 : 0.65)
      }
      if (k) wood.join(first - sides, sides)
    }
  }
  const top = (p: Point, r: number): [Point, number, number][] => [
    [p, r, 0],
    [p.clone().add(up(r * 0.7)), r * 0.73, 0],
    [p.clone().add(up(r)), 0, 0],
  ]
  arm(angle, [[root.clone().sub(up(0.22)), trunk * 0.84, 0], ...top(root.clone().add(up(height - trunk)), trunk)])
  for (let i = 0; i < 2 + Math.floor(roll(2) * 2); i++) {
    const a = angle + i * 139
    const p = root.clone().add(up(start + height * (i * 0.1 + roll(i) * 0.1)))
    const w = radius * (0.72 + roll(i, 1) * 0.34)
    const r = trunk * 0.68
    arm(a, [
      [p, r, 90],
      [out(p, a, w * 0.68), r, 73],
      [out(p, a, w, w * 0.36), r, 12],
      ...top(out(p, a, w, height * (0.17 + roll(i, 2) * 0.17)), r),
    ])
  }
}

export function undergrowth(wood: Branches, root: Point, kind: Brush, size: number, angle: number, snow: boolean) {
  const { color, height, radius, width, count, fold } = BRUSH[kind]
  const leaves = new THREE.Color(color)
  const pale = new THREE.Color('#e6eced')
  for (let i = 0; i < count; i++) {
    const a = angle + i * 137.5
    const t = Math.sqrt((i + 0.5) / count)
    const end = out(root, a, radius * size * t, height * size * (1 - 0.58 * t * t))
    blade(wood, root.clone().sub(up(0.06)), end, a, width * size, fold * size, snow && i % 3 ? pale : leaves)
  }
}
