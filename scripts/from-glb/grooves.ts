/** Detects visible face grooves, panel seams, tabletop joints, and upholstery channels on fitted parts. */
import type { Cut, Part } from '../../src/house/schema'
import { partShapes, type Shape, shapeOf, type V3 } from './mesh'
import { offBetween, offVisible, Surface } from './near'
import type { Bit } from './pieces'

const AXES = [0, 1, 2] as const
const mm = (n: number) => Math.round(n * 1000) / 1000 + 0
const BIN = 0.002
const SLOTS = 24

interface Groove {
  faceAxis: 0 | 1 | 2
  sign: -1 | 1
  constAxis: 0 | 1 | 2
  runAxis: 0 | 1 | 2
  u: number
  vMin: number
  vMax: number
  width: number
  pts: [v: number, f: number][]
}

const popcount = (mask: number): number => {
  let [m, c] = [mask, 0]
  while (m) {
    m &= m - 1
    c++
  }
  return c
}

/** Finds concave opposing-wall grooves along `constAxis` on face `(faceAxis, sign)`. */
function faceGrooves(
  shape: Shape,
  built: Shape,
  builtSurf: Surface,
  faceAxis: 0 | 1 | 2,
  sign: -1 | 1,
  constAxis: 0 | 1 | 2,
  isBox: boolean,
): Groove[] {
  const runAxis = AXES.find((k) => k !== faceAxis && k !== constAxis)!
  const { corners } = shape
  // Bound scanning to the fitted part itself so `bit.from` (a larger pre-split mesh) only contributes triangles on this part.
  const { low, high } = built
  const [spanU, spanV] = [high[constAxis] - low[constAxis], high[runAxis] - low[runAxis]]
  if (spanU < 0.15 || spanV < 0.12) return []

  const nBins = Math.ceil(spanU / BIN) + 1
  const posCov = new Int32Array(nBins)
  const negCov = new Int32Array(nBins)
  const samples: [number, number][][] = Array.from({ length: nBins }, () => [])
  const faceEdge = sign < 0 ? built.low[faceAxis] : built.high[faceAxis]
  const oppEdge = sign < 0 ? built.high[faceAxis] : built.low[faceAxis]

  for (let t = 0; t < corners.length; t += 9) {
    const [ax, ay, az] = [corners[t]!, corners[t + 1]!, corners[t + 2]!]
    const [bx, by, bz] = [corners[t + 3]!, corners[t + 4]!, corners[t + 5]!]
    const [cx, cy, cz] = [corners[t + 6]!, corners[t + 7]!, corners[t + 8]!]
    const mid: V3 = [(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3]
    if (
      mid[0] < low[0] - 0.02 ||
      mid[0] > high[0] + 0.02 ||
      mid[1] < low[1] - 0.02 ||
      mid[1] > high[1] + 0.02 ||
      mid[2] < low[2] - 0.02 ||
      mid[2] > high[2] + 0.02
    )
      continue
    const [ux, uy, uz] = [bx - ax, by - ay, bz - az]
    const [vx, vy, vz] = [cx - ax, cy - ay, cz - az]
    let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (len < 1e-10) continue
    ;[nx, ny, nz] = [nx / len, ny / len, nz / len]
    const n: V3 = [nx, ny, nz]
    const nc = n[constAxis]
    if (Math.abs(nc) < 0.16 || n[faceAxis] * sign < -0.15 || Math.abs(n[runAxis]) > 0.5) continue
    const u = mid[constAxis]
    if (u - low[constAxis] < 0.02 || high[constAxis] - u < 0.02) continue
    if (builtSurf.nearest(mid).far > 0.018) continue
    const fCoord = mid[faceAxis]
    if (isBox && Math.abs(fCoord - oppEdge) < Math.abs(fCoord - faceEdge) && Math.abs(fCoord - oppEdge) < 0.012)
      continue

    const b = Math.floor((u - low[constAxis]) / BIN)
    if (b < 0 || b >= nBins) continue
    const v0 = Math.min(corners[t + runAxis]!, corners[t + 3 + runAxis]!, corners[t + 6 + runAxis]!)
    const v1 = Math.max(corners[t + runAxis]!, corners[t + 3 + runAxis]!, corners[t + 6 + runAxis]!)
    const i0 = Math.max(0, Math.floor(((v0 - low[runAxis]) / spanV) * SLOTS))
    const i1 = Math.min(SLOTS - 1, Math.floor(((v1 - low[runAxis]) / spanV) * SLOTS))
    let mask = 0
    for (let i = i0; i <= i1; i++) mask |= 1 << i
    if (nc > 0) posCov[b]! |= mask
    else negCov[b]! |= mask
    samples[b]!.push([mid[runAxis], fCoord])
  }

  const minSlots = Math.max(5, Math.round(SLOTS * 0.3))
  const found: Groove[] = []
  for (let b1 = 0; b1 < nBins; b1++) {
    if (popcount(posCov[b1]!) < 4) continue
    const pMask = posCov[b1]! | (posCov[b1 + 1] ?? 0)
    let [bestB2, bestShare] = [-1, 0]
    for (let b2 = b1; b2 <= Math.min(nBins - 1, b1 + 10); b2++) {
      const nMask = negCov[b2]! | (negCov[b2 + 1] ?? 0)
      const shared = popcount(pMask & nMask)
      if (shared > bestShare) [bestB2, bestShare] = [b2, shared]
    }
    if (bestB2 < 0 || bestShare < minSlots) continue
    const mask = pMask & (negCov[bestB2]! | (negCov[bestB2 + 1] ?? 0))
    let [loV, hiV] = [SLOTS, 0]
    for (let i = 0; i < SLOTS; i++)
      if (mask & (1 << i)) {
        loV = Math.min(loV, i)
        hiV = Math.max(hiV, i)
      }
    const vMin = low[runAxis] + (loV / SLOTS) * spanV
    const vMax = low[runAxis] + ((hiV + 1) / SLOTS) * spanV
    if (vMax - vMin < 0.1) continue
    const u = low[constAxis] + ((b1 + bestB2 + 1) / 2) * BIN
    const pts: [number, number][] = []
    for (let bb = b1; bb <= Math.min(nBins - 1, bestB2 + 1); bb++) pts.push(...samples[bb]!)
    const width = Math.max(0.004, Math.min(0.008, (bestB2 - b1 + 1) * BIN))
    if (found.length && u - found.at(-1)!.u < 0.022) {
      if (vMax - vMin > found.at(-1)!.vMax - found.at(-1)!.vMin)
        found[found.length - 1] = { faceAxis, sign, constAxis, runAxis, u, vMin, vMax, width, pts }
    } else found.push({ faceAxis, sign, constAxis, runAxis, u, vMin, vMax, width, pts })
  }
  return found.length <= 14 ? found : []
}

/** Regularizes nearly centered or evenly spaced groove positions. */
function regularize(grooves: Groove[], low: number, high: number): Groove[] {
  if (grooves.length === 1) {
    const mid = (low + high) / 2
    if (Math.abs(grooves[0]!.u - mid) < 0.006) return [{ ...grooves[0]!, u: mid }]
    return grooves
  }
  if (grooves.length === 2) {
    const mid = (low + high) / 2
    const [d0, d1] = [mid - grooves[0]!.u, grooves[1]!.u - mid]
    if (Math.abs(d0 - d1) < 0.008) {
      const avg = (d0 + d1) / 2
      return [
        { ...grooves[0]!, u: mid - avg },
        { ...grooves[1]!, u: mid + avg },
      ]
    }
    return grooves
  }
  const first = grooves[0]!.u
  const step = (grooves.at(-1)!.u - first) / (grooves.length - 1)
  if (step > 0.02 && grooves.every((g, i) => Math.abs(g.u - (first + i * step)) < 0.008)) {
    // Share the longest channel's clean span/slope so all evenly spaced channels align and compact into one Array.from.
    const best = grooves.reduce((a, b) => (b.vMax - b.vMin > a.vMax - a.vMin ? b : a))
    return grooves.map((g, i) => ({ ...best, u: first + i * step }))
  }
  return grooves
}

/** Turns a detected groove into a shallow `box` cut on the fitted part. */
function grooveCut(g: Groove, built: Shape, isBox: boolean): Cut | undefined {
  const { faceAxis, sign, constAxis, runAxis } = g
  const inPts = g.pts.filter(([v]) => v >= g.vMin && v <= g.vMax)
  if (inPts.length < 4) return undefined
  let [deg, slope, vMean, fMean] = [0, 0, 0, 0]
  if (!isBox) {
    vMean = inPts.reduce((s, [v]) => s + v, 0) / inPts.length
    fMean = inPts.reduce((s, [, f]) => s + f, 0) / inPts.length
    let [num, den] = [0, 0]
    for (const [v, f] of inPts) {
      num += (v - vMean) * (f - fMean)
      den += (v - vMean) ** 2
    }
    slope = den > 1e-5 ? num / den : 0
    // Reject strongly curved / L-bent profiles that a straight box cut would pierce.
    const rms = Math.sqrt(inPts.reduce((s, [v, f]) => s + (f - (fMean + slope * (v - vMean))) ** 2, 0) / inPts.length)
    if (rms > 0.008) return undefined
    deg = Math.abs(slope) > 0.05 ? Math.round((Math.atan(slope) * 1800) / Math.PI) / 10 : 0
    if (deg && !(faceAxis === 1 && runAxis === 2)) return undefined
  }
  const fullLow = g.vMin - built.low[runAxis] < 0.035
  const fullHigh = built.high[runAxis] - g.vMax < 0.035
  const v0 = fullLow ? built.low[runAxis] - 0.01 : g.vMin
  const v1 = fullHigh ? built.high[runAxis] + 0.01 : g.vMax
  const vMid = (v0 + v1) / 2
  const vLen = (v1 - v0) * Math.sqrt(1 + (deg ? slope * slope : 0))
  const fSurface = deg
    ? fMean + slope * (vMid - vMean)
    : isBox
      ? sign < 0
        ? built.low[faceAxis]
        : built.high[faceAxis]
      : fMean
  const depth = isBox ? Math.min(0.004, Math.max(0.0025, 0.25 * (built.high[faceAxis] - built.low[faceAxis]))) : 0.004
  const thick = 0.012 + depth
  const size: V3 = [0, 0, 0]
  size[constAxis] = mm(g.width)
  size[runAxis] = mm(vLen)
  size[faceAxis] = mm(thick)
  const fCenter = sign < 0 ? fSurface + depth - thick / 2 : fSurface - depth + thick / 2
  const center: V3 = [0, 0, 0]
  center[constAxis] = g.u
  center[runAxis] = vMid
  center[faceAxis] = fCenter
  let at: V3 = [mm(center[0]), mm(center[1]), mm(center[2] - size[2] / 2)]
  let rotate: V3 | undefined
  if (deg && faceAxis === 1 && runAxis === 2) {
    // In formhouse, rotate=[rx,0,0] tips the top toward -Y for rx > 0; a backrest sloping to +Y needs rx = -deg.
    const rx = -deg
    const rad = (rx * Math.PI) / 180
    const halfH = size[2] / 2
    at = [mm(center[0]), mm(center[1] + Math.sin(rad) * halfH), mm(center[2] - Math.cos(rad) * halfH)]
    rotate = [rx, 0, 0]
  }
  return { shape: 'box', size, at, ...(rotate && { rotate }) }
}

/** Splits a fully channelled extruded outline (e.g. a ribbed futon) into N side-by-side rounded ribs. */
function ribbedOutline(shape: Shape, bit: Bit, front: readonly Groove[], top: readonly Groove[]): Bit[] | undefined {
  const part = bit.fits[0]!.part
  if (part.shape !== 'outline' || part.flat || part.rotate !== 90) return undefined
  if (front.length < 2 || front.length !== top.length) return undefined
  if (!front.every((g, i) => Math.abs(g.u - top[i]!.u) < 0.015)) return undefined
  const total = shape.high[0] - shape.low[0]
  const n = front.length + 1
  const step = total / n
  if (step < 0.06) return undefined
  // Channels must divide the full width evenly (within 15% of a rib width).
  if (!front.every((g, i) => Math.abs(g.u - (shape.low[0] + (i + 1) * step)) < 0.15 * step)) return undefined
  const at = (part.at ?? [0, 0, 0]) as V3
  const thick = (part.thick as number) / n
  const round = mm(Math.min(0.01, Math.max(part.round ?? 0, 0.008)))
  const ribs: Part[] = Array.from({ length: n }, (_, i) => ({
    ...part,
    thick: mm(thick - 0.002),
    round,
    at: [mm(at[0] - (part.thick as number) / 2 + (i + 0.5) * thick), at[1], at[2]] as V3,
  }))
  const built = partShapes(ribs)
  if (built.some((one) => !one.corners.length)) return undefined
  if (offVisible(shape, built).mean > bit.fits[0]!.mean + 0.001) return undefined
  return ribs.map((rib, i) => ({
    shape: shapeOf(shape.name, shape.color, shape.material, built[i]!.corners, shape.metal),
    from: bit.from,
    fits: [{ ...bit.fits[0]!, part: rib }],
  }))
}

/** Enhances a fitted bit with detected face grooves (`cut`) or side-by-side rounded ribs. */
export function withGrooves(bit: Bit): Bit[] {
  const best = bit.fits[0]!
  const { part, mean } = best
  if (!['box', 'outline'].includes(part.shape) || part.cut?.length || mean > 0.006) return [bit]
  if (part.rotate && part.rotate !== 90) return [bit]
  if (part.shape === 'outline' && part.flat) return [bit]
  const [built] = partShapes([part])
  if (!built?.corners.length) return [bit]
  const builtSurf = new Surface([built])
  const isBox = part.shape === 'box'
  // Use the original mesh (`bit.from`) so doors/tabletops produced by `boxesIn`/`slabsIn` still see their surface grooves.
  const source = bit.from

  if (!isBox) {
    const extrudeAxis = part.rotate === 90 ? 0 : 1
    if (extrudeAxis !== 0) return [bit]
    const front = faceGrooves(source, built, builtSurf, 1, -1, 0, false)
    const top = faceGrooves(source, built, builtSurf, 2, 1, 0, false)
    // Channels wrapping over both seat and backrest become side-by-side rounded ribs (1 part with `repeat`).
    const ribs = ribbedOutline(bit.shape, bit, front, top)
    if (ribs) return ribs
    if (!front.length) return [bit]
    // Single-face backrest channels: extrapolate symmetric spacing if outer faint channels were near the tapered edge.
    let lined = regularize(front, built.low[0], built.high[0])
    if (lined.length >= 3) {
      const step = (lined.at(-1)!.u - lined[0]!.u) / (lined.length - 1)
      if (lined.every((g, i) => Math.abs(g.u - (lined[0]!.u + i * step)) < 0.008)) {
        const template = lined[Math.floor(lined.length / 2)]!
        const expanded = [...lined]
        while (expanded[0]!.u - step > built.low[0] + 0.055) expanded.unshift({ ...template, u: expanded[0]!.u - step })
        while (expanded.at(-1)!.u + step < built.high[0] - 0.055)
          expanded.push({ ...template, u: expanded.at(-1)!.u + step })
        if (expanded.length <= 12) lined = expanded
      }
    }
    const cuts = lined.map((g) => grooveCut(g, built, false)).filter((c): c is Cut => Boolean(c))
    return applyCuts(bit, cuts)
  }

  const cuts: Cut[] = []
  const faces: [0 | 1 | 2, -1 | 1][] = [
    [1, -1],
    [2, 1],
  ]
  for (const [faceAxis, sign] of faces) {
    const others = AXES.filter((k) => k !== faceAxis) as [0 | 1 | 2, 0 | 1 | 2]
    for (const constAxis of others) {
      const raw = faceGrooves(source, built, builtSurf, faceAxis, sign, constAxis, true)
      if (!raw.length) continue
      const existing = faceGrooves(built, built, builtSurf, faceAxis, sign, constAxis, true)
      const fresh = raw.filter((g) => !existing.some((e) => Math.abs(e.u - g.u) < 0.015))
      if (!fresh.length) continue
      for (const g of regularize(fresh, built.low[constAxis], built.high[constAxis])) {
        const cut = grooveCut(g, built, true)
        if (cut) cuts.push(cut)
      }
    }
  }
  return applyCuts(bit, cuts)
}

function applyCuts(bit: Bit, cuts: readonly Cut[]): Bit[] {
  if (!cuts.length || cuts.length > 24) return [bit]
  const next: Part = { ...bit.fits[0]!.part, cut: [...cuts] }
  const [built] = partShapes([next])
  if (!built?.corners.length) return [bit]
  // Guard against any cut that accidentally damages the silhouette.
  if (offBetween(bit.shape, built).mean > bit.fits[0]!.mean + 0.0008) return [bit]
  return [{ ...bit, fits: [{ ...bit.fits[0]!, part: next }, ...bit.fits.slice(1)] }]
}
