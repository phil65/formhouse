import { bench, type House, type Opening, type P2 } from '../src/index'

/**
 * A house of one room, 2.6 m by 2.6 m inside the middles of its walls, with a door in the south and a window in the north.
 * Without a seed nothing furnishes it.
 */
export function bedroomHouse(seed?: number | string): House {
  const outline: P2[] = [[0, 0], [2.6, 0], [2.6, 2.6], [0, 2.6]] // prettier-ignore
  const door: Opening = { id: 'door', type: 'door', at: 0.6, width: 0.9, sill: 0, height: 2.05 }
  const window: Opening = { id: 'window', type: 'window', at: 1.3, width: 1.2, sill: 0.9, height: 1.3 }
  const walls = outline.map((from, i) => ({
    id: `w${i}`,
    from,
    to: outline[(i + 1) % 4]!,
    thickness: 0.2,
    exterior: true,
    surface: 'plaster',
    openings: [[door], [], [window], []][i]!,
  }))
  const furnished = seed !== undefined && { from: 'bedroom', seed }
  const rooms = [{ id: 'bed', name: 'Bedroom', outline, floor: 'planks', walls: '#ffffff', ...furnished }]
  return { ...bench(), floors: [{ id: 'ground', name: 'Ground', height: 2.6, walls, rooms }] }
}
