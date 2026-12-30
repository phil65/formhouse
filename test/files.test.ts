import { describe, expect, test } from 'bun:test'
import type * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { createTools } from '../src/agent/tools'
import { systemPrompt } from '../src/agent/prompt'
import { applyOps } from '../src/house/edit'
import { fileProblems, type Files, filesOf, LARGEST_PHOTO, pictureIn, readFiles } from '../src/house/files'
import { pieceOf } from '../src/house/furniture'
import { bringPatterns, patternImage, svgOf } from '../src/house/pattern'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import { bench } from '../src/house/workshop'
import { exampleHouse } from '../src/example'
import { checkRoom, fillProps, freezeHouse, settleRooms } from '../src/props/fill'

const LOGO = '<svg viewBox="0 0 3 1"><rect width="3" height="1" fill="#c33"/></svg>'
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const NAME = '../brand/logo.svg'

function signed(image = NAME) {
  const house = exampleHouse()
  house.materials.logo = { image, size: [1.2, 0.4] }
  return applyOps(house, [
    {
      op: 'add',
      to: 'objects',
      item: { id: 'sign', type: 'picture', accent: 'logo', place: { room: 'room', against: 'north' } },
    },
  ]).house
}

/** A page that has nothing but pictures, which come when the test says so. */
function page() {
  const images: { src?: string; load: () => void; fail: () => void }[] = []
  const made = () => {
    const on: Record<string, () => void> = {}
    const image = {
      addEventListener: (type: string, done: () => void) => (on[type] = () => done.call(image)),
      removeEventListener: () => {},
      load: () => on.load!(),
      fail: () => on.error!(),
    }
    images.push(image)
    return image
  }
  Object.assign(globalThis, { document: { createElementNS: made } })
  return images
}

