/** Each branch is grown in place. Looking closer adds twigs and leaves without rolling the major limbs again. */
import * as THREE from 'three'
import type { Steps } from '../../steps.js'
import { chance, reach, towards } from '../../scenery/dice.js'
import { rootAt } from '../../scenery/stand.js'
import type { Grown, Tree } from '../../scenery/schema.js'
import { HABITS, type Growth } from '../../scenery/species.js'
import { PAINT } from '../materials.js'
import type { Materials } from '../types.js'
import { Branches, type Point, out, slots, up } from './branches.js'
import { undergrowth, canes, fronds, ribs, whorls } from './shoots.js'

export interface Plant {
  wood: Branches
  /** Shares the painted mesh with foliage except on nearby trees with textured bark. */
  timber: Branches
  sprays?: Branches
  root: Point
  bark: THREE.Color
  leaves: THREE.Color
  angle: number
  height: number
  radius: number
  start: number
  trunk: number
  close: boolean
  bare: boolean
  snow: boolean
  roll: (i: number, j?: number) => number
}

/** A broken outline and a darker underside. Up close this is the shadow within the leaves. */
function tuft({ wood, sprays, leaves, roll }: Plant, p: Point, r: number, h: number, id: number) {
  const turn = roll(id) * 360
  const sides = 6
  const core = sprays ? 0.73 : 1
  const bottom = wood.point(p.clone().sub(up(h * core * 0.83)), leaves, 0.38)
  const top = wood.point(p.clone().add(up(h * core)), leaves, 1.22)
  for (const band of [-1, 1]) {
    for (let i = 0; i < sides; i++) {
      const a = turn - (360 * i) / sides + band * 12
      const q = out(
        p,
        a,
        r * core * (0.73 + 0.38 * roll(id, i + 1)),
        h * core * (band * 0.4 + 0.35 * (roll(id, i + 9) - 0.5)),
      )
      wood.point(q, leaves, (0.77 + 0.27 * band) * (0.76 + roll(id, i + 20) * 0.45))
    }
  }
  wood.join(top + 1, sides)
  for (let i = 0; i < sides; i++) {
    const a = top + 1 + i,
      b = top + 1 + ((i + 1) % sides)
    wood.faces.push(bottom, b, a, top, a + sides, b + sides)
  }
  if (!sprays) return
  const count = 32
  for (let i = 0; i < count; i++) {
    const t = ((i + 0.5) / count) * 2 - 1
    const n = out(up(t), turn + i * 137.5, Math.sqrt(1 - t * t))
    const tip = n
      .clone()
      .multiply(new THREE.Vector3(r, h, r))
      .multiplyScalar(0.7 + 0.23 * roll(id, 40 + i))
      .add(p)
    sprays.spray(tip, n, Math.min(1.05, r * 0.43), 360 * roll(id, 80 + i), leaves, 0.73 + 0.39 * t + 0.18 * roll(id, i))
  }
}

function hanging(plant: Plant, p: Point, r: number, drop: number, id: number) {
  const { wood, leaves, roll, root, close } = plant
  const n = close ? 15 : 5
  for (const [i, { t, angle: a }] of slots(n, (j) => roll(id, 160 + j)).entries()) {
    const top = out(p, a, r * 0.73)
    const length = Math.min(top.y - root.y - 0.18, drop) * (0.45 + t * 0.55)
    const end = out(top, a, r * 0.16, -length)
    const width = r * (close ? 0.084 : 0.21)
    const side = a + roll(id, 140 + i) * 90
    const l = wood.point(out(top, side, width), leaves)
    const m = wood.point(out(top, side, -width), leaves, 0.7)
    wood.faces.push(l, m, wood.point(end, leaves, 0.65))
    if (plant.sprays)
      for (let j = 1; j <= 6; j++)
        plant.sprays.spray(
          top.clone().lerp(end, j / 7),
          out(up(0.15), a, 1),
          Math.min(r * 0.27, length / 4),
          a + j * 67,
          leaves,
          0.8,
        )
  }
}

