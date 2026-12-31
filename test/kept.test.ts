import { expect, test } from 'bun:test'
import { type FilmTry, readFilm } from '../src/agent/films'
import { dropFilm, findKept, keepFilm, newlyInTheWay, renameFilm, tryKept, writtenOf } from '../src/agent/kept'
import { rehearse } from '../src/house/film'
import { inTheWay } from '../src/house/film-check'
import { createTools } from '../src/agent/tools'
import { houseSchema } from '../src/house/json-schema'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import { CameraPath, wayAt } from '../src/view/camera-path'
import { testHouse } from './house'

const house = testHouse('en')
const SHOTS = [
  [
    { at: [4.2, 7.2, 1.7], look: 'fireplace' },
    { at: [3.8, 2, 1.5], look: 'fireplace', seconds: 7 },
  ],
]

test('a film is kept as it was written, under an id from its name', () => {
  const film = readFilm(house, SHOTS, { in: true })
  const written = writtenOf(house, SHOTS, { in: true, keep: 'x' }, film)!
  expect(written).toEqual({ shots: SHOTS, in: 1 })
  const { house: first, id } = keepFilm(house, written, ' Über den Garten ')
  expect(id).toBe('uber-den-garten')
  expect(first.films).toEqual([{ id, name: 'Über den Garten', shots: SHOTS, in: 1 }])
  expect(house.films).toBeUndefined()
  expect(validateHouse(first)).toEqual([])
  // The same name again replaces it, another one is another film; a name that gives the same id gets a number.
  const again = keepFilm(first, { shots: [SHOTS[0]!.slice(0, 1)] }, 'über den garten')
  expect(again.house.films).toHaveLength(1)
  expect(again.house.films![0]).toMatchObject({ id, name: 'über den garten', shots: [[SHOTS[0]![0]]] })
  const two = keepFilm(first, written, 'Uber den Garten!')
  expect(two.house.films!.map((one) => one.id)).toEqual([id, 'uber-den-garten-2'])
  expect(findKept(two.house, 'UBER DEN GARTEN!')?.id).toBe('uber-den-garten-2')
  expect(renameFilm(two.house, id, 'Garden').films![0]).toMatchObject({ id, name: 'Garden' })
  expect(dropFilm(two.house, id).films).toHaveLength(1)
  expect('films' in dropFilm(first, id)).toBe(false)
  expect(() => keepFilm(house, written, ' ')).toThrow('needs a name')
  // A renamed film keeps its id: its old name is free for another one, and does not replace it.
  const renamed = renameFilm(first, id, 'Garden')
  const other = keepFilm(renamed, written, 'uber-den-garten')
  expect(other.house.films!.map((one) => `${one.id} ${one.name}`)).toEqual([
    'uber-den-garten Garden',
    'uber-den-garten-2 uber-den-garten',
  ])
  // Ids the house accepts, whatever the name.
  const odd = ['House', '!!', `${'a'.repeat(39)} b`].reduce((to, name) => keepFilm(to, written, name).house, house)
  expect(odd.films!.map((one) => one.id)).toEqual(['film-house', 'film', 'a'.repeat(39)])
  expect(validateHouse(odd)).toEqual([])
})

