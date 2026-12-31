import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject, buildScenery, disposeBuilt, loadModel, MaterialLibrary, modelAs } from '../src/build/index'
import { letGo } from '../src/build/shared'
import { objectSize } from '../src/house/catalog'
import { checkHouse } from '../src/house/check'
import { fileProblems, filesOf } from '../src/house/files'
import { LARGEST_MODEL, readModel, sizeFault } from '../src/house/model'
import { ModelError, type ModelProblemKind } from '../src/house/problem'
import { quantities } from '../src/house/quantities'
import { liftOf } from '../src/house/rests'
import type { House, HouseObject } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { exampleHouse } from '../src/example'
import { editWithProps } from '../src/props/edit'
import { fillModels, fillProps, freezeHouse } from '../src/props/fill'
import { growScenery } from '../src/scenery/index'
import { glbOf, type GlbBox, tableGlb } from './glb'

const files = { 'table.glb': tableGlb() }
const table = (more: Partial<HouseObject> = {}): HouseObject => {
  return { id: 'table', type: 'custom', from: 'table.glb', floor: 'ground', position: [3, 3], rotation: 0, ...more }
}
const house = (...objects: HouseObject[]): House => ({ ...exampleHouse(), objects })
const one: GlbBox[] = [{ name: 'box', size: [1, 1, 1], at: [0, 0, 0] }]
const wordsOf = (bytes: Uint8Array) =>
  new TextDecoder()
    .decode(bytes)
    .slice(20)
    .split('BIN')[0]!
    .replace(/[^}]*$/, '')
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

  test('what is wrong is data, too: a host has words of its own', async () => {
    const { problems } = await fillProps(house(table({ options: { scale: 0.5 } })), { 'table.glb': tableGlb(100) })
    expect(problems[0]!.model).toEqual({
      kind: 'size',
      longest: expect.closeTo(80),
      fits: [
        { scale: 0.005, longest: expect.closeTo(0.8) },
        { scale: 0.0127, longest: expect.closeTo(2.032) },
      ],
    })
    // Whoever says how large it is has said it.
    expect(
      (await fillProps(house(table({ size: [1.6, 0.9, 0.75] })), { 'table.glb': tableGlb(100) })).problems,
    ).toEqual([])
    const kindOf = (bytes: Uint8Array) => {
      try {
        readModel(bytes)
      } catch (error) {
        return error instanceof ModelError ? error.kind : error
      }
      return undefined
    }
    const skins = [{ joints: [0] }]
    const all: [Uint8Array, ModelProblemKind][] = [
      [new Uint8Array(100), 'other'],
      [files['table.glb'].slice(0, 300), 'broken'],
      [glbOf(one, { accessors: [] }), 'broken'],
      [new Uint8Array(LARGEST_MODEL + 1), 'large'],
      [glbOf(one, { images: [{ uri: 'wood.png' }] }), 'apart'],
      [glbOf(one, { skins }), 'moving'],
      [glbOf(one, { extensionsUsed: ['EXT_mesh_gpu_instancing'] }), 'unread'],
    ]
    for (const [bytes, kind] of all) {
      expect(kindOf(bytes)).toBe(kind)
      const [problem] = checkHouse(house(table()), { files: { 'table.glb': bytes }, placement: false })
      expect(problem!.model).toEqual({ kind })
    }
    expect((await fillProps(house(table()), {})).problems[0]!.model).toEqual({ kind: 'missing' })
  })

  test('without waiting, where only models are named', async () => {
    const written = house(table({ options: { turn: 90 } }), table({ id: 'big', options: { scale: 20 } }))
    const now = fillModels(written, files)
    const later = await fillProps(written, files)
    expect([now.house, now.problems]).toEqual([later.house, later.problems])
    // Sizes are remembered by the list of parts.
    expect(fillModels(written, files).house.objects[0]!.parts).toBe(now.house.objects[0]!.parts!)
    const store = new HouseStore({ original: written })
    const item = { id: 'lamp', type: 'candles', place: { on: 'table' } }
    store.edit([{ op: 'add', to: 'objects', item }], 'Lamp', undefined, undefined, { props: now.of })
    const { house: full } = fillModels(store.house, files)
    expect(liftOf(full, full.objects.at(-1)!)).toBeCloseTo(0.75)
    // A program is no model: it is told, and the house still stands.
    const other = house(table(), table({ id: 'chair', from: 'chair.prop.ts' }))
    other.floors[0]!.rooms[0]!.from = 'living'
    expect(
      fillModels(other, files).problems.map(({ id, message }) => [id, message.includes('fillProps runs it')]),
    ).toEqual([
      ['chair', true],
      ['room', true],
    ])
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

  test('a program can not put one on its piece, whichever of the two comes first', async () => {
    const desk = `export default () => ({ parts: [part('top', { shape: 'box', size: [1, 1, 0.1], surface: 'wood' }), put('small', { from: 'table.glb', at: [0, 0, 0.1] })] })`
    const all = { ...files, 'desk.prop.ts': desk }
    const two = [table(), table({ id: 'desk', from: 'desk.prop.ts' })]
    for (const order of [two, two.toReversed()]) {
      const { house: full, problems } = await fillProps(house(...order), all)
      expect(problems.map(({ id }) => id)).toEqual(['desk'])
      expect(problems[0]!.message).toContain('only a thing of the house can name one')
      expect(full.objects.map(({ id, parts }) => [id, parts?.length]).sort()).toEqual([
        ['desk', 1],
        ['table', 1],
      ])
    }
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

  test('what is packed is measured before anybody unpacks it', () => {
    const packed = (count: number) => ({
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 288 },
        { buffer: 0, byteOffset: 288, byteLength: 72 },
        { buffer: 1, byteLength: 12, extensions: { EXT_meshopt_compression: { buffer: 0, byteStride: 12, count } } },
      ],
    })
    expect(wrongWith(glbOf(one, packed(100)))).toBeUndefined()
    expect(wrongWith(glbOf(one, packed(1e9)))).toContain('MB of shapes, at most 200')
  })

  test('a picture nobody can measure is no small one', () => {
    const start = (...bytes: number[]) => ({
      images: [{ bufferView: 2 }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 288 },
        { buffer: 0, byteOffset: 288, byteLength: 72 },
        { buffer: 0, byteOffset: 360, byteLength: bytes.length },
      ],
    })
    const withPicture = (...bytes: number[]) => {
      const file = glbOf(one, start(...bytes), bytes)
      return wrongWith(file)
    }
    const png = (side: number) => [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...[side, side].flatMap((n) => [0, 0, n >> 8, n & 255]), ...Array<number>(8).fill(0)] // prettier-ignore
    const ktx2 = (side: number) => [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 13, 10, 26, 10, 0, 0, 0, 0, 1, 0, 0, 0, ...[side, side].flatMap((n) => [n & 255, n >> 8, 0, 0]), 0, 0, 0, 0] // prettier-ignore
    const avif = [0, 0, 0, 28, ...new TextEncoder().encode('ftypavif'), ...Array<number>(28).fill(0)]
    for (const picture of [png, ktx2]) {
      expect(withPicture(...picture(1024))).toBeUndefined()
      expect(withPicture(...picture(9000))).toContain('has a picture of 9000 pixels')
    }
    expect(withPicture(...avif)).toContain('gltf-transform webp')
    const four = { ...start(...png(8000)), images: Array(4).fill({ bufferView: 2 }) }
    expect(wrongWith(glbOf(one, four, png(8000)))).toContain('256 million pixels together')
    expect(wrongWith(glbOf(one, { images: [{ uri: 'data:image/png;base64,iVBORw0KGgo=' }] }))).toContain('as text')
  })

  test('what is measured otherwise than it is drawn is refused, with what to do', () => {
    const [shape] = [{ attributes: { POSITION: 1 }, indices: 0 }]
    const drawnAs = (primitive: object, more = {}) =>
      glbOf(one, { meshes: [{ primitives: [{ ...shape, ...primitive }] }], ...more })
    expect(wrongWith(drawnAs({}))).toBeUndefined()
    for (const mode of [5, 6]) expect(wrongWith(drawnAs({ mode }))).toContain('gltf-transform optimize')
    expect(wrongWith(drawnAs({ mode: 1 }))).toContain('lines or points')
    expect(wrongWith(drawnAs({ targets: [{ POSITION: 1 }] }))).toContain('morph targets')
    expect(wrongWith(drawnAs({}, { skins: [{ joints: [0] }] }))).toContain('a skeleton')
    expect(wrongWith(drawnAs({}, { extensionsUsed: ['EXT_mesh_gpu_instancing'] }))).toContain('instances')
  })

  test('no other file is ever asked for', () => {
    expect(wrongWith(glbOf(one, { images: [{ uri: 'https://example.com/a.png' }] }))).toContain('needs another file')
    expect(wrongWith(glbOf(one, { buffers: [{ uri: '../secret.bin', byteLength: 4 }] }))).toContain('"../secret.bin"')
  })

  test('numbers that lie lead nowhere', () => {
    expect(wrongWith(glbOf(one, { nodes: [{ children: [0] }], scenes: [{ nodes: [0] }] }))).toContain('no tree')
    expect(wrongWith(glbOf(one, { accessors: [] }))).toBe('is broken')
    const far = { bufferView: 0, componentType: 5126, count: 5000, type: 'VEC3' }
    expect(wrongWith(glbOf(one, { accessors: [far, { ...far, componentType: 9 }] }))).toContain('that glTF has not')
    expect(wrongWith(glbOf(one, { accessors: [far, far] }))).toContain('go on behind its end')
    expect(wrongWith(glbOf(one, { accessors: [{ ...far, count: 6e7 }, far] }))).toContain('MB of shapes')
    expect(wrongWith(glbOf(one, { accessors: [far, { ...far, count: -3 }] }))).toContain('lists without a length')
    expect(wrongWith(new Uint8Array(LARGEST_MODEL + 1))).toContain('is too large: 50.0 MB')
  })

  /** The two views of a box, and what else is said of them. */
  const views = (points: object, ...more: object[]) => ({
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 288, ...points },
      { buffer: 0, byteOffset: 288, byteLength: 72 },
      ...more,
    ],
  })
  const { accessors } = JSON.parse(wordsOf(glbOf(one))) as { accessors: object[] }

  test('no length that is none gets past the most it may unpack', () => {
    const packed = (lies: object) =>
      wrongWith(glbOf(one, views({}, { buffer: 1, byteLength: 12, extensions: { EXT_meshopt_compression: lies } })))
    expect(packed({ count: 1e9, byteStride: 12 })).toContain('MB of shapes')
    for (const lies of [
      { count: 'bad', byteStride: 1 },
      { count: -1e9, byteStride: 12 },
      { count: 9, byteStride: 0.5 },
    ])
      expect(packed(lies)).toContain('packed lists without a length')
    // Names that every object has.
    for (const odd of [{ componentType: 'valueOf' }, { type: 'constructor' }])
      expect(wrongWith(glbOf(one, { accessors: [...accessors, { ...accessors[1], count: 1e9, ...odd }] }))).toContain(
        'that glTF has not',
      )
  })

  test('points as far apart as they are long, or further', () => {
    const many = { accessors: [accessors[0], { ...accessors[1], count: 50_000 }] }
    for (const byteStride of [0, 8, -12, 12.5, '12'])
      expect(wrongWith(glbOf(one, { ...many, ...views({ byteStride }) }))).toContain('byteStride')
    expect(wrongWith(glbOf(one, views({ byteStride: 12 })))).toBeUndefined()
    // Every second one: half as many, the last of them without its gap.
    const half = { accessors: [accessors[0], { ...accessors[1], count: 12 }] }
    expect(wrongWith(glbOf(one, { ...half, ...views({ byteStride: 24, byteLength: 276 }) }))).toBeUndefined()
    expect(wrongWith(glbOf(one, { ...half, ...views({ byteStride: 28 }) }))).toContain('go on behind its end')
  })

  test('one without a gap behind its last point is shown, also where its points are the last of the file', async () => {
    const points = new Uint8Array(12 * 24 - 12)
    const view = new DataView(points.buffer)
    for (let i = 0; i < 12; i++)
      for (const [k, on] of [i & 1, i & 2, i & 4].entries()) view.setFloat32(i * 24 + k * 4, on ? 0.5 : -0.5, true)
    const last = { ...accessors[1], bufferView: 2, count: 12 }
    const file = glbOf(
      one,
      {
        accessors: [{ ...accessors[0], count: 6 }, last],
        ...views({}, { buffer: 0, byteOffset: 360, byteLength: points.length, byteStride: 24 }),
      },
      [...points],
    )
    const model = await loadModel(file)
    expect(builtSize(model).size).toEqual([1, 1, 1])
    // One that lacks a whole point stays broken, whatever comes behind it.
    const normals = { ...accessors[1], bufferView: 2, count: 24 }
    const short = glbOf(one, {
      accessors: [...accessors, normals],
      meshes: [{ primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0 }] }],
      ...views({}, { buffer: 0, byteOffset: 0, byteLength: 23 * 12, byteStride: 12 }),
    })
    await expect(loadModel(short)).rejects.toThrow("can't be shown")
  })

  test('nothing but the bytes of the file is read, also where they lie in a larger buffer', () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0x23, 0x28, 0, 0, 0x23, 0x28, ...Array<number>(8).fill(0)] // prettier-ignore
    /** The file between two foreign pictures of 9000 pixels. */
    const between = (file: Uint8Array) => {
      const all = new Uint8Array(file.length + 2 * png.length)
      all.set(png)
      all.set(file, png.length)
      all.set(png, png.length + file.length)
      return all.subarray(png.length, png.length + file.length)
    }
    const file = glbOf(one)
    expect(readModel(between(file))).toEqual(readModel(file))
    const changed = (at: number, value: number, from = file) => {
      const bytes = from.slice()
      new DataView(bytes.buffer).setUint32(at, value, true)
      return between(bytes)
    }
    const end = 20 + new DataView(file.buffer).getUint32(12, true)
    const long = file.length - end - 8
    expect(wrongWith(changed(end, long + 4))).toContain('its data goes on behind its end')
    expect(wrongWith(changed(12, file.length))).toContain('its JSON goes on behind its end')
    // It ends where it says so, whatever comes behind that.
    expect(wrongWith(changed(8, file.length - 4))).toContain('its data goes on behind its end')
    expect(wrongWith(changed(8, 40))).toContain('its JSON goes on behind its end')
    expect(wrongWith(changed(16, 0x004e4942))).toContain('does not begin with its JSON')
    // What is no BIN is passed over, and then its shapes are nowhere.
    expect(wrongWith(changed(end + 4, 0x21212121))).toContain('not within its data')
    const picture = (view: object) =>
      wrongWith(between(glbOf(one, { ...views({}, { buffer: 0, ...view }), images: [{ bufferView: 2 }] })))
    const foreign = [
      { byteOffset: 360, byteLength: 32 },
      { byteOffset: -8, byteLength: 32 },
      { byteOffset: 0, byteLength: -1 },
      { byteOffset: 360 },
      { byteOffset: 0.5, byteLength: 32 },
    ]
    for (const view of foreign) expect(picture(view)).toContain('not within its data')
    for (const points of [{ byteOffset: -12 }, { byteOffset: 400 }, { byteLength: 1e6 }])
      expect(wrongWith(between(glbOf(one, views(points))))).toContain('not within its data')
    for (const byteOffset of [-12, 0.5, 12])
      expect(wrongWith(between(glbOf(one, { accessors: [accessors[0], { ...accessors[1], byteOffset }] })))).toContain(
        'go on behind its end',
      )
  })

  test('one mesh in very many places is counted before it is unfolded', () => {
    const shape = { attributes: { POSITION: 1 }, indices: 0 }
    const spread = (nodes: number, shapes: number, more = {}) =>
      wrongWith(
        glbOf(one, {
          nodes: Array(nodes).fill({ mesh: 0 }),
          scenes: [{ nodes: [...Array(nodes).keys()] }],
          meshes: [{ primitives: Array(shapes).fill(shape) }],
          ...more,
        }),
      )
    expect(spread(100, 100)).toBeUndefined()
    // 1.6 billion of them, in 1.5 MB.
    expect(spread(40_000, 40_000)).toContain('has more than 10000 shapes')
    // Few triangles, but each time all points of a long list.
    const long = 30_000
    const accessors = [
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      { bufferView: 0, componentType: 5126, count: long, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] },
    ]
    const bufferViews = [
      { buffer: 0, byteOffset: 0, byteLength: long * 12 },
      { buffer: 0, byteOffset: 288, byteLength: 72 },
    ]
    const points = (nodes: number) =>
      wrongWith(
        glbOf(
          one,
          {
            nodes: Array(nodes).fill({ mesh: 0 }),
            scenes: [{ nodes: [...Array(nodes).keys()] }],
            meshes: [{ primitives: [shape] }],
            accessors,
            bufferViews,
          },
          Array(long * 12).fill(0),
        ),
      )
    expect(points(3)).toBeUndefined()
    expect(points(1000)).toContain('has 30 million points to look at')
  })

  test('many views of the same bytes are as many copies', () => {
    const bytes = 1_000_000
    const over = (count: number) => {
      const more = Array.from({ length: count }, () => ({ buffer: 0, byteOffset: 0, byteLength: bytes }))
      return wrongWith(glbOf(one, views({}, ...more), Array(bytes).fill(0)))
    }
    expect(over(10)).toBeUndefined()
    expect(over(300)).toContain('has 300 MB of shapes')
    // Also one that nothing here reads.
    expect(wrongWith(glbOf(one, views({}, { buffer: 0, byteLength: -1e9 })))).toContain('not within its data')
  })

  test('it may have no data at all, and more behind its end', () => {
    const file = glbOf(one, { nodes: [], scenes: [{ nodes: [] }], accessors: [], bufferViews: [] })
    const end = 20 + new DataView(file.buffer).getUint32(12, true)
    const alone = file.slice(0, end)
    new DataView(alone.buffer).setUint32(8, end, true)
    expect(wrongWith(alone)).toContain('has no triangles')
    const whole = files['table.glb']
    const behind = new Uint8Array(whole.length + 6)
    behind.set(whole)
    expect(readModel(behind)).toEqual(readModel(whole))
    for (const words of ['null', '[]', '"glTF"']) {
      const odd = new Uint8Array(28).fill(0x20)
      odd.set(whole.slice(0, 20))
      odd.set(new TextEncoder().encode(words), 20)
      new DataView(odd.buffer).setUint32(8, 28, true)
      new DataView(odd.buffer).setUint32(12, 8, true)
      expect(wrongWith(odd)).toContain('no JSON object')
    }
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

  test('only its scene is read: what else is in the file is neither measured nor drawn', async () => {
    const more = {
      scenes: [{ nodes: [0] }, { nodes: [1] }],
      nodes: [{ mesh: 0 }, { mesh: 0, translation: [50, 0, 0] }],
      animations: [{ channels: [{ sampler: 9, target: { node: 1, path: 'scale' } }], samplers: [] }],
    }
    const { after, library } = await drawn({}, glbOf(one, more))
    expect(library.modelProblems.size).toBe(0)
    expect(builtSize(after).size).toEqual([1, 1, 1])
  })

  test('a file whose numbers are not true is told, not squeezed', async () => {
    const lying = { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] }
    const facts = { size: [1, 1, 1] as [number, number, number], exact: true, triangles: 12, color: '#ffffff' }
    expect(sizeFault(facts, [1, 1, 1.005])).toBeUndefined()
    expect(sizeFault(facts, [1, 1, 1.5])).toContain('is 1 x 1 x 1 m by its own numbers, but 1 x 1 x 1.5 m')
    expect(sizeFault(facts, [1, 1, 0.8])).toContain('gltf-transform optimize')
    // Packed and turned, the box around it is larger than it is.
    expect(sizeFault({ ...facts, exact: false }, [1, 1, 0.8])).toBeUndefined()
    // Points that are read count, whatever the file says of them.
    const { accessors } = JSON.parse(wordsOf(glbOf(one))) as { accessors: object[] }
    const { after } = await drawn(
      {},
      glbOf([{ ...one[0]!, size: [2, 1, 1] }], { accessors: [accessors[0], { ...accessors[1], ...lying }] }),
    )
    expect(builtSize(after).size).toEqual([2, 1, 1])
  })

  test('the shapes of a model that a host has read itself stay, too, when one copy goes', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const model = new THREE.Group().add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()))
    let gone = 0
    geometry.addEventListener('dispose', () => gone++)
    const [first] = [modelAs(model, [1, 1, 1]), modelAs(model, [2, 1, 1])]
    disposeBuilt(first)
    expect(gone).toBe(0)
  })

  test('one of two is taken away, and the other keeps its shapes; the last look at them is that of the library', async () => {
    const { after, library } = await drawn({})
    const { geometry } = shapes(after)[0]!
    let gone = 0
    geometry.addEventListener('dispose', () => gone++)
    letGo(geometry)
    expect(gone).toBe(0)
    disposeBuilt(after)
    expect(gone).toBe(0)
    library.dispose()
    expect(gone).toBe(1)
  })

  test('one whose file is taken away is there as long as it may still be on view, and gone with the next files', async () => {
    const { after, library } = await drawn({})
    let gone = 0
    for (const { geometry } of shapes(after)) geometry.addEventListener('dispose', () => gone++)
    library.setFiles({ 'table.glb': null })
    // A host may draw the old one until the new one is built.
    expect(gone).toBe(0)
    library.setFiles({ 'other.glb': files['table.glb'] })
    expect(gone).toBe(5)
    // Once: what is gone doesn't go again with the library.
    library.dispose()
    expect(gone).toBe(5)
  })

  test('one whose file is replaced goes when the new one is asked for', async () => {
    const { after, library } = await drawn({})
    let gone = 0
    for (const { geometry } of shapes(after)) geometry.addEventListener('dispose', () => gone++)
    library.setFiles({ 'table.glb': glbOf(one) })
    expect(gone).toBe(0)
    expect(library.model('table.glb')).toBeUndefined()
    expect(gone).toBe(5)
  })

  test('a host may go on writing into the files it made the library with: they count from the next setFiles on', async () => {
    const own: Record<string, Uint8Array> = { ...files }
    const library = new MaterialLibrary(undefined, own)
    library.model('table.glb')
    await library.loaded()
    const [model, { revision }] = [library.model('table.glb'), library]
    own['table.glb'] = glbOf(one)
    expect(library.model('table.glb')).toBe(model)
    library.setFiles(own)
    expect(library.revision).toBeGreaterThan(revision)
  })

  test('one that is taken away while it is unpacked never comes, nor does what was wrong with it stay', async () => {
    const library = new MaterialLibrary(undefined, files)
    let came = 0
    library.onModel = () => came++
    library.model('table.glb')
    library.setFiles({ 'table.glb': null })
    await library.loaded()
    expect([came, library.model('table.glb')]).toEqual([0, undefined])
    library.setFiles({ 'table.glb': new Uint8Array(40) })
    library.model('table.glb')
    await library.loaded()
    expect(library.modelProblems.size).toBe(1)
    library.setFiles({ 'table.glb': null })
    expect(library.modelProblems.size).toBe(0)
  })

  test('a village has the model once it is there, and before that a box', async () => {
    const { grown } = await growScenery({ seed: 7, style: 'log', village: { houses: 2, ways: ['Mill Lane'] } })
    const [first] = grown!.houses
    const { house: full } = await fillProps(house(table({ floor: undefined })), files)
    first!.house.objects.push({ ...full.objects[0]!, id: 'model' })
    const library = new MaterialLibrary(undefined, files)
    const colors = ({ group }: { group: THREE.Object3D }) =>
      shapes(group).filter(({ material }) => (material as THREE.Material).name === '').length
    const before = buildScenery(grown!, library)
    const [revision, count] = [library.revision, colors(before)]
    await library.loaded()
    expect(library.revision).toBeGreaterThan(revision)
    const after = buildScenery(grown!, library)
    expect(colors(after)).toBeGreaterThan(count)
    before.dispose()
    after.dispose()
    library.dispose()
  }, 30_000)

  test('its front is where glTF has it, and turns against the clock', () => {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0.9, 0, 0))
    const model = new THREE.Group().add(mark)
    const middle = (turn: number) => new THREE.Box3().setFromObject(modelAs(model, [1, 1, 1], turn), true)
    // What is to the right of who looks at it goes to the back.
    expect(middle(90).getCenter(new THREE.Vector3()).z).toBeCloseTo(-0.9)
  })

  test('what is measured but not taken by three.js stays a box, and says so', async () => {
    // Its normals, which nothing is measured by, go on behind the end.
    const { accessors } = JSON.parse(wordsOf(glbOf(one))) as { accessors: object[] }
    const more = {
      accessors: [...accessors, { ...accessors[1], count: 1000 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0 }] }],
    }
    const { library } = await drawn({}, glbOf(one, more))
    expect(library.modelProblems.get('table.glb')).toMatchObject({
      kind: 'broken',
      message: expect.stringContaining("can't be shown"),
    })
  })

  test('without the decoder it needs it stays a box, and says why', async () => {
    const required = ['KHR_draco_mesh_compression']
    const { after, library } = await drawn({}, glbOf(one, { extensionsUsed: required, extensionsRequired: required }))
    expect(shapes(after)).toHaveLength(1)
    expect(library.modelProblems.get('table.glb')).toMatchObject({
      kind: 'packed',
      message: expect.stringContaining('is packed with Draco'),
    })
  })
})
