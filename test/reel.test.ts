import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { readFilm } from '../src/agent/films'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { buildStructure } from '../src/build/structure'
import { find } from '../src/house/find'
import { rehearse } from '../src/house/film'
import type { Scene } from '../src/house/schema'
import { Reel } from '../src/view/reel'
import { opacityUnder } from '../src/view/reel-look'
import { moodBetween } from '../src/view/reel-sky'
import { Snowfall } from '../src/view/sky'
import { blankFlat } from '../src/house/blank'
import { testHouse } from './house'

/** Everything of the house on view that a film could change by mistake. */
function snapshot(roots: THREE.Object3D[], materials: MaterialLibrary): string {
  const lines: unknown[] = []
  const seen = new Set<THREE.Material>([materials.glass(true), materials.glass(false)])
  for (const root of roots) {
    root.updateMatrixWorld(true)
    root.traverse((node) => {
      const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      if (mesh.isMesh) seen.add(mesh.material)
      lines.push([
        node.uuid,
        node.visible,
        node.matrixWorld.elements,
        node.children.length,
        node.castShadow,
        node.renderOrder,
        node.customDepthMaterial?.uuid,
        mesh.isMesh && [mesh.material.uuid, mesh.geometry.uuid, mesh.geometry.attributes.position!.count],
        node instanceof THREE.Light && node.intensity,
      ])
    })
  }
  for (const material of seen) {
    const { uuid, opacity, transparent, depthWrite, side, version } = material
    const { envMapIntensity, emissiveIntensity, color, metalness } = material as THREE.MeshStandardMaterial
    lines.push([
      uuid,
      opacity,
      transparent,
      depthWrite,
      side,
      version,
      envMapIntensity,
      emissiveIntensity,
      color,
      metalness,
    ])
  }
  return JSON.stringify(lines)
}

/** A renderer that draws nothing, but remembers what it was asked to. */
function screen() {
  const drawn: THREE.Object3D[] = []
  const renderer = {
    toneMappingExposure: 0.8,
    autoClear: true,
    shadowMap: { needsUpdate: false },
    toneMapping: THREE.ACESFilmicToneMapping as THREE.ToneMapping,
    xr: { enabled: false },
    render: (scene: THREE.Object3D) => void drawn.push(scene),
    compile: () => {},
    copyFramebufferToTexture: () => {},
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(160, 90),
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {},
    getClearColor: () => new THREE.Color(),
    getClearAlpha: () => 1,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    clear: () => {},
    setScissorTest: () => {},
    setScissor: () => {},
    capabilities: { reversedDepthBuffer: false },
    state: { buffers: { depth: { getReversed: () => false } } },
  }
  return { renderer: renderer as unknown as THREE.WebGLRenderer, state: renderer, drawn }
}

const house = testHouse('en')
/** Painting its surfaces takes a while. */
const materials = new MaterialLibrary(house)

function stage(house = testHouse('en')) {
  const structure = buildStructure(house, 'outside', materials)
  const objects = new Map(
    house.objects.map((o) => [
      o.id,
      { group: buildObject(o, materials, house.scene), saw: { season: 'winter', time: 'day' } as Partial<Scene> },
    ]),
  )
  const { renderer, state, drawn } = screen()
  const disposed: string[] = []
  const roots = [structure, ...[...objects.values()].map(({ group }) => group)]
  for (const root of roots) {
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) node.geometry.addEventListener('dispose', () => disposed.push(node.uuid))
    })
  }
  const reel = (shots: unknown, options?: unknown) =>
    new Reel(rehearse(house, readFilm(house, shots, options)), {
      renderer,
      materials,
      structure: () => structure,
      object: (id) => objects.get(id),
    })
  return { reel, state, drawn, disposed, look: () => snapshot(roots, materials) }
}

const FRAME = { width: 160, height: 90, covered: 0 }
const wild = [
  [
    [
      { focus: 'house', from: 'south-west' },
      { orbit: 90, seconds: 6 },
    ],
    {
      blend: 1,
      keys: [
        { at: [4, 2, 1.7], look: 'sofa' },
        { at: [3, 2, 1.7], seconds: 4 },
      ],
    },
  ],
  {
    out: 1,
    things: [
      { what: 'house', from: { opacity: 0, up: 3 }, stagger: 0.02 },
      { what: 'sofa', shot: 2, to: { color: 'red', scale: 0.5, turn: 90 } },
      { what: 'living-door', shot: 2, keys: [{ open: 0 }, { open: 1, seconds: 2 }] },
      { what: 'garage-door', shot: 1, to: { open: 1 } },
      { what: 'living-lamp', shot: 2, to: { on: true } },
      {
        what: 'scene',
        keys: [
          { sun: { month: 6, hour: 12 }, season: 'summer' },
          { season: 'winter', sun: { month: 12, hour: 16 }, seconds: 8 },
        ],
      },
    ],
  },
] as const

