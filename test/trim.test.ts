import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import example from './house.json'
import { describeHouse } from '../src/agent/text'
import { buildStructure } from '../src/build/structure'
import type { Materials } from '../src/build/types'
import { paintOps, slotsOf, valueOf } from '../src/house/colors'
import { trimOf } from '../src/house/doors'
import { applyOps } from '../src/house/edit'
import { filesOf } from '../src/house/files'
import { withoutUnused } from '../src/house/parcel'
import type { House, Opening, P2, Roof, Wall } from '../src/house/schema'
import { CUT_HEIGHT } from '../src/house/schema'
import { MATERIAL_NAMES } from '../src/house/surface'
import { surfaceFaults, validateHouse } from '../src/house/validate'

function fakeMaterials(): Materials {
  const cache = new Map<string, THREE.Material>()
  const make = (name: string) => {
    let material = cache.get(name)
    if (!material) {
      material = new THREE.MeshBasicMaterial()
      material.name = name
      cache.set(name, material)
    }
    return material
  }
  return { get: make, glass: (lit) => make(lit ? 'glass-lit' : 'glass'), glow: (color) => make(`glow ${color}`) }
}

const wall = (id: string, from: P2, to: P2, openings: Opening[] = [], more: Partial<Wall> = {}): Wall => ({
  id,
  from,
  to,
  thickness: 0.3,
  exterior: true,
  surface: 'outside',
  openings,
  ...more,
})

const opening = (id: string, at: number, more: Partial<Opening> = {}): Opening => ({
  id,
  type: 'window',
  at,
  width: 1.2,
  height: 1.3,
  sill: 0.9,
  ...more,
})

function box(change: (house: House) => void = () => {}): House {
  const made: House = {
    version: 1,
    name: 'Box',
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: [-5, -5, 13, 11],
      zones: [],
    },
    materials: {},
    floors: [
      {
        id: 'g',
        name: 'Ground',
        height: 2.6,
        walls: [
          wall('s', [0, 0], [8, 0], [opening('win', 4)]),
          wall('e', [8, 0], [8, 6]),
          wall('n', [8, 6], [0, 6]),
          wall('w', [0, 6], [0, 0]),
        ],
        rooms: [
          {
            id: 'room',
            name: 'Room',
            outline: [
              [0, 0],
              [8, 0],
              [8, 6],
              [0, 6],
            ],
            floor: 'floor',
            walls: 'inside',
          },
        ],
      },
    ],
    roofs: [],
    objects: [],
  }
  change(made)
  return made
}

interface Tri {
  corners: THREE.Vector3[]
  normal: THREE.Vector3
  area: number
  material: string
}

function triangles(root: THREE.Object3D): Tri[] {
  const out: Tri[] = []
  root.updateWorldMatrix(true, true)
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return
    const { position, normal } = object.geometry.attributes
    for (let i = 0; i < position!.count; i += 3) {
      const at = (attr: THREE.BufferAttribute, k: number) => {
        const v = new THREE.Vector3().fromBufferAttribute(attr, k)
        if (attr === normal) v.transformDirection(object.matrixWorld)
        else v.applyMatrix4(object.matrixWorld)
        return new THREE.Vector3(v.x, -v.z, v.y)
      }
      const corners = [0, 1, 2].map((k) => at(position as THREE.BufferAttribute, i + k))
      const [a, b, c] = corners as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      out.push({
        corners,
        normal: at(normal as THREE.BufferAttribute, i),
        area: b.clone().sub(a).cross(c.clone().sub(a)).length() / 2,
        material: (object.material as THREE.Material).name,
      })
    }
  })
  return out
}

function part(root: THREE.Object3D, id: string): THREE.Object3D {
  let found: THREE.Object3D | undefined
  root.traverse((object) => {
    if (object.userData.id === id) found ??= object
  })
  if (!found) throw new Error(`No part "${id}"`)
  return found
}

const build = (house: House, view = 'outside') => buildStructure(house, view, fakeMaterials())

