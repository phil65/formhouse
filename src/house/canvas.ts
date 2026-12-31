/**
 * True-to-plan 2D spatial floor plan of a `House` as JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/), preserving
 * North-up room positions and proportions inside storey groups with labeled door, passage and stair edges.
 */
import type { House } from './schema.js'
import {
  type CanvasColor,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTextNode,
  cardMinSize,
  countsLine,
  edgeSides,
  fmt,
  roundTo,
  separateBoxes,
  serializeCanvas,
  SIDE_SHORT,
} from './text-utils.js'
import { type HouseTopology, houseTopology, type RoomLink, type RoomSummary } from './topology.js'

export interface HouseCanvasOptions {
  /** Pixels per metre for room geometry. Default `80`. */
  scale?: number
  /** Horizontal gap in pixels between storeys placed side-by-side. Default `140`. */
  gap?: number
  /** Minimum pixel gap enforced between room cards within a storey so edges and labels have breathing room. Default `28`. */
  roomGap?: number
  /** Include compact room furnishings inside cards. Default `true`. */
  furnishings?: boolean
  /** JSON indentation spaces (0 for minified). Default `2`. */
  indent?: number
}

const GROUP_PAD = 40
const MIN_W = 120
const MIN_H = 80
const OUTSIDE_W = 150
const OUTSIDE_H = 64

function roomCardText(room: RoomSummary, furnishings: boolean): string {
  const lines = [
    `**${room.name || room.id}**`,
    `${fmt(room.area, 1)} m²${room.isBox ? ` (${fmt(room.clearSize[0], 1)}×${fmt(room.clearSize[1], 1)} m)` : ''}`,
  ]
  if (room.open) lines.push('open / balcony')
  else if (room.windows.length) lines.push(`Windows: ${room.windows.map((s) => SIDE_SHORT[s]).join(', ')}`)
  if (room.through === undefined && !room.open) lines.push('UNREACHABLE')
  if (room.use) lines.push(`Use: ${room.use}`)
  if (furnishings && room.objects.length) {
    lines.push(
      countsLine(
        room.objects.map(({ type, count }) => ({ key: type, count })),
        4,
      ),
    )
  }
  return lines.join('\n')
}

function roomColor(room: RoomSummary): CanvasColor | undefined {
  if (room.open) return '4'
  if (room.through === undefined) return '1'
  if (room.isEntry) return '5'
  return undefined
}

const LINK_LABELS: Record<RoomLink['kind'], string> = {
  door: 'door',
  glassdoor: 'glass door',
  passage: 'passage',
  garage: 'garage',
  open: 'open',
}