test('whatever happens in a film, the house on view is untouched: played, broken off, or failing halfway', () => {
  const { reel, state, disposed, look } = stage()
  const before = look()
  const told = JSON.stringify(house)

  const whole = reel(...wild)
  whole.prepare()
  for (let time = 0; time <= whole.rehearsal.seconds; time += 0.6) whole.draw(time, FRAME)
  expect(look()).toBe(before)
  whole.dispose()
  expect(look()).toBe(before)
  expect(disposed).toEqual([])

  const broken = reel(...wild)
  broken.draw(2.3, FRAME)
  expect(look()).toBe(before)
  const { render } = state
  state.render = () => {
    throw new Error('the card is gone')
  }
  expect(() => broken.draw(2.4, FRAME)).toThrow('the card is gone')
  state.toneMapping = THREE.AgXToneMapping
  // The sky's light is drawn with other settings than a picture.
  const never = reel(...wild)
  expect(() => never.prepare()).toThrow('the card is gone')
  never.dispose()
  expect(state.toneMapping).toBe(THREE.AgXToneMapping)
  state.render = render
  broken.dispose()
  expect(look()).toBe(before)
  expect(disposed).toEqual([])
  expect(state.toneMappingExposure).toBe(0.8)
  expect(state.autoClear).toBe(true)
  expect(JSON.stringify(house)).toBe(told)
}, 30_000)

test('what fades is see-through only while it fades, and there are always as many lights', () => {
  const { reel, drawn } = stage()
  const film = reel(
    [
      [
        { at: [4, 2, 1.7], look: 'fireplace' },
        { at: [3.6, 3, 1.7], seconds: 6 },
      ],
    ],
    {
      things: [
        { what: 'sofa', keys: [{ opacity: 1 }, { opacity: 0.4, seconds: 2 }, { opacity: 1, seconds: 2 }] },
        { what: 'cat', start: 1, seconds: 1, to: { opacity: 0 } },
      ],
    },
  )
  const at = (time: number) => {
    film.draw(time, FRAME)
    const faint: number[] = []
    let [lights, solid] = [0, 0]
    drawn.at(-1)!.traverseVisible((node) => {
      if (node instanceof THREE.PointLight) lights++
      const { material } = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      if (!material || material.colorWrite === false) return
      if (material.transparent && node.customDepthMaterial) faint.push(material.opacity)
      else solid++
    })
    expect(lights).toBe(6)
    return { faint: [...new Set(faint.map((one) => Math.round(one * 100) / 100))].sort(), solid }
  }
  const start = at(0)
  expect(start.faint).toEqual([])
  expect(at(1).faint).toHaveLength(1)
  expect(at(2).faint).toEqual([0.4])
  const end = at(5)
  expect(end.faint).toEqual([])
  // Without the cat.
  expect(end.solid).toBeLessThan(start.solid)
  expect(at(0)).toEqual(start)
})

