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
  cardMinSize,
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

function nodeDimensions(p: PlaceNode, text: string, scale: number): [number, number] {
  const [minW, minH] = cardMinSize(text, p.kind === 'junction' ? 110 : 130, p.kind === 'junction' ? 52 : 68, 280)
  if (p.size) return [Math.max(minW, Math.round(p.size[0] * scale)), Math.max(minH, Math.round(p.size[1] * scale))]
  return [minW, minH]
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
    const lines = [
      mdBold(p.name),
      ...(p.size ? [`${p.size[0]}×${p.size[1]} m`] : []),
      ...(p.houses ? [`${p.houses} house${p.houses === 1 ? '' : 's'}`] : []),
    ]
    const text = lines.join('\n')
    const [width, height] = nodeDimensions(p, text, scale)
    const x = Math.round(p.at[0] * scale - width / 2)
    // Invert Y so North (+y) is Up (-y).
    const y = Math.round(-p.at[1] * scale - height / 2)
    const color = placeColor(p.kind)
    const node: CanvasTextNode = {
      id: `place-${p.id}`,
      type: 'text',
      x,
      y,
      width,
      height,
      text,
      ...(color && { color }),
    }
    byId.set(p.id, node)
    nodes.push(node)
  }

  for (const w of topo.waters.slice(0, 6)) {
    const text = `${mdBold(w.name ?? w.id)}\n${w.kind}${w.side ? ` (${SIDE_SHORT[w.side]})` : ''}${w.bridges ? ` · ${w.bridges} bridges` : ''}`
    const [minW, minH] = cardMinSize(text, 130, 64, 280)
    const width = w.size ? Math.max(minW, Math.round(w.size[0] * scale)) : minW
    const height = w.size ? Math.max(minH, Math.round(w.size[1] * scale)) : minH
    nodes.push({
      id: `water-${w.id}`,
      type: 'text',
      x: Math.round(w.at[0] * scale - width / 2),
      y: Math.round(-w.at[1] * scale - height / 2),
      width,
      height,
      text,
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