describe('trim resolution', () => {
  test('nearest word wins: opening, then room, then house; none disables', () => {
    const h = { trim: '#house' }
    const r = { trim: '#room' }
    const rNone = { trim: 'none' }
    const rOpen = { trim: '#room', open: true }
    const win = { type: 'window' as const }
    expect(trimOf(h, {}, win)).toBe('#house')
    expect(trimOf(h, r, win)).toBe('#room')
    expect(trimOf(h, rNone, win)).toBeUndefined()
    expect(trimOf(h, rNone, { ...win, trim: '#open' })).toBe('#open')
    expect(trimOf(h, r, { ...win, trim: 'none' })).toBeUndefined()
    expect(trimOf({}, {}, { ...win, trim: '#open' })).toBe('#open')
    expect(trimOf({}, {}, win)).toBeUndefined()
    expect(trimOf(h, undefined, win)).toBeUndefined()
    expect(trimOf(h, rOpen, win)).toBeUndefined()
    expect(trimOf(h, r, { type: 'garage', trim: '#open' })).toBeUndefined()
  })
})

describe('trim geometry', () => {
  test('standard window gets reveal lining, architraves, head, sill and apron only on the room side', () => {
    const made = box((h) => (h.trim = '#f7f2e6'))
    const built = build(made)
    // Reveal lining on the wall inside the room uses the trim material.
    const wallTrim = triangles(part(built, 's')).filter((t) => t.material === '#f7f2e6')
    expect(wallTrim.length).toBeGreaterThan(0)
    // Outside reveal stays facade.
    const wallOut = triangles(part(built, 's')).filter((t) => t.material === 'outside')
    expect(wallOut.length).toBeGreaterThan(0)
    // Opening trim sits inside the room (y >= 0.15) and never pokes outside (y < -0.15).
    const winTrim = triangles(part(built, 'win')).filter((t) => t.material === '#f7f2e6')
    expect(winTrim.length).toBeGreaterThan(20)
    const ys = winTrim.flatMap((t) => t.corners.map((c) => c.y))
    const zs = winTrim.flatMap((t) => t.corners.map((c) => c.z))
    expect(Math.min(...ys)).toBeGreaterThan(-0.15)
    expect(Math.max(...ys)).toBeGreaterThan(0.19) // projects past inner wall face y = 0.15
    expect(Math.max(...ys)).toBeLessThan(0.21) // stays behind curtains at ~0.235
    // Apron extends below sill (0.15 + 0.9 = 1.05), head above top (1.05 + 1.3 = 2.35).
    expect(Math.min(...zs)).toBeLessThan(0.95)
    expect(Math.max(...zs)).toBeGreaterThan(2.45)
    expect(Math.max(...zs)).toBeLessThanOrEqual(0.15 + 2.6 + 1e-5)
    for (const t of winTrim) {
      expect(t.area).toBeGreaterThan(1e-8)
      expect(t.normal.length()).toBeCloseTo(1, 4)
    }
  })

  test('floor-to-ceiling window and glassdoor have no sill or apron', () => {
    const made = box((h) => {
      h.trim = '#f7f2e6'
      h.floors[0]!.walls[0]!.openings = [
        opening('full', 2, { sill: 0, height: 2.2 }),
        opening('glass', 5.5, { type: 'glassdoor', sill: 0, height: 2.2, width: 1.8, panes: 2 }),
      ]
    })
    const built = build(made)
    for (const id of ['full', 'glass']) {
      const tris = triangles(part(built, id)).filter((t) => t.material === '#f7f2e6')
      expect(tris.length).toBeGreaterThan(0)
      // Nothing below the floor (elevation = 0.15) and no sill crossing the opening at floor level.
      const zs = tris.flatMap((t) => t.corners.map((c) => c.z))
      expect(Math.min(...zs)).toBeGreaterThanOrEqual(0.15 - 1e-4)
      // No trim triangles in the middle of the doorway below the head.
      const mid = id === 'full' ? 2 : 5.5
      const blocking = tris.filter((t) => t.corners.every((c) => Math.abs(c.x - mid) < 0.3 && c.z < 2.3))
      expect(blocking).toHaveLength(0)
    }
  })

  test('passage gets a frame, garage door gets none, skylight is untouched', () => {
    const roof: Roof = {
      id: 'r',
      type: 'gable',
      rect: [-0.15, -0.15, 8.15, 6.15],
      eaves: 2.75,
      pitch: 35,
      ridge: 'x',
      overhang: 0.4,
      surface: 'tiles',
      items: [{ id: 'sky', type: 'skylight', position: [4, 2], size: [1, 1.2] }],
    }
    const base = box((h) => {
      h.roofs = [roof]
      h.floors[0]!.walls[0]!.openings = [opening('gar', 2.5, { type: 'garage', sill: 0, width: 2.5, height: 2.1 })]
      h.floors[0]!.walls.push(
        wall('mid', [5, 0], [5, 6], [opening('pass', 3, { type: 'passage', sill: 0, width: 1.2, height: 2.1 })], {
          exterior: false,
          thickness: 0.12,
        }),
      )
      h.floors[0]!.rooms = [
        {
          id: 'left',
          name: 'Left',
          outline: [
            [0, 0],
            [5, 0],
            [5, 6],
            [0, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
        {
          id: 'right',
          name: 'Right',
          outline: [
            [5, 0],
            [8, 0],
            [8, 6],
            [5, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
      ]
    })
    const trimmed: House = { ...base, trim: '#f7f2e6' }
    const [b0, b1] = [build(base), build(trimmed)]
    // Passage gets trim on both sides + reveal lining.
    expect(triangles(part(b1, 'pass')).filter((t) => t.material === '#f7f2e6').length).toBeGreaterThan(20)
    expect(triangles(part(b1, 'mid')).filter((t) => t.material === '#f7f2e6').length).toBeGreaterThan(0)
    // Garage gets zero trim.
    expect(triangles(part(b1, 'gar')).filter((t) => t.material === '#f7f2e6')).toHaveLength(0)
    expect(triangles(part(b1, 's')).filter((t) => t.material === '#f7f2e6')).toHaveLength(0)
    // Skylight / roof is untouched.
    expect(triangles(part(b1, 'r')).length).toBe(triangles(part(b0, 'r')).length)
  })

  test('close windows, corners, T-walls and low ceilings clip cleanly without overlapping', () => {
    const made = box((h) => {
      h.trim = '#f7f2e6'
      h.floors[0]!.height = 2.4
      // West wall inner face is at x = 0.15; partition T-wall at x = 4.0 (faces at 3.94 and 4.06).
      h.floors[0]!.walls[0]!.openings = [
        // 4 cm from corner (x = 0.19..1.19), right near ceiling (0.9 + 1.46 = 2.36 vs 2.40).
        opening('corner', 0.69, { width: 1, height: 1.46, sill: 0.9 }),
        // 10 cm from corner window (x = 1.29..2.29).
        opening('close', 1.79, { width: 1, height: 1.46, sill: 0.9 }),
        // 4 cm from T-wall at x = 3.94 (x = 2.90..3.90).
        opening('near-t', 3.4, { width: 1, height: 1.3, sill: 0.9 }),
      ]
      h.floors[0]!.walls.push(wall('part', [4, 0], [4, 6], [], { exterior: false, thickness: 0.12 }))
      h.floors[0]!.rooms = [
        {
          id: 'r1',
          name: 'R1',
          outline: [
            [0, 0],
            [4, 0],
            [4, 6],
            [0, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
        {
          id: 'r2',
          name: 'R2',
          outline: [
            [4, 0],
            [8, 0],
            [8, 6],
            [4, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
      ]
    })
    const built = build(made)
    const ceiling = 0.15 + 2.4
    const xsOf = (id: string) =>
      triangles(part(built, id))
        .filter((t) => t.material === '#f7f2e6')
        .flatMap((t) => t.corners.map((c) => c.x))
    const zsOf = (id: string) =>
      triangles(part(built, id))
        .filter((t) => t.material === '#f7f2e6')
        .flatMap((t) => t.corners.map((c) => c.z))

    // Never pokes into west perpendicular wall (x = 0.15).
    expect(Math.min(...xsOf('corner'))).toBeGreaterThanOrEqual(0.15 - 1e-4)
    // Corner and close meet at midpoint 1.24 without crossing.
    expect(Math.max(...xsOf('corner'))).toBeLessThanOrEqual(1.24 + 1e-4)
    expect(Math.min(...xsOf('close'))).toBeGreaterThanOrEqual(1.24 - 1e-4)
    // Never pokes into T-wall (x = 3.94).
    expect(Math.max(...xsOf('near-t'))).toBeLessThanOrEqual(3.94 + 1e-4)
    // Never goes through ceiling.
    for (const id of ['corner', 'close', 'near-t']) expect(Math.max(...zsOf(id))).toBeLessThanOrEqual(ceiling + 1e-4)
  })

  test('arched and round openings produce clean curved trims', () => {
    const made = box((h) => {
      h.trim = '#f7f2e6'
      h.floors[0]!.walls[0]!.openings = [
        opening('arch-win', 1.5, { width: 1.2, height: 1.5, sill: 0.8, arch: 0.6 }),
        opening('disc', 4, { width: 1, height: 1, sill: 0.9, round: 0.5 }),
        opening('arch-door', 6.5, { type: 'door', width: 1, height: 2.1, sill: 0, arch: 0.5 }),
      ]
    })
    const built = build(made)
    for (const id of ['arch-win', 'disc', 'arch-door']) {
      const tris = triangles(part(built, id)).filter((t) => t.material === '#f7f2e6')
      expect(tris.length).toBeGreaterThan(20)
      for (const t of tris) {
        expect(t.area).toBeGreaterThan(1e-8)
        expect(t.normal.length()).toBeCloseTo(1, 4)
      }
    }
    // Arched window keeps a sill + apron below sill (0.95); round window has continuous ring without apron.
    const archZs = triangles(part(built, 'arch-win'))
      .filter((t) => t.material === '#f7f2e6')
      .flatMap((t) => t.corners.map((c) => c.z))
    expect(Math.min(...archZs)).toBeLessThan(0.85)
    const discZs = triangles(part(built, 'disc'))
      .filter((t) => t.material === '#f7f2e6')
      .flatMap((t) => t.corners.map((c) => c.z))
    expect(Math.min(...discZs)).toBeGreaterThan(0.9)
  })

  test('inner door in rooms with different trims paints each side in its room trim', () => {
    const made = box((h) => {
      h.floors[0]!.walls.push(
        wall('mid', [4, 0], [4, 6], [opening('inner', 3, { type: 'door', sill: 0, width: 0.9, height: 2.1 })], {
          exterior: false,
          thickness: 0.12,
        }),
      )
      h.floors[0]!.rooms = [
        {
          id: 'left',
          name: 'Left',
          outline: [
            [0, 0],
            [4, 0],
            [4, 6],
            [0, 6],
          ],
          floor: 'floor',
          walls: 'inside',
          trim: '#efe8d8',
        },
        {
          id: 'right',
          name: 'Right',
          outline: [
            [4, 0],
            [8, 0],
            [8, 6],
            [4, 6],
          ],
          floor: 'floor',
          walls: 'inside',
          trim: 'wood:#5a3c22',
        },
      ]
    })
    const built = build(made)
    const tris = triangles(part(built, 'inner'))
    const leftTrim = tris.filter((t) => t.material === '#efe8d8')
    const rightTrim = tris.filter((t) => t.material === 'wood:#5a3c22')
    expect(leftTrim.length).toBeGreaterThan(10)
    expect(rightTrim.length).toBeGreaterThan(10)
    // Left side casing protrudes to x < 3.94, right side casing to x > 4.06.
    expect(Math.min(...leftTrim.flatMap((t) => t.corners.map((c) => c.x)))).toBeLessThan(3.92)
    expect(Math.max(...rightTrim.flatMap((t) => t.corners.map((c) => c.x)))).toBeGreaterThan(4.08)
  })

  test('window between a room and an open loggia gets trim only inside the room', () => {
    const made = box((h) => {
      h.trim = '#f7f2e6'
      h.floors[0]!.walls.push(
        wall('loggia-w', [5, 0], [5, 6], [opening('lw', 3, { width: 1.2, height: 1.3, sill: 0.9 })], {
          exterior: true,
          thickness: 0.3,
        }),
      )
      h.floors[0]!.rooms = [
        {
          id: 'inside',
          name: 'Inside',
          outline: [
            [0, 0],
            [5, 0],
            [5, 6],
            [0, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
        {
          id: 'loggia',
          name: 'Loggia',
          outline: [
            [5, 0],
            [8, 0],
            [8, 6],
            [5, 6],
          ],
          floor: 'planks',
          walls: 'outside',
          open: true,
        },
      ]
    })
    const built = build(made)
    const tris = triangles(part(built, 'lw')).filter((t) => t.material === '#f7f2e6')
    expect(tris.length).toBeGreaterThan(20)
    // Wall faces are at x = 4.85 (room side) and x = 5.15 (open loggia side).
    expect(Math.min(...tris.flatMap((t) => t.corners.map((c) => c.x)))).toBeLessThan(4.82)
    expect(Math.max(...tris.flatMap((t) => t.corners.map((c) => c.x)))).toBeLessThanOrEqual(5.05)
  })

  test('open swinging doors do not cut through their trim frame', () => {
    const made = box((h) => {
      h.trim = '#f7f2e6'
      h.floors[0]!.walls[0]!.openings = [
        opening('front', 2, { type: 'door', width: 1, height: 2.1, sill: 0, open: true, surface: 'wood:#7a4b2a' }),
      ]
      h.floors[0]!.walls.push(
        wall(
          'mid',
          [4, 0],
          [4, 6],
          [
            opening('inner', 3, {
              type: 'door',
              width: 0.9,
              height: 2.1,
              sill: 0,
              open: true,
              surface: 'wood:#7a4b2a',
            }),
          ],
          { exterior: false, thickness: 0.12 },
        ),
      )
      h.floors[0]!.rooms = [
        {
          id: 'r1',
          name: 'R1',
          outline: [
            [0, 0],
            [4, 0],
            [4, 6],
            [0, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
        {
          id: 'r2',
          name: 'R2',
          outline: [
            [4, 0],
            [8, 0],
            [8, 6],
            [4, 6],
          ],
          floor: 'floor',
          walls: 'inside',
        },
      ]
    })
    const built = build(made)
    // Inner door leaf (wood) opens into r1 or r2; none of its vertices overlap the side architraves in y outside the opening [2.58..3.42].
    const innerTris = triangles(part(built, 'inner'))
    const innerLeaf = innerTris.filter((t) => t.material === 'wood:#7a4b2a')
    expect(innerLeaf.length).toBeGreaterThan(0)
    const leafYs = innerLeaf.flatMap((t) => t.corners.map((c) => c.y))
    expect(Math.min(...leafYs)).toBeGreaterThanOrEqual(3 - 0.45 + 0.025)
    expect(Math.max(...leafYs)).toBeLessThanOrEqual(3 + 0.45 - 0.025)
    // Front door leaf stays inside opening width [1.55..2.45].
    const frontLeaf = triangles(part(built, 'front')).filter((t) => t.material === 'wood:#7a4b2a')
    const frontXs = frontLeaf.flatMap((t) => t.corners.map((c) => c.x))
    expect(Math.min(...frontXs)).toBeGreaterThanOrEqual(1.52)
    expect(Math.max(...frontXs)).toBeLessThanOrEqual(2.48)
  })

  test('floor view cut clips trim at CUT_HEIGHT', () => {
    const made = box((h) => (h.trim = '#f7f2e6'))
    const built = build(made, 'g')
    const tris = triangles(part(built, 'win')).filter((t) => t.material === '#f7f2e6')
    expect(tris.length).toBeGreaterThan(0)
    expect(Math.max(...tris.flatMap((t) => t.corners.map((c) => c.z)))).toBeLessThanOrEqual(0.15 + CUT_HEIGHT + 1e-4)
  })
})

describe('trim validation, editing, surfaces and colors', () => {
  test('validates trim on house, room and opening; allows none on room and opening', () => {
    const valid = box((h) => {
      h.trim = '#f7f2e6'
      for (const w of h.floors[0]!.walls) w.surface = 'plaster'
      h.floors[0]!.rooms[0]!.floor = 'parquet'
      h.floors[0]!.rooms[0]!.walls = '#efe9dd'
      h.floors[0]!.rooms[0]!.trim = 'none'
      h.floors[0]!.walls[0]!.openings[0]!.trim = 'wood:#8a6a48'
    })
    expect(validateHouse(valid)).toEqual([])
    expect(surfaceFaults(valid, Object.keys(MATERIAL_NAMES))).toEqual([])

    const bad = box((h) => (h.trim = 'notamaterial'))
    expect(surfaceFaults(bad, Object.keys(MATERIAL_NAMES)).map((f) => f.message)).toContainEqual(
      expect.stringContaining('house: there is no material or color "notamaterial"'),
    )
  })

  test('edit sets, clears and refuses trim on garage; type change to garage drops trim', () => {
    const h = box()
    const r1 = applyOps(h, [
      { op: 'set', id: 'house', item: { trim: '#f7f2e6' } },
      { op: 'set', id: 'room', item: { trim: 'none' } },
      { op: 'set', id: 'win', item: { trim: 'wood' } },
    ])
    expect(r1.house.trim).toBe('#f7f2e6')
    expect(r1.house.floors[0]!.rooms[0]!.trim).toBe('none')
    expect(r1.house.floors[0]!.walls[0]!.openings[0]!.trim).toBe('wood')

    const r2 = applyOps(r1.house, [{ op: 'set', id: 'win', item: { type: 'garage' } }])
    expect(r2.house.floors[0]!.walls[0]!.openings[0]!.trim).toBeUndefined()

    expect(() => applyOps(r2.house, [{ op: 'set', id: 'win', item: { trim: '#fff' } }])).toThrow(
      'does not apply to a garage door',
    )

    const r3 = applyOps(r1.house, [{ op: 'set', id: 'house', item: { trim: null } }])
    expect(r3.house.trim).toBeUndefined()
  })

  test('colors, filesOf, withoutUnused and describeHouse know about trim', () => {
    const svg = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'
    const h = box((one) => {
      one.materials = { 'trim-tex': { image: svg, size: [1, 1] }, 'unused-tex': { image: svg, size: [1, 1] } }
      one.trim = 'trim-tex'
      one.floors[0]!.rooms[0]!.trim = '#d8ccb8'
      one.floors[0]!.walls[0]!.openings[0]!.trim = '#efe8d8'
    })
    // withoutUnused keeps trim-tex, drops unused-tex.
    expect(Object.keys(withoutUnused(h).materials)).toEqual(['trim-tex'])
    // filesOf records trim-tex usage when it is a file name.
    const hFile = box((one) => {
      one.materials = { 'trim-pic': { image: 'trim.png', size: [1, 1] } }
      one.trim = 'trim-pic'
    })
    expect(filesOf(hFile)[0]!.uses[0]!.ids).toContain('house')
    // slotsOf exposes trim on house, room and opening.
    for (const id of ['house', 'room', 'win']) {
      const slot = slotsOf(h, id).find((s) => s.name === 'trim')!
      expect(slot).toBeDefined()
      const painted = applyOps(h, paintOps(h, slot, '#112233', false)).house
      expect(valueOf(painted, id, slot)).toBe('#112233')
    }
    // describeHouse mentions trim.
    const text = describeHouse(h)
    expect(text).toContain('Trim: trim-tex')
    expect(text).toContain('trim #d8ccb8')
    expect(text).toContain('trim #efe8d8')
  })

  test('example house without trim keeps the exact triangle count and materials', () => {
    const built = build(example as unknown as House)
    expect(triangles(built).length).toBe(10066)
  })
})
