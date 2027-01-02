/** Trees and plants outside, through the seasons. */
import * as THREE from 'three'
import { chance } from '../../scenery/dice.js'
import { HABITS, isSpecies, type Species } from '../../scenery/species.js'
import { Grove } from '../scenery/growth.js'
import { slots } from '../scenery/branches.js'
import { surfaceColor } from '../materials.js'
import { blend, type Builder, type Kit, leaf, shade, shine, SNOW, spread, type V3 } from './kit.js'

const WHITE = new THREE.Color(SNOW)

// Used again for every leaf: a village has a hundred thousand.
const [ALONG, FACE, ACROSS, CORNER, OFF] = Array.from({ length: 5 }, () => new THREE.Vector3()) as [
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
]

/** Collects thousands of small colored triangles into one geometry. */
class Foliage {
  #position: number[] = []
  #normal: number[] = []
  #color: number[] = []

  point(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color): void {
    this.#position.push(p.x, p.y, p.z)
    this.#normal.push(n.x, n.y, n.z)
    this.#color.push(c.r, c.g, c.b)
  }

  /** A diamond-shaped leaf at `p`; `n` lights it like the bush it belongs to. */
  leaf(k: Kit, p: THREE.Vector3, n: THREE.Vector3, size: number, color: THREE.Color): void {
    const along = ALONG.set(k.random(-1, 1), k.random(-1, 1), k.random(-1, 1)).cross(n).normalize()
    const face = FACE.copy(n).addScaledVector(along, k.random(-0.7, 0.7)).normalize()
    const across = ACROSS.copy(face).cross(along).normalize()
    const [l, w] = [size * 0.5, size * 0.33]
    // Around it, as two triangles.
    this.point(CORNER.copy(p).addScaledVector(along, l), n, color)
    this.point(CORNER.copy(p).addScaledVector(across, w), n, color)
    this.point(CORNER.copy(p).addScaledVector(along, -l), n, color)
    this.point(CORNER.copy(p).addScaledVector(along, l), n, color)
    this.point(CORNER.copy(p).addScaledVector(along, -l), n, color)
    this.point(CORNER.copy(p).addScaledVector(across, -w), n, color)
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.#position), 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.#normal), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.#color), 3))
    return geometry
  }
}

interface Blob {
  centre: THREE.Vector3
  radius: THREE.Vector3
}

/** Evenly spread directions. */
function directions(count: number, low = -1): THREE.Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - ((i + 0.5) / count) * (1 - low)
    const r = Math.sqrt(1 - y * y)
    return new THREE.Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r)
  })
}

/** Leafy balls: leaves on the outside of `blobs`, dark cores inside. Returns where leaves are. */
function leaves(
  k: Kit,
  blobs: Blob[],
  options: { count: number; size: number; colors: string[]; core: string; snow: number; keep?: boolean },
): { at: THREE.Vector3; way: THREE.Vector3 }[] {
  const { count, size, colors, core, snow, keep = false } = options
  const low = Math.min(...blobs.map((b) => b.centre.y - b.radius.y))
  const high = Math.max(...blobs.map((b) => b.centre.y + b.radius.y))
  const middle = blobs.reduce((sum, b) => sum.add(b.centre), new THREE.Vector3()).divideScalar(blobs.length)
  for (const { centre, radius } of blobs) {
    const ball = new THREE.IcosahedronGeometry(1, 1)
    k.add(core, ball.scale(radius.x * 0.86, radius.y * 0.86, radius.z * 0.86), centre.toArray())
  }
  const palette = colors.map((color) => surfaceColor(color))
  const area = blobs.map((b) => b.radius.x * b.radius.y + b.radius.y * b.radius.z + b.radius.x * b.radius.z)
  const total = area.reduce((a, b) => a + b, 0)
  const foliage = new Foliage()
  const [p, n] = [new THREE.Vector3(), new THREE.Vector3()]
  const outside: { at: THREE.Vector3; way: THREE.Vector3 }[] = []
  blobs.forEach((blob, index) => {
    for (const way of directions(Math.round((count * area[index]!) / total))) {
      way.x += k.random(-0.18, 0.18)
      way.y += k.random(-0.18, 0.18)
      way.z += k.random(-0.18, 0.18)
      way.normalize()
      p.copy(way).multiply(blob.radius).multiplyScalar(k.random(0.86, 0.97)).add(blob.centre)
      // Not inside another ball.
      const hidden = blobs.some(
        (other) => other !== blob && OFF.copy(p).sub(other.centre).divide(other.radius).lengthSq() < 0.74,
      )
      if (hidden) continue
      n.copy(p).sub(middle).normalize().multiplyScalar(0.8).add(way).normalize()
      const up = (p.y - low) / (high - low)
      const color = k
        .pick(palette)
        .clone()
        .multiplyScalar((0.62 + 0.45 * up) * k.random(0.82, 1.16))
      if (snow && way.y > 0.25 && k.random() < snow * (0.35 + way.y)) color.copy(WHITE)
      foliage.leaf(k, p, n, size * k.random(0.75, 1.2), color)
      if (keep) outside.push({ at: p.clone(), way: way.clone() })
    }
  })
  k.add('#ffffff', foliage.geometry())
  return outside
}

