import { floorElevation } from './plan.js'
import type { House, Opening, P2, Room, Wall } from './schema.js'

const window = (id: string, at: number): Opening => ({
  id,
  type: 'window',
  at,
  width: 1.2,
  height: 1.3,
  sill: 0.9,
  panes: 2,
})
const wall = (id: string, from: P2, to: P2, openings: Opening[] = []): Wall => ({
  id,
  from,
  to,
  thickness: 0.3,
  exterior: true,
  surface: 'plaster',
  openings,
})

/** A small empty house with one room: where a wholly different house begins. */
export function blankHouse(name: string, words: { floor: string; room: string }): House {
  return {
    version: 1,
    name,
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-8, -8, 18, 16], zones: [] },
    materials: {},
    floors: [
      {
        id: 'ground',
        name: words.floor,
        height: 2.5,
        walls: [
          wall(
            'g-south',
            [0, 0],
            [10, 0],
            [
              window('window-1', 2.5),
              { id: 'front-door', type: 'door', at: 5, width: 1, height: 2.1, sill: 0, surface: 'wood', hinge: 'left' },
              window('window-2', 7.5),
            ],
          ),
          wall('g-east', [10, 0], [10, 8], [window('window-3', 4)]),
          wall('g-north', [10, 8], [0, 8], [window('window-4', 3), window('window-5', 7)]),
          wall('g-west', [0, 8], [0, 0], [window('window-6', 4)]),
        ],
        rooms: [
          {
            id: 'room-1',
            name: words.room,
            outline: [
              [0, 0],
              [10, 0],
              [10, 8],
              [0, 8],
            ],
            floor: 'parquet',
            walls: '#f3ecdf',
          },
        ],
      },
    ],
    roofs: [
      {
        id: 'roof',
        type: 'gable',
        rect: [-0.15, -0.15, 10.15, 8.15],
        eaves: 2.75,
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

/** Under the roof instead of on a numbered storey. */
export const ATTIC = 'attic'

/** An empty flat with a stairwell in front of its door and a balcony, in a building with neighbours. */
export function blankFlat(
  name: string,
  where: number | typeof ATTIC,
  words: { floor: string; room: string; stairwell: string; balcony: string },
): House {
  const attic = where === ATTIC
  const storey = attic ? 3 : where
  const box = (w: number, s: number, e: number, n: number): P2[] => [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]
  const inner = (id: string, from: P2, to: P2, openings: Opening[] = []): Wall => ({
    id,
    from,
    to,
    thickness: 0.24,
    exterior: false,
    openings,
  })
  const room = (id: string, called: string, outline: P2[], floor: string): Room => ({
    id,
    name: called,
    outline,
    floor,
    walls: '#f3ecdf',
  })
  const facade = (own: Wall): Wall => ({ ...own, surface: 'plaster:#ecd29c' })
  const house: House = {
    version: 1,
    name,
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-8, -14, 27, 18], zones: [] },
    materials: {},
    building: { storey, storeys: attic ? 4 : Math.max(3, storey + 2), rect: [-0.15, -0.15, 19.15, 8.15] },
    floors: [
      {
        id: 'flat',
        name: words.floor,
        height: 2.5,
        walls: [
          facade(
            wall(
              'south',
              [0, 0],
              [9, 0],
              // Under the roof these walls are too low for windows.
              attic
                ? []
                : [
                    { id: 'balcony-door', type: 'glassdoor', at: 3, width: 1.8, height: 2.1, sill: 0, panes: 2 },
                    window('window-1', 7),
                  ],
            ),
          ),
          facade(wall('north', [11.8, 8], [0, 8], attic ? [] : [window('window-2', 1.4), window('window-3', 6.3)])),
          facade(
            wall(
              'west',
              [0, 8],
              [0, 0],
              [window('window-4', attic ? 2.8 : 2.4), window('window-5', attic ? 5.2 : 5.6)],
            ),
          ),
          inner(
            'to-stairwell',
            [9, 0],
            [9, 8],
            [{ id: 'front-door', type: 'door', at: 5.2, width: 0.95, height: 2.05, sill: 0, surface: 'wood' }],
          ),
          inner('stairwell-south', [9, 3.6], [11.8, 3.6]),
          inner('stairwell-east', [11.8, 3.6], [11.8, 8]),
        ],
        rooms: [
          room('room-1', words.room, box(0, 0, 9, 8), 'parquet'),
          room('stairwell', words.stairwell, box(9, 3.6, 11.8, 8), 'tiles'),
          ...(attic || storey === 0
            ? []
            : [{ ...room('balcony', words.balcony, box(1, -1.7, 5, 0), 'planks'), open: true }]),
        ],
      },
    ],
    roofs: [],
    objects: [],
  }
  if (attic) {
    house.roofs = [
      {
        id: 'roof',
        type: 'gable',
        rect: [-0.15, -0.15, 19.15, 8.15],
        eaves: floorElevation(house, 'flat') + 1.1,
        pitch: 40,
        ridge: 'x',
        overhang: 0.4,
        surface: 'rooftiles',
        items: [
          { id: 'skylight-1', type: 'skylight', position: [2.5, 1.7], size: [0.8, 1.2] },
          { id: 'skylight-2', type: 'skylight', position: [6, 1.7], size: [0.8, 1.2] },
        ],
      },
    ]
  }
  if (storey === 0) {
    house.scene.zones = [
      { id: 'terrace', name: words.balcony, outline: box(1, -3, 5, -0.15), surface: 'planks', elevation: 0.1 },
    ]
  }
  return house
}
