import { describe, expect, test } from 'bun:test'
import { deflateSync } from 'node:zlib'
import { unanswered } from '../scripts/from-glb/ask'
import { quoted } from '../scripts/from-glb/brief'
import { compared } from '../scripts/from-glb/compare'
import { cutAt, simpler } from '../scripts/from-glb/cut'
import { fitsOf, quickFitOf } from '../scripts/from-glb/fit'
import type { FurnitureName, PartName, Stuff } from '../scripts/from-glb/furniture'
import { verdictOf } from '../scripts/from-glb/gate'
import { kindsOf, keptOf, signOf } from '../scripts/from-glb/kept'
import { colorsApart, modelShapes, partShapes, type Shape, shapeOf } from '../scripts/from-glb/mesh'
import { drafted, type Names } from '../scripts/from-glb/names'
import { offBetween, offsOf, overlap, Surface } from '../scripts/from-glb/near'
import { sheet } from '../scripts/from-glb/picture'
import { takenApart } from '../scripts/from-glb/pieces'
import { clipTriangles, split } from '../scripts/from-glb/split'
import { minus, plus, sum, textOf } from '../scripts/from-glb/sums'
import { lookOf, pixelsOf } from '../scripts/from-glb/texture'
import { triedOut } from '../scripts/from-glb/tried'
import { checkProp } from '../src/index'
import { openGlb } from '../src/house/glb'
import type { Part } from '../src/house/schema'
import { glbOf, shelfGlb, tableGlb } from './glb'

const SLOW = 60_000

/** A model of these parts, and what somebody who knows calls them; `skins`: parts that are one skin in the file. */
async function rebuilt(
  furniture: FurnitureName,
  named: [PartName, Part][],
  stuffs: Partial<Record<PartName, Stuff>> = {},
) {
  const shapes = partShapes(named.map(([, part]) => part))
  const { kinds } = takenApart(shapes)
  const names: Names = {
    furniture,
    look: 'modern',
    doubts: [],
    kinds: kinds.map((bits) => {
      const what = named[shapes.indexOf(bits[0]!.from)]![0]
      return { bits, what, stuff: stuffs[what] ?? 'wood' }
    }),
  }
  return { shapes, ...(await triedOut(names, shapes)) }
}
const box = (size: Part['size'], at: Part['at'], surface = '#a07040'): Part => ({ shape: 'box', size: size!, at: at!, surface }) // prettier-ignore
const offOf = (model: readonly Shape[], parts: readonly Part[]) => compared(model, partShapes(parts))
/** Several parts as one skin, as a file has them that joins what has one color. */
const joined = (parts: Part[]): Shape => {
  const [first, ...rest] = partShapes(parts)
  return { ...first!, corners: Float64Array.from([first!, ...rest].flatMap(({ corners }) => [...corners])), low: [0, 1, 2].map((k) => Math.min(...partShapes(parts).map(({ low }) => low[k]!))) as Shape['low'], high: [0, 1, 2].map((k) => Math.max(...partShapes(parts).map(({ high }) => high[k]!))) as Shape['high'] } // prettier-ignore
}

describe('without anybody who names its parts', () => {
  test(
    'a shelf: sides are mirrored, and any number of boards',
    async () => {
      const model = await modelShapes(shelfGlb())
      const { text, parts, ends } = await triedOut({ ...drafted(takenApart(model).kinds), furniture: 'shelf' }, model)
      expect(offOf(model, parts).worst).toBeLessThan(0.001)
      expect(parts.find(({ mirror }) => mirror === 'x')?.size).toEqual([0.02, 0.3, 1.8])
      expect(ends.map(({ name }) => name.split(' ')[0])).toEqual([
        'width',
        'width',
        'height',
        'height',
        'boards',
        'boards',
      ])
      const wide = await checkProp(text, { options: { width: 1.2, boards: 7 } })
      expect(wide.problems).toEqual([])
      expect(wide.size![0]).toBeCloseTo(1.2)
      expect(wide.parts!.find(({ mirror }) => mirror)?.size?.[0]).toBe(0.02)
      expect(wide.parts!.filter(({ name }) => name?.startsWith('board'))).toHaveLength(7)
    },
    SLOW,
  )

  test(
    'a table: one leg stands for four, and stays as thick',
    async () => {
      const model = await modelShapes(tableGlb())
      const { text, parts } = await triedOut({ ...drafted(takenApart(model).kinds), furniture: 'table' }, model)
      expect(parts.map(({ name, mirror }) => [name, mirror])).toEqual([['leg', 'xy'], ['top', undefined]]) // prettier-ignore
      const large = await checkProp(text, { options: { width: 2, depth: 1.1 } })
      expect(large.size!.slice(0, 2).map((v) => Math.round(v * 100))).toEqual([200, 110])
      expect(large.parts![0]!.size!.slice(0, 2)).toEqual([0.06, 0.06])
    },
    SLOW,
  )
})

