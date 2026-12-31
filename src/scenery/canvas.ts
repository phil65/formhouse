/**
 * True-to-plan 2D settlement map of a grown scenery (`Grown`) as JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/),
 * preserving North-up spatial coordinates of squares, parks, blocks, landmarks and water with labeled street edges.
 */
import {
  type CanvasColor,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTextNode,
  edgeSides,
  mdBold,
  separateBoxes,
  serializeCanvas,
  SIDE_SHORT,
} from '../house/text-utils.js'
import type { Grown } from './schema.js'
import { backboneEdges, type PlaceNode, type SceneryTopology, sceneryTopology } from './topology.js'

export interface SceneryCanvasOptions {
  /** Pixels per metre for settlement coordinates. Default `4`. */
  scale?: number
  /** Maximum distinct ways drawn as individual edges before minor ways are omitted. Default `16`. */
  maxWays?: number
  /** Minimum pixel gap enforced between cards so nearby junctions/landmarks never overlap. Default `24`. */
  nodeGap?: number
  /** JSON indentation spaces (0 for minified). Default `2`. */
  indent?: number
}

function placeColor(kind: PlaceNode['kind']): CanvasColor | undefined {
  if (kind === 'square') return '3'
  if (kind === 'green' || kind === 'park' || kind === 'yard') return '4'
  if (kind === 'landmark') return '6'
  if (kind === 'block') return '5'
  return undefined
}

function nodeDimensions(p: PlaceNode, scale: number): [number, number] {
  if (p.size) return [Math.max(120, Math.round(p.size[0] * scale)), Math.max(70, Math.round(p.size[1] * scale))]
  if (p.kind === 'junction') return [90, 48]
  if (p.kind === 'landmark') return [160, 72]
  if (p.kind === 'exit') return [140, 56]
  return [140, 72]
}

/** Build a JSON Canvas 1.0 object placing a scenery's squares, blocks, landmarks and water at true North-up coordinates. */
export function sceneryCanvasData(grown: Grown | SceneryTopology, options: SceneryCanvasOptions = {}): CanvasDocument {
  const topo = 'square' in grown ? sceneryTopology(grown) : grown
  const scale = options.scale ?? 4
  const maxWays = options.maxWays ?? 16
  const nodeGap = options.nodeGap ?? 24

  const nodes: CanvasTextNode[] = []
  const edges: CanvasEdge[] = []
  const byId = new Map<string, CanvasTextNode>()

  const { edges: activeEdges } = backboneEdges(topo, maxWays)
  const referenced = new Set<string>()
  for (const e of activeEdges) {
    referenced.add(e.from)
    referenced.add(e.to)
  }
  for (const p of topo.places) {
    if (p.kind === 'square' || p.kind === 'landmark' || p.kind === 'park' || p.kind === 'block') referenced.add(p.id)
  }

  for (const p of topo.places) {
    if (!referenced.has(p.id)) continue
    const [width, height] = nodeDimensions(p, scale)
    const x = Math.round(p.at[0] * scale - width / 2)
    // Invert Y so North (+y) is Up (-y).
    const y = Math.round(-p.at[1] * scale - height / 2)
    const lines = [
      mdBold(p.name),
      ...(p.size ? [`${p.size[0]}×${p.size[1]} m`] : []),
      ...(p.houses ? [`${p.houses} house${p.houses === 1 ? '' : 's'}`] : []),
    ]
    const color = placeColor(p.kind)
    const node: CanvasTextNode = {
      id: `place-${p.id}`,
      type: 'text',
      x,
      y,
      width,
      height,
      text: lines.join('\n'),
      ...(color && { color }),
    }
    byId.set(p.id, node)
    nodes.push(node)
  }

  for (const w of topo.waters.slice(0, 6)) {
    const width = w.size ? Math.max(130, Math.round(w.size[0] * scale)) : 150
    const height = w.size ? Math.max(64, Math.round(w.size[1] * scale)) : 64
    nodes.push({
      id: `water-${w.id}`,
      type: 'text',
      x: Math.round(w.at[0] * scale - width / 2),
      y: Math.round(-w.at[1] * scale - height / 2),
      width,
      height,
      text: `${mdBold(w.name ?? w.id)}\n${w.kind}${w.side ? ` (${SIDE_SHORT[w.side]})` : ''}${w.bridges ? ` · ${w.bridges} bridges` : ''}`,
      color: '5',
    })
  }

  // Separate nearby junctions, landmarks and water cards so no two cards overlap.
  separateBoxes(nodes, nodeGap)

  const seen = new Set<string>()
  let seq = 1
  for (const e of activeEdges) {
    const a = byId.get(e.from)
    const b = byId.get(e.to)
    if (!a || !b || a === b) continue
    const key = `${a.id}|${b.id}|${e.wayId}`
    if (seen.has(key)) continue
    seen.add(key)
    const { fromSide, toSide } = edgeSides(a, b)
    const label =
      e.kind === 'landmark'
        ? e.wayName
        : `${e.wayName}${e.length ? ` (${e.length} m)` : ''}${e.houses ? ` · ${e.houses}h` : ''}`
    edges.push({
      id: `edge-${seq++}`,
      fromNode: a.id,
      toNode: b.id,
      fromSide,
      toSide,
      fromEnd: 'none',
      toEnd: e.kind === 'landmark' ? 'arrow' : 'none',
      label,
    })
  }

  return { nodes: nodes as CanvasNode[], edges }
}

/** Serialize a grown scenery as a valid JSON Canvas 1.0 (`.canvas`) string with true 2D North-up layout. */
export function sceneryCanvas(grown: Grown | SceneryTopology, options: SceneryCanvasOptions = {}): string {
  return serializeCanvas(sceneryCanvasData(grown, options), options.indent ?? 2)
}
