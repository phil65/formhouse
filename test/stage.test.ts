/** What only a renderer shows, with a card that draws nothing. */
import { expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { Stage as Town } from '../demo/stage'
import { Walk } from '../demo/walk'
import { shared } from '../src/build/shared'
import { readFilm } from '../src/agent/films'
import { growScenery } from '../src/scenery/index'
import { HouseView } from '../src/view/house-view'
import { PiecePictures } from '../src/view/piece-pictures'
import { twin } from '../src/view/reel-look'
import { rehearse } from '../src/house/film'
import { DARK, isDark, Projector, stillsOf } from '../src/view/index'
import { MAX_LIGHTS, Stage, unmutated } from '../src/view/stage'
import type { HouseObject } from '../src/house/schema'
import { testHouse } from './house'
import { Element, onScreen } from './screen'

test('only a thing has a portrait, and whoever asks for one of a room hears so', () =>
  onScreen(() => {
    const house = testHouse('en')
    const stage = new Stage(house)
    const portrait = (focus: string) => stage.shoot({ width: 64, height: 64, target: { focus }, portrait: 0.5 })
    for (const id of [house.floors[0]!.rooms[0]!.id, house.floors[0]!.walls[0]!.id, 'nothing'])
      expect(() => portrait(id)).toThrow(`"${id}" can't be shown alone; only objects can`)
    expect(portrait(house.objects[0]!.id)).toStartWith('data:')
    const path = [[1, 1, 1], [3, 1, 1]] as [number, number, number][] // prettier-ignore
    const floor = house.floors[0]!.id
    stage.build({ ...house, lines: [{ id: 'cable', type: 'power', floor, path, state: 'planned' }] })
    const target = { focus: 'cable', view: floor, lines: true }
    expect(() => stage.shoot({ width: 64, height: 64, target, portrait: 0.5 })).toThrow('only objects can')
    stage.dispose()
  }))

test('pictures of pieces give the card back at once: a page has only a few', () =>
  onScreen(async ({ cards }) => {
    const pictures = new PiecePictures()
    const parts = [{ shape: 'box' as const, size: [1, 1, 1] as [number, number, number], surface: 'wood' }]
    const piece = { type: 'custom', parts }
    await pictures.sheet([{ piece, from: 'front', label: 'a' }])
    const [card, ...others] = cards()
    expect([others.length, card!.isLost]).toEqual([0, false])
    const drawn = card!.count('Framebuffer')
    await pictures.dispose()
    expect(card!.isLost).toBe(true)
    // What is left are those of the renderer itself.
    expect(card!.count('Framebuffer')).toBeLessThan(drawn - 30)
  }))

test('a closed renderer is held by no surface that all share', () =>
  onScreen(async ({ cards }) => {
    const heard = () =>
      [...shared].reduce(
        (sum, one) => sum + ((one as { _listeners?: { dispose?: unknown[] } })._listeners?.dispose?.length ?? 0),
        0,
      )
    const stage = new Stage(testHouse('en'))
    stage.seeThrough = true
    stage.show({ view: stage.house.floors[0]!.id })
    stage.render(new THREE.PerspectiveCamera())
    expect(heard()).toBeGreaterThan(0)
    stage.dispose()
    expect(heard()).toBe(0)

    const pictures = new PiecePictures()
    const size: [number, number, number] = [0.8, 0.01, 0.2]
    const piece = { type: 'custom', parts: [{ shape: 'text' as const, size, text: 'Bakery', surface: '#222222' }] }
    await pictures.sheet([{ piece, from: 'front', label: 'a' }])
    expect(cards()).toHaveLength(2)
    // Lettering is owned and disposed per MaterialLibrary, never held in global shared.
    expect(heard()).toBe(0)
    await pictures.dispose()
    expect(heard()).toBe(0)
  }))

test('Stage.onDiscard supports multiple listeners, unsubscribes, and Projector detaches on dispose', () =>
  onScreen(() => {
    const house = testHouse('en')
    const stage = new Stage(house)
    const calls: string[] = []
    const offA = stage.onDiscard(() => calls.push('a'))
    const offB = stage.onDiscard(() => calls.push('b'))
    const container = new Element() as unknown as HTMLElement
    const projector = new Projector(stage, { container, draw: () => {}, restore: () => {} })
    const forget = spyOn(projector, 'forget')

    stage.build(house)
    expect(calls).toEqual(['a', 'b'])
    expect(forget).toHaveBeenCalledTimes(1)

    calls.length = 0
    forget.mockClear()
    offA()
    projector.dispose()
    forget.mockClear()

    stage.build(house)
    expect(calls).toEqual(['b'])
    expect(forget).toHaveBeenCalledTimes(0)

    // One that is stopped by another one of them isn't called any more.
    calls.length = 0
    stage.onDiscard(() => offC())
    const offC = stage.onDiscard(() => calls.push('c'))
    offB()
    stage.build(house)
    stage.dispose()
    expect(calls).toEqual([])
  }))

test('unmutated and twin unwrap both see-through fade and floor cutaway without userData.solid', () =>
  onScreen(() => {
    const house = testHouse('en')
    const stage = new Stage(house)
    const floor = house.floors[0]!.id
    const wardrobe = stage.group('wardrobe')
    const solidMeshes: {
      mesh: THREE.Mesh
      material: THREE.Material
      castShadow: boolean
      geometry: THREE.BufferGeometry
    }[] = []
    wardrobe.traverse((node) => {
      if (node instanceof THREE.Mesh)
        solidMeshes.push({
          mesh: node,
          material: node.material as THREE.Material,
          castShadow: node.castShadow,
          geometry: node.geometry,
        })
    })

    stage.seeThrough = true
    stage.show({ view: floor })
    for (const { mesh, material, castShadow, geometry } of solidMeshes) {
      expect(mesh.userData.solid).toBeUndefined()
      expect(mesh.material).not.toBe(material)
      expect(unmutated(mesh)).toMatchObject({ material, castShadow, geometry })
    }
    const copy = twin(wardrobe, (m) => m)
    const copied: THREE.Mesh[] = []
    copy.traverse((node) => node instanceof THREE.Mesh && copied.push(node))
    expect(copied.map(({ material, castShadow, geometry }) => ({ material, castShadow, geometry }))).toEqual(
      solidMeshes.map(({ material, castShadow, geometry }) => ({ material, castShadow, geometry })),
    )
    stage.dispose()
  }))

test('a cable is hit by the part of the canvas the scene is drawn in, as three.js draws it', () =>
  onScreen(() => {
    const house = testHouse('en')
    const path = [[1, 1, 1], [3, 1, 1]] as [number, number, number][] // prettier-ignore
    const floor = house.floors[0]!.id
    const stage = new Stage({ ...house, lines: [{ id: 'cable', type: 'power', floor, path, state: 'planned' }] })
    stage.renderer.setSize(800, 600)
    stage.renderer.setViewport(0, 0, 200, 150)
    stage.seeThrough = true
    stage.show({ view: floor })
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(), new THREE.PerspectiveCamera())
    stage.hit(ray)
    const sizes: number[][] = []
    stage.layer.traverse((node) => node instanceof Line2 && sizes.push(node.material.resolution.toArray()))
    expect(sizes).toEqual([[200, 150], [200, 150]]) // prettier-ignore
    stage.dispose()
  }))