describe('one skin is taken apart', () => {
  test('a frame of bars', async () => {
    const legs = [-1, 1].flatMap((x) => [-1, 1].map((y) => box([0.02, 0.02, 0.62], [x * 0.49, y * 0.2, 0])))
    const rails = [-1, 1].map((y) => box([0.98, 0.02, 0.02], [0, y * 0.2, 0.6]))
    const frame = joined([...legs, ...rails])
    const bars = split(frame, { mean: 0.003, worst: 0.01 })!
    expect(bars).toHaveLength(6)
    expect(offsOf(new Surface(bars), new Surface([frame]), 400)[0]!.far).toBeLessThan(0.002)
  })

  test('an octagon with legs, which no box fits', async () => {
    const ring = Array.from({ length: 8 }, (_, i): [number, number] => [0.2 * Math.cos((i * Math.PI) / 4), 0.2 * Math.sin((i * Math.PI) / 4)]) // prettier-ignore
    const plate: Part = {
      shape: 'outline',
      flat: true,
      thick: 0.03,
      outline: ring,
      at: [0, 0, 0.47],
      surface: '#333333',
    }
    const table = joined([plate, box([0.03, 0.03, 0.47], [0.12, 0, 0]), box([0.03, 0.03, 0.47], [-0.12, 0, 0])])
    expect(split(table, { mean: 0.003, worst: 0.01 })).toHaveLength(3)
  })

  test(
    'an open box is walls and boards, not a block',
    async () => {
      const walls = [box([0.012, 0.3, 0.9], [0.2, 0, 0]), box([0.012, 0.3, 0.9], [-0.2, 0, 0]), box([0.388, 0.012, 0.9], [0, 0.144, 0]), ...[0, 0.44, 0.888].map((z) => box([0.388, 0.288, 0.012], [0, -0.006, z]))] // prettier-ignore
      const { kinds } = takenApart([joined(walls)])
      expect(kinds.flat().length).toBeGreaterThanOrEqual(6)
      expect(kinds.flat().every(({ fits }) => fits[0]!.mean < 0.001)).toBe(true)
    },
    SLOW,
  )
})

