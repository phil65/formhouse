/** Mermaid flowchart diagrams of a `House`: circulation/floor-plan graph and electrical/utility systems graph. */
import type { House } from './schema.js'
import { fmt, mermaidEdge, mermaidId, mermaidLines, mermaidText, SIDE_SHORT } from './text-utils.js'
import { type FloorSummary, type HouseTopology, houseTopology, type RoomLink, type RoomSummary } from './topology.js'

export interface HouseMermaidOptions {
  /** `'circulation'` (default): storeys, rooms, doors, passages and stairs. `'systems'`: circuits, loads and pipes. */
  view?: 'circulation' | 'systems'
  /** Flowchart layout direction. Default `'LR'`. */
  direction?: 'LR' | 'TB'
  /** Include clear room dimensions (`W×D m`) inside room nodes. Default `false`. */
  dimensions?: boolean
  /** Include exterior daylight compass sides inside room nodes. Default `true`. */
  daylight?: boolean
  /** Include an `Outside` node when exterior doors exist. Default `true`. */
  outside?: boolean
}

const LINK_LABELS: Record<RoomLink['kind'], string> = {
  door: 'door',
  glassdoor: 'glass door',
  passage: 'passage',
  garage: 'garage',
  open: 'open',
}

const wattsText = (w: number): string => (Math.abs(w) >= 1000 ? `${fmt(w / 1000, 1)} kW` : `${Math.round(w)} W`)

function roomNode(
  id: string,
  room: RoomSummary,
  options: Required<Pick<HouseMermaidOptions, 'dimensions' | 'daylight'>>,
  usedClasses: Set<string>,
): string {
  const details: string[] = [`${fmt(room.area, 1)} m²`]
  if (options.dimensions && room.isBox) details.push(`${fmt(room.clearSize[0], 1)}×${fmt(room.clearSize[1], 1)} m`)
  if (room.open) details.push('open')
  else if (options.daylight && room.windows.length)
    details.push(`win ${room.windows.map((s) => SIDE_SHORT[s]).join(',')}`)
  const lines = [room.name || room.id, details.join(' · ')]
  if (room.use) lines.push(room.use)
  const label = mermaidLines(lines)
  let cls = ''
  if (room.open) {
    cls = ':::open'
    usedClasses.add('open')
  } else if (room.through === undefined) {
    cls = ':::unreachable'
    usedClasses.add('unreachable')
  } else if (room.isEntry) {
    cls = ':::entry'
    usedClasses.add('entry')
  }
  return room.open ? `    ${id}(["${label}"])${cls}` : `    ${id}["${label}"]${cls}`
}

function floorTitle(floor: FloorSummary): string {
  const parts = [floor.name || floor.id]
  if (floor.area > 0) parts.push(`${fmt(floor.area, 1)} m²`)
  if (!floor.connected) parts.push('no access')
  return mermaidText(parts.join(' · '))
}

function circulationMermaid(topo: HouseTopology, options: HouseMermaidOptions): string {
  const dir = options.direction ?? 'LR'
  const dimensions = options.dimensions ?? false
  const daylight = options.daylight ?? true
  const showOutside = options.outside ?? true

  if (!topo.floors.length || topo.floors.every((f) => !f.rooms.length)) {
    return `flowchart ${dir}\n  empty["${mermaidText(topo.name || 'Empty house')} (no rooms)"]`
  }

  const used = new Set<string>()
  const usedClasses = new Set<string>()
  const floorIds = new Map<string, string>()
  const roomIds = new Map<string, string>()
  const roomKey = (floor: string, room: string) => `${floor}\0${room}`

  const lines: string[] = [`flowchart ${dir}`]
  const hasExterior = showOutside && topo.links.some((l) => l.to === 'outside')
  let outsideId = ''
  if (hasExterior) {
    outsideId = mermaidId('ext', 'outside', used)
    usedClasses.add('outside')
    lines.push(`  ${outsideId}(["Outside"]):::outside`)
  }

  for (const floor of topo.floors) {
    const fid = mermaidId('f', floor.id, used)
    floorIds.set(floor.id, fid)
    lines.push(`  subgraph ${fid} ["${floorTitle(floor)}"]`)
    if (!floor.rooms.length) {
      const emptyId = mermaidId('empty', floor.id, used)
      lines.push(`    ${emptyId}["(no rooms)"]`)
    } else {
      for (const room of floor.rooms) {
        const rid = mermaidId('r', `${floor.id}_${room.id}`, used)
        roomIds.set(roomKey(floor.id, room.id), rid)
        lines.push(roomNode(rid, room, { dimensions, daylight }, usedClasses))
      }
    }
    lines.push('  end')
  }

  // Collapse identical parallel openings between the same pair (e.g. two doors -> "2× door").
  const grouped = new Map<string, { a: string; b: string; kind: RoomLink['kind']; side?: string; count: number }>()
  for (const link of topo.links) {
    if (link.to === 'outside' && !hasExterior) continue
    const a = link.to === 'outside' ? outsideId : roomIds.get(roomKey(link.floor, link.from))
    const b =
      link.to === 'outside' ? roomIds.get(roomKey(link.floor, link.from)) : roomIds.get(roomKey(link.floor, link.to))
    if (!a || !b) continue
    const side = link.side ? SIDE_SHORT[link.side] : undefined
    const key = `${a}|${b}|${link.kind}|${side ?? ''}`
    const prev = grouped.get(key)
    if (prev) prev.count++
    else grouped.set(key, { a, b, kind: link.kind, ...(side && { side }), count: 1 })
  }

  for (const { a, b, kind, side, count } of grouped.values()) {
    const base = LINK_LABELS[kind]
    const label = `${count > 1 ? `${count}× ` : ''}${base}${side ? ` (${side})` : ''}`
    const op = kind === 'passage' || kind === 'open' ? '===' : '---'
    lines.push(`  ${a} ${op}|"${mermaidEdge(label)}"| ${b}`)
  }

  for (const stair of topo.stairs) {
    const from =
      (stair.fromRoom && roomIds.get(roomKey(stair.fromFloor, stair.fromRoom))) || floorIds.get(stair.fromFloor)
    const to = (stair.toRoom && roomIds.get(roomKey(stair.toFloor, stair.toRoom))) || floorIds.get(stair.toFloor)
    if (!from || !to) continue
    const kind = stair.type === 'stairs' ? 'stairs' : stair.type.replace(/stairs$/, ' stairs')
    const label = `${kind} ↑ ${fmt(stair.rise, 2)} m`
    lines.push(`  ${from} -.->|"${mermaidEdge(label)}"| ${to}`)
  }

  if (usedClasses.has('entry')) lines.push('  classDef entry stroke-width:2px')
  if (usedClasses.has('open')) lines.push('  classDef open stroke-dasharray:5 5')
  if (usedClasses.has('outside')) lines.push('  classDef outside stroke-dasharray:3 3')
  if (usedClasses.has('unreachable'))
    lines.push('  classDef unreachable stroke:#c0392b,stroke-width:2px,stroke-dasharray:5 5')
  return lines.join('\n')
}