test('what a house file says about its films is checked, and the schema knows them', () => {
  const bad = {
    ...house,
    films: [
      { id: 'a', name: 'A', shots: [] },
      { id: 'b', name: '', shots: SHOTS, more: 1 },
    ],
  }
  const problems = validateHouse(bad as unknown as House).join('\n')
  expect(problems).toContain('film "a": shots must be a list of shots')
  expect(problems).toContain('film "b": unknown field "more"')
  // What film() would refuse whatever the house is; the keys of a single shot may be more than there are shots in a film.
  const about = (shots: unknown) => validateHouse({ ...house, films: [{ id: 'a', name: 'A', shots }] } as House)
  for (const shots of [[null], [SHOTS[0], 3], [[]]])
    expect(about(shots).join()).toContain('each a list of keys or an object')
  expect(about(Array(25).fill(SHOTS[0])).join()).toContain('at most 24 shots')
  for (const shots of [Array(24).fill(SHOTS[0]), Array(40).fill(SHOTS[0]![0]), [{ keys: SHOTS[0], blend: 1 }]])
    expect(about(shots)).toEqual([])
  // All that film() takes and that is kept, also the short ways to say it.
  for (const shots of [
    ['fireplace'],
    [SHOTS[0], 'fireplace'],
    Array.from({ length: 25 }, (_, i) => [4, 2 + i / 10, 1.7]),
  ]) {
    const film = readFilm(house, shots)
    expect(validateHouse(keepFilm(house, writtenOf(house, shots, {}, film)!, 'Short').house)).toEqual([])
  }
  const twice = { ...house, films: ['A', 'B'].map((name) => ({ id: 'a', name, shots: SHOTS })) }
  expect(validateHouse(twice).join('\n')).toContain('already in use by another film')
  const schema = houseSchema() as { $defs: Record<string, { properties: Record<string, { description?: string }> }> }
  expect(schema.$defs.film!.properties.name!.description).toBe('What people call it.')
})

test('a film that lives from its program is not one to keep', () => {
  const film = readFilm(house, SHOTS, { things: [{ what: 'armchair', from: 'before', shot: 1 }] }, { before: moved() })
  expect(writtenOf(house, SHOTS, { things: [{ what: 'armchair', from: 'before', shot: 1 }] }, film)).toBeUndefined()
  function moved(): House {
    const next = structuredClone(house)
    next.objects.find((one) => one.id === 'armchair')!.position = [1.2, 5]
    return next
  }
})

test('a kept film is read against the house as it is: what stands in its way now is told', () => {
  const { house: kept } = keepFilm(house, { shots: SHOTS }, 'Fireplace')
  const film = kept.films![0]!
  expect(tryKept(kept, film).remarks.filter(inTheWay)).toEqual([])
  const blocked = structuredClone(kept)
  blocked.objects.push({ id: 'in-the-way', type: 'wardrobe', floor: 'ground', position: [4, 4.6], rotation: 0 })
  const now = newlyInTheWay(kept, blocked, film)
  expect(now.remarks.map(({ kind, id }) => `${kind} ${id}`)).toContain('thing in-the-way')
  // What was in the way before is not new.
  expect(newlyInTheWay(blocked, blocked, film).remarks).toEqual([])
  // What it looks at is gone: it can't be read.
  const gone = { ...kept, objects: kept.objects.filter((one) => one.id !== 'fireplace') }
  const unread = newlyInTheWay(kept, gone, film)
  expect(unread.film).toBeUndefined()
  expect(unread.error).toContain('fireplace')
  expect(newlyInTheWay(gone, gone, film).error).toBeUndefined()
})