for (const [what, id] of [
  ['swings on its hinge', 'living-door'],
  ['slides behind its other pane', 'living-window-south'],
  ['goes up under the ceiling', 'garage-door'],
  ['of a wardrobe opens by its name', 'wardrobe/door 1'],
] as const)
  test(`a door ${what}, without a step and without being built again`, () => {
    const of = testHouse('en')
    const glass = find(of, 'living-window-south', 'opening')!.item
    Object.assign(glass, { type: 'glassdoor', sill: 0, height: 2.1, panes: 2 })
    const { reel, drawn, look } = stage(of)
    const before = look()
    const film = reel([[{ focus: 'house', from: 'south' }, { seconds: 4 }]], {
      things: [{ what: id, keys: [{ open: 0 }, { open: 1, seconds: 4 }] }],
    })
    const at = (time: number) => {
      film.draw(time, FRAME)
      const door: THREE.Object3D[] = []
      drawn.at(-1)!.traverseVisible((node) => {
        if (node.userData.leaf) door.push(node)
      })
      const shapes = new Set<THREE.BufferGeometry>()
      for (const one of door) one.traverse((node) => node instanceof THREE.Mesh && shapes.add(node.geometry))
      return { matrices: door.map(({ matrixWorld }) => matrixWorld.toArray()), shapes }
    }
    const [start, soon, late] = [at(1.9), at(1.92), at(3.9)]
    const moved = (a: number[][], b: number[][]) =>
      a.map((one, i) => Math.max(...one.map((value, k) => Math.abs(value - b[i]![k]!)))).filter(Boolean)
    // Only this one door, and nothing beside it fades.
    expect(late.matrices).toHaveLength(start.matrices.length)
    expect(moved(start.matrices, soon.matrices)).toHaveLength(1)
    expect(moved(start.matrices, soon.matrices)[0]).toBeLessThan(0.05)
    expect(moved(start.matrices, late.matrices)[0]).toBeGreaterThan(0.3)
    expect(late.shapes).toEqual(start.shapes)
    expect(look()).toBe(before)
    film.dispose()
  }, 30_000)

test('a wardrobe opens as a whole, but for the door that is told something else', () => {
  const of = testHouse('en')
  find(of, 'wardrobe', 'object')!.item.open = ['door 2']
  const { reel, drawn } = stage(of)
  const film = reel([[{ focus: 'wardrobe' }, { seconds: 4 }]], {
    things: [
      { what: 'wardrobe', keys: [{ open: 0 }, { open: 1, seconds: 2 }] },
      { what: 'wardrobe/door 1', start: 0, keys: [{ open: 0.5 }] },
    ],
  })
  const turns = (time: number, of = film) => {
    of.draw(time, FRAME)
    const found: [string, number][] = []
    drawn.at(-1)!.traverseVisible(({ userData, rotation }) => {
      if (/^door \d/.test(String(userData.joint))) found.push([userData.joint as string, Math.abs(rotation.y)])
    })
    return Object.fromEntries(found) as Record<string, number>
  }
  const wide = turns(3.9)
  expect(wide['door 1']).toBeCloseTo((50 * Math.PI) / 180, 3)
  expect(wide['door 2']).toBeGreaterThan(1.5)
  expect(turns(0)['door 2']).toBe(0)
  film.dispose()
  // One door shuts again from where the whole wardrobe has put it.
  const after = reel([[{ focus: 'wardrobe' }, { seconds: 6 }]], {
    things: [
      { what: 'wardrobe', start: 0, seconds: 2, to: { open: 1 } },
      { what: 'wardrobe/door 1', start: 3, seconds: 2, to: { open: 0 } },
    ],
  })
  expect(turns(3.05, after)['door 1']).toBeGreaterThan(1.5)
  expect(turns(5.5, after)['door 1']).toBeCloseTo(0, 3)
  after.dispose()
  // What no film says stands as in the house.
  const still = reel([[{ focus: 'wardrobe' }, { seconds: 1 }]])
  const usual = turns(0.5, still)
  expect([usual['door 1'], usual['door 2']! > 1.5]).toEqual([0, true])
  still.dispose()
}, 30_000)

test('a chair called like the building goes without it', () => {
  const left = (id: string) => {
    const flat = blankFlat('Flat', 2, { floor: 'Flat', room: 'Room', stairwell: 'Stairs', balcony: 'Balcony' })
    flat.objects.push({ id, type: 'chair', position: [2, -9], rotation: 0 })
    const { reel, drawn } = stage(flat)
    const film = reel([[{ focus: 'house', from: 'south' }, { seconds: 4 }]], {
      things: [{ what: id, seconds: 1, to: { opacity: 0 } }],
    })
    film.draw(3, FRAME)
    let count = 0
    drawn.at(-1)!.traverseVisible((node) => void ((node as THREE.Mesh).isMesh && count++))
    return count
  }
  const other = left('seat')
  expect(left('building')).toBe(other)
  expect(left('ground')).toBe(other)
}, 30_000)

