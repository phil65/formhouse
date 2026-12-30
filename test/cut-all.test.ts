import { describe, expect, test } from 'bun:test'
import { newDraft, runStep } from '../src/agent/carpentry'
import { createTools } from '../src/agent/tools'
import { blankHouse } from '../src/house/blank'
import { partBoxes } from '../src/house/catalog'
import { cutAll } from '../src/house/cut-all'
import { cutFaces, cutFaults } from '../src/house/cuts'
import type { Cut, P3, Part } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { checkProp, rebuild } from '../src/index'

const board = (name: string, at: P3, size: P3 = [1, 0.02, 1], more: Partial<Part> = {}): Part => ({ name, shape: 'box', size, at, surface: 'wood', ...more }) // prettier-ignore
/** A pipe from the front to the back, half a metre high. */
const PIPE: Cut = { shape: 'cylinder', size: [0.1, 0.1, 4], at: [0, 2, 0.5], rotate: [90, 0, 0] }
const boards = [board('front', [0, -0.5, 0]), board('middle', [0, 0, 0]), board('back', [0, 0.5, 0])]
const names = (parts: Part[][]) => parts.map((all) => all.map(({ name }) => name))

/** Cubic metres of what is drawn of a part. */
function volume(part: Part): number {
  const { positions } = cutFaces({ ...part, cut: part.cut ?? [] })
  let sum = 0
  for (let i = 0; i < positions.length; i += 3) {
    const [[a, b, c], [d, e, f], [g, h, k]] = positions.slice(i, i + 3) as [P3, P3, P3]
    sum += a * (e * k - f * h) + b * (f * g - d * k) + c * (d * h - e * g)
  }
  return sum / 6
}