describe('doors and drawers', () => {
  const chest: [PartName, Part][] = [
    ['body', box([0.8, 0.4, 0.74], [0, 0.01, 0.06])],
    ['plinth', box([0.76, 0.36, 0.06], [0, 0.01, 0])],
    ...[0, 1, 2].flatMap((i): [PartName, Part][] => [
      ['drawer', box([0.79, 0.02, 0.236], [0, -0.2, 0.066 + i * 0.244])],
      ['handle', box([0.12, 0.02, 0.012], [0, -0.22, 0.066 + i * 0.244 + 0.18], '#cccccc')],
    ]),
  ]
  test(
    'drawers slide with their handles and a box behind, and there may be more of them',
    async () => {
      const { shapes, text, parts, ends, notes } = await rebuilt('dresser', chest, { handle: 'metal' })
      expect(notes).toEqual([])
      // The gaps between the drawers show the boards behind them, not the block that was there.
      expect(offOf(shapes, parts).mean).toBeLessThan(0.006)
      expect(ends.map(({ name }) => name)).toContain('drawers 6')
      const moving = parts.filter(({ joint }) => joint?.name === 'drawer 1').map(({ name }) => name)
      expect(moving).toContain('drawer handle 1')
      expect(moving).toContain('drawer 1 bottom')
      // The block behind them is a room now.
      expect(parts.filter(({ joint }) => !joint).every(({ size }) => Math.min(...size!) < 0.07)).toBe(true)
      const five = await checkProp(text, { options: { drawers: 5, metal: '#ff0000' } })
      expect(five.problems).toEqual([])
      expect(new Set(five.parts!.flatMap(({ joint }) => joint?.name ?? [])).size).toBe(5)
      expect(five.parts!.filter(({ surface }) => surface === 'metal:#ff0000')).toHaveLength(5)
    },
    SLOW,
  )

  test(
    'more drawers are lower ones, also where the piece itself never gets higher',
    async () => {
      const { text } = await rebuilt('bed', chest)
      const { parts } = await checkProp(text, { options: { drawers: 5 } })
      const fronts = parts!.filter(({ name }) => /^drawer \d$/.test(name!)).toSorted((a, b) => a.at![2] - b.at![2])
      expect(fronts).toHaveLength(5)
      for (const [i, { at }] of fronts.slice(1).entries())
        expect(fronts[i]!.at![2] + fronts[i]!.size![2]).toBeLessThan(at![2])
    },
    SLOW,
  )

  test(
    'doors swing on the side where the handle is not',
    async () => {
      const { parts } = await rebuilt('cabinet', [
        ['body', box([1, 0.4, 0.8], [0, 0.01, 0])],
        ['door', box([0.49, 0.02, 0.78], [-0.248, -0.2, 0.01])],
        ['door', box([0.49, 0.02, 0.78], [0.248, -0.2, 0.01])],
        ['handle', box([0.012, 0.02, 0.2], [-0.03, -0.22, 0.3], '#222222')],
        ['handle', box([0.012, 0.02, 0.2], [0.03, -0.22, 0.3], '#222222')],
      ])
      const joints = ['door 1', 'door 2'].map((name) => parts.find(({ joint }) => joint?.name === name)!.joint!)
      expect(joints.map(({ at }) => Math.sign(at![0]))).toEqual([-1, 1])
      expect(joints.map(({ turn }) => Math.sign(turn!))).toEqual([-1, 1])
      expect(parts.some(({ name }) => name?.startsWith('shelf'))).toBe(true)
    },
    SLOW,
  )
})

describe('what it goes by', () => {
  test('how far, where, and which part', async () => {
    const model = await modelShapes(tableGlb())
    const piece = model.map((shape) =>
      shape.name === 'top' ? { ...shape, corners: shape.corners.map((v, i) => (i % 3 === 2 ? v + 0.05 : v)) } : shape,
    )
    const { added, worst } = compared(model, piece)
    expect(worst).toBeCloseTo(0.05)
    expect(added[0]!.here).toBe('top')
    expect(overlap(model, piece, 'top')).toBe(1)
    expect(overlap(model, piece, 'front')).toBeLessThan(0.7)
  })

  test(
    'what is within others counts for nobody',
    async () => {
      const model = await modelShapes(
        glbOf([
          { name: 'cushion', size: [1, 0.5, 1], at: [0, 0.25, 0] },
          { name: 'frame', size: [0.8, 0.1, 0.8], at: [0, 0.25, 0] },
        ]),
      )
      expect(takenApart(model)).toMatchObject({ small: 0, hidden: 1 })
    },
    SLOW,
  )

  test(
    'a box that is turned keeps its angle',
    async () => {
      const model = await modelShapes(glbOf([{ name: 'a', size: [0.6, 0.1, 0.2], at: [0, 0.05, 0], turn: 30 }]))
      const { part } = takenApart(model).kinds[0]![0]!.fits[0]!
      expect(part).toMatchObject({ shape: 'box', size: [0.6, 0.2, 0.1], rotate: 30 })
    },
    SLOW,
  )

  test('a brace that leans to the other side is not taken for the first', () => {
    const [one, other] = [30, -30].map((turn) => {
      const [brace] = partShapes([{ ...box([0.6, 0.02, 0.04], [0, 0, 0.2]), rotate: [0, turn, 0] }])
      const [built] = partShapes([fitsOf(brace!)[0]!.part])
      return compared([brace!], [built!]).mean
    })
    expect(one).toBeLessThan(0.001)
    expect(other).toBeLessThan(0.001)
  })

  test('a file in centimetres is none in metres', async () => {
    const large = glbOf([{ name: 'a', size: [160, 80, 40], at: [0, 40, 0] }])
    await expect(modelShapes(large)).rejects.toThrow('--scale 0.01')
    expect((await modelShapes(large, { scale: 0.01 }))[0]!.high[2]).toBeCloseTo(0.8)
  })

  test('what was taken apart counts for this model only', async () => {
    const [one, wider] = await Promise.all([0.6, 0.7].map((wide) => modelShapes(glbOf([{ name: 'a', size: [wide, 0.1, 0.2], at: [0, 0.05, 0] }])))) // prettier-ignore
    expect(await signOf(one!)).toBe(await signOf(one!))
    expect(await signOf(one!)).not.toBe(await signOf(wider!))
  })

  test('a cut gives the lines there, with holes', () => {
    const [ring] = partShapes([
      { shape: 'outline', flat: true, thick: 0.1, outline: [[0, 0], [2, 0], [2, 1], [0, 1]], holes: [[[0.5, 0.25], [1, 0.25], [1, 0.75], [0.5, 0.75]]], surface: '#aaaaaa' }, // prettier-ignore
    ])
    const lines = cutAt(ring!, 2, 0.05)
    expect(lines.map(({ area }) => Math.round(area * 100) / 100)).toEqual([2, -0.25])
    expect(simpler(lines[0]!.points, 0.003)).toHaveLength(4)
  })

  test(
    'a file of what was taken apart gives the same again',
    async () => {
      const model = await modelShapes(shelfGlb())
      const { kinds } = takenApart(model)
      const again = kindsOf(JSON.parse(JSON.stringify(keptOf(kinds, model))), model)
      expect(again.map((kind) => kind.map(({ from, fits }) => [model.indexOf(from), fits[0]!.part]))).toEqual(
        kinds.map((kind) => kind.map(({ from, fits }) => [model.indexOf(from), fits[0]!.part])),
      )
    },
    SLOW,
  )
})

