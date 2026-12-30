/** What only a renderer shows, with a card that draws nothing. */
import { expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { Stage as Town } from '../demo/stage'
import { Walk } from '../demo/walk'
import { lettering } from '../src/build/lettering'
import { readFilm } from '../src/agent/films'
import { growScenery } from '../src/scenery/index'
import { PiecePictures } from '../src/view/piece-pictures'
import { rehearse } from '../src/house/film'
import { DARK, isDark, Projector, stillsOf } from '../src/view/index'
import { Stage } from '../src/view/stage'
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
    const letters = lettering('Bakery', '#222222')!.material
    const heard = () =>
      (letters as unknown as { _listeners?: { dispose?: unknown[] } })._listeners?.dispose?.length ?? 0
    const pictures = new PiecePictures()
    const size: [number, number, number] = [0.8, 0.01, 0.2]
    const piece = { type: 'custom', parts: [{ shape: 'text' as const, size, text: 'Bakery', surface: '#222222' }] }
    await pictures.sheet([{ piece, from: 'front', label: 'a' }])
    expect([cards().length, heard()]).toEqual([1, 1])
    await pictures.dispose()
    expect(heard()).toBe(0)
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
    expect(isDark(new Uint8Array([0, 0, 0, 255]))).toBe(true)
    expect(isDark(new Uint8Array([17, 17, 17, 255]))).toBe(true)
    expect(isDark(new Uint8ClampedArray([18, 18, 18, 255]))).toBe(false)
    expect(isDark(new Uint8Array(0))).toBe(true)

    const stage = new Stage(house)
    const container = new Element() as unknown as HTMLElement
    const projector = new Projector(stage, { container, draw: () => {}, restore: () => {} })
    const sheet = await projector.sheet(film)
    // The mock canvas returns black pixels, so every still is dark and carries its name, shot and time.
    expect(sheet.dark).toEqual(stills)
    projector.dispose()
    stage.dispose()
  }))
