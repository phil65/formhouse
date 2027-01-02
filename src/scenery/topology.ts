/**
 * Pure settlement & street-network topology extracted from a grown scenery (`Grown`): setting, layout metrics,
 * squares/parks/landmarks, way hierarchy, water/bridges, building mix and commercial uses. Shared foundation for
 * compact text, Mermaid, Markdown and JSON Canvas representations.
 */
import { bounds, pointInPolygon, sideOf } from '../house/plan.js'
import type { P2, Rect, Side } from '../house/schema.js'
import { cmp, compassPoint, type CompassZone, countBy, roundTo, SIDE_SHORT } from '../house/text-utils.js'
import { isAtSquare } from './box.js'
import { isGraded, summitOf } from './grades.js'
import { nearestOn } from './ground.js'
import { shoreToShore, keyOf } from './layouts/network.js'
import { measureLayout, type Measures } from './measure.js'
import type { Block, City, Grown, Plot, Water, WaterKind, Way } from './schema.js'
import { lengthOf, lengthsOf, metresAt } from './ways.js'

export type SceneryKind = 'city' | 'village' | 'layout'
export type PlaceKind = 'square' | 'green' | 'yard' | 'park' | 'block' | 'landmark' | 'junction' | 'exit' | 'house'

export interface PlaceNode {
  id: string
  name: string
  kind: PlaceKind
  at: P2
  zone: CompassZone
  size?: [number, number]
  houses?: number
  houseName?: string
}

export interface WaySummary extends Pick<Way, 'surface' | 'walk' | 'kerb'> {
  id: string
  name: string
  kind: string
  length: number
  wide: number
  houses: number
  plots: number
  rise?: number
  bridges: string[]
  connects: string[]
  from: P2
  to: P2
}

export interface WayEdge {
  id: string
  wayId: string
  wayName: string
  kind: string
  from: string
  to: string
  length: number
  houses: number
  bridges: string[]
}

export interface WaterSummary {
  id: string
  name?: string
  kind: WaterKind
  side?: Side
  width?: [number, number]
  size?: [number, number]
  frozen: boolean
  bridges: number
  jetties: number
  at: P2
}

export interface SceneryTopology {
  style: string
  seed: number
  kind: SceneryKind
  ground: {
    kind: string
    size: number
    relief: number
    unpaved: boolean
    horizon?: string
  }
  climate?: string
  season?: string
  houses: number
  plots: number
  occupancy: number
  trees: number
  shrubs: number
  species: string[]
  measures: Measures
  bounds: Rect
  places: PlaceNode[]
  edges: WayEdge[]
  ways: WaySummary[]
  waters: WaterSummary[]
  houseKinds: { name: string; count: number }[]
  uses: { use: string; count: number }[]
  outskirts?: { wide: number; houses: number; sheds: number; parking: number; fields: number }
  outside?: { gardens: number; fields: number; lamps: number; benches: number; fountains: number; otherThings: number }
}

const kindOfHouse = (name: string) => name.replace(/\s+\d+$/, '')

const centerOf = (pts: readonly P2[]): P2 => {
  const [w, s, e, n] = bounds([...pts])
  return [roundTo((w + e) / 2, 1), roundTo((s + n) / 2, 1)]
}

const boxSize = (pts: readonly P2[]): [number, number] => {
  const [w, s, e, n] = bounds([...pts])
  return [Math.round(e - w), Math.round(n - s)]
}

function siteBounds(grown: Grown): Rect {
  const pts: P2[] = [
    ...grown.square,
    ...grown.ways.flatMap((w) => w.line),
    ...grown.plots.map((p) => p.at),
    ...(grown.layout?.open.flatMap((o) => o.outline) ?? []),
  ]
  if (pts.length) return bounds(pts)
  const half = grown.ground.size / 2
  return [-half, -half, half, half]
}

function wayKind(way: Way, city?: City): string {
  if (way.is) return way.is
  if (city && way.line.length >= 2) return way.line[0]![0] === way.line[1]![0] ? 'avenue' : 'street'
  return 'way'
}