test('the gate: numbers and what a model sees each have a say', () => {
  const near = { mean: 0.0005, within: 0.002 } as Parameters<typeof verdictOf>[1]
  const fine = { offer: 0.8, missing: 0.9, boxy: 0.9, colors: 0.9, sound: 0.9 }
  // Lost buttons are fine where somebody would take it.
  expect(verdictOf(fine, near)).toEqual({ verdict: 'good', why: [] })
  expect(verdictOf({ ...fine, offer: 0.5 }, near)).toEqual({ verdict: 'look again', why: ['something is missing', 'something round or soft became straight'] }) // prettier-ignore
  expect(verdictOf({ offer: 0.1, broken: 0.9 }, { ...near, mean: 0.026 })).toEqual({ verdict: 'for an agent', why: ['something looks broken: a gap, or a part that sticks out', '26 mm off on average'] }) // prettier-ignore
  expect(verdictOf({ offer: 0.5 }, near).why).toHaveLength(1)
  expect(verdictOf({ ...fine, colors: 0.1 }, near).verdict).toBe('look again')
  expect(verdictOf({ ...fine, sound: 0.1 }, near).verdict).toBe('look again')
  expect(verdictOf(fine, near, ['"door 1" opens into the piece itself']).verdict).toBe('look again')
  // An answer that isn't there is never a yes.
  expect(verdictOf({}, near).verdict).toBe('for an agent')
})

test('an answer that is missing, or none of those asked for, is no answer', () => {
  const asked: Parameters<typeof unanswered>[1] = {
    same: { type: 'noul', instructions: '' },
    like: { type: 'score', instructions: '', criteria: ['no', 'yes'] },
    is: { type: 'choice', instructions: '', criteria: { door: '', leg: '' } },
  }
  expect(unanswered({ same: { noul: 0 }, like: { score: 1 }, is: { choice: 'door' } }, asked)).toEqual([])
  expect(unanswered({ same: {}, like: { score: 2 }, is: { choice: "'+x+'" } }, asked)).toEqual(['same', 'like', 'is'])
  expect(unanswered(undefined, asked)).toHaveLength(3)
})

test('a name with anything in it is one word for a shell', () => {
  expect(quoted('models/chair-2.glb')).toBe('models/chair-2.glb')
  expect(quoted("a b's $(rm x).glb")).toBe(`'a b'\\''s $(rm x).glb'`)
})