/** Autumn colors, still a little of the tree's own. */
const autumn = (surface: string) => ['#d9822b', '#e0a030', '#c4572a', '#b8762f'].map((c) => blend(c, surface, 0.12))

interface Limb {
  from: THREE.Vector3
  to: THREE.Vector3
  radius: number
  end: number
}

/** Trunk and branches inside a crown (an ellipsoid); `levels` 1 = main branches only, 3 = twigs. */
function limbs(k: Kit, centre: THREE.Vector3, radius: THREE.Vector3, trunk: number, levels: number): Limb[] {
  const list: Limb[] = []
  const edge = levels > 1 ? 0.95 : 0.7
  const inside = (p: THREE.Vector3) => {
    const q = p.clone().sub(centre).divide(radius)
    const length = q.length()
    return length > edge
      ? q
          .multiplyScalar(edge / length)
          .multiply(radius)
          .add(centre)
      : p
  }
  const base = centre.y - radius.y
  const points = [0, 0.25, 0.55, 0.85].map(
    (t, i) =>
      new THREE.Vector3(
        i ? k.random(-0.04, 0.04) * radius.x : 0,
        t * (centre.y + radius.y * 0.55),
        i ? k.random(-0.04, 0.04) * radius.z : 0,
      ),
  )
  points.push(centre.clone().add(new THREE.Vector3(0, radius.y * (edge - 0.08), 0)))
  const thick = [1, 0.82, 0.6, 0.32, 0.1].map((t) => t * trunk)
  for (let i = 0; i < 4; i++) {
    // A little longer than needed, so that the bends have no gaps.
    const to = points[i + 1]!.clone().lerp(points[i]!, i < 3 ? -0.03 : 0)
    list.push({ from: points[i]!, to, radius: thick[i]!, end: thick[i + 1]! })
  }
  const trunkAt = (y: number) => {
    const i = Math.max(0, Math.min(3, points.findIndex((p) => p.y >= y) - 1))
    const [a, b] = [points[i]!, points[i + 1]!]
    return a.clone().lerp(b, THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1))
  }
  const grow = (from: THREE.Vector3, to: THREE.Vector3, r: number, level: number) => {
    // A knee makes branches look grown.
    const knee = from.clone().lerp(to, 0.5)
    knee.y -= from.distanceTo(to) * 0.07
    list.push({ from, to: knee, radius: r, end: r * 0.72 }, { from: knee, to, radius: r * 0.72, end: r * 0.35 })
    if (level >= levels) return
    const way = to.clone().sub(from)
    const long = way.length()
    const children = level === 1 ? 6 : 4
    for (let i = 0; i < children; i++) {
      const t = 0.35 + (0.65 * (i + 0.6)) / children
      const start = t < 0.5 ? from.clone().lerp(knee, t * 2) : knee.clone().lerp(to, t * 2 - 1)
      const turn = (i % 2 ? 1 : -1) * k.random(0.45, 0.95)
      const go = way
        .clone()
        .normalize()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), turn)
      go.y += k.random(0.1, 0.55)
      const end = inside(start.clone().addScaledVector(go.normalize(), long * k.random(0.38, 0.6)))
      if (end.distanceTo(start) > long * 0.12) grow(start, end, Math.max(0.014, r * (0.62 - t * 0.2)), level + 1)
    }
  }
  const count = levels > 1 ? 12 : 8

  for (const { t, angle } of slots(count, (i) => chance(k.object.id, 'limbs', i))) {
    const turn = THREE.MathUtils.degToRad(angle + k.random(-0.15, 0.15) * (360 / count))
    const start = trunkAt(base + radius.y * (0.05 + 1.35 * t))
    const rise = -0.25 + t * 1.05
    const flat = Math.sqrt(Math.max(0.05, 1 - rise * rise)) * 0.92
    const end = new THREE.Vector3(Math.sin(turn) * flat, rise, Math.cos(turn) * flat).multiply(radius).add(centre)
    grow(start, inside(end), trunk * (0.5 - 0.28 * t), 1)
  }
  return list
}