function summarizeWaters(grown: Grown): WaterSummary[] {
  const w = grown.water
  if (!w) return []
  return w.waters.map((one: Water) => {
    const bridges = w.bridges.filter((b) => b.water === one.id).length
    const jetties = w.jetties.filter((j) => j.water === one.id).length
    const at = one.line?.length ? one.line[Math.floor(one.line.length / 2)]! : centerOf(one.outline)
    let width: [number, number] | undefined
    if (one.wide?.length) {
      const ws = one.wide.map((v) => Math.round(v))
      width = [Math.min(...ws), Math.max(...ws)]
    }
    const size = !one.side && !one.line ? boxSize(one.outline) : undefined
    return {
      id: one.id,
      ...(one.name && { name: one.name }),
      kind: one.kind,
      ...(one.side && { side: one.side }),
      ...(width && { width }),
      ...(size && { size }),
      frozen: Boolean(one.frozen),
      bridges,
      jetties,
      at: [roundTo(at[0], 1), roundTo(at[1], 1)],
    }
  })
}

function bridgesOnWay(grown: Grown, wayId: string): string[] {
  if (!grown.water) return []
  const waterNames = new Map(grown.water.waters.map((w) => [w.id, w.name ?? w.id]))
  return [...new Set(grown.water.bridges.filter((b) => b.way === wayId).map((b) => waterNames.get(b.water) ?? b.water))]
}

function buildVillageGraph(
  grown: Grown,
  used: Plot[],
  box: Rect,
): { places: PlaceNode[]; edges: WayEdge[]; connects: Map<string, string[]> } {
  const places: PlaceNode[] = []
  const edges: WayEdge[] = []
  const connects = new Map<string, string[]>()

  const sqHouses = used.filter(isAtSquare).length
  const sqSize = grown.square.length ? boxSize(grown.square) : undefined
  places.push({
    id: 'square',
    name: 'Square',
    kind: 'square',
    at: [0, 0],
    zone: 'center',
    ...(sqSize && { size: sqSize }),
    houses: sqHouses,
  })

  for (const way of grown.ways) {
    const end = way.line.at(-1) ?? [0, 0]
    const dir = SIDE_SHORT[sideOf(end)]
    const dest = way.until === way.id ? 'dead end' : way.until ? `shore (${dir})` : `${sideOf(end)} edge`
    const endId = `end-${way.id}`
    const houses = used.filter((p) => p.way === way.id && !p.site).length
    const bridges = bridgesOnWay(grown, way.id)
    places.push({
      id: endId,
      name: `${way.name} ${dest}`,
      kind: 'exit',
      at: [roundTo(end[0], 1), roundTo(end[1], 1)],
      zone: compassPoint(end, box),
    })
    edges.push({
      id: `edge-${way.id}`,
      wayId: way.id,
      wayName: way.name,
      kind: way.is ?? 'way',
      from: 'square',
      to: endId,
      length: Math.round(lengthOf(way.line)),
      houses,
      bridges,
    })
    connects.set(way.id, ['square', dest])
  }

  for (const p of used.filter((one) => one.site)) {
    const house = grown.houses.find((h) => h.id === p.id)
    const id = `landmark-${p.id}`
    places.push({
      id,
      name: house ? kindOfHouse(house.house.name) : p.id,
      kind: 'landmark',
      at: [roundTo(p.at[0], 1), roundTo(p.at[1], 1)],
      zone: compassPoint(p.at, box),
      ...(house && { houseName: house.house.name }),
    })
    const anchor = p.way && places.some((n) => n.id === `end-${p.way}`) ? `end-${p.way}` : 'square'
    edges.push({
      id: `edge-${id}`,
      wayId: p.way ?? 'square',
      wayName: p.site ?? 'landmark',
      kind: 'landmark',
      from: anchor,
      to: id,
      length: 0,
      houses: 1,
      bridges: [],
    })
  }

  return { places, edges, connects }
}