test('the helper keeps a film, plays it again, hears what a change did to it, and forgets it', async () => {
  const store = new HouseStore({ original: house })
  const shown: FilmTry[][] = []
  const [tool] = createTools(
    store,
    { current: () => ({}), selected: () => null, show: () => {}, capture: () => Promise.resolve('') },
    { onFilms: (tries) => shown.push(tries) },
  )
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map((part) => part.text ?? '').join('\n')
  const shots = JSON.stringify(SHOTS)

  const kept = await run(`return film(${shots}, {keep: 'Fireplace'}).kept`)
  expect(kept).toContain('film "fireplace" kept')
  expect(kept.split('\n').at(-1)).toBe('fireplace')
  expect(store.house.films).toEqual([{ id: 'fireplace', name: 'Fireplace', shots: SHOTS }])
  expect(shown.at(-1)!.at(-1)).toMatchObject({
    kept: { id: 'fireplace', name: 'Fireplace' },
    written: { shots: SHOTS },
  })
  // One that is only tried can be kept by the person: it comes with what was written.
  await run(`film(${shots})`)
  expect(shown.at(-1)!.at(-1)!.written).toEqual({ shots: SHOTS })
  expect(shown.at(-1)!.at(-1)!.kept).toBeUndefined()

  expect(await run('return house.films.map((one) => one.id)')).toContain('fireplace')
  expect(await run('return house.text()')).toContain(
    'Films kept with the house (film(id) plays one): fireplace "Fireplace"',
  )
  const again = await run('const {id, shots, good} = film("Fireplace"); return {id, keys: shots[0].length, good}')
  expect(again).toContain('"id":"fireplace","keys":2')
  expect(shown.at(-1)!.at(-1)!.kept).toEqual({ id: 'fireplace', name: 'Fireplace' })

  const blocked = await run('add("wardrobe", {id: "in-the-way", at: [4, 4.6], floor: "ground"})')
  expect(blocked).toContain('The kept film fireplace ("Fireplace") has something in its way now')
  expect(blocked).toContain('goes through in-the-way')
  // Told once: the next change that leaves it as it is says nothing.
  expect(await run('set("armchair", {rotation: 45})')).not.toContain('kept film')

  // What a program gets is a copy.
  await run('film("fireplace").shots[0][0].at = [0, 0, 9]')
  expect(store.house.films![0]!.shots).toEqual(SHOTS)
  // Kept and blocked in one program: told as well.
  await run('remove("in-the-way")')
  const both = await run(
    `film(${shots}, {keep: 'Second'}); add("wardrobe", {id: "in-the-way", at: [4, 4.6], floor: "ground"})`,
  )
  expect(both).toContain('The kept film second ("Second") has something in its way now')
  // Everything in one object, options beside it or not.
  expect(await run(`return film({shots: ${shots}, keep: 'Third'}, {}).kept`)).toContain('film "third" kept')

  expect(await run('return film("fireplace", null)')).toContain('Forgot the film fireplace')
  expect(store.house.films!.map((one) => one.id)).toEqual(['second', 'third'])
  expect(await run('try { film("fireplace") } catch (error) { return error.message }')).toContain('keeps no film')
  store.undo()
  expect(store.house.films).toHaveLength(3)
})

test('a film kept in a run that began anew was never kept', async () => {
  const cube = `export default () => ({ parts: [part('box', { shape: 'box', surface: 'wood', size: [2, 2, 2], at: [0, 0, 0] })] })`
  const store = new HouseStore({ original: house })
  const [tool] = createTools(store, undefined, { props: () => cube })
  // How large it is only the second run knows.
  const code = `const id = add('custom', { from: 'cube.prop.ts', at: [4, 4.6], floor: 'ground' })
    if (house.get(id).size[0] !== 2) film(${JSON.stringify(SHOTS)}, { keep: 'Fireplace' })
    remove(id)`
  const parts = (await tool!.handler({ label: 'x', code })) as { text?: string }[]
  expect(store.house.films).toBeUndefined()
  expect(parts.map(({ text }) => text ?? '').join()).not.toContain('kept')
})

test('the way of the camera is drawn in the colors of what was found on it', () => {
  const blocked = structuredClone(house)
  blocked.objects.push({ id: 'in-the-way', type: 'wardrobe', floor: 'ground', position: [4, 4.6], rotation: 0 })
  const { film, remarks } = tryKept(blocked, { id: 'a', name: 'A', shots: SHOTS })
  const hit = remarks.find((one) => one.id === 'in-the-way')!
  expect(wayAt(remarks, 0, (hit.from + hit.to) / 2)).toBe('stuck')
  expect(wayAt(remarks, 0, 0)).toBe('free')
  expect(wayAt([{ ...hit, kind: 'fast' }], 0, hit.from)).toBe('tight')
  expect(wayAt([{ ...hit, kind: 'unseen' }], 0, hit.from)).toBe('free')
  const path = new CameraPath()
  const rehearsal = rehearse(blocked, film!)
  path.show(rehearsal, remarks)
  path.at(3)
  expect(path.shown).toBe(rehearsal)
  // A line for the shot and the dots of its keys; the camera with its frame.
  const [way, camera] = path.children
  expect(way!.children).toHaveLength(2)
  expect(camera!.visible && camera!.children.length).toBe(2)
  path.at(undefined)
  expect(camera!.visible).toBe(false)
  path.show(null)
  expect(way!.children).toHaveLength(0)
  path.dispose()
})
