/** 3D railway, light-rail and street-running tram tracks following terrain or explicit elevations. */
import type * as THREE from 'three'
import type { P2 } from '../../house/schema.js'
import type { RailTrack } from '../../scenery/layouts/types.js'
import type { Grown } from '../../scenery/schema.js'
import { standAt, WAY } from '../../scenery/stand.js'
import type { Steps } from '../../steps.js'
import { Builder, type V3 } from '../geometry.js'
import type { Materials } from '../types.js'

const DEFAULT_GAUGE = 1.435
const SAMPLE_STEP = 2.0
const SLEEPER_STEP = 0.8
const SLEEPER_ALONG = 0.22
const SLEEPER_THICK = 0.1
const RAIL_HEAD_HEIGHT = 0.12
const RAIL_WIDTH = 0.075
const TRAM_RAIL_HEIGHT = 0.03
const TRAM_RAIL_WIDTH = 0.08
const RAIL_MAST_STEP = 28
const TRAM_POLE_STEP = 32
const WIRE_HEIGHT = 5.15

interface Sample {
  p: P2
  z: number
  dist: number
  /** Unit tangent along the track. */
  tx: number
  ty: number
  /** Right-hand miter vector perpendicular to the track (unit length on straight segments). */
  rx: number
  ry: number
}

const len2 = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy)

/** Sample a rail polyline into evenly spaced points with elevations and clean mitered side vectors. */
function sampleTrack(grown: Grown, rail: RailTrack): Sample[] {
  const { line, levels } = rail
  const hasLevels = Boolean(levels && levels.length === line.length)
  const isTram = rail.kind === 'tram'
  const raw: { p: P2; z: number; dist: number }[] = []
  let total = 0

  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const segLen = len2(b[0] - a[0], b[1] - a[1])
    if (segLen < 1e-4) continue
    const steps = Math.max(1, Math.ceil(segLen / SAMPLE_STEP))
    const startK = raw.length === 0 ? 0 : 1
    for (let k = startK; k <= steps; k++) {
      const t = k / steps
      const p: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      let z: number
      if (hasLevels) {
        const interp = levels![i - 1]! * (1 - t) + levels![i]! * t
        z = isTram ? Math.max(interp + WAY, standAt(grown, p)) : interp
      } else {
        z = standAt(grown, p)
      }
      raw.push({ p, z, dist: total + segLen * t })
    }
    total += segLen
  }
  if (raw.length < 2) return []

  const segDirs: { tx: number; ty: number; rx: number; ry: number }[] = []
  for (let i = 0; i < raw.length - 1; i++) {
    const a = raw[i]!.p
    const b = raw[i + 1]!.p
    const l = len2(b[0] - a[0], b[1] - a[1]) || 1
    const tx = (b[0] - a[0]) / l
    const ty = (b[1] - a[1]) / l
    segDirs.push({ tx, ty, rx: ty, ry: -tx })
  }

  return raw.map((pt, i) => {
    const prev = segDirs[Math.max(0, i - 1)]!
    const next = segDirs[Math.min(segDirs.length - 1, i)]!
    let rx = prev.rx + next.rx
    let ry = prev.ry + next.ry
    const rl = len2(rx, ry)
    if (rl < 1e-4) {
      rx = next.rx
      ry = next.ry
    } else {
      rx /= rl
      ry /= rl
      const miter = Math.max(0.55, rx * next.rx + ry * next.ry)
      rx /= miter
      ry /= miter
    }
    let tx = prev.tx + next.tx
    let ty = prev.ty + next.ty
    const tl = len2(tx, ty)
    if (tl < 1e-4) {
      tx = next.tx
      ty = next.ty
    } else {
      tx /= tl
      ty /= tl
    }
    return { ...pt, tx, ty, rx, ry }
  })
}

/** Interpolate position, elevation, tangent and unit right normal at arc-length `atDist` along `samples`. */
function sampleAt(samples: readonly Sample[], atDist: number): Sample {
  let lo = 0
  let hi = samples.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid]!.dist <= atDist) lo = mid
    else hi = mid
  }
  const a = samples[lo]!
  const b = samples[hi]!
  const span = b.dist - a.dist
  const t = span > 1e-6 ? Math.min(1, Math.max(0, (atDist - a.dist) / span)) : 0
  const dx = b.p[0] - a.p[0]
  const dy = b.p[1] - a.p[1]
  const l = len2(dx, dy) || 1
  const tx = dx / l
  const ty = dy / l
  return {
    p: [a.p[0] + dx * t, a.p[1] + dy * t],
    z: a.z + (b.z - a.z) * t,
    dist: atDist,
    tx,
    ty,
    rx: ty,
    ry: -tx,
  }
}