function buildCityGraph(
  grown: Grown,
  city: City,
  used: Plot[],
  box: Rect,
): { places: PlaceNode[]; edges: WayEdge[]; connects: Map<string, string[]> } {
  const places: PlaceNode[] = []
  const edges: WayEdge[] = []
  const connects = new Map<string, string[]>()

  const named = city.blocks.filter((b): b is Block & { id: string } => b.id !== undefined)
  const byGrid = new Map<string, Block & { id: string }>()
  for (const b of named) {
    const m = /^block-(\d+)-(\d+)$/.exec(b.id)
    if (m) byGrid.set(`${m[1]},${m[2]}`, b)
    const houses = used.filter((p) => p.block === b.id && !p.site).length
    const kind = b.is === 'square' ? 'square' : b.is === 'park' ? 'park' : 'block'
    const name = b.is === 'square' ? 'Square' : b.is === 'park' ? `Park (${b.id})` : b.id
    places.push({
      id: b.id,
      name,
      kind,
      at: [roundTo(b.at[0], 1), roundTo(b.at[1], 1)],
      zone: compassPoint(b.at, box),
      size: [Math.round(2 * (b.half[0] - b.walk)), Math.round(2 * (b.half[1] - b.walk))],
      houses,
    })
  }

  const avenues = grown.ways.filter((w) => w.line.length >= 2 && w.line[0]![0] === w.line[1]![0])
  const streets = grown.ways.filter((w) => w.line.length >= 2 && w.line[0]![0] !== w.line[1]![0])
  const nearestWay = (list: Way[], axis: 0 | 1, coord: number) =>
    list.reduce<Way | undefined>(
      (best, w) => (!best || Math.abs(w.line[0]![axis] - coord) < Math.abs(best.line[0]![axis] - coord) ? w : best),
      undefined,
    )

  const bridgesBetween = (wayId: string, axis: 0 | 1, lo: number, hi: number): string[] => {
    if (!grown.water) return []
    const waterNames = new Map(grown.water.waters.map((w) => [w.id, w.name ?? w.id]))
    return [
      ...new Set(
        grown.water.bridges
          .filter((b) => b.way === wayId && b.at[axis] >= lo && b.at[axis] <= hi)
          .map((b) => waterNames.get(b.water) ?? b.water),
      ),
    ]
  }

  for (const [key, block] of byGrid) {
    const [col, row] = key.split(',').map(Number) as [number, number]
    const east = byGrid.get(`${col + 1},${row}`)
    if (east) {
      const midX = (block.at[0] + east.at[0]) / 2
      const ave = nearestWay(avenues, 0, midX)
      const [lo, hi] = [block.at[1] - block.half[1], block.at[1] + block.half[1]]
      edges.push({
        id: `e-${block.id}-${east.id}`,
        wayId: ave?.id ?? 'avenue',
        wayName: ave?.name ?? 'Avenue',
        kind: 'avenue',
        from: block.id,
        to: east.id,
        length: Math.round(Math.abs(east.at[0] - block.at[0])),
        houses: 0,
        bridges: ave ? bridgesBetween(ave.id, 1, lo, hi) : [],
      })
    }
    const north = byGrid.get(`${col},${row + 1}`)
    if (north) {
      const midY = (block.at[1] + north.at[1]) / 2
      const st = nearestWay(streets, 1, midY)
      const [lo, hi] = [block.at[0] - block.half[0], block.at[0] + block.half[0]]
      edges.push({
        id: `e-${block.id}-${north.id}`,
        wayId: st?.id ?? 'street',
        wayName: st?.name ?? 'Street',
        kind: 'street',
        from: block.id,
        to: north.id,
        length: Math.round(Math.abs(north.at[1] - block.at[1])),
        houses: 0,
        bridges: st ? bridgesBetween(st.id, 0, lo, hi) : [],
      })
    }
  }

  // Park landmarks (`markOf` in `city/park.ts` leaves `block` unset, so match by block box then nearest block).
  for (const p of used.filter((one) => one.site)) {
    const house = grown.houses.find((h) => h.id === p.id)
    const id = `landmark-${p.id}`
    places.push({
      id,
      name: house ? kindOfHouse(house.house.name) : p.id,
      kind: 'landmark',
      at: [roundTo(p.at[0], 1), roundTo(p.at[1], 1)],
      zone: compassPoint(p.at, box),
      ...(house && { houseName: house.house.name }),
    })
    const host =
      (p.block && places.some((n) => n.id === p.block) ? p.block : undefined) ??
      named.find((b) => Math.abs(p.at[0] - b.at[0]) <= b.half[0] && Math.abs(p.at[1] - b.at[1]) <= b.half[1])?.id ??
      named.reduce<(Block & { id: string }) | undefined>((best, cur) => {
        const [dx, dy] = [cur.at[0] - p.at[0], cur.at[1] - p.at[1]]
        if (!best) return cur
        const [bx, by] = [best.at[0] - p.at[0], best.at[1] - p.at[1]]
        return dx * dx + dy * dy < bx * bx + by * by ? cur : best
      }, undefined)?.id
    if (host) {
      edges.push({
        id: `e-${id}`,
        wayId: host,
        wayName: p.site ?? 'landmark',
        kind: 'landmark',
        from: host,
        to: id,
        length: 0,
        houses: 1,
        bridges: [],
      })
    }
  }

  for (const w of grown.ways) {
    const isAve = w.line.length >= 2 && w.line[0]![0] === w.line[1]![0]
    const cross = isAve ? `${streets.length} streets` : `${avenues.length} avenues`
    connects.set(w.id, [cross, ...(w.until ? ['shore'] : [])])
  }

  return { places, edges, connects }
}