/** What is over a point of the plan at a second, from the bottom up: whose shadow would fall there, and how dense it is. */
function shadeOver({ drawn }: ReturnType<typeof stage>, film: Reel, time: number, [x, y, z]: [number, number, number]) {
  film.draw(time, FRAME)
  const casting: THREE.Object3D[] = []
  drawn.at(-1)!.traverseVisible((node) => {
    if ((node as THREE.Mesh).isMesh && node.castShadow) casting.push(node)
  })
  const up = new THREE.Raycaster(new THREE.Vector3(x, z, -y), new THREE.Vector3(0, 1, 0))
  return up.intersectObjects(casting, false).map(({ object, point }) => ({
    z: Math.round(point.y * 100) / 100,
    density: (object.customDepthMaterial as THREE.Material | undefined)?.opacity ?? 1,
  }))
}

test('the flat ceiling under a roof goes with it: the room beneath is lit once the roof is gone', () => {
  const on = stage()
  const film = on.reel([[{ focus: 'house', from: 'south' }, { seconds: 6 }]], {
    things: [{ what: 'main-roof', start: 0, seconds: 4, to: { opacity: 0 } }],
  })
  const over = (time: number) => shadeOver(on, film, time, [3, 3.2, 4])
  const [ceiling, ...roof] = over(0)
  expect(ceiling!.z).toBeLessThan(5.6)
  expect(roof.length).toBeGreaterThan(0)
  const half = over(2)
  expect(half.map(({ z }) => z)).toEqual([ceiling!, ...roof].map(({ z }) => z))
  for (const { density } of half) expect(density).toBeCloseTo(0.5)
  expect(over(5)).toEqual([])
  expect(over(0)).toEqual([ceiling!, ...roof])
  film.dispose()
}, 30_000)

test('the flat ceiling is lifted off with the roof, and is gone with its room', () => {
  const on = stage()
  const film = on.reel([[{ focus: 'house', from: 'south' }, { seconds: 9 }]], {
    things: [
      { what: 'main-roof', start: 1, seconds: 1, to: { up: 3 } },
      { what: 'bedroom', start: 4, seconds: 1, to: { opacity: 0 } },
    ],
  })
  const over = (time: number) => shadeOver(on, film, time, [3, 3.2, 4]).map(({ z }) => z)
  const before = over(0)
  const lifted = before.map((z) => Math.round((z + 3) * 100) / 100)
  expect(over(3)).toEqual(lifted)
  expect(over(6)).toEqual(lifted.slice(1))
  film.dispose()
}, 30_000)

test('the flat ceiling goes along when only its room is moved, and the roof stays', () => {
  const on = stage()
  const film = on.reel([[{ focus: 'house', from: 'south' }, { seconds: 6 }]], {
    things: [{ what: 'bedroom', start: 1, seconds: 1, to: { up: 0.5 } }],
  })
  const over = (time: number) => shadeOver(on, film, time, [3, 3.2, 4]).map(({ z }) => z)
  const [ceiling, ...roof] = over(0)
  expect(over(3).toSorted((a, b) => a - b)).toEqual(
    [Math.round((ceiling! + 0.5) * 100) / 100, ...roof].toSorted((a, b) => a - b),
  )
  film.dispose()
}, 30_000)

/** The snow has a small picture of a flake, which is all it needs a page for. */
function withPage<T>(work: () => T): T {
  const context = { createRadialGradient: () => ({ addColorStop: () => {} }), fillRect: () => {} }
  const page = { createElement: () => ({ getContext: () => context }) }
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true })
  try {
    return work()
  } finally {
    if (before) Object.defineProperty(globalThis, 'document', before)
    else delete (globalThis as { document?: unknown }).document
  }
}

test('the snow of a second is the same whatever was drawn before, also when it begins halfway', () => {
  const { reel, drawn } = stage()
  const film = () =>
    withPage(() =>
      reel(
        [
          [
            { focus: 'house', from: 'south' },
            { orbit: 90, seconds: 6 },
          ],
        ],
        {
          things: [{ what: 'scene', start: 3, seconds: 1, to: { snowfall: 1 } }],
        },
      ),
    )
  const at = (of: Reel, time: number) => {
    of.draw(time, FRAME)
    const snow = drawn.at(-1)!.children.find((node) => node instanceof THREE.Points)!
    return { visible: snow.visible, flakes: Bun.hash(new Float32Array(snow.geometry.getAttribute('position').array)) }
  }
  const [once, again] = [film(), film()]
  const still = at(once, 4.5)
  expect(still.visible).toBe(true)
  expect(at(again, 1).visible).toBe(false)
  for (const time of [2, 5.9, 3.5, 4.4]) at(again, time)
  expect(at(again, 4.5)).toEqual(still)
  expect(at(once, 4.6).flakes).not.toEqual(still.flakes)
  expect(at(once, 4.5)).toEqual(still)
  once.dispose()
  again.dispose()
}, 30_000)