function systemsMermaid(topo: HouseTopology, options: HouseMermaidOptions): string {
  const dir = options.direction ?? 'LR'
  const sys = topo.systems
  if (!sys || (!sys.circuits.length && !sys.lines.length)) {
    return `flowchart ${dir}\n  none["No circuits or lines"]`
  }

  const used = new Set<string>()
  const usedClasses = new Set<string>()
  const lines: string[] = [`flowchart ${dir}`]

  if (sys.circuits.length) {
    const boxId = mermaidId('box', 'fusebox', used)
    lines.push(`  ${boxId}[["Fuse box"]]`)
    for (const c of sys.circuits) {
      const cid = mermaidId('c', c.id, used)
      const spec = `${c.fuse} A${c.phases === 3 ? ' 3~' : ''} · ${fmt(c.wire)} mm²`
      const power = `${wattsText(c.load)} / ${wattsText(c.capacity)}${c.feed ? ` · ↑${wattsText(c.feed)}` : ''}`
      const rows = [c.name || c.id, spec, power, ...(c.troubles.length ? [`! ${c.troubles[0]}`] : [])]
      const cls = c.troubles.length ? ':::trouble' : ''
      if (c.troubles.length) usedClasses.add('trouble')
      lines.push(`  ${cid}["${mermaidLines(rows)}"]${cls}`)
      const edge = c.length !== undefined ? `-->|"${mermaidEdge(`${fmt(c.length, 1)} m`)}"|` : '-->'
      lines.push(`  ${boxId} ${edge} ${cid}`)

      if (c.rooms.length || c.devices.length) {
        const byRoom = new Map<string, { devices: string[] }>()
        for (const r of c.rooms) byRoom.set(r, { devices: [] })
        for (const d of c.devices) {
          const bucket = d.room ?? 'other'
          const entry = byRoom.get(bucket) ?? { devices: [] }
          if (d.watts !== 0) entry.devices.push(`${d.id} ${wattsText(d.watts)}`)
          byRoom.set(bucket, entry)
        }
        for (const [room, { devices }] of byRoom) {
          const rid = mermaidId('cr', `${c.id}_${room}`, used)
          const devText = devices.slice(0, 3).join(', ') + (devices.length > 3 ? `, +${devices.length - 3}` : '')
          const rows2 = [room, ...(devText ? [devText] : [])]
          lines.push(`  ${rid}["${mermaidLines(rows2)}"]`)
          lines.push(`  ${cid} --- ${rid}`)
        }
      }
    }
  }

  const otherLines = sys.lines.filter((l) => l.type !== 'power')
  if (otherLines.length) {
    const subId = mermaidId('sub', 'utilities', used)
    lines.push(`  subgraph ${subId} ["${mermaidText('Pipes & network')}"]`)
    for (const l of otherLines) {
      const lid = mermaidId('l', l.type, used)
      lines.push(
        `    ${lid}["${mermaidLines([l.type, `${l.count} run${l.count === 1 ? '' : 's'} · ${fmt(l.length, 1)} m`])}"]`,
      )
    }
    lines.push('  end')
  }

  if (sys.unpluggedDevices > 0 || sys.bareOutlets > 0) {
    const warnId = mermaidId('warn', 'unwired', used)
    const notes = [
      ...(sys.bareOutlets ? [`${sys.bareOutlets} bare outlet${sys.bareOutlets === 1 ? '' : 's'}`] : []),
      ...(sys.unpluggedDevices
        ? [`${sys.unpluggedDevices} unplugged device${sys.unpluggedDevices === 1 ? '' : 's'}`]
        : []),
    ]
    usedClasses.add('trouble')
    lines.push(`  ${warnId}["${mermaidLines(['Unassigned', ...notes])}"]:::trouble`)
  }

  if (usedClasses.has('trouble')) lines.push('  classDef trouble stroke:#c0392b,stroke-width:2px,stroke-dasharray:5 5')
  return lines.join('\n')
}

/** Render a `House` (or precomputed `HouseTopology`) as a valid Mermaid flowchart diagram. */
export function houseMermaid(house: House | HouseTopology, options: HouseMermaidOptions = {}): string {
  const topo = 'version' in house ? houseTopology(house) : house
  return options.view === 'systems' ? systemsMermaid(topo, options) : circulationMermaid(topo, options)
}