/** Point displaced across the track by `off` and vertically by `dz`. */
function offsetPoint(s: Sample, off: number, dz: number): V3 {
  return [s.p[0] + s.rx * off, s.p[1] + s.ry * off, s.z + dz]
}

/** Extrude an open or closed 2D cross-section profile `[acrossOffset, zDelta]` along `samples`. */
function addRibbon(
  b: Builder,
  samples: readonly Sample[],
  profile: readonly [off: number, dz: number][],
  material: THREE.Material,
  closed = false,
): void {
  const count = closed ? profile.length : profile.length - 1
  for (let i = 0; i < samples.length - 1; i++) {
    const s0 = samples[i]!
    const s1 = samples[i + 1]!
    const d0 = s0.dist
    const d1 = s1.dist
    const segTx = s1.p[0] - s0.p[0]
    const segTy = s1.p[1] - s0.p[1]
    const segLen = len2(segTx, segTy) || 1
    const tx = segTx / segLen
    const ty = segTy / segLen
    const rx = ty
    const ry = -tx

    for (let k = 0; k < count; k++) {
      const [o0, z0] = profile[k]!
      const [o1, z1] = profile[(k + 1) % profile.length]!
      const p00 = offsetPoint(s0, o0, z0)
      const p01 = offsetPoint(s0, o1, z1)
      const p11 = offsetPoint(s1, o1, z1)
      const p10 = offsetPoint(s1, o0, z0)
      const doff = o1 - o0
      const dz = z1 - z0
      // Outward normal for a left-to-right top profile points up-and-outward.
      const toward: V3 = [-rx * dz, -ry * dz, doff]
      const span = len2(doff, dz)
      b.face(
        [p00, p01, p11, p10],
        [
          [0, d0],
          [span, d0],
          [span, d1],
          [0, d1],
        ],
        material,
        toward,
      )
    }
  }
  if (profile.length >= 3) {
    const first = samples[0]!
    const last = samples.at(-1)!
    b.face(
      profile.map(([o, z]) => offsetPoint(first, o, z)),
      profile.map(([o, z]): P2 => [o, z]),
      material,
      [-first.tx, -first.ty, 0],
    )
    b.face(
      profile.map(([o, z]) => offsetPoint(last, o, z)),
      profile.map(([o, z]): P2 => [o, z]),
      material,
      [last.tx, last.ty, 0],
    )
  }
}

/** Add an oriented 3D box aligned with unit axes `(tx, ty)` and `(rx, ry)`. */
function addOrientedBox(
  b: Builder,
  cx: number,
  cy: number,
  z0: number,
  z1: number,
  tx: number,
  ty: number,
  rx: number,
  ry: number,
  halfAlong: number,
  halfAcross: number,
  material: THREE.Material,
  includeBottom = false,
): void {
  const pt = (a: number, r: number, z: number): V3 => [cx + tx * a + rx * r, cy + ty * a + ry * r, z]
  const bl0 = pt(-halfAlong, -halfAcross, z0)
  const br0 = pt(-halfAlong, halfAcross, z0)
  const fr0 = pt(halfAlong, halfAcross, z0)
  const fl0 = pt(halfAlong, -halfAcross, z0)
  const bl1 = pt(-halfAlong, -halfAcross, z1)
  const br1 = pt(-halfAlong, halfAcross, z1)
  const fr1 = pt(halfAlong, halfAcross, z1)
  const fl1 = pt(halfAlong, -halfAcross, z1)
  const w = halfAcross * 2
  const l = halfAlong * 2
  const h = z1 - z0

  b.face(
    [bl1, br1, fr1, fl1],
    [
      [0, 0],
      [w, 0],
      [w, l],
      [0, l],
    ],
    material,
    [0, 0, 1],
  )
  if (includeBottom) {
    b.face(
      [bl0, fl0, fr0, br0],
      [
        [0, 0],
        [0, l],
        [w, l],
        [w, 0],
      ],
      material,
      [0, 0, -1],
    )
  }
  b.face(
    [bl0, br0, br1, bl1],
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    material,
    [-tx, -ty, 0],
  )
  b.face(
    [fr0, fl0, fl1, fr1],
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    material,
    [tx, ty, 0],
  )
  b.face(
    [fl0, bl0, bl1, fl1],
    [
      [0, 0],
      [l, 0],
      [l, h],
      [0, h],
    ],
    material,
    [-rx, -ry, 0],
  )
  b.face(
    [br0, fr0, fr1, br1],
    [
      [0, 0],
      [l, 0],
      [l, h],
      [0, h],
    ],
    material,
    [rx, ry, 0],
  )
}