function buildLayoutGraph(
  grown: Grown,
  used: Plot[],
  box: Rect,
): { places: PlaceNode[]; edges: WayEdge[]; connects: Map<string, string[]> } {
  const layout = grown.layout!
  const places: PlaceNode[] = []
  const edges: WayEdge[] = []
  const connects = new Map<string, string[]>()

  const openNodes = layout.open.map((o, i) => {
    const at = centerOf(o.outline)
    const kind: PlaceNode['kind'] = o.is === 'green' ? 'green' : o.is === 'yard' ? 'yard' : 'square'
    const node: PlaceNode = {
      id: o.id,
      name: o.id.replace(/-/g, ' '),
      kind,
      at,
      zone: compassPoint(at, box),
      size: boxSize(o.outline),
      // A plot without a way is at the first place, the square; others name theirs.
      houses: used.filter((p) => !p.site && (p.way ? p.way === o.id : i === 0 && isAtSquare(p))).length || undefined,
    }
    places.push(node)
    return { ...o, node }
  })

  const openAt = (p: P2) =>
    openNodes.find((o) => pointInPolygon(p, o.outline) || nearestOn([...o.outline, o.outline[0]!], p).far < 0.05)

  // Map shared junction vertices across ways.
  const waysAtPoint = new Map<string, { at: P2; ways: string[] }>()
  for (const w of grown.ways) {
    for (const p of w.line) {
      const k = keyOf(p)
      const prev = waysAtPoint.get(k)
      if (prev) {
        if (!prev.ways.includes(w.id)) prev.ways.push(w.id)
      } else {
        waysAtPoint.set(k, { at: p, ways: [w.id] })
      }
    }
  }

  const junctionIds = new Map<string, string>()
  let jSeq = 1
  for (const [k, info] of waysAtPoint) {
    if (info.ways.length < 2 || openAt(info.at)) continue
    const id = `j-${jSeq++}`
    junctionIds.set(k, id)
    const label =
      info.ways.length > 2 ? `${info.ways[0]} × ${info.ways[1]} (+${info.ways.length - 2})` : info.ways.join(' × ')
    places.push({
      id,
      name: label,
      kind: 'junction',
      at: [roundTo(info.at[0], 1), roundTo(info.at[1], 1)],
      zone: compassPoint(info.at, box),
    })
  }

  for (const way of grown.ways) {
    const stops: { nodeId: string; label: string; idx: number }[] = []
    const lastIdx = way.line.length - 1
    for (let i = 0; i <= lastIdx; i++) {
      const p = way.line[i]!
      const open = openAt(p)
      if (open) {
        if (stops.at(-1)?.nodeId !== open.id) stops.push({ nodeId: open.id, label: open.id, idx: i })
        continue
      }
      const jid = junctionIds.get(keyOf(p))
      if (jid) {
        const others = waysAtPoint.get(keyOf(p))!.ways.filter((id) => id !== way.id)
        const label = others.length > 2 ? `${others[0]} (+${others.length - 1})` : others.join('+')
        if (stops.at(-1)?.nodeId !== jid) stops.push({ nodeId: jid, label, idx: i })
        continue
      }
      if (i === 0 || i === lastIdx) {
        const isDead = i === lastIdx && way.until === way.id
        const until = i === lastIdx || shoreToShore(way, layout.ways) ? way.until : undefined
        const dest = isDead ? 'dead end' : (until ?? `${SIDE_SHORT[sideOf(p)]} edge`)
        const eid = `end-${way.id}-${i === 0 ? 's' : 'e'}`
        places.push({
          id: eid,
          name: `${way.name} (${dest})`,
          kind: 'exit',
          at: [roundTo(p[0], 1), roundTo(p[1], 1)],
          zone: compassPoint(p, box),
        })
        stops.push({ nodeId: eid, label: dest, idx: i })
      }
    }

    // Collapse consecutive identical labels (e.g. a curved lane crossing the same street twice in a row).
    const chain: string[] = []
    for (const s of stops) if (chain.at(-1) !== s.label) chain.push(s.label)
    connects.set(way.id, chain)

    const lengths = lengthsOf(way.line)
    const wayPlots = used.filter((p) => p.way === way.id && !p.site).map((p) => metresAt(way.line, lengths, p.at).at)
    const waterNames = new Map((grown.water?.waters ?? []).map((w) => [w.id, w.name ?? w.id]))
    const wayBridges = (grown.water?.bridges ?? [])
      .filter((b) => b.way === way.id)
      .map((b) => ({ name: waterNames.get(b.water) ?? b.water, at: metresAt(way.line, lengths, b.at).at }))

    const segRanges: { s: number; a: (typeof stops)[number]; b: (typeof stops)[number]; lo: number; hi: number }[] = []
    for (let s = 1; s < stops.length; s++) {
      const a = stops[s - 1]!
      const b = stops[s]!
      if (a.nodeId === b.nodeId) continue
      segRanges.push({ s, a, b, lo: lengths[a.idx]!, hi: lengths[b.idx]! })
    }
    const segHouses = segRanges.map(() => 0)
    const segBridges: Set<string>[] = segRanges.map(() => new Set<string>())
    const bucketFor = (pos: number): number => {
      if (!segRanges.length) return -1
      const hit = segRanges.findIndex(
        (r, i) => pos >= r.lo - 1e-6 && (pos <= r.hi + 1e-6 || i === segRanges.length - 1),
      )
      if (hit >= 0) return hit
      // Fallback to nearest segment midpoint.
      return segRanges.reduce((best, r, i) => {
        const mid = (r.lo + r.hi) / 2
        const bestMid = (segRanges[best]!.lo + segRanges[best]!.hi) / 2
        return Math.abs(pos - mid) < Math.abs(pos - bestMid) ? i : best
      }, 0)
    }
    for (const pos of wayPlots) {
      const idx = bucketFor(pos)
      if (idx >= 0) segHouses[idx]!++
    }
    for (const br of wayBridges) {
      const idx = bucketFor(br.at)
      if (idx >= 0) segBridges[idx]!.add(br.name)
    }
    for (const [i, { s, a, b }] of segRanges.entries()) {
      const segLen = Math.round(lengthOf(way.line.slice(a.idx, b.idx + 1)))
      edges.push({
        id: `e-${way.id}-${s}`,
        wayId: way.id,
        wayName: way.name,
        kind: way.is ?? 'way',
        from: a.nodeId,
        to: b.nodeId,
        length: segLen,
        houses: segHouses[i]!,
        bridges: [...segBridges[i]!],
      })
    }
  }

  // Landmarks on layout sites
  for (const site of layout.sites ?? []) {
    const plot = used.find((p) => p.id === site.id)
    if (!plot) continue
    const house = grown.houses.find((h) => h.id === site.id)
    const id = `landmark-${site.id}`
    places.push({
      id,
      name: house ? `${site.id}: ${kindOfHouse(house.house.name)}` : site.id,
      kind: 'landmark',
      at: [roundTo(site.at[0], 1), roundTo(site.at[1], 1)],
      zone: compassPoint(site.at, box),
      ...(house && { houseName: house.house.name }),
    })
    // Anchor to nearest open space or junction
    const anchor = places
      .filter((p) => p.id !== id && p.kind !== 'landmark' && p.kind !== 'exit')
      .reduce<PlaceNode | undefined>((best, cur) => {
        const [dx, dy] = [cur.at[0] - site.at[0], cur.at[1] - site.at[1]]
        const dCur = dx * dx + dy * dy
        if (!best) return cur
        const [bx, by] = [best.at[0] - site.at[0], best.at[1] - site.at[1]]
        return dCur < bx * bx + by * by ? cur : best
      }, undefined)
    if (anchor) {
      edges.push({
        id: `e-${id}`,
        wayId: site.id,
        wayName: site.is,
        kind: 'landmark',
        from: anchor.id,
        to: id,
        length: 0,
        houses: 1,
        bridges: [],
      })
    }
  }

  return { places, edges, connects }
}

