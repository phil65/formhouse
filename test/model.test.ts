import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject, MaterialLibrary, modelAs } from '../src/build/index'
import { objectSize } from '../src/house/catalog'
import { checkHouse } from '../src/house/check'
import { fileProblems, filesOf } from '../src/house/files'
import { LARGEST_MODEL, readModel } from '../src/house/model'
import { quantities } from '../src/house/quantities'
import { liftOf } from '../src/house/rests'
import type { House, HouseObject } from '../src/house/schema'
import { exampleHouse } from '../src/example'
import { editWithProps } from '../src/props/edit'
import { fillProps, freezeHouse } from '../src/props/fill'
import { glbOf, type GlbBox, tableGlb } from './glb'

const files = { 'table.glb': tableGlb() }
const table = (more: Partial<HouseObject> = {}): HouseObject => {
  return { id: 'table', type: 'custom', from: 'table.glb', floor: 'ground', position: [3, 3], rotation: 0, ...more }
}
const house = (...objects: HouseObject[]): House => ({ ...exampleHouse(), objects })
const one: GlbBox[] = [{ name: 'box', size: [1, 1, 1], at: [0, 0, 0] }]
const wrongWith = (bytes: Uint8Array) => {
  try {
    readModel(bytes)
  } catch (error) {
    return (error as Error).message
  }
  return undefined
}
/** Width, depth and height of what was built, and its lowest point. */
function builtSize(group: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(group, true)
  const [x, y, z] = box.getSize(new THREE.Vector3()).toArray()
  return { size: [x, z, y].map((n) => Math.round(n! * 1000) / 1000), low: Math.round(box.min.y * 1000) / 1000 + 0 }
}

describe('a model is a piece as large as its file says', () => {
  test('its file is asked for as a model', () => {
    expect(filesOf(house(table())).map(({ name, kind }) => [name, kind])).toEqual([['table.glb', 'model']])
  })

  test('size, color, triangles', async () => {
    const { size, color, triangles } = readModel(files['table.glb'])
    expect(size.map((n) => Math.round(n * 1000) / 1000)).toEqual([1.6, 0.9, 0.75])
    expect([color, triangles]).toEqual(['#956c45', 60])
    const { house: full, problems, of } = await fillProps(house(table()), files)
    expect(problems).toEqual([])
    expect(objectSize(full.objects[0]!).map((n) => Math.round(n * 1000) / 1000)).toEqual([1.6, 0.9, 0.75])
    expect(of(full.objects[0]!)!.controls.map(({ name, value }) => [name, value])).toEqual([
      ['turn', 0],
      ['scale', 1],
    ])
  })

  test('turned by a quarter it is as wide as it was deep', async () => {
    const { house: full } = await fillProps(house(table({ options: { turn: 90 } })), files)
    expect(objectSize(full.objects[0]!)[0]).toBeCloseTo(0.9)
  })

  test('one in centimetres is told, with the factor, and nothing is guessed', async () => {
    const big = { 'table.glb': tableGlb(100) }
    const { house: full, problems } = await fillProps(house(table()), big)
    expect(objectSize(full.objects[0]!)[0]).toBeCloseTo(160)
    expect(problems).toMatchObject([{ severity: 'warning', id: 'table', path: ['objects', 0, 'from'] }])
    expect(problems[0]!.message).toBe(
      'object "table": the file "table.glb" is 160 m long, so it is hardly in metres; set options.scale: 0.01 (centimetres) makes it 1.6 m',
    )
    const fixed = await fillProps(house(table({ options: { scale: 0.01 } })), big)
    expect(fixed.problems).toEqual([])
    expect(objectSize(fixed.house.objects[0]!)[0]).toBeCloseTo(1.6)
  })

  test('an option it does not have is an error', async () => {
    const { problems } = await fillProps(house(table({ options: { width: 2 } })), files)
    expect(problems[0]).toMatchObject({ severity: 'error', path: ['objects', 0, 'options', 'width'] })
  })
})

describe('the checks take it for a box', () => {
  test('it blocks a door, and things stand on it', async () => {
    const written = house()
    const door = written.floors[0]!.walls.flatMap(({ openings }) => openings).find(({ id }) => id === 'front-door')!
    expect(door).toBeDefined()
    const read = (name: string) => files[name as keyof typeof files]
    const vase: Partial<HouseObject> = {
      id: 'vase',
      type: 'candles',
      floor: 'ground',
      position: [3, 3],
      stands: 'table',
    }
    const { house: next } = await editWithProps(
      written,
      [
        { op: 'add', to: 'objects', item: table() },
        { op: 'add', to: 'objects', item: vase },
      ],
      read,
    )
    const { house: full, of } = await fillProps(next, files)
    expect(liftOf(full, full.objects[1]!)).toBeCloseTo(0.75)
    const at = checkHouse(house(table({ position: [2, 0.6] })), { files, props: of }).map(({ message }) => message)
    expect(at.join()).toContain('blocks the glass door front-door')
  })

  test('it is counted, by its product', async () => {
    const product = { brand: 'Acme', name: 'Fjord' }
    const { house: full } = await fillProps(house(table({ product }), table({ id: 'other', product })), files)
    expect(quantities(full).pieces).toMatchObject([{ from: 'table.glb', product, count: 2 }])
  })

  test('a frozen house still names it', async () => {
    const written = house(table())
    expect((await freezeHouse(written, files)).house.objects).toEqual(written.objects)
  })
})