/** Add a slender 4-sided 3D beam from `from` to `to` (no `Math.hypot`). */
function addBeam(b: Builder, from: V3, to: V3, halfW: number, halfH: number, material: THREE.Material): void {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (len < 1e-4) return
  const ax = dx / len
  const ay = dy / len
  const az = dz / len

  // Side vector perpendicular to beam axis and world up.
  let sx = ay
  let sy = -ax
  const sl = len2(sx, sy)
  if (sl < 1e-4) {
    sx = 1
    sy = 0
  } else {
    sx /= sl
    sy /= sl
  }
  const sz = 0
  // Up vector = side × axis.
  const ux = sy * az - sz * ay
  const uy = sz * ax - sx * az
  const uz = sx * ay - sy * ax

  const ring = (base: V3): [V3, V3, V3, V3] => [
    [base[0] - sx * halfW - ux * halfH, base[1] - sy * halfW - uy * halfH, base[2] - sz * halfW - uz * halfH],
    [base[0] + sx * halfW - ux * halfH, base[1] + sy * halfW - uy * halfH, base[2] + sz * halfW - uz * halfH],
    [base[0] + sx * halfW + ux * halfH, base[1] + sy * halfW + uy * halfH, base[2] + sz * halfW + uz * halfH],
    [base[0] - sx * halfW + ux * halfH, base[1] - sy * halfW + uy * halfH, base[2] - sz * halfW + uz * halfH],
  ]
  const a = ring(from)
  const c = ring(to)
  const normals: [V3, V3, V3, V3] = [
    [-ux, -uy, -uz],
    [sx, sy, sz],
    [ux, uy, uz],
    [-sx, -sy, -sz],
  ]
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    b.face(
      [a[i]!, a[j]!, c[j]!, c[i]!],
      [
        [0, 0],
        [halfW * 2, 0],
        [halfW * 2, len],
        [0, len],
      ],
      material,
      normals[i]!,
    )
  }
}

