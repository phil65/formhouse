/** What only a renderer shows, with a card that draws nothing. */
import { expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import { Stage as Town } from '../demo/stage'
import { Walk } from '../demo/walk'
import { readFilm } from '../src/agent/films'
import { growScenery } from '../src/scenery/index'
import { PiecePictures } from '../src/view/piece-pictures'
import { Projector } from '../src/view/projector'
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