test('films leave nothing of the bulbs of a tree on the card, and the tree on view keeps its own', () =>
  onScreen(({ cards }) => {
    const { floors, ...house } = testHouse('en')
    const tree = { id: 'tree', type: 'christmastree', position: [2, 3] as [number, number], rotation: 0, on: true, floor: floors[0]!.id } // prettier-ignore
    const stage = new Stage({ ...house, floors, objects: [tree] })
    const lent: THREE.InstancedMesh[] = []
    stage.group('tree').traverse((node) => node instanceof THREE.InstancedMesh && lent.push(node))
    const buffers = lent.flatMap(({ instanceMatrix, instanceColor }) => [instanceMatrix, instanceColor])
    const camera = new THREE.PerspectiveCamera()
    stage.shoot({ width: 64, height: 64, target: {} })
    const states = () => {
      stage.render(camera)
      return cards()[0]!.held.get('VertexArray')!.size
    }
    const container = new Element() as unknown as HTMLElement
    const projector = new Projector(stage, { container, draw: () => {}, restore: () => {} })
    const film = () => {
      const things = [{ what: 'tree', start: 0, seconds: 1, from: { opacity: 0 }, to: { opacity: 1 } }]
      projector.load(readFilm(stage.house, [[{ focus: 'house', from: 'south' }, { seconds: 2 }]], { things }))
      projector.forget()
      return states()
    }
    const [first, second, third] = [film(), film(), film()]
    expect([second, third]).toEqual([first, first])
    expect(lent.flatMap(({ instanceMatrix, instanceColor }) => [instanceMatrix, instanceColor])).toEqual(buffers)
    projector.dispose()
    stage.dispose()
  }))

