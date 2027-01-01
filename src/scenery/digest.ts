/**
 * Compact semantic text (`sceneryDigest`) for AI agents and decision models, and structured GitHub-Flavored Markdown
 * (`sceneryMarkdown`) with layout metrics, way schedule and optional Mermaid diagram for humans and `contexter`.
 */
import { fmt, mdBold, mdTable, SIDE_SHORT } from '../house/text-utils.js'
import { measureLine } from './measure.js'
import { roadDetails } from './ways.js'
import { sceneryMermaid } from './mermaid.js'
import type { Grown } from './schema.js'
import { sceneryTopology, type WaterSummary } from './topology.js'

export interface SceneryDigestOptions {
  /** Maximum ways listed individually before summarizing minor ways. Default `10`. */
  maxWays?: number
  /** Maximum house kinds listed before `+N more`. Default `6`. */
  maxKinds?: number
}

export interface SceneryMarkdownOptions extends SceneryDigestOptions {
  /** Embed a Mermaid street-network diagram. Default `true`. */
  mermaid?: boolean
  /** Flowchart direction for the embedded Mermaid diagram. Default `'LR'`. */
  mermaidDirection?: 'LR' | 'TB'
}

function waterLine(w: WaterSummary): string {
  const details: string[] = []
  if (w.name) details.push(w.kind)
  if (w.side) details.push(w.side)
  if (w.width) details.push(`${w.width[0] === w.width[1] ? w.width[0] : `${w.width[0]}–${w.width[1]}`} m wide`)
  if (w.size) details.push(`${w.size[0]}×${w.size[1]} m`)
  if (w.bridges) details.push(`${w.bridges} bridge${w.bridges === 1 ? '' : 's'}`)
  if (w.jetties) details.push(`${w.jetties} jett${w.jetties === 1 ? 'y' : 'ies'}`)
  if (w.frozen) details.push('frozen')
  const head = w.name ?? w.kind
  return details.length ? `${head} (${details.join(', ')})` : head
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Compact semantic digest of a grown scenery (`Grown`) for AI agents and decision models (~150–350 tokens, <1 ms,
 * omitting verbose plot-ID ranges while preserving topology, metrics, water, landmarks, ways and uses).
 */
export function sceneryDigest(grown: Grown, options: SceneryDigestOptions = {}): string {
  const topo = sceneryTopology(grown)
  const maxWays = options.maxWays ?? 10
  const maxKinds = options.maxKinds ?? 6

  const pct = Math.round(topo.occupancy * 100)
  const head = [
    `Scenery: ${topo.style} (${topo.kind}, seed ${topo.seed})`,
    `${topo.houses}/${topo.plots} plots (${pct}%)`,
    `${topo.ways.length} way${topo.ways.length === 1 ? '' : 's'}`,
    `${topo.trees} tree${topo.trees === 1 ? '' : 's'}${topo.shrubs ? ` + ${topo.shrubs} shrubs` : ''}`,
    `${topo.ground.size}×${topo.ground.size} m ${topo.ground.kind}`,
  ].join(' | ')

  const settingBits = [
    topo.ground.relief > 0 ? `relief ${fmt(topo.ground.relief, 1)} m` : 'flat',
    ...(topo.ground.unpaved ? ['unpaved ways'] : []),
    ...(topo.ground.horizon ? [`horizon: ${topo.ground.horizon}`] : []),
    ...(topo.climate ? [`climate: ${topo.climate}`] : []),
    ...(topo.season ? [`season: ${topo.season}`] : []),
    ...(topo.species.length ? [`species: ${topo.species.join(', ')}`] : []),
  ]

  const out: string[] = [head, `Setting: ${settingBits.join(' · ')}`, `Network: ${measureLine(topo.measures)}`]

  if (topo.waters.length) {
    out.push(`Water: ${topo.waters.map(waterLine).join('; ')}`)
  }

  const openPlaces = topo.places.filter(
    (p) => p.kind === 'square' || p.kind === 'green' || p.kind === 'yard' || p.kind === 'park',
  )
  const landmarks = topo.places.filter((p) => p.kind === 'landmark')
  if (openPlaces.length || landmarks.length) {
    const bits: string[] = []
    if (openPlaces.length) {
      const shown = openPlaces.slice(0, 6).map((p) => {
        const meta = [p.zone, ...(p.size ? [`${p.size[0]}×${p.size[1]} m`] : []), ...(p.houses ? [`${p.houses}h`] : [])]
        return `${p.name} [${meta.join(', ')}]`
      })
      const extra = openPlaces.length > 6 ? `, +${openPlaces.length - 6} more` : ''
      bits.push(`open: ${shown.join(', ')}${extra}`)
    }
    if (landmarks.length) {
      bits.push(`landmarks: ${landmarks.map((l) => `${l.name} [${l.zone}]`).join(', ')}`)
    }
    out.push(`Places: ${bits.join(' | ')}`)
  }

  if (topo.ways.length) {
    out.push('Ways:')
    const ranked =
      topo.ways.length > maxWays ? [...topo.ways].sort((a, b) => b.houses - a.houses || b.length - a.length) : topo.ways
    for (const w of ranked.slice(0, maxWays)) {
      const meta = [
        w.kind + roadDetails(w),
        `${w.length} m`,
        `${w.houses}/${w.plots} houses`,
        ...(w.rise ? [`rise ${fmt(w.rise, 1)} m`] : []),
        ...(w.bridges.length ? [`bridges: ${w.bridges.join(', ')}`] : []),
      ].join(', ')
      const route = w.connects.length
        ? ` (${w.connects.slice(0, 5).join(' -> ')}${w.connects.length > 5 ? ' -> …' : ''})`
        : ''
      out.push(`  - ${w.name} (${w.id}): ${meta}${route}`)
    }
    if (topo.ways.length > maxWays) {
      const rest = ranked.slice(maxWays)
      const byKind = new Map<string, number>()
      for (const w of rest) byKind.set(w.kind, (byKind.get(w.kind) ?? 0) + 1)
      const summary = [...byKind.entries()].map(([k, n]) => `${n} ${k}`).join(', ')
      out.push(`  - +${rest.length} more ways (${summary})`)
    }
  }

  if (topo.houseKinds.length) {
    // Avoid hiding a single leftover kind behind "+1 more kind" (same token cost, loses the landmark/special building).
    const limit = topo.houseKinds.length === maxKinds + 1 ? topo.houseKinds.length : maxKinds
    const shown = topo.houseKinds.slice(0, limit).map((k) => `${k.count}× ${k.name}`)
    const hidden = topo.houseKinds.length - limit
    const extra = hidden > 0 ? `, +${hidden} more ${hidden === 1 ? 'kind' : 'kinds'}` : ''
    out.push(`Buildings: ${shown.join(', ')}${extra}`)
  }

  if (topo.uses.length) {
    out.push(`Uses: ${topo.uses.map((u) => `${u.count}× ${u.use}`).join(', ')}`)
  }

  if (topo.outskirts) {
    const o = topo.outskirts
    out.push(
      `Outskirts (${o.wide} m belt): ${o.houses} houses, ${o.sheds} sheds, ${o.parking} car parks, ${o.fields} fields`,
    )
  }

  if (topo.outside) {
    const o = topo.outside
    const bits = [
      ...(o.gardens ? [plural(o.gardens, 'garden')] : []),
      ...(o.fields ? [plural(o.fields, 'field')] : []),
      ...(o.lamps ? [plural(o.lamps, 'lamp')] : []),
      ...(o.benches ? [plural(o.benches, 'bench', 'benches')] : []),
      ...(o.fountains ? [plural(o.fountains, 'fountain')] : []),
    ]
    if (bits.length) out.push(`Outside: ${bits.join(', ')}`)
  }

  return out.join('\n')
}

/**
 * Structured GitHub-Flavored Markdown architectural brief of a grown scenery (`Grown`): overview, optional Mermaid
 * street-network diagram, way schedule table, water/landmarks and building mix.
 */
export function sceneryMarkdown(grown: Grown, options: SceneryMarkdownOptions = {}): string {
  const topo = sceneryTopology(grown)
  const includeMermaid = options.mermaid ?? true
  const maxWays = options.maxWays ?? 20

  const pct = Math.round(topo.occupancy * 100)
  const sections: string[] = [
    `# ${topo.style} (${topo.kind}, seed ${topo.seed})`,
    [
      `${topo.houses}/${topo.plots} plots (${pct}%)`,
      `${topo.ways.length} ways`,
      `${topo.trees} trees`,
      `${topo.ground.size} × ${topo.ground.size} m ${topo.ground.kind}`,
      topo.ground.relief > 0 ? `relief ${fmt(topo.ground.relief, 1)} m` : 'flat',
    ].join(' · '),
    `${mdBold('Network:')} ${measureLine(topo.measures)}`,
  ]

  if (includeMermaid) {
    sections.push(
      `## Street Network\n\n\`\`\`mermaid\n${sceneryMermaid(topo, { direction: options.mermaidDirection ?? 'LR', maxWays: Math.min(maxWays, 12) })}\n\`\`\``,
    )
  }

  if (topo.ways.length) {
    const shown = topo.ways.slice(0, maxWays)
    const rows = shown.map((w) => [
      `${w.name} (\`${w.id}\`)`,
      w.kind,
      `${w.length} m`,
      `${w.houses}/${w.plots}`,
      w.bridges.join(', ') || '—',
      w.connects.slice(0, 5).join(' → ') + (w.connects.length > 5 ? ' → …' : '') || '—',
    ])
    let table = mdTable(['Way', 'Kind', 'Length', 'Houses', 'Bridges', 'Connects'], rows)
    if (topo.ways.length > maxWays) table += `\n\n_+ ${topo.ways.length - maxWays} more ways._`
    sections.push(`## Ways\n\n${table}`)
  }

  const landmarks = topo.places.filter((p) => p.kind === 'landmark')
  if (topo.waters.length || landmarks.length) {
    const bullets = [
      ...topo.waters.map(
        (w) => `- ${mdBold('Water')} (${w.kind}${w.side ? `, ${SIDE_SHORT[w.side]}` : ''}): ${waterLine(w)}`,
      ),
      ...landmarks.map((l) => `- ${mdBold('Landmark')} [${l.zone}]: ${l.name}`),
    ]
    sections.push(`## Water & Landmarks\n\n${bullets.join('\n')}`)
  }

  if (topo.houseKinds.length || topo.uses.length) {
    const rows = topo.houseKinds.slice(0, options.maxKinds ?? 8).map((k) => [k.name, String(k.count)])
    const parts = [rows.length ? mdTable(['Building kind', 'Count'], rows) : '']
    if (topo.uses.length) parts.push(`${mdBold('Uses:')} ${topo.uses.map((u) => `${u.count}× ${u.use}`).join(', ')}.`)
    sections.push(`## Buildings\n\n${parts.filter(Boolean).join('\n\n')}`)
  }

  return sections.join('\n\n')
}