const WAY_PRIORITY: Record<string, number> = {
  street: 5,
  avenue: 5,
  way: 4,
  lane: 3,
  alley: 2,
  stairs: 1,
  footpath: 1,
}

/**
 * Select the backbone edges of a settlement (at most `maxWays` highest-priority ways, plus all landmarks and city
 * block links) and contract degree-2 junction nodes left behind by omitted minor ways.
 */
export function backboneEdges(
  topo: SceneryTopology,
  maxWays: number,
): { edges: WayEdge[]; omitted: Map<string, number> } {
  const omitted = new Map<string, number>()
  // City graphs draw all named block-to-block edges directly; no way is omitted.
  if (topo.kind === 'city') return { edges: topo.edges, omitted }

  let kept: Set<string>
  if (topo.ways.length <= maxWays) {
    kept = new Set(topo.ways.map((w) => w.id))
  } else {
    const ranked = [...topo.ways].sort(
      (a, b) =>
        (WAY_PRIORITY[b.kind] ?? 2) - (WAY_PRIORITY[a.kind] ?? 2) ||
        b.houses - a.houses ||
        b.length - a.length ||
        cmp(a.id, b.id),
    )
    kept = new Set(ranked.slice(0, maxWays).map((w) => w.id))
    for (const w of ranked.slice(maxWays)) omitted.set(w.kind, (omitted.get(w.kind) ?? 0) + 1)
  }

  const filtered = topo.edges.filter((e) => e.kind === 'landmark' || kept.has(e.wayId))
  if (topo.kind !== 'layout') return { edges: filtered, omitted }

  const isJunction = new Set(topo.places.filter((p) => p.kind === 'junction').map((p) => p.id))
  const list = filtered.map((e) => ({ ...e, bridges: [...e.bridges] }))
  let merged = true
  while (merged) {
    merged = false
    const byNode = new Map<string, number[]>()
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!
      if (isJunction.has(e.from)) byNode.set(e.from, [...(byNode.get(e.from) ?? []), i])
      if (isJunction.has(e.to)) byNode.set(e.to, [...(byNode.get(e.to) ?? []), i])
    }
    for (const [node, indices] of byNode) {
      if (indices.length !== 2) continue
      const [i, j] = indices as [number, number]
      const [a, b] = [list[i]!, list[j]!]
      if (a.wayId !== b.wayId) continue
      const aOther = a.from === node ? a.to : a.from
      const bOther = b.from === node ? b.to : b.from
      if (aOther === bOther) continue
      list[i] = {
        ...a,
        from: aOther,
        to: bOther,
        length: a.length + b.length,
        houses: a.houses + b.houses,
        bridges: [...new Set([...a.bridges, ...b.bridges])],
      }
      list.splice(j, 1)
      merged = true
      break
    }
  }
  return { edges: list, omitted }
}