test('a film in a view that is hidden is not drawn, and goes on when there is room', () =>
  onScreen(() => {
    const house = testHouse('en')
    const stage = new Stage(house)
    const container = new Element()
    const host = { container: container as unknown as HTMLElement, draw: () => {}, restore: () => {} }
    const projector = new Projector(stage, host)
    const film = readFilm(
      house,
      [
        [
          { focus: 'house', from: 'south' },
          { orbit: 40, seconds: 3 },
        ],
      ],
      {},
    )
    projector.show(film, 1)
    const cameras: THREE.Camera[] = []
    const { renderer } = stage
    const render = renderer.render.bind(renderer)
    renderer.render = (scene, camera) => (cameras.push(camera), render(scene, camera))
    Object.assign(container, { clientWidth: 0, clientHeight: 0 })
    projector.draw()
    expect(cameras).toHaveLength(0)
    Object.assign(container, { clientWidth: 400, clientHeight: 300 })
    projector.draw()
    expect(cameras.length).toBeGreaterThan(0)
    for (const { projectionMatrix } of cameras) expect(projectionMatrix.elements.every(Number.isFinite)).toBe(true)
    projector.dispose()
    stage.dispose()
  }))

test('who walks through the town of the demo turns the head with one finger or the left button, and a tap goes there', () =>
  onScreen(async ({ tick }) => {
    const host = new Element()
    const town = new Town(host as unknown as HTMLElement)
    const { grown, used } = await growScenery({ style: 'fachwerk', village: { houses: 2 } }, { only: 'layout' })
    await town.set(grown!, new Set(used), new AbortController().signal)
    const canvas = host.children[0] as Element
    town.walk()
    const [turned, gone] = [spyOn(Walk.prototype, 'look'), spyOn(Walk.prototype, 'goTo')]
    const send = (type: string, more: object) =>
      canvas.dispatchEvent(
        Object.assign(new Event(type), {
          pointerId: 1,
          isPrimary: true,
          button: 0,
          clientX: 200,
          clientY: 290,
          ...more,
        }),
      )
    const counts = () => {
      tick()
      const both = [turned.mock.calls.length, gone.mock.calls.length]
      for (const one of [turned, gone]) one.mockClear()
      return both
    }
    // The right button does nothing.
    send('pointerdown', { button: 2 })
    send('pointermove', { clientX: 220 })
    send('pointerup', { button: 2 })
    expect(counts()).toEqual([0, 0])
    // A second finger ends nothing, and doesn't tap.
    send('pointerdown', {})
    send('pointerdown', { pointerId: 2, isPrimary: false })
    send('pointerup', { pointerId: 2, isPrimary: false })
    expect(counts()).toEqual([0, 0])
    send('pointermove', { clientX: 220 })
    send('pointerup', { clientX: 220 })
    expect(counts()).toEqual([1, 0])
    send('pointerdown', {})
    send('pointerup', {})
    expect(counts()).toEqual([0, 1])
    send('pointerdown', {})
    send('pointercancel', {})
    send('pointerup', {})
    expect(counts()).toEqual([0, 0])
    for (const one of [turned, gone]) one.mockRestore()
  }))

