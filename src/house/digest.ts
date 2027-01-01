/**
 * Compact semantic text (`houseDigest`) for AI agents and decision models, and structured GitHub-Flavored Markdown
 * (`houseMarkdown`) with room schedules, circulation and optional Mermaid diagram for humans and `contexter`.
 */
import { houseMermaid } from './mermaid.js'
import type { House } from './schema.js'
import { countsLine, fmt, mdTable, SIDE_SHORT } from './text-utils.js'
import {
  type FloorSummary,
  type HouseTopology,
  houseTopology,
  type RoomLink,
  type RoomSummary,
  type SystemsSummary,
  type TypeCount,
} from './topology.js'

export interface HouseDigestOptions {
  /** Include compact room furnishings counts. Default `true`. */
  furnishings?: boolean
  /** Include electrical circuits and pipe/cable summary when present. Default `true`. */
  systems?: boolean
  /** Include plot, zones and outdoor objects line. Default `true`. */
  outside?: boolean
  /** Include `freeFloor` and `emptySpot` per room (requires a filled house). Default `false`. */
  freeFloor?: boolean
  /** Include aggregated surface/material quantities line. Default `false`. */
  quantities?: boolean
  /** Maximum distinct furniture types listed per room before `+N more`. Default `6`. */
  maxFurnishings?: number
}

export interface HouseMarkdownOptions extends HouseDigestOptions {
  /** Embed a Mermaid circulation diagram. Default `true`. */
  mermaid?: boolean
  /** Flowchart direction for the embedded Mermaid diagram. Default `'LR'`. */
  mermaidDirection?: 'LR' | 'TB'
}

const toCounts = (items: readonly TypeCount[]) => items.map(({ type, count }) => ({ key: type, count }))

const wattsText = (w: number): string => (Math.abs(w) >= 1000 ? `${fmt(w / 1000, 1)} kW` : `${Math.round(w)} W`)

function roomTitle(room: RoomSummary): string {
  return room.name && room.name.toLowerCase() !== room.id ? `${room.id} "${room.name}"` : room.id
}

function accessLabel(room: RoomSummary): string {
  if (room.open) return 'open'
  if (room.unreachable) return 'UNREACHABLE'
  if (room.isEntry) return 'entry'
  if (!room.through) return 'no way drawn'
  if (!room.through.length) return 'direct'
  return `via ${room.through.join(' -> ')}`
}

function daylightLabel(room: RoomSummary): string {
  if (room.open) return 'open'
  if (!room.windows.length) return 'none'
  return room.windows.map((s) => SIDE_SHORT[s]).join(', ')
}

function roofSummaryText(topo: HouseTopology): string {
  if (!topo.roofs.length) return 'no roof'
  return topo.roofs
    .map((r) => {
      const pitch = r.type === 'flat' ? '' : ` ${fmt(r.pitch, 0)}°`
      const items = r.items.length ? ` (${countsLine(toCounts(r.items), 4)})` : ''
      return `${r.type}${pitch}${items}`
    })
    .join(' + ')
}

function formatFloorLinks(links: readonly RoomLink[], entry?: string): string {
  const parts: string[] = []
  const degree = new Map<string, number>()
  const inner: RoomLink[] = []
  for (const l of links) {
    if (l.to === 'outside') {
      const side = l.side ? `(${SIDE_SHORT[l.side]})` : ''
      parts.push(`outside${side} -[${l.kind}]-> ${l.from}`)
    } else {
      inner.push(l)
      degree.set(l.from, (degree.get(l.from) ?? 0) + 1)
      degree.set(l.to, (degree.get(l.to) ?? 0) + 1)
    }
  }
  // Put the hub room (entry or higher degree) first so star topologies like a hall/landing collapse cleanly.
  const rank = (id: string) => (id === entry ? 1_000_000 : 0) + (degree.get(id) ?? 0)
  const byOrigin = new Map<string, { kind: RoomLink['kind']; targets: string[] }>()
  for (const l of inner) {
    const [hub, leaf] = rank(l.to) > rank(l.from) ? [l.to, l.from] : [l.from, l.to]
    const key = `${hub}|${l.kind}`
    const prev = byOrigin.get(key)
    if (prev) {
      if (!prev.targets.includes(leaf)) prev.targets.push(leaf)
    } else {
      byOrigin.set(key, { kind: l.kind, targets: [leaf] })
    }
  }
  for (const [key, { kind, targets }] of byOrigin) {
    const from = key.slice(0, key.indexOf('|'))
    const op = kind === 'passage' || kind === 'open' ? `=[${kind}]=` : `-[${kind}]-`
    parts.push(`${from} ${op} ${targets.join(', ')}`)
  }
  return parts.join('; ')
}