test('snow falls evenly through its box and around a camera, also after hours', () => {
  const box = new THREE.Box3(new THREE.Vector3(-8, 0, -18), new THREE.Vector3(20, 14, 10))
  const snow = withPage(() => new Snowfall(box))
  const flakes = (time: number, around?: THREE.Vector3) => {
    snow.at(time, around)
    const position = snow.points.geometry.getAttribute('position')
    return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))
  }
  // It sways a little over the edge.
  const wide = (one: THREE.Box3) => one.clone().expandByVector(new THREE.Vector3(0.3, 1e-4, 1e-4))
  for (const time of [0, 7.3, 100_000]) {
    const now = flakes(time)
    expect(now.every((one) => wide(box).containsPoint(one))).toBe(true)
    const low = now.filter(({ y }) => y < 7).length
    expect(low / now.length).toBeGreaterThan(0.45)
    expect(low / now.length).toBeLessThan(0.55)
    const next = flakes(time + 0.1)
    const falls = now.map(({ y }, i) => (y - next[i]!.y + 14) % 14)
    expect(Math.min(...falls)).toBeGreaterThan(0.055)
    expect(Math.max(...falls)).toBeLessThan(0.135)
  }
  // Whoever moves goes through the snow: it doesn't come along.
  const [here, there] = [new THREE.Vector3(50, 3, 0), new THREE.Vector3(51, 3, 0)]
  const [before, after] = [flakes(5, here), flakes(5, there)]
  const around = new THREE.Box3().setFromCenterAndSize(there, box.getSize(new THREE.Vector3()))
  expect(after.every((one) => wide(around).containsPoint(one))).toBe(true)
  const stayed = before.filter((one, i) => one.distanceTo(after[i]!) < 1e-4).length
  expect(stayed / before.length).toBeGreaterThan(0.9)
  snow.dispose()
})

test('prepare runs one sky PMREM pass and playback skips static pieces', () => {
  const of = testHouse('en')
  const { renderer, drawn } = screen()
  const structure = buildStructure(of, 'outside', materials)
  const objects = new Map(
    of.objects.map((o) => {
      const saw: Partial<Scene> = {}
      const watched = new Proxy(of.scene, {
        get: (target, name: keyof Scene) => (Object.assign(saw, { [name]: target[name] }), target[name]),
      })
      return [o.id, { group: buildObject(o, materials, watched), saw }]
    }),
  )
  const lender = {
    renderer,
    materials,
    structure: () => structure,
    object: (id: string) => objects.get(id),
  }

  // 1. Sunset + season film: prepare() runs PMREM once, draw(0) reuses it.
  let pmrem = 0
  const fromEquirectangular = THREE.PMREMGenerator.prototype.fromEquirectangular
  THREE.PMREMGenerator.prototype.fromEquirectangular = function (...args) {
    pmrem++
    return fromEquirectangular.apply(this, args)
  }
  try {
    const sunset = new Reel(
      rehearse(
        of,
        readFilm(
          of,
          [
            [
              { focus: 'house', from: 'south-west' },
              { orbit: 90, seconds: 12 },
            ],
          ],
          {
            things: [
              {
                what: 'scene',
                keys: [
                  { sun: { month: 6, hour: 12 }, season: 'summer' },
                  { sun: { month: 12, hour: 16 }, season: 'winter', seconds: 12 },
                ],
              },
            ],
          },
        ),
      ),
      lender,
    )
    sunset.prepare()
    expect(pmrem).toBe(1)
    sunset.draw(0, FRAME)
    expect(pmrem).toBe(1)
    sunset.draw(12, FRAME)
    expect(pmrem).toBe(2)
    sunset.dispose()
  } finally {
    THREE.PMREMGenerator.prototype.fromEquirectangular = fromEquirectangular
  }

  // 2. Only dynamic pieces are evaluated per frame; jumping backwards stays exact.
  const base = rehearse(
    of,
    readFilm(
      of,
      [
        [
          { at: [4, 2, 1.7], look: 'sofa' },
          { at: [3, 2, 1.7], seconds: 4 },
        ],
      ],
      {
        things: [
          { what: 'living-door', keys: [{ open: 0 }, { open: 1, seconds: 2 }] },
          { what: 'living-lamp', keys: [{ on: false }, { on: true, seconds: 2 }] },
        ],
      },
    ),
  )
  let shiftedCalls = 0
  const counted = {
    ...base,
    shifted: (id: string, time: number) => {
      shiftedCalls++
      return base.shifted(id, time)
    },
  }
  const film = new Reel(counted, lender)
  film.prepare()
  shiftedCalls = 0
  film.draw(0, FRAME)
  film.draw(1, FRAME)
  film.draw(2, FRAME)
  film.draw(1, FRAME)
  // Only living-door and living-lamp are dynamic (2 pieces × 4 frames).
  expect(shiftedCalls).toBe(8)
  const litAt = (time: number) => {
    film.draw(time, FRAME)
    let on = 0
    drawn.at(-1)!.traverseVisible((node) => {
      if (node instanceof THREE.PointLight && node.intensity > 0.01) on++
    })
    return on
  }
  const off = litAt(0)
  expect(litAt(3)).toBeGreaterThan(off)
  expect(litAt(0)).toBe(off)
  film.dispose()
}, 30_000)