describe('pictures and colors', () => {
  test('one row for each, or one beside the other', async () => {
    const model = await modelShapes(tableGlb())
    const sizeOf = async (png: Uint8Array) => {
      const { width, height } = await new Bun.Image(png).metadata()
      return [width, height]
    }
    expect(await sizeOf(sheet([model, model], { cell: 100 }))).toEqual([500, 200])
    expect(await sizeOf(sheet([model, model], { cell: 100, views: ['angle'], isAcross: true }))).toEqual([200, 100])
  })

  test('a picture is read where a part has its place on it', () => {
    // Red and green above, blue and white below; the lower line says how it differs from the upper one.
    const lines = [0, 255, 0, 0, 0, 255, 0, 2, 0, 0, 0, 0, 0, 0].map((v) => v & 255)
    lines.splice(7, 7, 2, 1, 0, 255, 255, 0, 255)
    const chunk = (name: string, data: Uint8Array) => {
      const bytes = Buffer.alloc(12 + data.length)
      bytes.writeUInt32BE(data.length)
      bytes.write(name, 4, 'latin1')
      bytes.set(data, 8)
      return bytes
    }
    const head = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0])
    const png = Buffer.concat([
      Buffer.alloc(8),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(Uint8Array.from(lines))),
    ])
    const at = pixelsOf(png)
    expect([at(0.2, 0.2), at(0.7, 0.2), at(0.2, 0.7), at(1.7, -0.3)]).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) // prettier-ignore
  })

  test('colors nobody tells apart are near each other', () => {
    expect(colorsApart('#8a6a52', '#8c6b50')).toBeLessThan(0.02)
    expect(colorsApart('#8a6a52', '#dddddd')).toBeGreaterThan(0.2)
  })
})

describe('what is written', () => {
  test('sizes in the words of the options', () => {
    const width = sum(0, { width: 1 })
    expect(textOf(plus(sum(-0.02), width, 0.5))).toBe('width / 2 - 0.02')
    expect(textOf(plus(sum(0.02), width, -0.5))).toBe('0.02 - width / 2')
    expect(textOf(minus(width, width))).toBe('0')
    expect(textOf([sum(0.1, { 'i * rise': 1 }), 0.25, 'wood'])).toBe('[0.1 + i * rise, 0.25, wood]')
  })
})

test('a picture is only looked for within the data of its file', async () => {
  const box = { name: 'box', size: [1, 1, 1] as [number, number, number], at: [0, 0, 0] as [number, number, number] }
  const of = (view: object) =>
    openGlb(
      glbOf([box], {
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        textures: [{ source: 0 }],
        images: [{ bufferView: 0 }],
        bufferViews: [{ buffer: 0, ...view }],
      }),
    )
  for (const view of [{ byteOffset: -40, byteLength: 40 }, { byteOffset: 8 }, { byteLength: 1e6 }])
    await expect(lookOf(of(view), 0)).rejects.toThrow('not within its data')
})