/**
 * A conifer of drooping boughs around the y axis, from `low` to `high`; returns the tips of the
 * boughs, to hang something on. `snow` 0..1.
 */
export function conifer(
  k: Kit,
  options: {
    rx: number
    rz: number
    low: number
    high: number
    color: string
    snow: number
    tiers: number
    boughs: number
  },
): V3[] {
  const { rx, rz, low, high, color, snow, tiers, boughs } = options
  const foliage = new Foliage()
  const tips: V3[] = []
  const base = surfaceColor(color)
  const inner = base.clone().multiplyScalar(0.42)
  const outer = surfaceColor(blend(shade(color, 1.35), '#9db85a', 0.14))
  const tall = high - low
  const r = Math.max(rx, rz)
  // The dark inside.
  k.lathe(
    shade(color, 0.62),
    [
      [r * 0.62, low + tall * 0.05],
      [r * 0.4, low + tall * 0.36],
      [r * 0.17, low + tall * 0.68],
      [0, high - tall * 0.14],
    ],
    [0, 0, 0],
    {
      sides: 12,
      stretch: [rx / r, rz / r],
    },
  )
  const [a, b, c, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normal = new THREE.Vector3()
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / (tiers - 1)
    const reach = (1 - t) ** 0.88 * 0.93 + 0.07
    const count = Math.max(5, Math.round(boughs * (0.25 + 0.75 * reach)))
    const y = low + tall * (0.12 + 0.81 * t)
    for (let i = 0; i < count; i++) {
      const turn = ((i + (tier % 2) * 0.5 + k.random(-0.2, 0.2)) / count) * Math.PI * 2
      const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
      const long = reach * k.random(0.88, 1)
      const wide = ((Math.PI * 2 * reach * r) / count) * 0.74
      const light = k.random(0.8, 1.15)
      const drop = Math.min(0.42 * reach * r, y - low + 0.02)
      const covered = snow > 0 && k.random() < 0.72 ? k.random(0.4, 1) * snow : 0
      const steps = 5
      // One cross-section: ridge, and an edge that is alternately wide and narrow like twigs.
      const at = (s: number, side: number, out: THREE.Vector3): THREE.Vector3 => {
        const index = Math.round(s * steps)
        const edge = side * wide * Math.sin(Math.PI * (0.12 + 0.86 * s)) ** 0.7 * (index % 2 ? 1 : 0.55)
        const along = long * s - (side ? (index % 2 ? -0.03 : 0.05) * long : 0)
        const px = sin * along * rx + cos * edge
        const pz = cos * along * rz - sin * edge
        const py = y + drop * (0.25 * s - 1.05 * s * s) - Math.abs(side) * wide * 0.32
        return out.set(px, Math.max(low * 0.6, py), pz)
      }
      const colorAt = (s: number, side: number) => {
        const mixed = inner
          .clone()
          .lerp(base, Math.min(1, s * 1.8))
          .lerp(outer, Math.max(0, s - 0.5) * 1.5)
          .multiplyScalar(light)
        const white = covered * (side ? 0.12 : 1) * THREE.MathUtils.smoothstep(s, 0.3, 0.75)
        return mixed.lerp(WHITE, white)
      }
      const push = (p: THREE.Vector3, s: number, side: number) => {
        // Between the flat face and the cone, so that the tree reads as one body.
        const n = new THREE.Vector3(sin, 0.75, cos).normalize().lerp(normal, 0.55).normalize()
        foliage.point(p, n, colorAt(s, side))
      }
      for (let step = 0; step < steps; step++) {
        const [s0, s1] = [step / steps, (step + 1) / steps]
        for (const side of [-1, 1]) {
          at(s0, 0, a)
          at(s1, 0, b)
          at(s1, side, c)
          at(s0, side, d)
          normal.copy(c).sub(a).cross(b.clone().sub(d)).normalize()
          if (normal.y < 0) normal.negate()
          const order: [THREE.Vector3, number, number][] = [
            [a, s0, 0],
            [b, s1, 0],
            [c, s1, side],
            [d, s0, side],
          ]
          for (const index of side < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) push(...order[index]!)
        }
      }
      at(1, 0, a)
      tips.push([a.x, a.y, a.z])
    }
  }
  k.add('#ffffff', foliage.geometry())
  k.rod(
    snow ? blend(color, SNOW, 0.35 * snow) : shade(color, 1.2),
    r * 0.035,
    0.002,
    tall * 0.13,
    [0, high - tall * 0.13, 0],
    { sides: 6 },
  )
  return tips
}