/** Build merged 3D meshes for all surface railways, light rail and tram tracks in `grown.rails`. */
export function* railSteps(grown: Grown, lib: Materials): Steps<THREE.Mesh[]> {
  const tracks = grown.rails
  if (!tracks?.length) return []

  const ballastBuilder = new Builder()
  const sleeperBuilder = new Builder()
  const railBuilder = new Builder()
  const mastBuilder = new Builder()
  const wireBuilder = new Builder()

  const ballastMat = lib.get('gravel:#78726a')
  const sleeperMat = lib.get('wood:#5a4636')
  const steelMat = lib.get('iron:#4d5157')
  const mastMat = lib.get('metal:#6d7378')
  const wireMat = wireBuilder.noShadow(lib.get('iron:#2f3236'))

  for (const rail of tracks) {
    const samples = sampleTrack(grown, rail)
    if (samples.length < 2) continue
    const totalLen = samples.at(-1)!.dist
    if (totalLen < 0.5) continue

    const gauge = rail.gauge ?? DEFAULT_GAUGE
    const halfGauge = gauge / 2
    const isTram = rail.kind === 'tram'

    if (isTram) {
      // Flush street-running steel groove rails without ballast or wooden sleepers.
      const hw = TRAM_RAIL_WIDTH / 2
      for (const side of [-1, 1] as const) {
        const off = side * halfGauge
        addRibbon(
          railBuilder,
          samples,
          [
            [off - hw, 0.005],
            [off - hw, 0.005 + TRAM_RAIL_HEIGHT],
            [off + hw, 0.005 + TRAM_RAIL_HEIGHT],
            [off + hw, 0.005],
          ],
          steelMat,
        )
      }
    } else {
      // Raised crushed-stone trapezoidal ballast bed.
      const halfBot = halfGauge + 0.7
      const halfTop = halfGauge + 0.45
      addRibbon(
        ballastBuilder,
        samples,
        [
          [-halfBot, -0.08],
          [-halfTop, 0.12],
          [halfTop, 0.12],
          [halfBot, -0.08],
        ],
        ballastMat,
      )

      // Wooden sleepers / crossties merged into a single BufferGeometry.
      const sleeperHalfAcross = (gauge + 0.7) / 2
      const sleeperHalfAlong = SLEEPER_ALONG / 2
      const sleeperBot = 0.06
      const sleeperTop = sleeperBot + SLEEPER_THICK
      let sleepers = 0
      for (let d = SLEEPER_STEP / 2; d <= totalLen - SLEEPER_STEP / 2; d += SLEEPER_STEP) {
        const s = sampleAt(samples, d)
        addOrientedBox(
          sleeperBuilder,
          s.p[0],
          s.p[1],
          s.z + sleeperBot,
          s.z + sleeperTop,
          s.tx,
          s.ty,
          s.rx,
          s.ry,
          sleeperHalfAlong,
          sleeperHalfAcross,
          sleeperMat,
        )
        if (++sleepers % 100 === 0) yield
      }

      // Twin continuous steel rails resting atop the sleepers (+0.12 m rail head height).
      const hw = RAIL_WIDTH / 2
      const railBot = sleeperTop
      const railTop = sleeperTop + RAIL_HEAD_HEIGHT
      for (const side of [-1, 1] as const) {
        const off = side * halfGauge
        addRibbon(
          railBuilder,
          samples,
          [
            [off - hw, railBot],
            [off - hw, railTop],
            [off + hw, railTop],
            [off + hw, railBot],
          ],
          steelMat,
        )
      }
    }

    if (rail.overhead ?? rail.electrified) {
      // Continuous overhead contact wire along the centerline.
      for (let i = 0; i < samples.length - 1; i++) {
        const s0 = samples[i]!
        const s1 = samples[i + 1]!
        addBeam(
          wireBuilder,
          [s0.p[0], s0.p[1], s0.z + WIRE_HEIGHT],
          [s1.p[0], s1.p[1], s1.z + WIRE_HEIGHT],
          0.02,
          0.02,
          wireMat,
        )
      }

      // Slender side masts / poles with cantilever arms reaching across the track.
      const step = isTram ? TRAM_POLE_STEP : RAIL_MAST_STEP
      const mastOff = halfGauge + (isTram ? 1.35 : 1.25)
      const mastHeight = isTram ? 5.6 : 5.8
      const postHalf = isTram ? 0.065 : 0.09
      const firstDist = Math.min(step / 2, totalLen / 2)
      for (let d = firstDist; d <= totalLen - 0.25; d += step) {
        const s = sampleAt(samples, d)
        const mx = s.p[0] + s.rx * mastOff
        const my = s.p[1] + s.ry * mastOff
        addOrientedBox(
          mastBuilder,
          mx,
          my,
          s.z - 0.1,
          s.z + mastHeight - 0.1,
          s.tx,
          s.ty,
          s.rx,
          s.ry,
          postHalf,
          postHalf,
          mastMat,
        )
        const armZ = s.z + WIRE_HEIGHT + 0.1
        const tipX = s.p[0] - s.rx * 0.35
        const tipY = s.p[1] - s.ry * 0.35
        addBeam(mastBuilder, [mx, my, armZ], [tipX, tipY, armZ], 0.04, 0.04, mastMat)
        if (!isTram) {
          addBeam(mastBuilder, [mx, my, s.z + mastHeight - 0.15], [s.p[0], s.p[1], armZ], 0.03, 0.03, mastMat)
        }
        // Short dropper connecting cantilever arm to the contact wire.
        addBeam(mastBuilder, [s.p[0], s.p[1], armZ], [s.p[0], s.p[1], s.z + WIRE_HEIGHT], 0.02, 0.02, mastMat)
      }
    }
    yield
  }

  const out: THREE.Mesh[] = []
  const groups: readonly [part: string, builder: Builder][] = [
    ['ballast', ballastBuilder],
    ['sleepers', sleeperBuilder],
    ['steel', railBuilder],
    ['catenary', mastBuilder],
    ['wire', wireBuilder],
  ]
  for (const [part, builder] of groups) {
    for (const mesh of builder.meshes()) {
      mesh.name = `rail-${part}`
      mesh.userData = { kind: 'rail', part }
      mesh.geometry.computeBoundingSphere()
      out.push(mesh)
    }
  }
  return out
}