describe('cutAll', () => {
  test('takes one hole out of all it goes through, and leaves the others as they are', () => {
    const beside = board('beside', [3, 0, 0])
    const { parts, whole } = cutAll([...boards, beside], [PIPE])
    expect(names(parts)).toEqual([['front'], ['middle'], ['back'], ['beside']])
    expect(parts.map(([one]) => one!.cut?.length)).toEqual([1, 1, 1, undefined])
    expect(parts[3]![0]).toBe(beside)
    expect(whole).toEqual([])
    for (const [one] of parts.slice(0, 3)) expect(volume(one!)).toBeCloseTo(0.02 - Math.PI * 0.05 ** 2 * 0.02, 5)
  })

  test('each part has only those copies of a cut that go through it, beside its own cuts', () => {
    const own: Cut = { shape: 'box', size: [0.1, 1, 0.1], at: [-0.4, -0.5, 0.8] }
    const row: Cut = { ...PIPE, repeat: { count: 4, step: [1, 0, 0] } }
    const { parts } = cutAll([{ ...boards[0]!, cut: [own] }, board('right', [2.5, 0, 0], [2, 0.02, 1])], [row])
    expect(parts[0]![0]!.cut).toHaveLength(2)
    expect(parts[0]![0]!.cut![0]).toEqual(own)
    expect(parts[1]![0]!.cut!.map(({ at }) => at![0])).toEqual([2, 3])
  })

  test('a window in a row of slats: only those in the way are cut, and one that is within it is gone', () => {
    const slats = board('slat', [-0.45, 0, 0], [0.08, 0.02, 1], { repeat: { count: 10, step: [0.1, 0, 0] }, mass: 10 })
    const [all] = cutAll(slats, [{ shape: 'box', size: [0.3, 1, 0.4], at: [0, 0, 0.3] }]).parts
    expect(all!.map(({ name, cut }) => [name, cut?.length ?? 0])).toEqual(
      Array.from({ length: 10 }, (_, i) => [`slat ${i + 1}`, i > 2 && i < 7 ? 1 : 0]),
    )
    expect(all!.every(({ repeat, mass }) => !repeat && mass === 1)).toBe(true)
    const tall = cutAll(slats, [{ shape: 'box', size: [0.3, 1, 3], at: [0.05, 0, -1] }]).parts[0]!
    expect(tall.map(({ at }) => at![0])).toEqual([-0.45, -0.35, -0.25, -0.15, 0.25, 0.35, 0.45])
    // Where nothing goes through it, it stays a row.
    expect(cutAll([slats, ...boards], [{ ...PIPE, at: [0.5, 2, 0.5], size: [0.02, 0.02, 4] }]).parts[0]).toEqual([slats]) // prettier-ignore
  })

  test('of two mirrored sides only the one in the way is cut', () => {
    const [sides] = cutAll(board('side', [1, 0, 0], [0.02, 1, 1], { mirror: 'x' }), [{ shape: 'box', size: [0.5, 0.2, 0.2], at: [-1, 0, 0.4] }]).parts // prettier-ignore
    expect(sides!.map(({ name, at, cut }) => [name, at![0], cut?.length ?? 0])).toEqual([['side 1', 1, 0], ['side 2', -1, 1]]) // prettier-ignore
  })

  test('with keep only what lies in it stays of all of them', () => {
    const { parts } = cutAll([...boards, board('beside', [3, 0, 0])], [{ shape: 'box', size: [0.5, 0.6, 2], at: [0, 0, -0.5], keep: true }]) // prettier-ignore
    expect(names(parts)).toEqual([[], ['middle'], [], []])
    const [{ min, max }] = partBoxes(parts[1]![0]!) as [ReturnType<typeof partBoxes>[number]]
    expect(max[0] - min[0]).toBeCloseTo(0.5, 5)
  })

  test('what has no inside stays whole, and is named where it is in the way', () => {
    const rail = (name: string, z: number): Part => ({ name, shape: 'tube', path: [[-1, 0, z], [1, 0, z]], thick: 0.04, surface: 'steel' }) // prettier-ignore
    const { parts, whole } = cutAll([...boards, rail('rail', 0.5), rail('high rail', 2)], [PIPE])
    expect(parts[3]).toEqual([rail('rail', 0.5)])
    expect(whole).toEqual(['rail'])
    expect(() => cutAll([rail('rail', 0.5)], [PIPE])).toThrow('none of these parts is one')
  })

  test('a cut of its own that a turned copy loses by the last digit is no trap', () => {
    const row = board('row', [0, 0, 0], [1, 1, 1], { repeat: { count: 2, around: 'z', angle: 17 }, cut: [{ shape: 'box', size: [0.1, 0.1, 2], at: [0.5498, 0, -0.5] }] }) // prettier-ignore
    const [all] = cutAll(row, [{ shape: 'box', size: [0.1, 0.1, 2], at: [0, 0, -0.5] }]).parts
    expect(all).toHaveLength(2)
    for (const one of all!) expect(cutFaults(one)).toEqual([])
    // Also of a copy that the new cut doesn't meet.
    const [beside] = cutAll(row, [{ shape: 'box', size: [0.02, 0.02, 2], at: [-0.49, -0.49, -0.5] }]).parts
    for (const one of beside!) expect(cutFaults(one)).toEqual([])
  })

  test('meets a smooth body where it is drawn, not only where its sections are', () => {
    const body: Part = { name: 'belly', shape: 'body', surface: 'wood', sections: [[0, 0.1, 0.1], [1, 1, 1], [2, 1, 1], [3, 0.1, 0.1]] } // prettier-ignore
    const dent: Cut = { shape: 'box', size: [0.02, 0.1, 0.2], at: [0.52, 0, 1.4] }
    expect(cutFaults({ ...body, cut: [dent] })).toEqual([])
    expect(cutAll(body, [dent]).parts[0]![0]!.cut).toEqual([dent])
  })

  test('within a hole that is there already it takes nothing', () => {
    const hole = (wide: number): Cut => ({ shape: 'box', size: [wide, 1, wide], at: [0, 0, 0.5 - wide / 2] })
    const row = board('row', [0, 0, 0], [0.5, 0.02, 1], { repeat: { count: 3, step: [1, 0, 0] }, cut: [hole(0.2)] })
    expect(() => cutAll(row, [hole(0.1)])).toThrow('takes nothing from any of them')
    expect(cutAll([row, board('back', [0, 0.1, 0])], [hole(0.1)]).parts[0]).toEqual([row])
    expect(cutAll(row, [hole(0.3)]).parts[0]!.map(({ cut }) => cut!.length)).toEqual([2, 1, 1])
  })

  test('works as far out as a part may be', () => {
    const cut: Cut = { shape: 'box', size: [0.1, 0.1, 2], at: [250, 0, -0.5] }
    expect(cutAll(board('far', [250, 0, 0]), [cut]).parts[0]![0]!.cut).toEqual([cut])
    expect(cutAll(board('far', [250, 0, 0]), [{ ...cut, keep: true }]).parts[0]).toHaveLength(1)
  })

  test('stops after its time, also with what it does not cut', () => {
    const lines = Array.from({ length: 7 }, (_, i): P3[] => [[0, i, 1], [1, i, 1]]) // prettier-ignore
    const sheets = Array.from({ length: 40 }, (_, i): Part => ({ name: `sheet ${i}`, shape: 'sheet', lines, folds: 25, surface: 'fabric', repeat: { count: 2000, step: [0.1, 0, 0] } })) // prettier-ignore
    const start = performance.now()
    expect(() => cutAll([...boards, ...sheets], [{ ...PIPE, at: [0, 2, 0.5] }])).toThrow('it takes too long')
    expect(performance.now() - start).toBeLessThan(8000)
  }, 20_000)

  test('says what is wrong', () => {
    expect(() => cutAll(boards, [PIPE, { ...PIPE, at: [0, 2, 1.2] }])).toThrow(/cut 2 takes nothing from any .* nearest is part "front": .* 0\.15 m above/) // prettier-ignore
    expect(() => cutAll(boards, [])).toThrow('list of 1 to 60 shapes')
    expect(() => cutAll([], [PIPE])).toThrow('at least one part')
    expect(() => cutAll(['front'], [PIPE])).toThrow('a list of parts')
    expect(() => cutAll([{ ...boards[0]!, size: 3 }], [PIPE])).toThrow('size')
    expect(() => cutAll(boards, [PIPE, { shape: 'box' }])).toThrow('cut 2: shape "box" needs size')
    expect(() => cutAll(boards, [{ shape: 'tube' }])).toThrow(/cut/)
    expect(() => cutAll(boards, [{ ...PIPE, keep: true, mirror: 'x' }])).toThrow('cut 1: keep')
    expect(() => cutAll(boards, [{ shape: 'box', size: [9, 9, 9], at: [0, 0, -1] }])).toThrow('all of these parts away')
    const many = board('many', [0.1, 0, 0], [0.01, 0.01, 1], { mirror: 'xy', repeat: { count: 1000, step: [0.001, 0, 0] } }) // prettier-ignore
    expect(() => cutAll(many, [{ ...PIPE, at: [0.1, 2, 0.5] }])).toThrow('more than 2000 parts')
  })
})

