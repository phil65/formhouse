/** Mermaid flowchart diagram of a grown scenery (`Grown`): squares, landmarks, water and street network backbone. */
import { mermaidEdge, mermaidId, mermaidLines, mermaidText, SIDE_SHORT } from '../house/text-utils.js'
import type { Grown } from './schema.js'
import { backboneEdges, type PlaceNode, type SceneryTopology, sceneryTopology } from './topology.js'

export interface SceneryMermaidOptions {
  /** Flowchart layout direction. Default `'LR'`. */
  direction?: 'LR' | 'TB'
  /** Maximum number of distinct ways drawn individually before minor alleys/paths are summarized. Default `12`. */
  maxWays?: number
  /** Include water bodies as nodes when present. Default `true`. */
  water?: boolean
}

function placeNodeLine(mid: string, p: PlaceNode, usedClasses: Set<string>): string {
  const details: string[] = []
  if (p.size) details.push(`${p.size[0]}×${p.size[1]} m`)
  if (p.houses) details.push(`${p.houses} house${p.houses === 1 ? '' : 's'}`)
  const label = mermaidLines([p.name, ...(details.length ? [details.join(' · ')] : [])])
  if (p.kind === 'square') {
    usedClasses.add('square')
    return `  ${mid}(["${label}"]):::square`
  }
  if (p.kind === 'green' || p.kind === 'park' || p.kind === 'yard') {
    usedClasses.add('green')
    return `  ${mid}(["${label}"]):::green`
  }
  if (p.kind === 'landmark') {
    usedClasses.add('landmark')
    return `  ${mid}[["${label}"]]:::landmark`
  }
  if (p.kind === 'junction') return `  ${mid}(("${mermaidText(p.name)}"))`
  if (p.kind === 'exit') {
    usedClasses.add('exit')
    return `  ${mid}["${mermaidText(p.name)}"]:::exit`
  }
  return `  ${mid}["${label}"]`
}

/** Render a grown scenery (or precomputed `SceneryTopology`) as a valid, readable Mermaid street-network diagram. */
export function sceneryMermaid(grown: Grown | SceneryTopology, options: SceneryMermaidOptions = {}): string {
  const topo = 'square' in grown ? sceneryTopology(grown) : grown
  const dir = options.direction ?? 'LR'
  const maxWays = options.maxWays ?? 12
  const showWater = options.water ?? true

  if (!topo.places.length && !topo.ways.length) {
    return `flowchart ${dir}\n  empty["${mermaidText(topo.style)} (empty)"]`
  }

  const used = new Set<string>()
  const usedClasses = new Set<string>()
  const lines: string[] = [`flowchart ${dir}`]

  const { edges: activeEdges, omitted } = backboneEdges(topo, maxWays)

  const referencedPlaces = new Set<string>()
  for (const e of activeEdges) {
    referencedPlaces.add(e.from)
    referencedPlaces.add(e.to)
  }
  for (const p of topo.places) {
    if (p.kind === 'square' || p.kind === 'landmark' || p.kind === 'park' || p.kind === 'block') {
      referencedPlaces.add(p.id)
    }
  }

  const nodeIds = new Map<string, string>()
  for (const p of topo.places) {
    if (!referencedPlaces.has(p.id)) continue
    const mid = mermaidId('p', p.id, used)
    nodeIds.set(p.id, mid)
    lines.push(placeNodeLine(mid, p, usedClasses))
  }

  if (showWater && topo.waters.length) {
    const waterList = topo.waters.slice(0, 6)
    for (const w of waterList) {
      const wid = mermaidId('w', w.id, used)
      usedClasses.add('water')
      const title = w.name ? `${w.name} (${w.kind})` : w.kind
      const meta = [
        ...(w.side ? [SIDE_SHORT[w.side]] : []),
        ...(w.width ? [`${w.width[0] === w.width[1] ? w.width[0] : `${w.width[0]}-${w.width[1]}`} m`] : []),
        ...(w.bridges ? [`${w.bridges} bridge${w.bridges === 1 ? '' : 's'}`] : []),
        ...(w.frozen ? ['frozen'] : []),
      ].join(' · ')
      lines.push(`  ${wid}[/"${mermaidLines([title, meta])}"/]:::water`)
    }
  }

  const seenEdges = new Set<string>()
  for (const e of activeEdges) {
    const a = nodeIds.get(e.from)
    const b = nodeIds.get(e.to)
    if (!a || !b || a === b) continue
    const dedupeKey = `${a}|${b}|${e.wayId}`
    if (seenEdges.has(dedupeKey)) continue
    seenEdges.add(dedupeKey)
    if (e.kind === 'landmark') {
      lines.push(`  ${a} -.->|"${mermaidEdge(e.wayName)}"| ${b}`)
      continue
    }
    const parts = [e.wayName]
    if (e.length) parts.push(`${e.length} m`)
    if (e.houses) parts.push(`${e.houses}h`)
    if (e.bridges.length) parts.push(`bridge: ${e.bridges.join(', ')}`)
    const op =
      e.kind === 'street' || e.kind === 'avenue' ? '===' : e.kind === 'footpath' || e.kind === 'stairs' ? '-.-' : '---'
    lines.push(`  ${a} ${op}|"${mermaidEdge(parts.join(' · '))}"| ${b}`)
  }

  if (omitted.size) {
    const summaryId = mermaidId('more', 'ways', used)
    const summary = [...omitted.entries()]
      .map(([k, n]) => `${n} ${k}${n === 1 ? '' : k.endsWith('s') ? '' : 's'}`)
      .join(', ')
    const anchor = nodeIds.get('square') ?? [...nodeIds.values()][0]
    usedClasses.add('exit')
    lines.push(`  ${summaryId}["${mermaidLines(['Minor ways omitted', summary])}"]:::exit`)
    if (anchor) lines.push(`  ${anchor} -.- ${summaryId}`)
  }

  // Keep classDef list lean: only styles actually used.
  if (usedClasses.has('square')) lines.push('  classDef square stroke-width:2px')
  if (usedClasses.has('green')) lines.push('  classDef green stroke-dasharray:4 4')
  if (usedClasses.has('landmark')) lines.push('  classDef landmark stroke-width:2px')
  if (usedClasses.has('water')) lines.push('  classDef water stroke:#2980b9,stroke-width:2px')
  if (usedClasses.has('exit')) lines.push('  classDef exit stroke-dasharray:3 3')
  return lines.join('\n')
}