/** Extract a compact, deterministic settlement topology from any grown scenery (`Grown`). */
export function sceneryTopology(grown: Grown): SceneryTopology {
  const kind: SceneryKind = grown.city ? 'city' : grown.layout ? 'layout' : 'village'
  const builtIds = new Set(grown.houses.map((h) => h.id))
  const used = grown.plots.filter((p) => builtIds.has(p.id))
  const box = siteBounds(grown)
  const measures = measureLayout(grown, builtIds.size ? builtIds : undefined)

  const top = isGraded(grown.ways) ? summitOf(grown.ways) : 0
  const relief = roundTo(top || Math.max(0, ...grown.ground.heights), 1)

  const shrubs = grown.trees.filter((t) => t.kind === 'shrub').length
  const species = [...new Set(grown.trees.flatMap((t) => (t.species ? [t.species] : [])))].sort(cmp)

  const graph = grown.city
    ? buildCityGraph(grown, grown.city, used, box)
    : grown.layout
      ? buildLayoutGraph(grown, used, box)
      : buildVillageGraph(grown, used, box)

  for (const plot of used)
    if (plot.free) {
      const house = grown.houses.find((h) => h.id === plot.id)!
      graph.places.push({
        id: 'house-' + plot.id,
        kind: 'house',
        name: plot.id,
        at: plot.at,
        zone: compassPoint(plot.at, box),
        houses: 1,
        houseName: house.house.name,
      })
    }

  const ways: WaySummary[] = grown.ways.map((way) => {
    const rise = way.levels?.length ? roundTo(Math.max(...way.levels) - Math.min(...way.levels), 1) : undefined
    return {
      id: way.id,
      name: way.name,
      kind: wayKind(way, grown.city),
      length: Math.round(lengthOf(way.line)),
      wide: roundTo(way.wide, 1),
      ...(way.surface !== undefined && { surface: way.surface }),
      ...(way.walk !== undefined && { walk: way.walk }),
      ...(way.kerb !== undefined && { kerb: way.kerb }),
      houses: used.filter((p) => p.way === way.id && !p.site).length,
      plots: grown.plots.filter((p) => p.way === way.id && !p.site).length,
      ...(rise ? { rise } : {}),
      bridges: bridgesOnWay(grown, way.id),
      connects: graph.connects.get(way.id) ?? [],
      from: way.line[0] ?? [0, 0],
      to: way.line.at(-1) ?? [0, 0],
    }
  })

  const houseKinds = countBy(grown.houses, (h) => kindOfHouse(h.house.name)).map(({ key, count }) => ({
    name: key,
    count,
  }))

  // Commercial / public uses present in rooms of grown houses (counted once per house per use).
  const houseUses: string[] = []
  for (const h of grown.houses) {
    const seen = new Set<string>()
    for (const f of h.house.floors) for (const r of f.rooms) if (r.use) seen.add(r.use)
    houseUses.push(...seen)
  }
  const uses = countBy(houseUses, (u) => u).map(({ key, count }) => ({ use: key, count }))

  const outskirts = grown.city?.outskirts
    ? {
        wide: grown.city.outskirts.wide,
        houses: grown.city.outskirts.lots.filter((l) => l.kind === 'house').length,
        sheds: grown.city.outskirts.lots.filter((l) => l.kind === 'shed').length,
        parking: grown.city.outskirts.lots.filter((l) => l.kind === 'parking').length,
        fields: grown.city.outskirts.lots.filter((l) => l.kind === 'field').length,
      }
    : undefined

  let outside: SceneryTopology['outside']
  if (grown.outside) {
    let lamps = 0
    let benches = 0
    let fountains = 0
    let otherThings = 0
    for (const t of grown.outside.things) {
      // Match exact naming patterns from `src/scenery/outside/ids.ts` so street names like "Fountain Street" don't misclassify.
      if (/-lamp-\d+$/.test(t.id)) lamps++
      else if (/(?:^|-)bench-\d+$/.test(t.id)) benches++
      else if (/^fountain(?:-\d+)?$/.test(t.id)) fountains++
      else otherThings++
    }
    outside = {
      gardens: grown.outside.gardens.length,
      fields: grown.outside.fields.length,
      lamps,
      benches,
      fountains,
      otherThings,
    }
  }

  return {
    style: grown.style,
    seed: grown.seed,
    kind,
    ground: {
      kind: grown.ground.kind ?? 'meadow',
      size: grown.ground.size,
      relief,
      unpaved: Boolean(grown.ground.unpaved),
      ...(grown.ground.horizon && { horizon: grown.ground.horizon }),
    },
    ...(grown.climate && { climate: grown.climate }),
    ...(grown.foliage?.season && { season: grown.foliage.season }),
    houses: grown.houses.length,
    plots: grown.plots.length,
    occupancy: grown.plots.length ? roundTo(grown.houses.length / grown.plots.length, 2) : 0,
    trees: grown.trees.length - shrubs,
    shrubs,
    species,
    measures,
    bounds: box,
    places: graph.places,
    edges: graph.edges,
    ways,
    waters: summarizeWaters(grown),
    houseKinds,
    uses,
    ...(outskirts && { outskirts }),
    ...(outside && { outside }),
  }
}