test('prepare makes stars beforehand and does not stamp time 0 for the first draw', () => {
  const of = testHouse('en')
  const { renderer } = screen()
  const structure = buildStructure(of, 'outside', materials)
  const objects = new Map(
    of.objects.map((o) => [o.id, { group: buildObject(o, materials, of.scene), saw: {} as Partial<Scene> }]),
  )
  const lender = { renderer, materials, structure: () => structure, object: (id: string) => objects.get(id) }

  let pmrem = 0
  const fromEquirectangular = THREE.PMREMGenerator.prototype.fromEquirectangular
  THREE.PMREMGenerator.prototype.fromEquirectangular = function (...args) {
    pmrem++
    return fromEquirectangular.apply(this, args)
  }
  const context = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
  }
  let canvases = 0
  const page = {
    createElement: () => {
      canvases++
      return { width: 0, height: 0, getContext: () => context }
    },
  }
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true })
  try {
    // Finding 3: a short noon-to-midnight film jumped to 0.1 s right after prepare updates sky light.
    const fast = new Reel(
      rehearse(
        of,
        readFilm(of, [[{ focus: 'house', from: 'south' }, { seconds: 0.2 }]], {
          things: [
            {
              what: 'scene',
              keys: [{ sun: { month: 12, hour: 12 } }, { sun: { month: 12, hour: 24 }, seconds: 0.2 }],
            },
          ],
        }),
      ),
      lender,
    )
    fast.prepare()
    expect(pmrem).toBe(1)
    fast.draw(0.1, FRAME)
    expect(pmrem).toBe(2)
    fast.dispose()

    // Finding 5: day-to-night film creates the star texture during prepare, not mid-film.
    pmrem = 0
    canvases = 0
    const night = new Reel(
      rehearse(
        of,
        readFilm(of, [[{ focus: 'house', from: 'south' }, { seconds: 6 }]], {
          things: [
            {
              what: 'scene',
              keys: [{ sun: { month: 6, hour: 12 } }, { sun: { month: 6, hour: 24 }, seconds: 6 }],
            },
          ],
        }),
      ),
      lender,
    )
    night.prepare()
    expect(pmrem).toBe(1)
    expect(canvases).toBe(1)
    night.draw(0, FRAME)
    night.draw(6, FRAME)
    expect(canvases).toBe(1)
    night.dispose()
  } finally {
    THREE.PMREMGenerator.prototype.fromEquirectangular = fromEquirectangular
    if (before) Object.defineProperty(globalThis, 'document', before)
    else delete (globalThis as { document?: unknown }).document
  }
}, 30_000)