describe('files a house names', () => {
  test('are listed once, with what shows them', () => {
    const house = signed()
    house.materials.again = { image: NAME, size: [1, 1] }
    house.materials.data = { image: patternImage(LOGO), size: [1, 1] }
    house.floors[0]!.rooms[0]!.floor = 'again'
    // The id of its floor is not a surface.
    house.materials.ground = { image: 'photos/lawn.jpg', size: [2, 2] }
    expect(validateHouse(house)).toEqual([])
    expect(filesOf(house)).toEqual([
      {
        name: NAME,
        kind: 'picture',
        uses: [
          { where: 'material "logo"', path: ['materials', 'logo', 'image'], ids: ['sign'] },
          { where: 'material "again"', path: ['materials', 'again', 'image'], ids: [house.floors[0]!.rooms[0]!.id] },
        ],
      },
      {
        name: 'photos/lawn.jpg',
        kind: 'picture',
        uses: [{ where: 'material "ground"', path: ['materials', 'ground', 'image'], ids: [] }],
      },
    ])
  })

  test('a photo that only the building around a flat shows has the house as its user', () => {
    const house = signed()
    house.materials.facade = { image: 'photos/facade.jpg', size: [2, 2] }
    house.building = { storey: 0, storeys: 3, surface: 'facade' }
    expect(filesOf(house).at(-1)!.uses[0]!.ids).toEqual(['house'])
  })

  test('are read by the host; what is wrong points to the material, and the house stays as it was', async () => {
    const house = signed()
    const before = JSON.stringify(house)
    const problems = async (read: Parameters<typeof readFiles>[1]) => fileProblems(house, await readFiles(house, read))
    const says = (text: string) => [`material "logo": the file "${NAME}" ${text}`]
    expect(await problems((name, kind) => (name === NAME && kind === 'picture' ? LOGO : null))).toEqual([])
    expect(await problems(() => undefined)).toEqual(says('is missing'))
    expect(await problems(() => Promise.reject(new Error('no permission')))).toEqual(
      says("can't be read: no permission"),
    )
    expect(await problems(() => 'Dear customer,')).toEqual(
      says('is no picture: it takes SVG, JPEG, PNG, WebP, GIF and AVIF'),
    )
    expect(await problems(() => LOGO.replace('<rect', '<script/><rect'))).toEqual(says("can't be used: no <script>"))
    expect(await problems(() => '<svg/>')).toEqual(says("can't be used: it must be one <svg> element"))
    const huge = new Uint8Array(LARGEST_PHOTO + 1)
    huge.set(PNG)
    expect(await problems(() => huge)).toEqual(says('is too large: 20.0 MB, at most 20'))
    expect(JSON.stringify(house)).toBe(before)
  })

  test('hold text, bytes or a data URL', () => {
    const inside = (content: Files[string]) => pictureIn({ a: content }, 'a')
    const sized = patternImage(LOGO)
    expect(inside(LOGO)).toEqual({ image: sized })
    expect(inside(`\uFEFF${LOGO}`)).toEqual({ image: sized })
    expect(inside(new TextEncoder().encode(LOGO))).toEqual({ image: sized })
    expect(inside(`data:image/svg+xml;base64,${btoa(LOGO)}`)).toEqual({ image: sized })
    expect(inside(`data:image/svg+xml,${encodeURIComponent(LOGO)}`)).toEqual({ image: sized })
    const png = `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`
    expect(inside(PNG)).toEqual({ image: png })
    expect(inside(png)).toEqual({ image: png })
    for (const wrong of ['data:text/html;base64,AAAA', 'data:image/svg+xml;base64,%', new Uint8Array(4), 'data:', ''])
      expect(inside(wrong).problem, String(wrong)).toBeString()
    // Larger than a house would carry.
    const plan = LOGO.replace('<rect', `<!--${'x'.repeat(200_000)}--><rect`)
    expect(inside(plan).image).toBeString()
    expect(() => patternImage(plan)).toThrow('at most 100 KB')
    expect(pictureIn({}, 'toString')).toEqual({ problem: 'is missing' })
  })

  test('go along with a piece to another house and to the workshop', () => {
    const house = signed()
    const piece = pieceOf(
      house.objects.find((one) => one.id === 'sign')!,
      house,
    )
    expect(piece.patterns).toEqual({ logo: { image: NAME, size: [1.2, 0.4] } })
    const brought = bringPatterns(exampleHouse(), piece.patterns, piece)
    expect(brought.house.materials[brought.thing.accent!]!.image).toBe(NAME)
    expect(filesOf(brought.house)).toHaveLength(1)
    expect(filesOf(bench(piece))[0]!.name).toBe(NAME)
    // Nothing that a browser reads as another place.
    for (const image of [' https://a.org/x.png', '\\\\a.org\\x.png', '/\t/a.org/x.png', 'http:x.png', '']) {
      const { house: same } = bringPatterns(exampleHouse(), { x: { image, size: [1, 1] } }, { surface: 'x' })
      expect(same.materials, image).toEqual({})
    }
  })
})