/** Build a JSON Canvas 1.0 object with true North-up 2D spatial room placement for a `House`. */
export function houseCanvasData(house: House | HouseTopology, options: HouseCanvasOptions = {}): CanvasDocument {
  const topo = 'version' in house ? houseTopology(house) : house
  const scale = options.scale ?? 80
  const gap = options.gap ?? 140
  const roomGap = options.roomGap ?? 28
  const furnishings = options.furnishings ?? true

  const nodes: CanvasNode[] = []
  const edges: CanvasEdge[] = []
  const roomNodes = new Map<string, CanvasTextNode>()
  const floorGroups = new Map<string, CanvasNode>()
  const roomKey = (floor: string, room: string) => `${floor}\0${room}`

  const exteriorLinks = topo.links.filter((l) => l.to === 'outside')
  const primaryExt = exteriorLinks[0]
  let cursorX = 0
  let edgeSeq = 1

  for (const [fi, floor] of topo.floors.entries()) {
    // Leave extra space on the left when the Outside card sits on the west edge of a non-first storey (e.g. after a cellar).
    if (primaryExt && primaryExt.floor === floor.id && primaryExt.side === 'west' && fi > 0) {
      cursorX += OUTSIDE_W + 60
    }
    const [fw, fs, fe, fn] = floor.bounds
    const spanW = Math.max(MIN_W, Math.round((fe - fw) * scale))
    const spanH = Math.max(MIN_H, Math.round((fn - fs) * scale))
    const groupId = `floor-${floor.id}`

    const placed: CanvasTextNode[] = floor.rooms.map((room) => {
      const [rw, rs, re, rn] = room.bounds
      const x = Math.round(cursorX + GROUP_PAD + (rw - fw) * scale)
      // Invert Y so North (+y in formhouse) is Up (-y in Canvas).
      const y = Math.round(GROUP_PAD + (fn - rn) * scale)
      const text = roomCardText(room, furnishings)
      const [textW, textH] = cardMinSize(text, MIN_W, MIN_H, 280)
      const width = Math.max(textW, Math.round((re - rw) * scale))
      const height = Math.max(textH, Math.round((rn - rs) * scale))
      const color = roomColor(room)
      const node: CanvasTextNode = {
        id: `room-${floor.id}-${room.id}`,
        type: 'text',
        x,
        y,
        width,
        height,
        text,
        ...(color && { color }),
      }
      roomNodes.set(roomKey(floor.id, room.id), node)
      return node
    })

    // Separate touching or minimum-clamped room cards so no two cards overlap and door labels have breathing room.
    separateBoxes(placed, roomGap)
    if (placed.length) {
      const minX = placed.reduce((m, n) => Math.min(m, n.x), Infinity)
      const minY = placed.reduce((m, n) => Math.min(m, n.y), Infinity)
      const dx = cursorX + GROUP_PAD - minX
      const dy = GROUP_PAD - minY
      for (const n of placed) {
        n.x += dx
        n.y += dy
      }
    }

    const maxRight = placed.reduce((m, n) => Math.max(m, n.x + n.width), cursorX + GROUP_PAD + spanW)
    const maxBottom = placed.reduce((m, n) => Math.max(m, n.y + n.height), GROUP_PAD + spanH)
    const groupW = maxRight - cursorX + GROUP_PAD
    const groupH = maxBottom + GROUP_PAD
    const group: CanvasNode = {
      id: groupId,
      type: 'group',
      x: cursorX,
      y: 0,
      width: groupW,
      height: groupH,
      label: `${floor.name || floor.id} (${fmt(floor.area, 1)} m², z=${fmt(floor.elevation, 2)} m)`,
    }
    floorGroups.set(floor.id, group)
    // Emit group before its children per JSON Canvas layering convention.
    nodes.push(group, ...placed)
    // Leave extra space when the Outside card sits on the east edge of this storey before another storey follows.
    const eastExtra =
      primaryExt && primaryExt.floor === floor.id && primaryExt.side === 'east' && fi < topo.floors.length - 1
        ? OUTSIDE_W + 60
        : 0
    cursorX += groupW + gap + eastExtra
  }

  // Place an Outside node adjacent to the primary exterior door on the ground floor if any exists.
  let outsideNode: CanvasTextNode | undefined
  if (primaryExt && topo.floors.length) {
    const first = primaryExt
    const target = roomNodes.get(roomKey(first.floor, first.from))
    const fg = floorGroups.get(first.floor)
    const side = first.side ?? 'south'
    const refX = target ? target.x + target.width / 2 : fg ? fg.x + fg.width / 2 : 0
    const refY = target ? target.y + target.height / 2 : fg ? fg.y + fg.height / 2 : 0
    let x = Math.round(refX - OUTSIDE_W / 2)
    let y = fg ? fg.y + fg.height + 50 : 200
    if (side === 'north') y = (fg?.y ?? 0) - OUTSIDE_H - 50
    else if (side === 'west') {
      x = (fg?.x ?? 0) - OUTSIDE_W - 50
      y = Math.round(refY - OUTSIDE_H / 2)
    } else if (side === 'east') {
      x = (fg ? fg.x + fg.width : 300) + 50
      y = Math.round(refY - OUTSIDE_H / 2)
    }
    outsideNode = {
      id: 'outside',
      type: 'text',
      x,
      y,
      width: OUTSIDE_W,
      height: OUTSIDE_H,
      text: `**Outside**\n${topo.setting.ground} · ${fmt(topo.setting.plot[0], 0)}×${fmt(topo.setting.plot[1], 0)} m`,
      color: '4',
    }
    nodes.push(outsideNode)
  }

  // Room-to-room and room-to-outside edges.
  const seenEdges = new Set<string>()
  for (const link of topo.links) {
    const a = link.to === 'outside' ? outsideNode : roomNodes.get(roomKey(link.floor, link.from))
    const b =
      link.to === 'outside'
        ? roomNodes.get(roomKey(link.floor, link.from))
        : roomNodes.get(roomKey(link.floor, link.to))
    if (!a || !b) continue
    const key = `${a.id}|${b.id}|${link.kind}`
    if (seenEdges.has(key)) continue
    seenEdges.add(key)
    const { fromSide, toSide } = edgeSides(a, b)
    edges.push({
      id: `edge-${edgeSeq++}`,
      fromNode: a.id,
      toNode: b.id,
      fromSide,
      toSide,
      fromEnd: 'none',
      toEnd: 'none',
      label: LINK_LABELS[link.kind],
    })
  }

  // Vertical stair edges across storeys.
  for (const stair of topo.stairs) {
    const from = stair.fromRoom ? roomNodes.get(roomKey(stair.fromFloor, stair.fromRoom)) : undefined
    const to = stair.toRoom ? roomNodes.get(roomKey(stair.toFloor, stair.toRoom)) : undefined
    const fromId = from?.id ?? floorGroups.get(stair.fromFloor)?.id
    const toId = to?.id ?? floorGroups.get(stair.toFloor)?.id
    if (!fromId || !toId) continue
    const sides = from && to ? edgeSides(from, to) : { fromSide: 'right' as const, toSide: 'left' as const }
    edges.push({
      id: `edge-${edgeSeq++}`,
      fromNode: fromId,
      toNode: toId,
      ...sides,
      fromEnd: 'none',
      toEnd: 'arrow',
      color: '3',
      label: `${stair.type} ↑ ${roundTo(stair.rise, 2)} m`,
    })
  }

  return { nodes, edges }
}

/** Serialize a `House` as a valid JSON Canvas 1.0 (`.canvas`) string with true 2D North-up geometry. */
export function houseCanvas(house: House | HouseTopology, options: HouseCanvasOptions = {}): string {
  return serializeCanvas(houseCanvasData(house, options), options.indent ?? 2)
}