test('interior shots stay at MAX_LIGHTS visible point lights with or without room lamps', () =>
  onScreen(() => {
    for (const time of ['day', 'evening'] as const) {
      const base = testHouse('en')
      const extra = Array.from({ length: 8 }, (_, i) => ({
        id: `lamp-${i}`,
        type: 'floorlamp' as const,
        floor: base.floors[0]!.id,
        position: [2 + i * 0.3, 2] as [number, number],
        rotation: 0,
        on: time === 'evening',
      }))
      const stage = new Stage({ ...base, scene: { ...base.scene, time }, objects: [...base.objects, ...extra] })
      const seen: number[] = []
      const render = stage.renderer.render.bind(stage.renderer)
      stage.renderer.render = (scene, camera) => {
        if (scene === stage.scene) {
          let lights = 0
          scene.traverseVisible((node) => {
            if (node instanceof THREE.PointLight) lights++
          })
          seen.push(lights)
        }
        return render(scene, camera)
      }
      // Ground floor (many lamps in evening) and upstairs (no lamps by day)
      stage.shoot({ width: 128, height: 96, target: { at: [3, 2, 1.5] } })
      stage.shoot({ width: 128, height: 96, target: { at: [3, 3, 4.2] } })
      expect(seen).toEqual([MAX_LIGHTS, MAX_LIGHTS])
      stage.dispose()
    }
  }))

test('interior shots keep the nearest lamps, respect lamps limit, and lit looks never exceed MAX_LIGHTS', () =>
  onScreen(() => {
    const base = testHouse('en')
    const floor = base.floors[0]!.id
    // Five far lamps first in object order, then a sixth lamp right next to the camera at [3, 2].
    const lamps = [
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `far-${i}`,
        type: 'floorlamp' as const,
        floor,
        position: [6.5, 0.5 + i * 0.4] as [number, number],
        rotation: 0,
        on: true,
      })),
      {
        id: 'near-lamp',
        type: 'floorlamp' as const,
        floor,
        position: [3.2, 2.1] as [number, number],
        rotation: 0,
        on: true,
      },
    ]
    const stage = new Stage({
      ...base,
      scene: { ...base.scene, time: 'evening' },
      objects: [...base.objects.filter((o) => o.type !== 'floorlamp' && o.type !== 'fireplace'), ...lamps],
    })
    const countLights = () => {
      let total = 0
      let house = 0
      const on: string[] = []
      stage.scene.traverseVisible((node) => {
        if (node instanceof THREE.PointLight) total++
        if (node.userData.light) {
          house++
          let cur: THREE.Object3D | null = node
          while (cur && !cur.userData.id) cur = cur.parent
          if (cur?.userData.id) on.push(cur.userData.id as string)
        }
      })
      return { total, house, on }
    }
    let shotState = { total: 0, house: 0, on: [] as string[] }
    const render = stage.renderer.render.bind(stage.renderer)
    stage.renderer.render = (scene, camera) => {
      if (scene === stage.scene) shotState = countLights()
      return render(scene, camera)
    }

    // Finding 1a: nearest lamp stays on, furthest drops off, total stays MAX_LIGHTS.
    stage.shoot({ width: 128, height: 96, target: { at: [3, 2, 1.5] } })
    expect(shotState.total).toBe(MAX_LIGHTS)
    expect(shotState.house).toBe(MAX_LIGHTS - 1)
    expect(shotState.on).toContain('near-lamp')

    // Finding 1b: lamps: 0 keeps house lamps off during interior shoot, while total stays MAX_LIGHTS.
    stage.show({ view: 'outside', lamps: 0 })
    stage.shoot({ width: 128, height: 96, target: { at: [3, 2, 1.5] } })
    expect(shotState.total).toBe(MAX_LIGHTS)
    expect(shotState.house).toBe(0)

    // Finding 4: lit: true without lamps, with explicit lamps = MAX_LIGHTS, and with lamps = 0.
    stage.show({ view: 'outside', room: floor, lit: true })
    expect(countLights()).toMatchObject({ total: MAX_LIGHTS, house: MAX_LIGHTS - 1 })
    stage.show({ view: 'outside', room: floor, lit: true, lamps: MAX_LIGHTS })
    expect(countLights()).toMatchObject({ total: MAX_LIGHTS, house: MAX_LIGHTS - 1 })
    stage.show({ view: 'outside', room: floor, lit: true, lamps: 0 })
    expect(countLights()).toMatchObject({ total: MAX_LIGHTS, house: 0 })
    stage.dispose()
  }))