describe('general shapes and splits', () => {
  test('clipTriangles separates a mesh cleanly at a plane', () => {
    const [cube] = partShapes([box([0.4, 0.4, 0.6], [0, 0, 0])])
    const [below, above] = clipTriangles(cube!.corners, 2, 0.25)
    expect(below.length).toBeGreaterThan(0)
    expect(above.length).toBeGreaterThan(0)
    for (let i = 2; i < below.length; i += 3) expect(below[i]!).toBeLessThanOrEqual(0.25 + 1e-9)
    for (let i = 2; i < above.length; i += 3) expect(above[i]!).toBeGreaterThanOrEqual(0.25 - 1e-9)
  })

  test('a shaker door splits into its frame and backing without seam error', () => {
    const frame: Part = {
      shape: 'outline',
      outline: [
        [-0.2, 0],
        [0.2, 0],
        [0.2, 0.4],
        [-0.2, 0.4],
      ],
      holes: [
        [
          [-0.14, 0.06],
          [0.14, 0.06],
          [0.14, 0.34],
          [-0.14, 0.34],
        ],
      ],
      thick: 0.006,
      at: [0, -0.013, 0],
      surface: '#a07040',
    }
    const door = joined([frame, box([0.4, 0.02, 0.4], [0, 0, 0])])
    const parts = split(door, { mean: 0.001, worst: 0.004 }, false)
    expect(parts).toHaveLength(2)
  })

  test('an open lampshade stays open at both ends and moves with height', async () => {
    const shade: Part = {
      shape: 'cylinder',
      size: [0.34, 0.34, 0.32],
      top: 0.8,
      at: [0, 0, 1.2],
      cut: [{ shape: 'cylinder', size: [0.33, 0.33, 0.36], top: 0.8, at: [0, 0, 1.18] }],
      surface: '#dddddd',
    }
    const [shape] = partShapes([shade])
    const fit = fitsOf(shape!)[0]!
    expect(fit.part.shape).toBe('cylinder')
    expect(fit.part.cut?.length).toBe(1)
    expect(fit.mean).toBeLessThan(0.002)
    // Lamp head parts (shade + rim) stay together when height changes.
    const { text } = await rebuilt('tablelamp', [
      ['plinth', { shape: 'cylinder', size: [0.16, 0.16, 0.02], at: [0, 0, 0], surface: '#222222' }],
      ['pole', { shape: 'cylinder', size: [0.015, 0.015, 0.3], at: [0, 0, 0.02], surface: '#555555' }],
      [
        'shade',
        {
          shape: 'body',
          sections: [
            [0, 0.12, 0.12],
            [0.1, 0.06, 0.06],
          ],
          at: [0, 0, 0.28],
          hollow: 0.004,
          surface: '#333333',
        },
      ],
      ['trim', { shape: 'ring', size: [0.12, 0.12, 0.01], thick: 0.004, at: [0, 0, 0.275], surface: '#aa9966' }],
    ])
    const tall = await checkProp(text, { options: { height: 0.5 } })
    expect(tall.problems).toEqual([])
    const rim = tall.parts!.find(({ shape: s }) => s === 'ring')!
    const body = tall.parts!.find(({ shape: s }) => s === 'body')!
    expect(body.at![2] - rim.at![2]).toBeCloseTo(0.005, 2)
  })

  test('a doubly-curved shell fits as a sheet and stretches in width', async () => {
    const shell: Part = {
      shape: 'sheet',
      thick: 0.04,
      lines: [
        [
          [-0.22, 0.08, 0.4],
          [0, 0.13, 0.4],
          [0.22, 0.08, 0.4],
        ],
        [
          [-0.21, 0.14, 0.7],
          [0, 0.19, 0.7],
          [0.21, 0.14, 0.7],
        ],
        [
          [-0.17, 0.22, 1.0],
          [0, 0.26, 1.0],
          [0.17, 0.22, 1.0],
        ],
      ],
      surface: '#445566',
    }
    const [shape] = partShapes([shell])
    const fit = fitsOf(shape!)[0]!
    expect(fit.part.shape).toBe('sheet')
    expect(fit.mean).toBeLessThan(0.003)
    const { text } = await rebuilt('chair', [
      ['leg', box([0.04, 0.04, 0.38], [-0.18, -0.18, 0])],
      ['leg', box([0.04, 0.04, 0.38], [0.18, -0.18, 0])],
      ['leg', box([0.04, 0.04, 0.38], [-0.18, 0.1, 0])],
      ['leg', box([0.04, 0.04, 0.38], [0.18, 0.1, 0])],
      ['seat', box([0.44, 0.4, 0.06], [0, -0.05, 0.38])],
      ['backrest', shell],
    ])
    const wide = await checkProp(text, { options: { width: 0.54 } })
    expect(wide.problems).toEqual([])
    expect(wide.size![0]).toBeCloseTo(0.54, 1)
  })

  test('top end-caps on poles are kept while side fasteners stay out', () => {
    const shapes = partShapes([
      box([0.2, 0.2, 0.02], [0, 0, 0]),
      { shape: 'cylinder', size: [0.02, 0.02, 0.6], at: [0, 0, 0.02], surface: '#aaaaaa' },
      { shape: 'cylinder', size: [0.02, 0.02, 0.015], at: [0, 0, 0.62], surface: '#111111' },
      { shape: 'box', size: [0.006, 0.006, 0.006], at: [0.012, 0, 0.3], surface: '#111111' },
    ])
    const { kinds, small } = takenApart(shapes)
    expect(kinds.flat()).toHaveLength(3)
    expect(small).toBe(1)
  })

  test('an octagonal rim stays an outline and is not misread as a round ring', () => {
    const ring = (r: number) =>
      Array.from({ length: 8 }, (_, i): [number, number] => [
        r * Math.cos((i * Math.PI) / 4),
        r * Math.sin((i * Math.PI) / 4),
      ])
    const [oct] = partShapes([
      { shape: 'outline', flat: true, thick: 0.03, outline: ring(0.22), holes: [ring(0.18)], surface: '#997755' },
    ])
    const fit = fitsOf(oct!)[0]!
    expect(fit.part.shape).toBe('outline')
    expect(fit.mean).toBeLessThan(0.001)
  })

  test('grooves on a door stay inside one door and stretch with width and height', async () => {
    const groovedDoor: Part = {
      shape: 'box',
      size: [0.5, 0.02, 1.0],
      at: [0, -0.21, 0.04],
      cut: [{ shape: 'box', size: [0.54, 0.014, 0.006], at: [0, -0.223, 0.65] }],
      surface: '#dddddd',
    }
    const [shape] = partShapes([groovedDoor])
    const { kinds } = takenApart([shape!])
    const fitted = kinds.flat()
    expect(fitted).toHaveLength(1)
    expect(fitted[0]!.fits[0]!.part.cut?.length).toBe(1)
    const { text } = await rebuilt('wardrobe', [
      ['body', box([0.52, 0.4, 1.04], [0, 0, 0])],
      ['door', groovedDoor],
    ])
    expect(text).toContain('cut:')
    expect(text).toContain('joint')
    const wide = await checkProp(text, { options: { width: 0.7, height: 1.2 } })
    expect(wide.problems).toEqual([])
  })

  test('flush stacked doors get a small bevel so their seam stays visible', async () => {
    const { text } = await rebuilt('wardrobe', [
      ['body', box([0.6, 0.4, 1.2], [0, 0, 0])],
      ['door', box([0.58, 0.02, 0.58], [0, -0.21, 0.02])],
      ['door', box([0.58, 0.02, 0.58], [0, -0.21, 0.6])],
    ])
    expect(text).toContain('bevel:')
  })

  test('flat notched shelf boards stay one part so boards option survives', async () => {
    const notched = (z: number): Part => ({
      shape: 'outline',
      flat: true,
      thick: 0.025,
      at: [0, 0, z],
      outline: [
        [-0.36, -0.1],
        [-0.36, 0.1],
        [-0.32, 0.1],
        [-0.32, 0.15],
        [0.32, 0.15],
        [0.32, 0.1],
        [0.36, 0.1],
        [0.36, -0.1],
        [0.32, -0.1],
        [0.32, -0.15],
        [-0.32, -0.15],
        [-0.32, -0.1],
      ],
      surface: '#a07040',
    })
    const [board] = partShapes([notched(0.3)])
    const { kinds } = takenApart([board!])
    expect(kinds.flat()).toHaveLength(1)
    expect(kinds.flat()[0]!.fits[0]!.part.shape).toBe('outline')
  })

  test('evenly spaced full-wrap channels become touching repeat ribs that stretch cleanly', async () => {
    const profile: [number, number][] = [
      [-0.25, 0],
      [0.2, 0],
      [0.25, 0.42],
      [0.18, 0.42],
      [0.12, 0.12],
      [-0.25, 0.12],
    ]
    // One continuous cushion with 3 evenly spaced vertical grooves across both seat top and front.
    const xs = [-0.24, 0, 0.24]
    const sofaCushion = partShapes([
      {
        shape: 'outline',
        outline: profile,
        thick: 0.96,
        at: [0, 0, 0.2],
        rotate: 90,
        cut: [
          ...xs.map((x) => ({
            shape: 'box' as const,
            size: [0.008, 0.02, 0.32] as [number, number, number],
            at: [x, 0.115, 0.32] as [number, number, number],
            rotate: [-11.3, 0, 0] as [number, number, number],
          })),
          ...xs.map((x) => ({
            shape: 'box' as const,
            size: [0.008, 0.42, 0.02] as [number, number, number],
            at: [x, -0.05, 0.315] as [number, number, number],
          })),
        ],
        surface: '#335566',
      },
    ])[0]!
    const base = partShapes([box([0.96, 0.4, 0.2], [0, 0, 0])])
    const all = [...base, sofaCushion]
    const found = takenApart(all)
    const ribs = found.kinds.find((k) => k.length === 4)
    expect(ribs).toBeDefined()
    const names = { ...drafted(found.kinds), furniture: 'sofa' as const }
    const { text } = await triedOut(names, all)
    expect(text).toContain('repeat:')
    const wide = await checkProp(text, { options: { width: 1.3 } })
    expect(wide.problems).toEqual([])
    expect(wide.size![0]).toBeCloseTo(1.3, 1)
  })

  test('slightly tilted flat outlines stretch in height', async () => {
    const leg = (sx: number, sy: number): Part => ({
      shape: 'outline',
      flat: true,
      thick: 0.5,
      at: [sx * 0.14, sy * 0.14, 0],
      rotate: [sy * 4, -sx * 4, 0],
      outline: [
        [-0.025, -0.025],
        [0.025, -0.025],
        [0.025, -0.015],
        [-0.015, -0.015],
        [-0.015, 0.025],
        [-0.025, 0.025],
      ],
      surface: '#888888',
    })
    const { text } = await rebuilt('stool', [
      ['leg', leg(-1, -1)],
      ['leg', leg(1, -1)],
      ['leg', leg(-1, 1)],
      ['leg', leg(1, 1)],
      ['seat', box([0.36, 0.36, 0.03], [0, 0, 0.49])],
    ])
    expect(text).toContain('height:')
    const tall = await checkProp(text, { options: { height: 0.65 } })
    expect(tall.problems).toEqual([])
  })
})