describe('on the surfaces', () => {
  const map = (lib: MaterialLibrary, surface = 'logo') => (lib.get(surface) as THREE.MeshStandardMaterial).map

  test('a missing one is a framed cross, of the size of the picture', () => {
    const lib = new MaterialLibrary(signed(), {})
    const cross = map(lib)!
    expect(cross.repeat.x).toBeCloseTo(1 / 1.2)
    expect((cross.image as { width: number }).width).toBe(256)
    // Without files a name is an address, as it always was.
    expect(map(new MaterialLibrary(signed()))).toBeNull()
  })

  test('a changed one is hung in place of the old one, and nothing is built again', async () => {
    const images = page()
    try {
      const lib = new MaterialLibrary(signed(), {})
      const [plain, tinted, sheet] = [lib.get('logo'), lib.get('logo:#ff0000'), lib.sheet('logo', 0.5)]
      const { revision } = lib
      const cross = map(lib)
      const gone: string[] = []
      cross!.addEventListener('dispose', () => gone.push('cross'))
      lib.setFiles({ [NAME]: LOGO })
      expect(svgOf(images[0]!.src!)).toContain('#c33')
      // Until it is here one sees what was there before.
      expect(map(lib)).toBe(cross)
      expect(lib.loading).toBe(true)
      images[0]!.load()
      expect(lib.loading).toBe(false)
      const first = map(lib)!
      expect(first.image).toBe(images[0])
      expect(gone).toEqual(['cross'])
      expect([lib.get('logo'), lib.get('logo:#ff0000'), lib.sheet('logo', 0.5)]).toEqual([plain, tinted, sheet])
      expect((sheet as THREE.MeshBasicMaterial).map).toBe(first)
      expect((tinted as THREE.MeshStandardMaterial).color.getHexString()).toBe('ff0000')

      // The same again is nothing new; of two in a row the last one counts.
      lib.setFiles({ [NAME]: LOGO })
      // Nor is another one a reason to forget it.
      lib.setFiles({ 'other.svg': LOGO })
      expect(images).toHaveLength(1)
      lib.setFiles({ [NAME]: LOGO.replace('#c33', '#3c3') })
      lib.setFiles({ [NAME]: LOGO.replace('#c33', '#33c') })
      images[2]!.load()
      images[1]!.load()
      expect(map(lib)!.image).toBe(images[2])

      // Not what it says it is.
      const warn = console.warn
      console.warn = () => {}
      lib.setFiles({ [NAME]: PNG })
      images[3]!.fail()
      console.warn = warn
      expect((map(lib)!.image as { width: number }).width).toBe(256)
      expect(lib.revision).toBe(revision)
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  })
  test('what was never handed in stays an address, unless the host began with files', () => {
    const images = page()
    try {
      const lib = new MaterialLibrary(signed('photos/logo.jpg'))
      images[0]!.load()
      const photo = map(lib)
      const { revision } = lib
      lib.setFiles({ 'other.svg': LOGO })
      expect([map(lib), lib.revision, images.length]).toEqual([photo, revision, 1])
      // One that was asked for and isn't there is a cross.
      lib.setFiles({ 'photos/logo.jpg': null })
      expect((map(lib)!.image as { width: number }).width).toBe(256)
      const strict = new MaterialLibrary(signed('photos/logo.jpg'), {})
      strict.setFiles({ 'other.svg': LOGO })
      expect(images).toHaveLength(1)
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  test('no picture that was replaced stays on the card, whatever comes in between', () => {
    const images = page()
    try {
      const gone = new Set<THREE.Texture>()
      const watch = (texture: THREE.Texture) => (texture.addEventListener('dispose', () => gone.add(texture)), texture)
      const swaps: number[] = []
      const start = (house = signed()) => {
        const lib = new MaterialLibrary(house, {})
        lib.onSwap = () => swaps.push(1)
        return [lib, watch(map(lib)!)] as const
      }
      const last = () => images.at(-1)!
      const bigger = signed()
      bigger.materials.logo = { image: NAME, size: [2, 2] }

      // Its size changes while the new one is on its way.
      const [resized, cross] = start()
      resized.setFiles({ [NAME]: LOGO })
      resized.setHouse(bigger)
      expect(gone.has(cross)).toBe(true)
      last().load()
      expect(map(resized)!.image).toBe(last())
      // The house has it no more, or the library goes.
      const [dropped, second] = start()
      dropped.setFiles({ [NAME]: LOGO })
      dropped.setHouse(exampleHouse())
      expect(gone.has(second)).toBe(true)
      const [closed, third] = start()
      closed.setFiles({ [NAME]: LOGO })
      closed.dispose()
      expect(gone.has(third)).toBe(true)
      expect(swaps).toEqual([])
      // Copies of a surface (a film fades them) hear that its picture is another one.
      const [shown] = start()
      shown.setFiles({ [NAME]: LOGO })
      last().load()
      expect(swaps).toEqual([1])
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  test('the cross in place of a broken picture is not taken for that picture', async () => {
    const images = page()
    const warn = console.warn
    console.warn = () => {}
    try {
      const lib = new MaterialLibrary(signed(), { [NAME]: PNG })
      images[0]!.fail()
      const preparing = lib.prepare(signed())
      images[1]?.fail()
      await preparing
      const bigger = signed()
      bigger.materials.logo = { image: 'other.png', size: [2, 2] }
      lib.setHouse(bigger)
      lib.setHouse(signed())
      images.at(-1)!.fail()
      expect((map(lib) as THREE.DataTexture).isDataTexture).toBe(true)
    } finally {
      console.warn = warn
      Reflect.deleteProperty(globalThis, 'document')
    }
  })
})

describe('the agent', () => {
  test('names a file, and hears what is wrong with it', async () => {
    const store = new HouseStore({ original: exampleHouse() })
    const asked: string[][] = []
    const disk: Files = { [NAME]: LOGO }
    const files = (house: ReturnType<typeof exampleHouse>) => {
      asked.push(filesOf(house).map((file) => file.name))
      return readFiles(house, (name) => disk[name])
    }
    const [run] = createTools(store, undefined, { files })
    const call = async (code: string) => {
      const answer = (await run!.handler({ label: 'x', code })) as { text?: string }[]
      return answer.map(({ text }) => text).join('\n')
    }
    const good = await call(`pattern("logo", {image: "${NAME}", size: [1.2, 0.4]}); return pattern("logo")`)
    expect(good).toContain('pattern "logo" set')
    expect(good).toContain(JSON.stringify({ image: NAME, size: [1.2, 0.4] }))
    expect(good).not.toContain('Check these')
    expect(store.house.materials.logo!.image).toBe(NAME)
    expect(await call('pattern("map", {image: "map.png"})')).toContain(
      'Check these:\n- material "map": the file "map.png" is missing',
    )
    // What was wrong before is not told again.
    expect(await call('set("table", {surface: "map"})')).not.toContain('missing')
    expect(asked).toEqual([[NAME], [NAME, 'map.png'], [NAME, 'map.png']])
    await expect(call('pattern("evil", {image: "https://example.org/a.png"})')).rejects.toThrow('the name of a file')
    expect(systemPrompt(store.house, { files: true })).toContain(`logo (the file ${NAME})`)
    // Without files nothing is said about them, and a photo stays a photo.
    expect(systemPrompt(store.house)).toContain('logo (photo of the real house)')
    const [plain] = createTools(store)
    await expect(plain!.handler({ label: 'x', code: 'pattern("map", {image: "b.png"})' })).rejects.toThrow('photo of')
  })
})

test('a house that is not whole is refused with the field that is missing, before a file is read or run', async () => {
  const whole = exampleHouse()
  const none = () => {
    throw new Error('nothing is read')
  }
  const { scene: _, ...dark } = whole
  const { floors: __, ...flat } = whole
  const cases: [unknown, string][] = [
    [dark, 'house: scene must be an object, got nothing'],
    [flat, 'house: floors must be an array, got nothing'],
    [{ ...whole, name: 3, objects: {} }, 'house: objects must be an array, got {}'],
    [{ ...whole, scene: { ...whole.scene, zones: undefined } }, 'scene: zones must be an array, got nothing'],
    [{ ...whole, floors: [{ ...whole.floors[0], rooms: undefined }] }, 'rooms must be an array, got nothing'],
    [{ ...whole, objects: [null] }, 'object 1: must be an object, got null'],
    [{ ...whole, materials: { logo: null } }, 'material "logo": must be an object, got null'],
    [{ ...whole, lines: 'none' }, 'house: lines must be an array, got "none"'],
    [{ ...whole, circuits: [null] }, 'circuit 1: must be an object, got null'],
    [{ ...whole, underlays: {} }, 'house: underlays must be an array, got {}'],
    [undefined, 'house: must be an object, got nothing'],
    [{ from: 'fachwerk' }, 'this house names a style in "from"'],
  ]
  for (const [house, message] of cases) {
    const given = house as House
    expect(() => filesOf(given)).toThrow(message)
    await expect(readFiles(given, none)).rejects.toThrow(message)
    for (const work of [fillProps, freezeHouse, settleRooms]) await expect(work(given, {})).rejects.toThrow(message)
    // Without a house it takes one of its own.
    if (house) await expect(checkRoom('', { house: given })).rejects.toThrow(message)
  }
  // What is wrong in it otherwise is for the check to say.
  for (const wrong of [{ name: 3 }, { lines: null }])
    expect(filesOf({ ...whole, ...wrong } as unknown as House)).toEqual(filesOf(whole))
})