test('Projector.sheet restores renderer size even when container is hidden', () =>
  onScreen(async () => {
    Object.defineProperty(globalThis, 'devicePixelRatio', { value: 2, configurable: true, writable: true })
    const house = testHouse('en')
    const stage = new Stage(house)
    const canvas = stage.renderer.domElement as unknown as Element
    stage.renderer.setSize(400, 300)
    const container = new Element()
    Object.assign(container, { clientWidth: 0, clientHeight: 0 })
    const projector = new Projector(stage, {
      container: container as unknown as HTMLElement,
      draw: () => {},
      // As HouseView.#resize does: skips resizing when the container is hidden.
      restore: () => {
        if (!container.clientWidth || !container.clientHeight) return
        stage.renderer.setSize(container.clientWidth, container.clientHeight)
      },
    })
    const film = readFilm(
      house,
      [
        [
          { focus: 'house', from: 'south' },
          { orbit: 40, seconds: 3 },
        ],
      ],
      {},
    )
    await projector.sheet(film)
    const size = stage.renderer.getSize(new THREE.Vector2())
    expect([size.x, size.y, canvas.width, canvas.height, stage.renderer.getPixelRatio()]).toEqual([
      400, 300, 800, 600, 2,
    ])
    projector.dispose()
    stage.dispose()
  }))

test('Stage.shoot and Projector.sheet never allocate an oversized high-DPI framebuffer', () =>
  onScreen(async () => {
    Object.defineProperty(globalThis, 'devicePixelRatio', { value: 2, configurable: true, writable: true })
    const house = testHouse('en')
    const stage = new Stage(house)
    const canvas = stage.renderer.domElement as unknown as Element
    const buffers: [number, number][] = []
    const setSize = stage.renderer.setSize.bind(stage.renderer)
    stage.renderer.setSize = (w, h, updateStyle) => {
      setSize(w, h, updateStyle)
      buffers.push([canvas.width, canvas.height])
    }
    stage.renderer.setSize(400, 300)
    buffers.length = 0

    stage.shoot({ width: 1024, height: 768, target: { view: 'outside' } })
    expect(Math.max(...buffers.map(([w, h]) => w * h))).toBe(1024 * 768)
    expect([canvas.width, canvas.height, stage.renderer.getPixelRatio()]).toEqual([800, 600, 2])

    buffers.length = 0
    const container = new Element()
    const projector = new Projector(stage, {
      container: container as unknown as HTMLElement,
      draw: () => {},
      restore: () => stage.renderer.setSize(400, 300),
    })
    const film = readFilm(
      house,
      [
        [
          { focus: 'house', from: 'south' },
          { orbit: 40, seconds: 3 },
        ],
      ],
      {},
    )
    await projector.sheet(film)
    expect(Math.max(...buffers.map(([w, h]) => w * h))).toBeLessThanOrEqual(1280 * 720)
    expect([canvas.width, canvas.height, stage.renderer.getPixelRatio()]).toEqual([800, 600, 2])

    projector.dispose()
    stage.dispose()
  }))

test('HouseView ticks without reading container layout size each frame', () =>
  onScreen(({ tick }) => {
    const create = document.createElement.bind(document)
    const patch = (el: Element) => {
      ;(el as unknown as { replaceChildren: (...a: unknown[]) => void }).replaceChildren = (...all) => {
        el.children = all
      }
      return el
    }
    const prevCreate = document.createElement
    const prevMatch = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
    document.createElement = ((tag: string) =>
      patch(create(tag) as unknown as Element)) as typeof document.createElement
    Object.defineProperty(globalThis, 'matchMedia', { value: () => ({ matches: false }), configurable: true })
    try {
      let [widthReads, heightReads] = [0, 0]
      const container = patch(new Element())
      Object.defineProperty(container, 'clientWidth', { get: () => (widthReads++, 800) })
      Object.defineProperty(container, 'clientHeight', { get: () => (heightReads++, 600) })
      const view = new HouseView(container as unknown as HTMLElement, testHouse('en'))
      widthReads = heightReads = 0
      for (let i = 0; i < 10; i++) {
        view.draw()
        tick()
      }
      expect([widthReads, heightReads]).toEqual([0, 0])
      view.dispose()
    } finally {
      document.createElement = prevCreate
      if (prevMatch) Object.defineProperty(globalThis, 'matchMedia', prevMatch)
      else Reflect.deleteProperty(globalThis, 'matchMedia')
    }
  }))