test('an answer that is none is told, not taken for a no or a yes', () => {
  const questions = { colors: { type: 'noul' as const, instructions: '' } }
  const wrong = (noul: unknown) => unanswered({ colors: { noul: noul as number } }, questions)
  expect([null, '', undefined, Number.NaN, 2].map(wrong)).toEqual(Array(5).fill(['colors']))
  expect([0, 0.5, 1].map(wrong)).toEqual([[], [], []])
})

test('the color at the corners of a model counts', async () => {
  const boxes = [{ name: 'red', at: [0, 0, 0] as [number, number, number], size: [1, 1, 1] as [number, number, number], color: [1, 1, 1] as [number, number, number] }] // prettier-ignore
  const { json } = openGlb(glbOf(boxes)) as { json: Record<'accessors' | 'bufferViews', object[]> & { meshes: { primitives: { attributes: Record<string, number> }[] }[] } } // prettier-ignore
  json.meshes[0]!.primitives[0]!.attributes.COLOR_0 = json.accessors.length
  json.accessors.push({ bufferView: json.bufferViews.length, componentType: 5121, normalized: true, type: 'VEC4', count: 24 }) // prettier-ignore
  json.bufferViews.push({ buffer: 0, byteOffset: 360, byteLength: 96 })
  const { meshes, accessors, bufferViews } = json
  const model = glbOf(boxes, { meshes, accessors, bufferViews }, Array(24).fill([255, 0, 0, 255]).flat())
  expect((await modelShapes(model))[0]!.color).toBe('#ff0000')
})

test('a round post is not taken for a square one of the same size and weight', () => {
  const post = (square: boolean, x: number) => {
    const at = (i: number, z: number) => {
      const [c, s] = [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]
      const r = 0.5 / (square ? Math.max(Math.abs(c), Math.abs(s)) : 1)
      return [x + r * c, r * s, z]
    }
    const corners = Array.from({ length: 16 }, (_, i) => {
      const [a, b, c, d] = [at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1)]
      return [a, b, c, a, c, d, [x, 0, 0], b, a, [x, 0, 1], d, c].flat()
    })
    return shapeOf('', '#ffffff', '', corners.flat())
  }
  const shapes = [post(true, -1), post(false, 1), post(true, 3)]
  for (const fit of [quickFitOf, (shape: Shape) => fitsOf(shape)[0]!])
    for (const shape of shapes) expect(offBetween(shape, partShapes([fit(shape).part])[0]!).mean).toBeLessThan(0.001)
})