function spreading(plant: Plant, habit: Growth & { form: 'fork' }) {
  const { wood, timber, root, height, radius, start, trunk, angle, bark, roll, bare, close } = plant
  const [c, s] = towards(habit.angle)
  const fork = out(root, angle, radius * 0.2 * roll(1), start)
  const knee = out(root, angle + 90, Math.min(trunk, radius * 0.09) * roll(2), start * 0.37)
  const neck = trunk * (habit.taper ?? 0.72)
  const r = Math.min(radius * (habit.spray ?? 0.41), ((height - start) * 0.48) / habit.loft)
  const h = r * habit.loft
  const depth = height - start - h
  const leader = out(fork, angle + 140, radius * (0.1 + 0.18 * roll(3)), depth)
  timber.stem(
    [
      [root.clone().sub(up(0.32)), trunk * 1.25],
      [knee, trunk],
      [fork, neck],
      [leader, trunk * 0.045],
    ],
    bark,
    close ? 12 : 6,
  )
  if (!bare) tuft(plant, leader, r, h, 3)
  if (close && habit.scars) {
    const dark = new THREE.Color(habit.scars)
    for (let i = 0; i < 34; i++) {
      const t = roll(51, i)
      const p = t < 0.37 ? root.clone().lerp(knee, t / 0.37) : knee.clone().lerp(fork, (t - 0.37) / 0.63)
      const size = trunk * (1.22 - 0.49 * t)
      const a = 360 * roll(52, i)
      const m = out(p, a, size)
      const l = wood.point(out(m, a - 90, size * 0.54), dark)
      wood.faces.push(l, wood.point(out(m, a + 90, size * 0.54), dark), wood.point(m.add(up(size * 0.4)), dark))
    }
  }
  function branch(
    base: Point,
    direction: number,
    long: number,
    rise: number,
    width: number,
    order: number,
    id: number,
  ) {
    const tip = out(base, direction, long, rise)
    timber.limb(base, tip, width, width * 0.38, bark, close && order < 2 ? 5 : 3)
    if (order < (close ? 2 : 1)) {
      for (const sign of [-1, 1])
        branch(
          tip,
          direction + sign * habit.fork,
          long * 0.64,
          Math.min(h * 0.57, rise * (0.18 + roll(id, sign) * 0.47)),
          width * 0.56,
          order + 1,
          id * 2 + (sign === 1 ? 1 : 0),
        )
    }
    if (order !== 0 || bare) return
    const wide = r * (0.85 + roll(id, 2) * 0.36)
    tuft(plant, tip, wide, wide * habit.loft, id)
    if (habit.trail) hanging(plant, tip, wide, (height * habit.trail) / habit.height, id)
  }
  for (const [i, slot] of slots(8, (j) => roll(4, j)).entries()) {
    const t = slot.t
    const a = angle + slot.angle
    const from = fork.clone().lerp(leader, t * (0.44 + 0.49 * s))
    const length = (radius - r) * (1 - t * t * 0.61) * (0.86 + 0.27 * roll(5, i))
    const lift = Math.min(depth * (1 - t * 0.9), (length * s) / c)
    const elbow = out(from, a, length * 0.58, lift * 0.64)
    const thick = Math.min(trunk * 0.48, 0.27) * (1 - t * 0.65)
    timber.limb(from, elbow, thick, thick * 0.65, bark, close ? 7 : 4)
    const open = Math.min(1, habit.loft / 1.5)
    const rise = (leader.y - elbow.y) * (0.76 - open * 0.61 + 0.26 * roll(6, i))
    branch(elbow, a + habit.fork * (roll(7, i) - 0.5), length * 0.47, rise, thick * 0.72, 0, 10 + i)
  }
}

export function nearest(trees: Tree[], focus: readonly [number, number] | false = [0, 0]) {
  const distance = ({ at: [x, y] }: Tree) => (focus ? reach(x - focus[0], y - focus[1]) : Infinity)
  return new Set(
    trees
      .filter((tree) => distance(tree) < 28)
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, 8),
  )
}

type Season = 'summer' | 'spring' | 'autumn' | 'winter'

/** One set of meshes for a stand of trees or a single tree in a garden. */
export class Grove {
  readonly wood = new Branches()
  readonly leaves = new Branches()
  readonly bark?: Branches

  constructor(private readonly lib: Materials) {
    if (lib.bark) this.bark = new Branches(true)
  }

  grow(
    habit: Growth,
    root: Point,
    settings: {
      size: number
      rotation: number
      seed: string | number
      close: boolean
      snow: boolean
      season?: Season
    },
  ) {
    const { size, rotation, seed, close, snow, season } = settings
    const roll = (i: number, j = 0) => chance(seed, rotation, i, j)
    const color = season === 'autumn' ? habit.autumn : season === 'spring' ? habit.blossom : undefined
    const plant: Plant = {
      wood: this.wood,
      timber: close && this.bark ? this.bark : this.wood,
      root,
      angle: rotation,
      close,
      roll,
      sprays: close && this.lib.leaves ? this.leaves : undefined,
      bare: snow && !!habit.autumn,
      snow,
      height: habit.height * size,
      start: habit.start * size,
      radius: habit.radius * size * (0.9 + roll(0) * 0.19),
      trunk: habit.trunk * size,
      bark: new THREE.Color(habit.bark),
      leaves: new THREE.Color(color ?? habit.leaves).multiplyScalar(0.8 + roll(0, 1) * 0.41),
    }
    switch (habit.form) {
      case 'fork':
        spreading(plant, habit)
        break
      case 'whorl':
        whorls(plant, habit)
        break
      case 'ribs':
        ribs(plant)
        break
      case 'fronds':
        fronds(plant)
        break
      case 'canes':
        canes(plant)
        break
    }
  }

  meshes() {
    const { wood, leaves, lib } = this
    const meshes = wood.positions.length ? [wood.mesh(lib.get(PAINT))] : []
    if (leaves.positions.length) {
      const { material, depth } = lib.leaves!()
      const mesh = leaves.mesh(material)
      mesh.customDepthMaterial = depth
      meshes.push(mesh)
    }
    if (this.bark?.positions.length) meshes.push(this.bark.mesh(lib.bark!()))
    return meshes
  }
}

export function* forest(grown: Grown, grove: Grove, near: Set<Tree>): Steps<THREE.Mesh[]> {
  const snow = grown.ground.kind === 'snow'
  for (const tree of grown.trees) {
    const { species, at, size, rotation } = tree
    if (!species) continue
    yield
    const root = new THREE.Vector3(at[0], rootAt(grown, at), -at[1])
    grove.grow(HABITS[species], root, {
      size,
      rotation,
      seed: grown.seed,
      close: near.has(tree),
      snow,
      season: grown.foliage?.season,
    })
  }
  for (const { at, size, rotation, brush } of grown.trees) {
    if (brush) undergrowth(grove.wood, new THREE.Vector3(at[0], rootAt(grown, at), -at[1]), brush, size, rotation, snow)
  }
  return grove.meshes()
}