function gardenTree(k: Kit, species: Species) {
  const { object, library, scene } = k
  const habit = HABITS[species]
  const leaves = object.surface ? '#' + surfaceColor(object.surface).getHexString() : undefined
  const tree = {
    ...habit,
    ...(leaves && { leaves, ...('autumn' in habit && { autumn: leaves }) }),
    ...(object.accent && { bark: '#' + surfaceColor(object.accent).getHexString() }),
  }
  const grow = (snow: boolean) => {
    const grove = new Grove(library)
    grove.grow(tree, new THREE.Vector3(), {
      size: k.h / habit.height,
      rotation: 0,
      seed: object.id,
      // Distant shells are batched without the corners of the leaf cards.
      close: !k.rough,
      snow,
      season: scene.season,
    })
    return grove
  }
  const winter = scene.season === 'winter'
  const grove = grow(winter)
  // Fit the summer crown even in winter, or a tree would stretch as it shed its leaves.
  const full = winter && ('autumn' in habit || habit.form === 'whorl') ? grow(false) : grove
  const bounds = new THREE.Box3()
  for (const branches of [full.wood, full.bark, full.leaves]) {
    if (branches) bounds.union(new THREE.Box3().setFromArray(branches.positions))
  }
  const extent = bounds.max.clone().max(bounds.min.clone().negate())
  // Scenery roots go below sloping ground. A house object stands on its base.
  for (const branches of [grove.wood, grove.bark]) {
    if (!branches) continue
    const points = branches.positions
    for (let i = 1; i < points.length; i += 3) points[i] = THREE.MathUtils.clamp(points[i]!, 0, bounds.max.y)
  }
  const scale = new THREE.Matrix4().makeScale(k.w / (2 * extent.x), k.h / bounds.max.y, k.d / (2 * extent.z))
  for (const mesh of grove.meshes()) k.extra(mesh, scale)
}