function systemsDigestLines(sys: SystemsSummary): string[] {
  const lines: string[] = ['Systems:']
  for (const c of sys.circuits) {
    const spec = `${c.fuse} A${c.phases === 3 ? ' 3~' : ''}, ${fmt(c.wire)} mm²`
    const load = `${wattsText(c.load)}/${wattsText(c.capacity)}${c.feed ? `, feed ${wattsText(c.feed)}` : ''}`
    const rooms = c.rooms.length ? ` [${c.rooms.join(', ')}]` : ''
    const issues = c.troubles.length ? ` ! ${c.troubles.join('; ')}` : ''
    lines.push(`  - circuit ${c.id} "${c.name}" (${spec}, ${load})${rooms}${issues}`)
  }
  if (sys.lines.length) {
    const runs = sys.lines.map((l) => `${l.type}×${l.count} (${fmt(l.length, 1)} m)`).join(', ')
    lines.push(`  lines: ${runs}`)
  }
  const warn = [
    ...(sys.looseGroups ? [`${sys.looseGroups} unwired cable group(s)`] : []),
    ...(sys.bareOutlets ? [`${sys.bareOutlets} bare outlet(s)`] : []),
    ...(sys.unpluggedDevices ? [`${sys.unpluggedDevices} unplugged device(s)`] : []),
  ]
  if (warn.length) lines.push(`  unassigned: ${warn.join(', ')}`)
  return lines
}

/**
 * Compact, high-signal semantic digest of a `House` for AI agents and decision models (~150–450 tokens, <1 ms, zero
 * raw wall coordinates and zero ASCII-art grids).
 */