describe('files from strangers', () => {
  test('what is wrong with them is told, and the house still stands', async () => {
    const broken = { 'table.glb': files['table.glb'].slice(0, 300) }
    expect(fileProblems(house(table()), broken)).toEqual([
      'object "table": the file "table.glb" is cut off: it says it is longer than it is',
    ])
    const { house: full, problems } = await fillProps(house(table()), broken)
    expect(problems).toMatchObject([{ severity: 'error', id: 'table' }])
    expect(objectSize(full.objects[0]!)).toEqual([0.5, 0.5, 0.5])
    expect(wrongWith(new TextEncoder().encode('<html>no model, but a page that says so</html>'))).toContain(
      'is no .glb',
    )
    expect(fileProblems(house(table()), { 'table.glb': 'text' })[0]).toContain('handed in as its bytes')
  })

  test('no other file is ever asked for', () => {
    expect(wrongWith(glbOf(one, { images: [{ uri: 'https://example.com/a.png' }] }))).toContain('needs another file')
    expect(wrongWith(glbOf(one, { buffers: [{ uri: '../secret.bin', byteLength: 4 }] }))).toContain('"../secret.bin"')
  })

  test('numbers that lie lead nowhere', () => {
    expect(wrongWith(glbOf(one, { nodes: [{ children: [0] }], scenes: [{ nodes: [0] }] }))).toContain('no tree')
    expect(wrongWith(glbOf(one, { accessors: [] }))).toBe('has no triangles: there is nothing to see in it')
    const far = { bufferView: 0, componentType: 5126, count: 5000, type: 'VEC3' }
    expect(wrongWith(glbOf(one, { accessors: [far, { ...far, componentType: 9 }] }))).toBe('is broken')
    expect(wrongWith(glbOf(one, { accessors: [far, far] }))).toContain('go on behind its end')
    expect(wrongWith(glbOf(one, { accessors: [{ ...far, count: 6e6 }] }))).toContain('too many points')
    expect(wrongWith(new Uint8Array(LARGEST_MODEL + 1))).toContain('is too large: 50.0 MB')
  })
})

describe('drawn', () => {
  const scene = exampleHouse().scene
  /** What stands there before and after the model has arrived. */
  async function drawn(object: Partial<HouseObject>, bytes = files['table.glb']) {
    const { house: full } = await fillProps(house(table(object)), { 'table.glb': bytes })
    const library = new MaterialLibrary(full, { 'table.glb': bytes })
    const build = () => buildObject(full.objects[0]!, library, scene)
    const before = build()
    await library.loaded()
    return { before, after: build(), again: build(), library }
  }
  const shapes = (group: THREE.Object3D) => {
    const all: THREE.Mesh[] = []
    group.traverse((node) => node instanceof THREE.Mesh && all.push(node))
    return all
  }

  test('a box until it is there, then itself, on the floor and in the middle; its copies share their shapes', async () => {
    const { before, after, again, library } = await drawn({})
    expect(shapes(before)).toHaveLength(1)
    expect(builtSize(before)).toEqual({ size: [1.6, 0.9, 0.75], low: 0 })
    expect(shapes(after)).toHaveLength(5)
    expect(builtSize(after)).toEqual({ size: [1.6, 0.9, 0.75], low: 0 })
    expect(shapes(again).map(({ geometry }) => geometry)).toEqual(shapes(after).map(({ geometry }) => geometry))
    let gone = 0
    for (const { geometry } of shapes(after)) geometry.addEventListener('dispose', () => gone++)
    library.dispose()
    expect(gone).toBe(5)
  })

  test('turned, scaled and stretched as the thing is', async () => {
    const { after } = await drawn({ options: { turn: 90, scale: 0.5 } })
    expect(builtSize(after)).toEqual({ size: [0.45, 0.8, 0.375], low: 0 })
    expect(builtSize((await drawn({ size: [2, 1, 1] })).after).size).toEqual([2, 1, 1])
  })

  test('its front is where glTF has it, and turns against the clock', () => {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0.9, 0, 0))
    const model = new THREE.Group().add(mark)
    model.userData.size = [2, 1, 2]
    const middle = (turn: number) => new THREE.Box3().setFromObject(modelAs(model, [2, 2, 1], turn), true)
    // What is to the right of who looks at it goes to the back.
    expect(middle(90).getCenter(new THREE.Vector3()).z).toBeCloseTo(-0.9)
  })

  test('without the decoder it needs it stays a box, and says why', async () => {
    const required = ['KHR_draco_mesh_compression']
    const { after, library } = await drawn({}, glbOf(one, { extensionsUsed: required, extensionsRequired: required }))
    expect(shapes(after)).toHaveLength(1)
    expect(library.modelProblems.get('table.glb')).toContain('is packed with Draco')
  })
})