export const GARDEN: Record<string, Builder> = {
  tree(k) {
    if (isSpecies(k.object.species)) return gardenTree(k, k.object.species)
    const { w, d, h, surface, accent } = k
    const season = k.scene.season
    const clear = h * 0.26
    const radius = new THREE.Vector3(w / 2, (h - clear) / 2, d / 2)
    const centre = new THREE.Vector3(0, h - radius.y, 0)
    const trunk = Math.min(0.32, h * 0.03)
    const bare = season === 'winter'
    const list = limbs(k, centre, radius, trunk, bare ? 3 : 1)
    for (const { from, to, radius: r, end } of list) {
      k.bar(accent, from.toArray(), to.toArray(), r, end, r > trunk * 0.4 ? 9 : r > 0.02 ? 6 : 4, true)
      const flat = Math.hypot(to.x - from.x, to.z - from.z)
      if (bare && k.outside && flat > 0.3 * Math.abs(to.y - from.y) && r > 0.007) {
        // Snow lies on the branches.
        const lift = (p: THREE.Vector3, by: number): V3 => [p.x, p.y + by * 0.75, p.z]
        k.bar(SNOW, lift(from, r), lift(to, end), Math.max(0.012, r * 0.8), Math.max(0.009, end * 0.9), 4, true)
      }
    }
    // Roots.
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.3
      k.bar(
        accent,
        [Math.sin(a) * trunk * 0.4, trunk * 1.3, Math.cos(a) * trunk * 0.4],
        [Math.sin(a) * trunk * 1.9, 0.01, Math.cos(a) * trunk * 1.9],
        trunk * 0.45,
        trunk * 0.12,
        6,
      )
    }
    if (bare) {
      return
    }
    const blobs: Blob[] = [{ centre: centre.clone(), radius: radius.clone().multiplyScalar(0.66) }]
    for (const way of directions(13, -0.75)) {
      const size = k.random(0.36, 0.5)
      blobs.push({
        centre: way
          .clone()
          .multiplyScalar(0.97 - size)
          .multiply(radius)
          .add(centre),
        radius: radius.clone().multiplyScalar(size),
      })
    }
    const fall = season === 'autumn'
    const colors = fall
      ? autumn(surface)
      : [surface, shade(surface, 1.14), shade(surface, 0.86), blend(surface, '#b9c65a', 0.25)]
    const fruit = /apple|apfel|cherry|kirsch/i.test(`${k.object.id} ${k.object.name ?? ''}`)
    const outside = leaves(k, blobs, {
      count: 11500,
      size: Math.min(0.27, 0.052 * Math.cbrt(w * d * h)),
      colors,
      core: shade(fall ? colors[3]! : surface, 0.55),
      snow: 0,
      keep: fruit,
    })
    if (fruit) {
      const cherry = /cherry|kirsch/i.test(`${k.object.id} ${k.object.name ?? ''}`)
      for (let i = 0; i < 40; i++) {
        const { at } = k.pick(outside)

        k.ball('#c5372c', cherry ? 0.035 : 0.065, at.toArray(), { fine: 7 })
      }
    }
    if (fall) {
      const ground = new Foliage()
      for (let i = 0; i < 130; i++) {
        const [turn, far] = [k.random(0, 6.283), Math.sqrt(k.random()) * 0.96]
        const p = new THREE.Vector3(
          (Math.sin(turn) * far * w) / 2,
          k.random(0.012, 0.03),
          (Math.cos(turn) * far * d) / 2,
        )
        ground.leaf(k, p, new THREE.Vector3(0, 1, 0), 0.13, surfaceColor(k.pick(colors)))
      }
      k.add('#ffffff', ground.geometry())
    }
  },

  conifer(k) {
    const { w, d, h, surface, accent } = k
    const trunk = Math.min(0.2, h * 0.026)
    k.rod(accent, trunk, trunk * 0.7, h * 0.3, [0, 0, 0], { sides: 9 })
    conifer(k, {
      rx: w / 2,
      rz: d / 2,
      low: h * 0.06,
      high: h,
      color: surface,
      snow: k.snowy ? 0.85 : 0,
      tiers: Math.round(THREE.MathUtils.clamp(h * 3, 10, 20)),
      boughs: 17,
    })
  },

  bush(k) {
    const { w, d, h, surface, accent } = k
    const radius = new THREE.Vector3(w / 2, h / 2, d / 2)
    const blobs: Blob[] = [
      { centre: new THREE.Vector3(0, h * 0.42, 0), radius: new THREE.Vector3(w * 0.36, h * 0.42, d * 0.36) },
    ]
    for (const way of directions(8, -0.35)) {
      const size = k.random(0.42, 0.54)
      const centre = way.multiplyScalar(0.97 - size).multiply(radius)
      centre.y = Math.max(size * h * 0.5, centre.y + h / 2)
      blobs.push({ centre, radius: radius.clone().multiplyScalar(size) })
    }
    const fall = k.scene.season === 'autumn'
    const outside = leaves(k, blobs, {
      count: 2300,
      size: Math.min(0.15, 0.11 * Math.cbrt(w * d * h)),
      colors: fall
        ? [surface, blend(surface, '#c98a2e', 0.5), blend(surface, '#b4552b', 0.4)]
        : [surface, shade(surface, 1.16), shade(surface, 0.84)],
      core: shade(surface, 0.5),
      snow: k.snowy ? 0.85 : 0,
      keep: true,
    })
    const winter = k.scene.season === 'winter'
    for (let i = 0; i < 34; i++) {
      const { at, way } = k.pick(outside)
      // Blossoms in summer, red berries later.
      if (winter || fall) k.ball('#c0342b', 0.02, at.toArray(), { fine: 6 })
      else blossom(k, i % 3 ? accent : blend(accent, '#ffffff', 0.45), at.addScaledVector(way, 0.02), way, 0.05)
    }
  },

  hedge(k) {
    const { w, d, h, surface } = k
    const [cw, ch, cd] = [w - 0.1, h - 0.06, d - 0.1]
    k.box(shade(surface, 0.55), [cw - 0.03, ch, cd - 0.03], [0, 0, 0], { r: 0.05 })
    const colors = [surface, shade(surface, 1.18), shade(surface, 0.84), blend(surface, '#93a94b', 0.25)].map((c) =>
      surfaceColor(c),
    )
    const sides: { area: number; at: (a: number, b: number) => [V3, V3] }[] = [
      {
        area: cw * ch * 1.1,
        at: (a, b) => [
          [a * cw, b * ch, cd / 2],
          [0, 0.25, 1],
        ],
      },
      {
        area: cw * ch * 1.1,
        at: (a, b) => [
          [a * cw, b * ch, -cd / 2],
          [0, 0.25, -1],
        ],
      },
      {
        area: cd * ch,
        at: (a, b) => [
          [cw / 2, b * ch, a * cd],
          [1, 0.25, 0],
        ],
      },
      {
        area: cd * ch,
        at: (a, b) => [
          [-cw / 2, b * ch, a * cd],
          [-1, 0.25, 0],
        ],
      },
      {
        area: cw * cd * 1.3,
        at: (a, b) => [
          [a * cw, ch, (b - 0.5) * cd],
          [0, 1, 0],
        ],
      },
    ]
    const total = sides.reduce((sum, side) => sum + side.area, 0)
    const count = Math.min(4300, total * 210)
    const size = Math.min(0.24, 1.75 * Math.sqrt(total / count))
    const foliage = new Foliage()
    for (const { area, at } of sides) {
      for (let i = 0; i < (count * area) / total; i++) {
        const [p, n] = at(k.random(-0.5, 0.5), k.random(0.02, 1))
        const place = new THREE.Vector3(...p)
        const normal = new THREE.Vector3(...n)
        place.addScaledVector(normal, k.random(-0.01, 0.028))
        place.y = Math.max(size * 0.45, Math.min(h - size * 0.12, place.y))
        const top = n[1] === 1
        const color = k
          .pick(colors)
          .clone()
          .multiplyScalar((0.7 + 0.35 * (p[1] / h)) * k.random(0.82, 1.15))
        if (k.snowy && (top ? k.random() < 0.55 : p[1] > ch * 0.88 && k.random() < 0.4)) color.copy(WHITE)
        normal.x += k.random(-0.3, 0.3)
        normal.z += k.random(-0.3, 0.3)
        foliage.leaf(k, place, normal.normalize(), size * k.random(0.8, 1.2), color)
      }
    }
    k.add('#ffffff', foliage.geometry())
    if (k.snowy) k.soft(SNOW, [w - 0.06, 0.09, d - 0.05], [0, h - 0.075, 0], { n: 7, fine: 6 })
  },

  flowerbed(k) {
    const { w, d, h, surface, accent } = k
    k.soft(k.snowy ? '#f2f5f8' : surface, [w - 0.08, 0.1, d - 0.08], [0, 0, 0], { n: 6 })
    // Stones around it.
    const around = 2 * (w + d)
    const stones = Math.min(400, Math.round(around / 0.17))
    for (let i = 0; i < stones; i++) {
      let t = ((i + 0.5) / stones) * around
      const size = k.random(0.055, 0.08)
      const [x, z] = [w / 2 - 0.07, d / 2 - 0.07]
      let at: [number, number]
      if (t < w) at = [t - w / 2, z]
      else if ((t -= w) < d) at = [x, d / 2 - t]
      else if ((t -= d) < w) at = [w / 2 - t, -z]
      else at = [-x, t - w - d / 2]
      const gray = shade('#a9a297', k.random(0.85, 1.12))
      const place: V3 = [THREE.MathUtils.clamp(at[0], -x, x), 0.03, THREE.MathUtils.clamp(at[1], -z, z)]
      k.ball(gray, [size, size * 0.7, size * 0.85], place, { fine: 7, rot: [0, k.random(0, 3), 0] })
      if (k.snowy) k.ball(SNOW, [size * 0.85, size * 0.35, size * 0.7], [place[0], 0.068, place[2]], { fine: 6 })
    }
    const winter = k.scene.season === 'winter'
    // Christmas roses in winter, a colorful mix otherwise.
    const colors = winter
      ? ['#fdf6f3', '#f1d3da', '#fdf6f3']
      : [accent, accent, blend(accent, '#ffffff', 0.55), '#f0c044', '#fbf4e6']
    const innerW = Math.max(0.155, w - 0.3)
    const innerD = Math.max(0.155, d - 0.26)
    const step = 0.155 * Math.max(1, Math.sqrt((innerW * innerD) / (0.155 ** 2 * 1500)))

    const columns = Math.max(2, Math.floor((w - 0.3) / step))
    const rows = Math.max(1, Math.floor((d - 0.26) / step))
    for (const [c, x] of spread(columns, -w / 2 + 0.2, w / 2 - 0.2).entries()) {
      for (const z of spread(rows, -d / 2 + 0.19, d / 2 - 0.19)) {
        if (winter && k.random() < 0.35) continue
        const px = x + k.random(-0.05, 0.05)
        const pz = z + k.random(-0.05, 0.05)
        const top = h * (winter ? 0.62 : k.random(0.66, 0.92))
        const green = shade('#5c8a45', k.random(0.85, 1.15))
        k.bar(green, [px, 0.06, pz], [px + 0.015, top, pz + 0.01], 0.006, 0.005, 4, true)
        for (let i = 0; i < 4; i++)
          k.place([px, 0.09, pz], i * 1.57 + c, () => k.add(green, leaf(0.12, 0.05, -0.02), [0, 0, 0], [-0.75, 0, 0]))
        const way = new THREE.Vector3(k.random(-0.25, 0.25), 1, k.random(0.1, 0.5)).normalize()
        blossom(k, k.pick(colors), new THREE.Vector3(px + 0.015, top, pz + 0.01), way, winter ? 0.055 : 0.062)
      }
    }
  },
}