export function houseDigest(house: House, options: HouseDigestOptions = {}): string {
  const topo = houseTopology(house, { freeFloor: options.freeFloor, quantities: options.quantities })
  const furnishings = options.furnishings ?? true
  const systems = options.systems ?? true
  const outside = options.outside ?? true
  const maxFurn = options.maxFurnishings ?? 6

  const kind = topo.building
    ? `flat (storey ${topo.building.storey} of ${topo.building.storeys})`
    : `${topo.floors.length} storey${topo.floors.length === 1 ? '' : 's'}`
  const areaText =
    topo.openArea > 0
      ? `${fmt(topo.totalArea, 1)} m² indoor + ${fmt(topo.openArea, 1)} m² open`
      : `${fmt(topo.totalArea, 1)} m² indoor`
  const head = [
    `House: ${topo.name || 'Unnamed'}`,
    kind,
    `${fmt(topo.footprint[0], 1)}×${fmt(topo.footprint[1], 1)} m`,
    areaText,
    roofSummaryText(topo),
  ].join(' | ')

  const out: string[] = [head]

  for (const floor of topo.floors) {
    const meta = [
      `z=${fmt(floor.elevation, 2)} m`,
      `h=${fmt(floor.height, 2)} m`,
      `${fmt(floor.area, 1)} m²`,
      ...(floor.entry ? [`entry: ${floor.entry}`] : []),
      ...(!floor.connected ? ['NO ACCESS'] : []),
    ].join(', ')
    const fLabel = floor.name && floor.name.toLowerCase() !== floor.id ? `${floor.id} "${floor.name}"` : floor.id
    out.push(`Storey ${fLabel} (${meta}):`)
    if (!floor.rooms.length) {
      out.push('  (no rooms)')
      continue
    }
    for (const room of floor.rooms) {
      const size = room.isBox ? ` (${fmt(room.clearSize[0], 1)}×${fmt(room.clearSize[1], 1)} m)` : ' (irregular)'
      const tags: string[] = []
      if (room.open) tags.push('balcony/open')
      else {
        if (room.isEntry) tags.push('entry')
        else if (room.unreachable) tags.push('UNREACHABLE')
        else if (room.through?.length) tags.push(`via ${room.through.join('->')}`)
        if (room.walkthroughFor.length) tags.push(`walkthrough for ${room.walkthroughFor.join(', ')}`)
        tags.push(room.windows.length ? `windows: ${daylightLabel(room)}` : 'no windows')
      }
      if (room.use) tags.push(`use: ${room.use}`)
      if (room.from) tags.push(`from: ${room.from}`)
      if (room.free) tags.push(`free ${Math.round(room.free.ratio * 100)}% (spot ${fmt(room.free.emptySpot, 1)} m)`)
      const furn = furnishings && room.objects.length ? `; ${countsLine(toCounts(room.objects), maxFurn)}` : ''
      const note = room.note ? ` [${room.note}]` : ''
      out.push(
        `  - ${roomTitle(room)} [${room.zone}]: ${fmt(room.area, 1)} m²${size}, ${tags.join(', ')}${furn}${note}`,
      )
    }
    if (furnishings && floor.outsideObjects.length) {
      out.push(`  outside rooms: ${countsLine(toCounts(floor.outsideObjects), maxFurn)}`)
    }
  }

  // Connections section
  const connLines: string[] = []
  for (const floor of topo.floors) {
    const fl = topo.links.filter((l) => l.floor === floor.id)
    if (fl.length) connLines.push(`  ${floor.id}: ${formatFloorLinks(fl, floor.entry)}`)
  }
  if (topo.stairs.length) {
    const st = topo.stairs.map(
      (s) =>
        `${s.fromFloor}${s.fromRoom ? `/${s.fromRoom}` : ''} -> ${s.toFloor}${s.toRoom ? `/${s.toRoom}` : ''} (${s.type}, rise ${fmt(s.rise, 2)} m)`,
    )
    connLines.push(`  stairs: ${st.join('; ')}`)
  }
  if (connLines.length) out.push('Connections:', ...connLines)

  if (topo.unreachable.length) {
    out.push(`Unreachable: ${topo.unreachable.map((u) => `${u.floor}/${u.room}`).join(', ')}`)
  }

  if (systems && topo.systems) out.push(...systemsDigestLines(topo.systems))

  if (topo.quantities) {
    const q = topo.quantities
    out.push(
      `Quantities: floors ${fmt(q.floorArea, 1)} m², inner walls ${fmt(q.wallArea, 1)} m², outer walls ${fmt(q.exteriorWallArea, 1)} m², roofs ${fmt(q.roofArea, 1)} m², ceiling ${fmt(q.ceilingArea, 1)} m²${q.slopedArea ? ` (${fmt(q.slopedArea, 1)} m² sloped)` : ''}, skirting ${fmt(q.skirting, 1)} m${q.massKg ? `, mass ${fmt(q.massKg, 0)} kg` : ''}`,
    )
  }

  if (outside) {
    const s = topo.setting
    const parts = [`plot ${fmt(s.plot[0], 1)}×${fmt(s.plot[1], 1)} m (${s.ground}, ${s.season} ${s.time})`]
    if (s.zones.length) {
      parts.push(`zones: ${s.zones.map((z) => `${z.name} (${z.surface}, ${fmt(z.area, 1)} m²)`).join(', ')}`)
    }
    if (s.outdoorObjects.length) parts.push(countsLine(toCounts(s.outdoorObjects), maxFurn))
    out.push(`Outside: ${parts.join(' | ')}`)
  }

  return out.join('\n')
}

function storeyColumn(floor: FloorSummary): string {
  return floor.name || floor.id
}

/**
 * Structured GitHub-Flavored Markdown architectural brief of a `House`: metadata summary, optional Mermaid
 * circulation diagram, room schedule table, connections, and optional quantities and systems tables.
 */