describe('cutAll in programs', () => {
  const PARTS = `[-0.5, 0, 0.5].map((y, i) => part('board ' + i, { shape: 'box', size: [1, 0.02, 1], at: [0, y, 0], surface: 'wood' }))`
  const CUT = `{ shape: 'cylinder', size: [0.1, 0.1, 4], at: [0, 2, 0.5], rotate: [90, 0, 0] }`
  const file = (body: string) => `export default function () {\n${body}\n}`

  test('of pieces, with groups, too', async () => {
    const made = await checkProp(file(`return { parts: cutAll(${PARTS}, [${CUT}]) }`))
    expect(made.problems).toEqual([])
    expect(made.parts!.map(({ name, cut }) => [name, cut!.length])).toEqual([['board 0', 1], ['board 1', 1], ['board 2', 1]]) // prettier-ignore
    const row = await checkProp(
      file(`const slats = part('slat', { shape: 'box', size: [0.08, 0.02, 1], at: [-0.25, 0, 0], surface: 'wood', repeat: { count: 6, step: [0.1, 0, 0] } })
      const rail = part('rail', { shape: 'tube', path: [[-0.3, 0, 0.5], [0.3, 0, 0.5]], thick: 0.03, surface: 'steel' })
      return { parts: group('gate', { parts: cutAll([slats, rail], [${CUT}]), at: [0.5, 0, 0] }) }`),
    )
    expect(row.parts!.map(({ name }) => name)).toEqual([...[1, 2, 3, 4, 5, 6].map((i) => `gate slat ${i}`), 'gate rail']) // prettier-ignore
    expect(row.problems.slice(0, 1)).toEqual([expect.objectContaining({ severity: 'warning', line: 4, message: expect.stringContaining('leaves "rail" whole') })]) // prettier-ignore
  })

  test('of pieces: only of what is a part, and a mistake has its line', async () => {
    const put = await checkProp(file(`return { parts: cutAll([put('cup', { from: 'cup' })], [${CUT}]) }`))
    expect(put.problems[0]!.message).toContain('can\'t cut put "cup"')
    const missed = await checkProp(file(`const all = ${PARTS}\nreturn { parts: cutAll(all, [{ ...${CUT}, at: [5, 2, 0.5] }]) }`)) // prettier-ignore
    expect(missed.problems[0]).toMatchObject({ line: 3, message: expect.stringContaining('takes nothing from any of them') }) // prettier-ignore
    const twice = await checkProp(file(`const all = ${PARTS}\nreturn { parts: [all, cutAll(all, [${CUT}])] }`))
    expect(twice.problems[0]!.message).toContain('gives back "board 0" twice')
  })

  test('of pieces: names are free or taken whatever the order, and a call that fails changes nothing', async () => {
    const slats = `const slat = part('slat', { shape: 'box', size: [0.08, 0.02, 1], at: [-0.1, 0, 0], surface: 'wood', repeat: { count: 3, step: [0.1, 0, 0] } })`
    // This one is taken away, so its name is free.
    const gone = `const gone = part('slat 1', { shape: 'box', size: [0.02, 0.02, 0.02], at: [0, 0, 0.49], surface: 'wood' })`
    for (const list of ['[slat, gone]', '[gone, slat]']) {
      const { problems, parts } = await checkProp(
        file(`${slats}\n${gone}\nreturn { parts: cutAll(${list}, [${CUT}]) }`),
      )
      expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
      expect(parts!.map(({ name }) => name)).toEqual(['slat 1', 'slat 2', 'slat 3'])
    }
    const caught = await checkProp(file(`${slats}\nconst other = part('slat 2', { shape: 'box', size: [1, 0.02, 0.1], at: [0, 0.1, 0], surface: 'wood' })\ntry { cutAll([slat], [${CUT}]) } catch {}\nreturn { parts: [slat, other] }`)) // prettier-ignore
    expect(caught.parts!.map(({ name }) => name)).toEqual(['slat', 'slat 2'])
    expect(caught.problems).toEqual([])
  })

  test('of the workshop, by name', async () => {
    const notes: string[] = []
    const draft = newDraft({ base: [], values: {} })
    await runStep(draft, `${PARTS}; part('rail', { shape: 'tube', path: [[-1, 0, 0.5], [1, 0, 0.5]], thick: 0.03, surface: 'steel' }); cutAll('*', [${CUT}])`, undefined, { note: (text) => void notes.push(text) }) // prettier-ignore
    expect(draft.parts.map(({ name, cut }) => [name, cut?.length ?? 0])).toEqual([['board 0', 1], ['board 1', 1], ['board 2', 1], ['rail', 0]]) // prettier-ignore
    expect(notes).toEqual([expect.stringContaining('"rail" whole')])
  })

  test('of a house and of a build', async () => {
    const plain = `[-0.5, 0.5].map((y, i) => ({ name: 'board-' + i, shape: 'box', size: [1, 0.02, 1], at: [0, y, 0], surface: 'wood' }))`
    const blank = () => blankHouse('Ground', { floor: 'Ground floor', room: 'Room' })
    const store = new HouseStore({ original: blank() })
    await createTools(store).find(({ name }) => name === 'run')!.handler({ label: 'boards', code: `add('custom', { position: [0, 0], parts: cutAll(${plain}, [${CUT}]) })` }) // prettier-ignore
    expect(store.house.objects.at(-1)!.parts!.map(({ cut }) => cut?.length)).toEqual([1, 1])
    const { house } = await rebuild(blank(), 'wall', { code: `export default () => ({ things: [thing('wall', { parts: cutAll(${plain}, [${CUT}]) })] })` }) // prettier-ignore
    expect(house.objects[0]!.parts!.map(({ cut }) => cut?.length)).toEqual([1, 1])
  })
})