test('stillsOf, DARK, isDark and sheet() report dark stills with their shot and time', () =>
  onScreen(async () => {
    const house = testHouse('en')
    const film = readFilm(house, [
      [
        { focus: 'house', from: 'south' },
        { orbit: 60, seconds: 6 },
      ],
      [{ at: 'hall', seconds: 2 }],
    ])
    const rehearsal = rehearse(house, film)
    const stills = stillsOf(rehearsal)
    // Shot 1 has a long way (> 4.5 s) so it includes its midpoint; shot 2 holds long enough for its end.
    expect(stills).toEqual([
      { name: '1.1', shot: 0, time: 0 },
      { name: '1.1+', shot: 0, time: 3 },
      { name: '1.2', shot: 0, time: 6 },
      { name: '2.1', shot: 1, time: 6 },
      { name: '2.1+', shot: 1, time: 7.95 },
    ])
    expect(DARK).toBe(0.07)
    const fill = (v: number) => Uint8Array.from({ length: 4 * 37 }, (_, i) => (i % 4 === 3 ? 255 : v))
    expect(isDark(fill(0))).toBe(true)
    expect(isDark(fill(17))).toBe(true)
    expect(isDark(new Uint8ClampedArray(fill(18)))).toBe(false)

    const stage = new Stage(house)
    const container = new Element() as unknown as HTMLElement
    const projector = new Projector(stage, { container, draw: () => {}, restore: () => {} })
    const sheet = await projector.sheet(film)
    // The mock canvas returns black pixels, so every still is dark and carries its name, shot and time.
    expect(sheet.dark).toEqual(stills)
    projector.dispose()
    stage.dispose()
  }))

test('a film gives back all it has drawn, also bulbs it has built itself', () =>
  onScreen(({ cards }) => {
    const tree = { id: 'tree', type: 'christmastree', floor: 'ground', position: [3, 3], rotation: 0 } as HouseObject
    const base = testHouse('en')
    const stage = new Stage({ ...base, objects: [{ ...tree, floor: base.floors[0]!.id, on: false }] })
    const container = new Element() as unknown as HTMLElement
    const projector = new Projector(stage, { container, draw: () => {}, restore: () => {} })
    const buffers = () => cards()[0]!.held.get('Buffer')!.size
    const play = (to: boolean) => {
      const things = [{ what: 'tree', keys: [{ on: false }, { on: to, seconds: 1 }] }]
      projector.load(readFilm(stage.house, [[{ focus: 'tree', from: 'south' }, { seconds: 2 }]], { things }))
      projector.forget()
      return buffers()
    }
    // What stays after the first ones belongs to the house on view.
    play(true)
    const after = play(true)
    expect([play(true), play(true)]).toEqual([after, after])
    projector.dispose()
    stage.dispose()
  }))

test('a picture that fails while the shadows are drawn leaves the stage as it was', () =>
  onScreen(() => {
    const house = testHouse('en')
    const stage = new Stage({ ...house, scene: { ...house.scene, sun: { month: 6, hour: 12 } } })
    const camera = new THREE.PerspectiveCamera()
    const target = { view: house.floors[0]!.id }
    stage.show(target)
    const seen = () => stage.scene.children.map(({ visible }) => visible)
    stage.render(camera)
    const before = seen()
    const scissor = spyOn(stage.renderer, 'setScissorTest')
    const render = spyOn(stage.renderer, 'render').mockImplementationOnce(() => {
      throw new Error('the card is gone')
    })
    stage.shade()
    expect(() => stage.render(camera)).toThrow('the card is gone')
    expect(scissor.mock.calls.map(([on]) => on)).toEqual([true, false])
    expect(seen()).toEqual(before)
    render.mockRestore()
    stage.dispose()
  }))
