import { describe, expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import example from './house.json'
import { hasHoles, PictureMaterial } from '../src/build/holes'
import { GLOSS, MaterialLibrary, PAINT, parseColor, surfaceColor } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { Kit } from '../src/build/objects/kit'
import { paint, RECIPES } from '../src/build/textures'
import { patternImage } from '../src/house/pattern'
import type { House, PhotoMaterial } from '../src/house/schema'
import { CSS_COLORS, cssColor, FINISHES, MATERIAL_NAMES, TEXTURES } from '../src/house/surface'

const standard = (material: THREE.Material) => material as THREE.MeshStandardMaterial
const withPhotos = (materials: Record<string, PhotoMaterial>, time: House['scene']['time'] = 'day'): House => {
  const house = structuredClone(example) as unknown as House
  return { ...house, materials, scene: { ...house.scene, time } }
}

test('without reflections of its own everything mirrors the scene', () => {
  const [usual, bare] = [new MaterialLibrary(), new MaterialLibrary(undefined, undefined, { reflections: false })]
  const mirrors = (lib: MaterialLibrary) =>
    [lib.get('gold'), lib.get('glass'), lib.get(GLOSS), lib.glass(false), lib.glass(true)].map(
      (material) => standard(material).envMap !== null,
    )
  expect(mirrors(usual)).toEqual([true, true, true, true, true])
  expect(mirrors(bare)).toEqual([false, false, false, false, false])
  // Another time of day brings none back.
  bare.setHouse(withPhotos({}, 'night'))
  expect(mirrors(bare)).not.toContain(true)
  expect(standard(bare.get('gold')).envMapIntensity).toBe(1)
  expect(standard(bare.get('gold')).color).toEqual(standard(usual.get('gold')).color)
})

describe('surfaces', () => {
  test('a color is a plain material, made once', () => {
    const lib = new MaterialLibrary()
    const red = standard(lib.get('#aa3333'))
    expect(red.color.getHexString()).toBe('aa3333')
    expect(red.map).toBeNull()
    expect(lib.get('#aa3333')).toBe(red)
  })

  test('every recipe has a texture that repeats in metres', () => {
    const lib = new MaterialLibrary()
    expect(Object.keys(RECIPES)).toEqual(Object.keys(TEXTURES))
    for (const [name, { size }] of Object.entries(RECIPES)) {
      const material = standard(lib.get(name))
      const { about, tint } = TEXTURES[name]!
      expect(`#${material.color.getHexString()}`).toBe(tint)
      expect(MATERIAL_NAMES[name]).toBe(about)
      expect(about.length).toBeGreaterThan(3)
      expect(material.map!.repeat.x).toBeCloseTo(1 / size[0])
      expect(material.map!.wrapS).toBe(THREE.RepeatWrapping)
      expect(material.map!.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(material.normalMap).not.toBeNull()
    }
  }, 30_000)

  test('tints share the texture of their material', () => {
    const lib = new MaterialLibrary()
    const [plain, tinted] = [standard(lib.get('brick')), standard(lib.get('brick:#c8a27a'))]
    expect(tinted).not.toBe(plain)
    expect(tinted.map).toBe(plain.map)
    expect(tinted.color.getHexString()).toBe('c8a27a')
  })

  test('finishes have no texture, reflect and take a tint', () => {
    const lib = new MaterialLibrary()
    for (const [name, { about, tint }] of Object.entries(FINISHES)) {
      const [plain, tinted] = [standard(lib.get(name)), standard(lib.get(`${name}:#7fa38a`))]
      expect(MATERIAL_NAMES[name]).toBe(about)
      expect(RECIPES[name]).toBeUndefined()
      expect(plain.map).toBeNull()
      expect(plain.envMap).not.toBeNull()
      expect(plain.transparent).toBe(name === 'glass')
      expect(`#${plain.color.getHexString()}`).toBe(tint)
      expect(tinted.color.getHexString()).toBe('7fa38a')
    }
    // The metal, not the CSS color.
    expect(surfaceColor('gold').getHexString()).toBe(FINISHES.gold!.tint.slice(1))
    // The snow, not the CSS color.
    expect(surfaceColor('snow').getHexString()).toBe(TEXTURES.snow!.tint.slice(1))
  })

  test('canework has holes, in its shadow too', () => {
    const cane = standard(new MaterialLibrary().get('cane'))
    expect([cane.alphaTest, cane.side]).toEqual([0.5, THREE.DoubleSide])
    const { color } = paint(RECIPES.cane!)
    let open = 0
    for (let i = 3; i < color.length; i += 4) if (color[i]! < 128) open++
    expect(open / (color.length / 4)).toBeWithin(0.25, 0.5)
  })

  test('objects: glass casts no shadow, only textures need UVs', () => {
    const scene = (example as unknown as House).scene
    const k = new Kit({ id: 'a', type: 'chair', position: [0, 0], rotation: 0 }, new MaterialLibrary(), scene)
    for (const skin of ['glass:#7fa38a', 'gold', 'floral', '#aa3333']) {
      k.box(skin, [1, 1, 1], [0, 0, 0])
      k.ball(skin, 0.5, [0, 0, 0])
    }
    const seen = Object.fromEntries(
      k.finish().children.map((child) => {
        const { material, castShadow, geometry } = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
        return [material.name, [castShadow, geometry.hasAttribute('uv'), geometry.hasAttribute('color')]]
      }),
    )
    expect(seen).toEqual({
      'glass:#7fa38a': [false, false, false],
      gold: [true, false, false],
      floral: [true, true, false],
      [PAINT]: [true, false, true],
    })
  })

  test('a pattern called like a color is a pattern on furniture, too', () => {
    const flowers: PhotoMaterial = { image: 'flowers.png', size: [0.2, 0.2] }
    const house = withPhotos({ lavender: flowers, 'lavender-2': flowers })
    const lib = new MaterialLibrary(house)
    // Without a page no picture loads.
    for (const name of Object.keys(house.materials)) standard(lib.get(name)).map = new THREE.Texture()
    const used = (type: string, surface: string) => {
      const object = { id: 'a', type, position: [0, 0] as [number, number], rotation: 0, surface }
      const meshes = buildObject(object, lib, house.scene).children as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.Material
      >[]
      return Object.fromEntries(
        meshes.map(({ geometry, material }) => [
          material.name.replace(surface, 'it'),
          [geometry.getAttribute('position').count, geometry.hasAttribute('uv')],
        ]),
      )
    }
    for (const type of ['sofa', 'curtains', 'reindeer', 'car', 'mailbox']) {
      expect(used(type, 'lavender').it, type).toEqual([expect.any(Number), true])
      expect(used(type, 'lavender'), type).toEqual(used(type, 'lavender-2'))
    }
    expect(Object.keys(used('sofa', 'olive'))).toEqual([PAINT])
  })

  test('unknown names are grey, with one warning', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const lib = new MaterialLibrary()
    expect(standard(lib.get('unobtainium')).color.getHexString()).toBe('a9a9a9')
    lib.get('unobtainium')
    lib.get('toString')
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  test('glass, glow and the painted surfaces', () => {
    const lib = new MaterialLibrary()
    expect(lib.glass(false)).not.toBe(lib.glass(true))
    expect(lib.glass(false).transparent).toBe(true)
    expect(lib.glow('#ffd08a')).toBe(lib.glow('#ffd08a', 1))
    expect(lib.glow('#ffd08a', 2)).not.toBe(lib.glow('#ffd08a'))
    expect(lib.get(PAINT).vertexColors).toBe(true)
    expect(lib.get(GLOSS).vertexColors).toBe(true)
  })

  test('a clone keeps the look', () => {
    for (const name of ['grass', 'velvet', 'cane']) {
      const material = new MaterialLibrary().get(name)
      expect(material.clone().customProgramCacheKey()).toBe(material.customProgramCacheKey())
    }
  })
})

test('colors in all CSS notations, nothing else', () => {
  expect(parseColor('#a33')?.getHexString()).toBe('aa3333')
  expect(parseColor('#aa3333ff')?.getHexString()).toBe('aa3333')
  expect(parseColor('Tomato')?.getHexString()).toBe('ff6347')
  expect(parseColor('rgb(255 0 0)')?.getHexString()).toBe('ff0000')
  expect(parseColor('hsl(120, 100%, 50%)')?.getHexString()).toBe('00ff00')
  for (const [text, hex] of [
    ['hsl(-30deg 100% 50%)', 'ff0080'],
    ['hsl(120 100 50)', '00ff00'],
    ['rgb(127.5 0 -3)', '800000'],
    ['rgb(50% 100% 0 / 20%)', '80ff00'],
    ['rgb(1000000000000000000000000 0 0)', 'ff0000'],
  ] as const)
    expect(parseColor(text)?.getHexString(), text).toBe(hex)
  for (const text of [
    'brick',
    '#12',
    'constructor',
    '',
    'rgb(1..2 0 0)',
    'hsl(1turn 5% 5%)',
    'oklch(0.6 0.2 29)',
    'rgb(1, 2, 3, foo)',
    'rgb(1 2 3 4 5)',
  ])
    expect(parseColor(text), text).toBeUndefined()
  // The names are known without three.js, too.
  expect([...CSS_COLORS].sort()).toEqual(Object.keys(THREE.Color.NAMES).sort())
  expect(cssColor('RGB(255 0 0)')).toBe('rgb(255,0,0)')
  expect(surfaceColor('brick:#c8a27a').getHexString()).toBe('c8a27a')
})

test('textures are always the same and join at their borders', () => {
  for (const recipe of [RECIPES.brick!, RECIPES.grass!]) {
    const first = paint(recipe)
    expect(first.color).toEqual(paint(recipe).color)
  }
  // Soft textures: opposite borders are as alike as neighbours.
  const { size, color } = paint(RECIPES.concrete!)
  for (let y = 0; y < size; y++) {
    expect(Math.abs(color[y * size * 4]! - color[(y * size + size - 1) * 4]!)).toBeLessThan(30)
  }
})

describe('photo materials', () => {
  const beach: PhotoMaterial = { image: 'beach.jpg', size: [2, 1.5] }

  test('only what changed is made anew', () => {
    const lib = new MaterialLibrary(withPhotos({ beach, wall: { image: 'wall.jpg', size: [3, 3] } }))
    const [first, wall, brick] = [lib.get('beach'), lib.get('wall:#eeeeee'), lib.get('brick')]
    lib.setHouse(withPhotos({ beach, wall: { image: 'wall.jpg', size: [4, 3] } }))
    expect(lib.get('beach')).toBe(first)
    expect(lib.get('wall:#eeeeee')).not.toBe(wall)
    expect(lib.get('brick')).toBe(brick)
  })

  test('a photo may take the name of a built-in material, and leave it again', () => {
    const lib = new MaterialLibrary(withPhotos({}))
    const brick = lib.get('brick')
    lib.setHouse(withPhotos({ brick: beach }))
    expect(lib.get('brick')).not.toBe(brick)
    expect(standard(lib.get('brick')).normalMap).toBeNull()
    lib.setHouse(withPhotos({}))
    expect(standard(lib.get('brick')).normalMap).not.toBeNull()
  })

  test('a picture waits for photos, but not forever, and has those of another house at once', async () => {
    const images: { src?: string; load?: () => void }[] = []
    const image = () => {
      const made: (typeof images)[number] & Record<string, unknown> = {}
      made.addEventListener = (type: string, done: () => void) => type === 'load' && (made.load = () => done.call(made))
      made.removeEventListener = () => {}
      images.push(made)
      return made
    }
    Object.assign(globalThis, { document: { createElementNS: image } })
    try {
      const lib = new MaterialLibrary(withPhotos({ beach }))
      expect(lib.loading).toBe(true)
      // It never comes: the picture is taken all the same
      await lib.loaded(0)
      let here = false
      const waiting = lib.loaded(60_000).then(() => (here = true))
      await Promise.resolve()
      expect(here).toBe(false)
      images[0]!.load!()
      await waiting
      expect(lib.loading).toBe(false)

      const other = withPhotos({ beach: { image: 'dunes.jpg', size: [1, 1] } })
      const prepared = lib.prepare(other)
      images[1]!.load!()
      await prepared
      lib.setHouse(other)
      expect(standard(lib.get('beach')).map!.image).toBe(images[1])
      lib.setHouse(withPhotos({ beach }))
      expect(standard(lib.get('beach')).map!.image).toBe(images[0])
      expect(lib.loading).toBe(false)
      expect(images).toHaveLength(2)
      lib.release()
      lib.setHouse(other)
      expect(lib.loading).toBe(true)
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  test('a prepared pattern has its relief at once and takes slopes across the join', async () => {
    const image = patternImage('<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="white"/></svg>')
    const relief = { image: patternImage('<svg viewBox="0 0 1 1"></svg>'), depth: 0.01 }
    const material = { ...beach, image, relief }
    const house = withPhotos({ sample: material })
    const load = spyOn(THREE.ImageLoader.prototype, 'loadAsync').mockResolvedValue({} as HTMLImageElement)
    const pixels = new Uint8ClampedArray(512 * 512 * 4)
    // A ridge in the last column changes the normal in the first column.
    for (let row = 0; row < 512; row++) pixels.fill(255, (row * 512 + 511) * 4, (row + 1) * 512 * 4)
    const context = { translate() {}, scale() {}, drawImage() {}, getImageData: () => ({ data: pixels }) }
    const lib = new MaterialLibrary()
    Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => context }) } })
    try {
      await lib.prepare(house)
      lib.setHouse(house)
      const sample = standard(lib.get('sample'))
      const normal = sample.normalMap as THREE.DataTexture
      expect(lib.loading).toBe(false)
      expect(normal.repeat).toEqual(sample.map!.repeat)
      expect(normal.image.data![0]).toBeGreaterThan(127)
      expect(normal.image.data![4]).toBe(127)
      lib.setHouse(withPhotos({ sample: { ...beach, image } }))
      expect(standard(lib.get('sample')).normalMap).toBeNull()
    } finally {
      lib.dispose()
      load.mockRestore()
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  test('on the horizon a photo is only a color, also when it comes late', () => {
    let load = () => {}
    const image = () => {
      const made = { addEventListener: (type: string, done: () => void) => type === 'load' && (load = () => done.call(made)), removeEventListener: () => {} } // prettier-ignore
      return made
    }
    Object.assign(globalThis, { document: { createElementNS: image } })
    try {
      const lib = new MaterialLibrary(withPhotos({ beach }))
      const [near, far] = [standard(lib.get('beach')), lib.far('beach') as THREE.MeshLambertMaterial]
      const color = far.color.getHex()
      load()
      expect(near.map!.image).toBeDefined()
      expect([far.map, far.color.getHex()]).toEqual([null, color])
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  test('less sky in the glass at night', () => {
    const lib = new MaterialLibrary(withPhotos({}))
    const glass = standard(lib.glass(false))
    const day = glass.envMapIntensity
    lib.setHouse(withPhotos({}, 'night'))
    expect(glass.envMapIntensity).toBeLessThan(day)
  })
})

describe('pictures with holes', () => {
  /** A page whose canvas finds this much of a picture. */
  const page = (alpha: (i: number) => number) => ({
    createElement: () => ({
      getContext: () => ({
        drawImage: () => {},
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? alpha((i - 3) / 4) : 0)),
        }),
      }),
    }),
  })
  const seen = (alpha: (i: number) => number) => {
    Object.assign(globalThis, { document: page(alpha) })
    try {
      const texture = new THREE.Texture({ width: 8, height: 8 } as HTMLImageElement)
      return { cut: hasHoles(texture), texture }
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  }
  test('are found by what is left empty, not by an edge that is a little soft', () => {
    expect(seen(() => 255).cut).toBe(false)
    expect(seen((i) => (i % 128 === 127 ? 200 : 255)).cut).toBe(false)
    const net = seen((i) => (i % 8 ? 0 : 255))
    expect(net.cut).toBe(true)
    expect(net.texture.premultiplyAlpha).toBe(true)
  })
  test('are cut out from both sides; without holes nothing is different', () => {
    const material = new PictureMaterial()
    const plain = new THREE.MeshStandardMaterial()
    const shaderOf = (one: PictureMaterial) => {
      const shader = { ...THREE.ShaderLib.standard } as unknown as THREE.WebGLProgramParametersWithUniforms
      one.onBeforeCompile(shader)
      return shader.fragmentShader
    }
    expect(material.customProgramCacheKey()).toBe(plain.customProgramCacheKey())
    expect(shaderOf(material)).toBe(THREE.ShaderLib.standard.fragmentShader)
    expect([material.side, material.alphaTest, material.blending]).toEqual([
      plain.side,
      plain.alphaTest,
      plain.blending,
    ])
    material.cut = true
    const copy = material.clone()
    for (const one of [material, copy]) {
      expect([one.cut, one.side, one.alphaTest, one.transparent]).toEqual([true, THREE.DoubleSide, 0.5, false])
      expect(shaderOf(one)).not.toContain('#include <alphatest_fragment>')
      expect(shaderOf(one)).not.toContain('#include <map_fragment>')
    }
    material.cut = false
    expect([material.side, material.alphaTest, material.blending]).toEqual([
      plain.side,
      plain.alphaTest,
      plain.blending,
    ])
  })
})

test('named wood runs down a leg and the same picture lies under board joints', () => {
  const house = withPhotos({ 'my-oak': { image: 'oak.jpg', size: [1.6, 0.6], grain: true } })
  const lib = new MaterialLibrary(house)
  const wood = standard(lib.get('my-oak'))
  expect(lib.get('metal:my-oak')).toBe(wood)
  wood.map = new THREE.Texture()
  const leg = buildObject(
    {
      id: 'leg',
      type: 'custom',
      position: [0, 0],
      rotation: 0,
      parts: [{ name: 'leg', shape: 'box', size: [0.05, 0.05, 0.8], surface: 'my-oak' }],
    },
    lib,
    house.scene,
  )
  const geometry = (leg.children[0] as THREE.Mesh).geometry
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  const along = Array.from({ length: uv.count }, (_, i) => i)
    .filter((i) => normal.getZ(i) === 1)
    .map((i) => uv.getX(i))
  expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(0.8)
  const boards = lib.get('planks:my-oak') as PictureMaterial
  expect(boards.boards).toBe(true)
  expect(boards.clone().boards).toBe(true)
  expect(boards.customProgramCacheKey()).not.toBe(wood.customProgramCacheKey())
  lib.setHouse(withPhotos({ 'my-oak': { image: 'cherry.jpg', size: [1.6, 0.6], grain: true } }))
  expect(lib.get('planks:my-oak')).not.toBe(boards)
  lib.dispose()
})