test('changes of a lamp at the same time each go their own way: its color is done, and it still gets brighter', () => {
  const of = testHouse('en')
  const lamp = of.objects.find(({ id }) => id === 'living-lamp')!
  lamp.on = false
  const light = (things: object[]) => {
    const { reel, drawn } = stage(of)
    const film = reel([[{ focus: 'living-lamp' }, { seconds: 11 }]], { things })
    film.prepare()
    const at = [0.2, 0.5, 0.99, 1, 1.01, 2, 5, 9.9].map((time) => {
      film.draw(time, FRAME)
      const orders = new Set<number>()
      let sum = 0
      drawn.at(-1)!.traverseVisible((node) => {
        if (node instanceof THREE.PointLight && node.parent?.parent) sum += node.intensity
        if (node instanceof THREE.Mesh && node.renderOrder < -10 && !node.material.colorWrite) orders.add(node.renderOrder) // prettier-ignore
      })
      return { sum, faint: orders.size }
    })
    film.dispose()
    return at
  }
  const on = { what: 'living-lamp', on: true, seconds: 10, ease: 'linear' }
  const alone = light([on])
  const both = light([on, { what: 'living-lamp', color: '#ff0000', seconds: 1, ease: 'linear' }])
  expect(alone.at(-1)!.sum).toBeGreaterThan(5 * alone[2]!.sum)
  for (const [i, { sum }] of alone.entries()) expect(both[i]!.sum).toBeCloseTo(sum, 3)
  // While both go on there are two looks over the one below, each drawn after the one it lies on.
  expect(both[1]!.faint).toBe(alone[1]!.faint + 1)
  expect(both[4]!.faint).toBe(alone[4]!.faint)
}, 30_000)

test('looks that lie over each other are together as opaque as the thing, and one that is hardly there moves none', () => {
  const of = testHouse('en')
  of.objects.find(({ id }) => id === 'living-lamp')!.on = false
  const { reel, drawn } = stage(of)
  const linear = { what: 'living-lamp', ease: 'linear' }
  const film = reel([[{ focus: 'living-lamp' }, { seconds: 4 }]], {
    things: [
      { what: 'living-lamp', keys: [{ opacity: 0.5 }, { opacity: 0.5, seconds: 4 }] },
      { ...linear, on: true, seconds: 2 },
      { ...linear, color: '#ff0000', after: 0.5, seconds: 1 },
    ],
  })
  film.prepare()
  const at = (time: number) => {
    film.draw(time, FRAME)
    const looks = new Map<number, number>()
    drawn.at(-1)!.traverseVisible((node) => {
      if (node instanceof THREE.Mesh && node.customDepthMaterial) looks.set(node.renderOrder, node.customDepthMaterial.opacity) // prettier-ignore
    })
    return looks
  }
  for (const time of [0.2, 0.7, 0.999, 1, 1.001, 1.3, 1.499, 1.501, 1.9]) {
    const looks = at(time)
    expect(1 - [...looks.values()].reduce((left, one) => left * (1 - one), 1)).toBeCloseTo(0.5, 2)
  }
  // Half way through both one overtakes the other: there are two looks for a moment, before and after there are three.
  const top = [0.999, 1, 1.001].map((time) => Math.max(...at(time).keys()))
  expect(Math.max(...top) - Math.min(...top)).toBeLessThanOrEqual(2)
  film.dispose()
}, 30_000)

test('glass in several looks is as clear as in one', () => {
  for (const glass of [0.3, 1]) {
    const shares = [0.2, 0.5, 0.3]
    let [left, above] = [1, 0]
    for (const share of shares.toReversed()) {
      left *= 1 - opacityUnder(glass * share, glass * above)
      above += share
    }
    expect(1 - left).toBeCloseTo(glass, 10)
  }
})

test('a lamp is one light however many looks it has, so none goes out for its own copies', () => {
  const of = testHouse('en')
  const lamp = of.objects.find(({ id }) => id === 'living-lamp')!
  lamp.on = true
  const { reel, drawn } = stage(of)
  const film = reel([[{ focus: 'living-lamp' }, { seconds: 4 }]], {
    things: [
      { what: 'living-lamp', color: '#ff0000', seconds: 1, ease: 'linear' },
      { what: 'scene', keys: [{ season: 'summer' }, { season: 'winter', seconds: 2, ease: 'linear' }] },
    ],
  })
  film.prepare()
  const lit = (time: number) => {
    film.draw(time, FRAME)
    const all: THREE.PointLight[] = []
    drawn.at(-1)!.traverseVisible((node) => {
      if (node instanceof THREE.PointLight && node.intensity > 0 && node.parent?.parent) all.push(node)
    })
    const [from] = all.map((one) => one.getWorldPosition(new THREE.Vector3()).toArray().map((v) => v.toFixed(3)).join()) // prettier-ignore
    return { places: new Set(all.map((one) => one.getWorldPosition(new THREE.Vector3()).toArray().join())).size, count: all.length, sum: all.reduce((sum, one) => sum + one.intensity, 0), from } // prettier-ignore
  }
  const [before, during, after] = [lit(0), lit(0.5), lit(3)]
  expect(during.count).toBe(during.places)
  expect(during.count).toBe(before.count)
  expect(during.sum).toBeCloseTo(before.sum, 3)
  expect(after.sum).toBeCloseTo(before.sum, 3)
  film.dispose()
}, 30_000)

