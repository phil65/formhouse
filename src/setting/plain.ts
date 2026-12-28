/** A plain house, for a plot whose style has none that can be shown. */
import type { House, Opening, P2, Wall } from '../house/schema.js'
import type { StylePlot } from './style.js'

const THICK = 0.3

export function plainHouse({ wide, deep }: StylePlot): House {
  // The walls' centre lines, with room for the roof around them.
  const [w, s, e, n] = [
    wide / 2 - Math.min(9, wide - 1.6) / 2,
    0.7,
    wide / 2 + Math.min(9, wide - 1.6) / 2,
    0.7 + Math.min(8, deep - 1.6),
  ]
  const corners: P2[] = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]
  const long = [e - w, n - s]
  const wall = (floor: number, i: number): Wall => {
    const id = `${['ground', 'upper'][floor]}-${['front', 'right', 'back', 'left'][i]}`
    const most = long[i % 2]!
    const door = !floor && !i
    const windows = [most / 4, (most * 3) / 4].map((at, k): Opening => ({
      id: `${id}-${k + 1}`,
      type: 'window',
      at,
      width: 1.1,
      height: 1.3,
      sill: 0.9,
      panes: 2,
    }))
    const front: Opening = { id: 'front-door', type: 'door', at: most / 2, width: 1, height: 2.1, sill: 0 }
    return {
      id,
      from: corners[i]!,
      to: corners[(i + 1) % 4]!,
      thickness: THICK,
      exterior: true,
      surface: 'plaster',
      openings: door ? [windows[0]!, front, windows[1]!] : windows,
    }
  }
  return {
    version: 1,
    name: 'Plain house',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, wide, deep], zones: [] },
    materials: {},
    floors: ['ground', 'upper'].map((id, floor) => ({
      id,
      name: id === 'ground' ? 'Ground floor' : 'Upper floor',
      height: 2.6,
      walls: [0, 1, 2, 3].map((i) => wall(floor, i)),
      rooms: [{ id: `room-${id}`, name: 'Room', outline: corners, floor: 'planks', walls: '#efe8da' }],
    })),
    roofs: [
      {
        id: 'roof',
        type: 'gable',
        rect: [w - THICK / 2, s - THICK / 2, e + THICK / 2, n + THICK / 2],
        eaves: 5.6,
        pitch: 38,
        ridge: 'x',
        overhang: 0.4,
        surface: 'rooftiles',
        items: [],
      },
    ],
    objects: [],
  }
}