export function houseMarkdown(house: House, options: HouseMarkdownOptions = {}): string {
  const topo = houseTopology(house, { freeFloor: options.freeFloor, quantities: options.quantities })
  const furnishings = options.furnishings ?? true
  const systems = options.systems ?? true
  const includeMermaid = options.mermaid ?? true
  const maxFurn = options.maxFurnishings ?? 5

  const meta = [
    topo.building
      ? `Flat (storey ${topo.building.storey} of ${topo.building.storeys})`
      : `${topo.floors.length} storey${topo.floors.length === 1 ? '' : 's'}`,
    `${fmt(topo.footprint[0], 1)} × ${fmt(topo.footprint[1], 1)} m footprint`,
    `${fmt(topo.totalArea, 1)} m² indoor${topo.openArea > 0 ? ` + ${fmt(topo.openArea, 1)} m² open` : ''}`,
    `Roof: ${roofSummaryText(topo)}`,
  ]
  const sections: string[] = [`# ${topo.name || 'Unnamed house'}`, meta.join(' · ')]

  if (includeMermaid) {
    sections.push(
      `## Circulation\n\n\`\`\`mermaid\n${houseMermaid(topo, { direction: options.mermaidDirection ?? 'LR' })}\n\`\`\``,
    )
  }

  const allRooms = topo.floors.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })))
  if (allRooms.length) {
    const headers = [
      'Storey',
      'Room',
      'Zone',
      'Area',
      'Clear size',
      'Daylight',
      'Access',
      ...(options.freeFloor ? ['Free floor'] : []),
      ...(furnishings ? ['Furnishings'] : []),
    ]
    const rows = allRooms.map(({ floor, room }) => {
      const access =
        accessLabel(room) + (room.walkthroughFor.length ? ` (walkthrough: ${room.walkthroughFor.join(', ')})` : '')
      return [
        storeyColumn(floor),
        room.name ? `${room.name} (\`${room.id}\`)` : `\`${room.id}\``,
        room.zone,
        `${fmt(room.area, 1)} m²`,
        room.isBox ? `${fmt(room.clearSize[0], 1)} × ${fmt(room.clearSize[1], 1)} m` : 'irregular',
        daylightLabel(room),
        access,
        ...(options.freeFloor
          ? [room.free ? `${Math.round(room.free.ratio * 100)}% (${fmt(room.free.emptySpot, 1)} m)` : '—']
          : []),
        ...(furnishings ? [countsLine(toCounts(room.objects), maxFurn) || '—'] : []),
      ]
    })
    sections.push(`## Rooms\n\n${mdTable(headers, rows)}`)
  }

  if (topo.links.length || topo.stairs.length || topo.unreachable.length) {
    const bullets: string[] = []
    for (const floor of topo.floors) {
      const fl = topo.links.filter((l) => l.floor === floor.id)
      if (fl.length) bullets.push(`- **${storeyColumn(floor)}**: ${formatFloorLinks(fl, floor.entry)}`)
    }
    for (const s of topo.stairs) {
      bullets.push(
        `- **Stairs** (\`${s.id}\`, ${s.type}): \`${s.fromFloor}${s.fromRoom ? `/${s.fromRoom}` : ''}\` → \`${s.toFloor}${s.toRoom ? `/${s.toRoom}` : ''}\` (rise ${fmt(s.rise, 2)} m)`,
      )
    }
    if (topo.unreachable.length) {
      bullets.push(`- **Unreachable**: ${topo.unreachable.map((u) => `\`${u.floor}/${u.room}\``).join(', ')}`)
    }
    sections.push(`## Connections\n\n${bullets.join('\n')}`)
  }

  if (topo.quantities) {
    const q = topo.quantities
    sections.push(
      `## Quantities\n\n${mdTable(
        ['Measure', 'Value'],
        [
          ['Interior floors', `${fmt(q.floorArea, 1)} m²`],
          ['Interior walls', `${fmt(q.wallArea, 1)} m²`],
          ['Exterior walls', `${fmt(q.exteriorWallArea, 1)} m²`],
          ['Roof surface', `${fmt(q.roofArea, 1)} m²`],
          ['Ceiling (sloped)', `${fmt(q.ceilingArea, 1)} m² (${fmt(q.slopedArea, 1)} m²)`],
          ['Skirting', `${fmt(q.skirting, 1)} m`],
          ...(q.massKg ? [['Furniture mass', `${fmt(q.massKg, 0)} kg`]] : []),
        ],
      )}`,
    )
  }

  if (systems && topo.systems) {
    const parts: string[] = []
    if (topo.systems.circuits.length) {
      parts.push(
        mdTable(
          ['Circuit', 'Spec', 'Load / Cap', 'Rooms', 'Notes'],
          topo.systems.circuits.map((c) => [
            `${c.name} (\`${c.id}\`)`,
            `${c.fuse} A${c.phases === 3 ? ' 3~' : ''}, ${fmt(c.wire)} mm²`,
            `${wattsText(c.load)} / ${wattsText(c.capacity)}${c.feed ? ` (↑${wattsText(c.feed)})` : ''}`,
            c.rooms.join(', ') || '—',
            c.troubles.join('; ') || 'ok',
          ]),
        ),
      )
    }
    if (topo.systems.lines.length) {
      parts.push(
        `Pipes & cables: ${topo.systems.lines.map((l) => `${l.type} ×${l.count} (${fmt(l.length, 1)} m)`).join(', ')}.`,
      )
    }
    if (parts.length) sections.push(`## Systems\n\n${parts.join('\n\n')}`)
  }

  return sections.join('\n\n')
}