test('prepare builds every look, also of two changes that overtake each other between two of its pictures', () => {
  const of = testHouse('en')
  of.objects.find(({ id }) => id === 'living-lamp')!.on = false
  const { reel, drawn } = stage(of)
  const film = reel([[{ focus: 'living-lamp' }, { seconds: 3 }]], {
    things: [
      { what: 'living-lamp', on: true, seconds: 1, ease: 'linear' },
      { what: 'living-lamp', color: '#ff0000', after: 0.6, seconds: 0.35, ease: 'linear' },
    ],
  })
  film.prepare()
  // What lies over a fading thing for its shape comes and goes; each look that is built has materials of its own that fade.
  const looks = () => {
    film.draw(0.94, FRAME)
    const all = new Set<string>()
    drawn.at(-1)!.traverse((node) => {
      if (node instanceof THREE.Group && !node.matrixAutoUpdate) for (const look of node.children) all.add(look.uuid)
    })
    return all
  }
  film.draw(0, FRAME)
  const ready = new Set<string>()
  drawn.at(-1)!.traverse((node) => {
    if (node instanceof THREE.Group && !node.matrixAutoUpdate) for (const look of node.children) ready.add(look.uuid)
  })
  expect(looks()).toEqual(ready)
  film.dispose()
}, 30_000)

for (const [what, keys] of [
  ['living-lamp', [{ on: false }, { on: true, seconds: 0.1 }, { on: false, seconds: 0.1 }]],
  ['front-door', [{ open: 0 }, { open: 1, seconds: 1, ease: 'linear' }]],
] as const) {
  test(`prepare draws the materials needed at 0.1 s for ${what} and what hangs on it`, () => {
    const { reel, state } = stage()
    const film = reel([[{ focus: 'house' }, { seconds: 1 }]], { things: [{ what, keys }] })
    const ready = new Set<THREE.Material>()
    let preparing = true
    let fresh = 0
    state.render = (scene) => {
      scene.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh)) return
        if (preparing) ready.add(node.material)
        else if (!ready.has(node.material)) fresh++
      })
    }
    film.prepare()
    preparing = false
    film.draw(0.1, FRAME)
    expect(fresh).toBe(0)
    film.dispose()
  }, 30_000)
}

test('summer grass and the apple crown fade over winter in daylight', () => {
  const { reel, drawn } = stage()
  const film = reel([[{ focus: 'house', from: 'south-west' }, { seconds: 4 }]], {
    things: [{ what: 'scene', keys: [{ season: 'summer' }, { season: 'winter', seconds: 4 }] }],
  })
  film.prepare()
  film.draw(0, FRAME)
  const [x, y] = house.objects.find(({ id }) => id === 'apple-tree')!.position
  type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  const grass: Mesh[] = []
  const tree: Mesh[] = []
  drawn.at(-1)!.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return
    if (node.material.name === 'grass') grass.push(node)
    const at = node.getWorldPosition(new THREE.Vector3())
    if (at.x === x && at.z === -y) tree.push(node)
  })
  film.draw(2, FRAME)
  const sun = drawn.at(-1)!.children.find((node) => node instanceof THREE.DirectionalLight)!
  expect(sun.intensity).toBeCloseTo(2.9)
  expect(tree.length).toBeGreaterThan(0)
  for (const mesh of [...grass, ...tree]) expect(mesh.material.opacity).toBeCloseTo(0.5)
  const ground = grass.find(({ material }) => material.polygonOffset && material.polygonOffsetUnits > 0)!
  const mask = ground.children.find(
    (child): child is Mesh => child instanceof THREE.Mesh && !child.material.colorWrite,
  )!
  expect(mask.material.polygonOffsetFactor).toBeGreaterThanOrEqual(ground.material.polygonOffsetFactor)
  expect(mask.material.polygonOffsetUnits).toBeGreaterThanOrEqual(ground.material.polygonOffsetUnits)
  film.dispose()
}, 30_000)

test('stars stay out through a change of season at night', () => {
  const night = { ...house.scene, time: 'night' } as const
  expect(moodBetween(night, 'summer', 'winter', 0.5).stars).toBe(true)
})