/** A flower with a yellow heart, looking towards `way`. */
export function blossom(k: Kit, color: string, at: THREE.Vector3, way: THREE.Vector3, r: number): void {
  const petals = 6
  const data: number[] = []
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2
    const half = (Math.PI / petals) * 0.92
    const p = (angle: number, far: number, y: number) => [Math.sin(angle) * r * far, y * r, Math.cos(angle) * r * far]
    data.push(
      ...p(a, 0, 0),
      ...p(a - half, 0.72, 0.18),
      ...p(a, 1, 0.3),
      ...p(a, 0, 0),
      ...p(a, 1, 0.3),
      ...p(a + half, 0.72, 0.18),
    )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data), 3))
  geometry.computeVertexNormals()
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
  k.add(color, geometry.applyQuaternion(turn), at.toArray())
  const heart = new THREE.IcosahedronGeometry(r * 0.26, 0).translate(0, r * 0.14, 0)
  k.add('#e9b23a', heart.applyQuaternion(turn), at.toArray())
}

/** Small lights spread over a list of places. */
export function bulbs(k: Kit, color: string, places: V3[], radius: number): void {
  const party = ['#ff4a3a', '#ffc53d', '#4fcf62', '#4aa4ff', '#ff70c4']
  k.copies(
    shine('#ffffff', k.dark ? 1.1 : 0.9),
    new THREE.IcosahedronGeometry(1, places.length > 60 ? 0 : 1),
    places.map((at, i) => ({ at, size: radius, color: color === 'multi' ? party[i % party.length]! : color })),
  )
}
