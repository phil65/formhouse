import { expect, test } from 'bun:test'
import example from './house.json'
import { applyOps, EditError } from '../src/house/edit'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'

const original = example as unknown as House
const KEY = 'formhouse:house'

class Memory {
  items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
}

const red = [{ op: 'set', id: 'sofa', surface: 'red' }]
const blue = [{ op: 'set', id: 'sofa', surface: 'blue' }]
const color = (store: HouseStore) => store.house.objects.find((o) => o.id === 'sofa')!.surface

test('undo and redo', () => {
  const store = new HouseStore({ original })
  expect([store.canUndo, store.undo(), store.redo()]).toEqual([false, undefined, undefined])
  store.edit(red, 'red sofa')
  store.edit(blue)
  expect(store.history).toEqual(['red sofa', 'changed sofa: surface red -> blue'])
  expect(store.undo()).toStartWith('changed sofa')
  expect(color(store)).toBe('red')
  expect(store.undo()).toBe('red sofa')
  expect(store.isOriginal).toBe(true)
  expect(store.redo()).toBe('red sofa')
  expect(color(store)).toBe('red')
  store.edit(blue)
  expect(store.canRedo).toBe(false)
})

test('a wrong edit and an edit without effect are no steps', () => {
  const store = new HouseStore({ original })
  expect(() => store.edit([{ op: 'remove', id: 'nothing' }])).toThrow(EditError)
  store.edit([{ op: 'set', id: 'scene', season: original.scene.season }])
  expect(store.canUndo).toBe(false)
  expect(store.house).toBe(original)
})

test('restore can be undone', () => {
  const store = new HouseStore({ original })
  expect(store.restore()).toBe(false)
  store.edit(red)
  expect(store.restore()).toBe(true)
  expect(store.house).toEqual(original)
  store.undo()
  expect(color(store)).toBe('red')
})

test('replace checks the house', () => {
  const store = new HouseStore({ original })
  expect(() => store.replace({} as House)).toThrow(EditError)
  store.replace({ ...original, name: 'Other' })
  expect(store.house.name).toBe('Other')
  store.undo()
  expect(store.house.name).toBe(original.name)
})

test('listeners', () => {
  const store = new HouseStore({ original })
  const names: string[] = []
  const stop = store.subscribe((house) => names.push(house.name))
  store.edit([{ op: 'set', id: 'house', name: 'A' }])
  store.undo()
  stop()
  store.redo()
  expect(names).toEqual(['A', original.name])
})

test('saves itself and comes back', () => {
  const storage = new Memory()
  new HouseStore({ original, storage }).edit(red)
  const again = new HouseStore({ original, storage })
  expect(color(again)).toBe('red')
  expect(again.originalChanged).toBe(false)
  again.edit([{ op: 'set', id: 'sofa', surface: original.objects.find((o) => o.id === 'sofa')!.surface ?? null }])
  expect(storage.items.size).toBe(0)
})

test('restore can be undone after a reload', () => {
  const storage = new Memory()
  const store = new HouseStore({ original, storage })
  store.edit(red)
  store.restore('back')
  const again = new HouseStore({ original, storage })
  expect([again.isOriginal, again.originalChanged, again.history]).toEqual([true, false, ['back']])
  again.undo()
  expect(color(again)).toBe('red')
  again.redo()
  expect(new HouseStore({ original, storage }).canUndo).toBe(true)
})

test('changes after a restore keep the ones before it', () => {
  const storage = new Memory()
  const store = new HouseStore({ original, storage })
  store.edit(red)
  store.restore()
  store.edit(blue)
  const again = new HouseStore({ original, storage })
  expect(color(again)).toBe('blue')
  again.undo()
  expect(again.isOriginal).toBe(true)
  again.undo()
  expect(color(again)).toBe('red')
})

test('after a restore a newer original is shown', () => {
  const storage = new Memory()
  const store = new HouseStore({ original, storage })
  store.edit(red)
  store.restore()
  const again = new HouseStore({ original: { ...original, name: 'Corrected' }, storage })
  expect([again.house.name, again.originalChanged, again.canUndo]).toEqual(['Corrected', false, true])
})

test('a broken house before a restore is left out', () => {
  const storage = new Memory()
  storage.setItem(KEY, '{"version":1,"base":"x","before":{"house":{},"label":"back"}}')
  const store = new HouseStore({ original, storage })
  expect([store.isOriginal, store.canUndo]).toEqual([true, false])
})

test('a new original keeps the changes and says so until restore', () => {
  const storage = new Memory()
  new HouseStore({ original, storage }).edit(red)
  const next = { ...original, name: 'Corrected' }
  new HouseStore({ original: next, storage }).edit(blue)
  const store = new HouseStore({ original: next, storage })
  expect([color(store), store.originalChanged]).toEqual(['blue', true])
  store.restore()
  expect([store.house.name, store.originalChanged]).toEqual(['Corrected', false])
})

test('broken saved data is put aside', () => {
  for (const text of ['{', '{"version":1,"house":{}}', 'null']) {
    const storage = new Memory()
    storage.setItem(KEY, text)
    const store = new HouseStore({ original, storage })
    expect(store.house).toBe(original)
    expect(store.unreadable).toBe(true)
    expect([...storage.items]).toEqual([[`${KEY}:broken`, text]])
  }
})

/** A saved house with a field that this version doesn't know, and the same without it. */
function fromAnotherVersion(): { text: string; readable: string } {
  const storage = new Memory()
  new HouseStore({ original, storage }).edit(red)
  const readable = storage.getItem(KEY)!
  return { readable, text: readable.replace('"house":{', '"house":{"welcome":"Hello",') }
}

test('what is put aside is never lost to the next one, and comes back when it can be read', () => {
  const { text, readable } = fromAnotherVersion()
  const storage = new Memory()
  storage.setItem(`${KEY}:broken`, '{')
  storage.setItem(KEY, text)
  new HouseStore({ original, storage, lasting: true })
  expect([...storage.items]).toEqual([
    [`${KEY}:broken`, '{'],
    [`${KEY}:broken-2`, text],
  ])
  storage.setItem(`${KEY}:broken-2`, readable)
  // Only a house of the person's, not the bench of the workshop
  expect(new HouseStore({ original, storage }).isOriginal).toBe(true)
  const store = new HouseStore({ original, storage, lasting: true })
  expect([color(store), store.unreadable]).toEqual(['red', false])
  expect([...storage.items]).toEqual([
    [`${KEY}:broken`, '{'],
    [KEY, readable],
  ])
})

test('a house that was put aside is said to be there at every start, until something else was saved', () => {
  const { text, readable } = fromAnotherVersion()
  const storage = new Memory()
  storage.setItem(KEY, text)
  const open = () => new HouseStore({ original, storage, lasting: true })
  expect([open().unreadable, open().unreadable]).toEqual([true, true])

  const store = open()
  store.edit(blue)
  store.undo()
  expect(store.unreadable).toBe(false)
  storage.setItem(`${KEY}:broken`, readable)
  // Taken back is not the same as never changed: the old one stays where it is.
  expect([open().isOriginal, open().unreadable]).toEqual([true, false])
  expect(storage.getItem(`${KEY}:broken`)).toBe(readable)

  // The next one put aside comes back, not the old one.
  storage.setItem(KEY, text)
  expect(open().unreadable).toBe(true)
  storage.setItem(`${KEY}:broken-2`, readable.replaceAll('"red"', '"green"'))
  expect(color(open())).toBe('green')
})

test('what a newer version saves in another window is left alone there, and nothing is saved until it can be read', () => {
  const { text, readable } = fromAnotherVersion()
  const storage = new Memory()
  const store = new HouseStore({ original, storage, lasting: true })
  for (const next of [text, `${text} `]) {
    storage.setItem(KEY, next)
    expect([store.refresh(), store.behind, store.saved]).toEqual([false, true, false])
    store.edit(blue)
    store.undo()
    expect([...storage.items]).toEqual([[KEY, next]])
  }
  storage.setItem(KEY, readable)
  expect([store.refresh(), store.behind, color(store)]).toEqual([true, false, 'red'])
  store.edit(blue)
  expect([store.saved, color(new HouseStore({ original, storage }))]).toEqual([true, 'blue'])
})

test('a house that can neither be read nor put aside is not written over', () => {
  const { text } = fromAnotherVersion()
  const storage = new Memory()
  storage.setItem(KEY, text)
  const setItem = (key: string, value: string) => {
    if (key !== KEY) throw new Error('QuotaExceededError')
    storage.setItem(key, value)
  }
  const store = new HouseStore({ original, storage: { ...storage, setItem } })
  store.edit(blue)
  expect([color(store), store.saved]).toEqual(['blue', false])
  expect([...storage.items]).toEqual([[KEY, text]])
})

test('storage errors do not stop editing', () => {
  const fail = () => {
    throw new Error('QuotaExceededError')
  }
  const store = new HouseStore({ original, storage: { getItem: fail, setItem: fail, removeItem: fail } })
  store.edit(red)
  expect([color(store), store.saved]).toEqual(['red', false])
})

test('undo, redo, restore and a save that failed never lose what another window has saved', () => {
  const steps: ((store: HouseStore) => unknown)[] = [(s) => s.undo(), (s) => s.redo(), (s) => s.restore()]
  for (const act of steps) {
    const storage = new Memory()
    const [here, there] = [0, 1].map(() => new HouseStore({ original, storage, lasting: true, real: () => original }))
    here!.edit(red)
    here!.edit(red.map((op) => ({ ...op, surface: 'green' })))
    here!.undo()
    there!.edit(blue)
    act(here!)
    // It is still among the steps, before or after what is shown.
    const seen = [color(here!)]
    for (; here!.canRedo; seen.push(color(here!))) here!.redo()
    for (; here!.canUndo; seen.push(color(here!))) here!.undo()
    expect(seen).toContain('blue')
  }
  const storage = new Memory()
  let full = false
  const small = { ...storage, setItem: (key: string, value: string) => (full ? fail() : storage.setItem(key, value)) }
  const fail = () => {
    throw new Error('full')
  }
  const here = new HouseStore({ original, storage: small, lasting: true, real: () => original })
  full = true
  here.edit(red)
  expect(here.saved).toBe(false)
  new HouseStore({ original, storage, lasting: true, real: () => original }).edit(blue)
  expect([here.refresh(), color(here)]).toEqual([true, 'blue'])
  here.undo()
  expect(color(here)).toBe('red')
})

test('a house made from one that another window has changed meanwhile is refused, and nothing is lost', () => {
  const storage = new Memory()
  const [here, there] = [0, 1].map(() => new HouseStore({ original, storage, lasting: true, real: () => original }))
  const from = here!.house
  const { house } = applyOps(from, [{ op: 'set', id: 'house', name: 'Mine' }])
  there!.edit(red)
  expect(() => here!.commit(house, 'mine', undefined, from)).toThrow('Run it again')
  // What the other one saved is shown now, and made from that it is taken.
  expect([color(here!), here!.house.name]).toEqual(['red', original.name])
  const again = applyOps(here!.house, [{ op: 'set', id: 'house', name: 'Mine' }]).house
  here!.commit(again, 'mine', undefined, here!.house)
  const saved = new HouseStore({ original, storage }).house
  expect([saved.name, saved.objects.find(({ id }) => id === 'sofa')!.surface]).toEqual(['Mine', 'red'])
})

test('a house from when a cellar came last opens with its floors in order, and is no other house for that', () => {
  const storage = new Memory()
  const cellar = { id: 'cellar', name: 'Cellar', height: 2.2, elevation: -2.3, walls: [], rooms: [] }
  const old = { ...original, floors: [...original.floors, cellar] }
  const order = (house: House) => house.floors.map((f) => [f.id, f.elevation])
  const right = [
    ['cellar', -2.3],
    ['ground', 0.15],
    ['upper', undefined],
  ]
  // What was changed.
  new HouseStore({ original, storage }).edit(red)
  const saved = JSON.parse(storage.getItem(KEY)!)
  storage.setItem(KEY, JSON.stringify({ ...saved, house: { ...saved.house, floors: old.floors } }))
  const store = new HouseStore({ original, storage })
  expect(order(store.house)).toEqual(right)
  expect([store.originalChanged, store.canUndo, color(store)]).toEqual([false, false, 'red'])

  // The real house itself, also after the way back to it, and an opened file.
  storage.removeItem(KEY)
  const real = new HouseStore({ original: old, storage })
  expect([order(real.house), real.isOriginal]).toEqual([right, true])
  real.edit(red)
  expect(new HouseStore({ original: old, storage }).originalChanged).toBe(false)
  real.restore()
  real.edit(blue)
  const again = new HouseStore({ original: old, storage })
  expect([again.originalChanged, color(again)]).toEqual([false, 'blue'])
  store.replace(old)
  expect(order(store.house)).toEqual(right)
})

test('the steps to undo share the pictures of the house, and nothing else', () => {
  const photo = { image: 'data:image/jpeg;base64,AAAA', size: [1, 1] as [number, number] }
  const store = new HouseStore({ original: { ...original, materials: { 'photo-abcd': photo } } })
  for (const surface of ['red', 'photo-abcd', 'blue']) store.edit([{ op: 'set', id: 'sofa', surface }])
  const steps: House[] = [store.house]
  while (store.undo()) steps.push(store.house)
  expect(steps).toHaveLength(4)
  for (const house of steps) expect(house.materials['photo-abcd']).toBe(photo)
  expect(new Set(steps.map((house) => house.floors)).size).toBe(4)
  expect(new Set(steps.map((house) => house.objects)).size).toBe(4)
  // Without a change it is still the same house.
  store.edit(red)
  store.edit([{ op: 'set', id: 'sofa', surface: original.objects.find((o) => o.id === 'sofa')!.surface ?? null }])
  expect(store.isOriginal).toBe(true)
})

test('saving and checking isOriginal reuse serialized houses', () => {
  const storage = new Memory()
  const store = new HouseStore({ original, storage })
  const first = applyOps(original, red).house
  const second = applyOps(first, blue).house
  const count = (work: () => unknown) => {
    let calls = 0
    const stringify = JSON.stringify
    JSON.stringify = ((value: unknown, ...rest: unknown[]) => {
      if (
        value &&
        typeof value === 'object' &&
        ('floors' in value || ('house' in value && (value as { house?: { floors?: unknown } }).house?.floors))
      )
        calls++
      return (stringify as (...args: unknown[]) => string)(value, ...rest)
    }) as typeof JSON.stringify
    try {
      work()
    } finally {
      JSON.stringify = stringify
    }
    return calls
  }
  expect(count(() => store.commit(first, 'red'))).toBe(4)
  expect(count(() => store.commit(second, 'blue', 'slide'))).toBe(3)
  expect(count(() => store.isOriginal)).toBe(0)
  expect(count(() => store.undo())).toBe(1)
  expect(count(() => store.redo())).toBe(1)
  expect(new HouseStore({ original, storage }).house).toEqual(second)
})

test('a house that was handed in once and changed since is looked at anew', () => {
  const store = new HouseStore({ original })
  const mine = structuredClone(store.house)
  store.commit(mine, 'unchanged')
  expect(store.canUndo).toBe(false)
  mine.name = 'Second'
  store.commit(mine, 'rename')
  expect([store.house.name, store.canUndo]).toEqual(['Second', true])
})

test('what was saved without a base is saved so that it can be read again', () => {
  const storage = new Memory()
  storage.setItem('formhouse:house', JSON.stringify({ version: 1, house: applyOps(original, red).house }))
  const store = new HouseStore({ original, storage })
  store.edit([{ op: 'set', id: 'house', name: 'Mine' }])
  expect(store.house.name).toBe('Mine')
  expect(new HouseStore({ original, storage }).house).toEqual(store.house)
})

test('what another window puts away with "back to the original" is still there after an edit here', () => {
  const storage = new Memory()
  const open = () => new HouseStore({ original, storage, lasting: true, real: () => original })
  const name = (text: string) => [{ op: 'set', id: 'house', name: text }]
  const here = open()
  here.edit(name('Renovation'))
  open().restore()
  here.refresh()
  here.edit(name('New'))
  const later = open()
  expect(later.house.name).toBe('New')
  later.undo()
  expect(later.house.name).toBe(original.name)
  later.undo()
  expect([later.house.name, later.canUndo]).toEqual(['Renovation', false])
})

test('back at the house that another window had put away: there is nothing to undo to it', () => {
  const storage = new Memory()
  const open = () => new HouseStore({ original, storage, lasting: true, real: () => original })
  const here = open()
  here.edit([{ op: 'set', id: 'house', name: 'Renovation' }])
  open().restore()
  here.undo()
  const later = open()
  expect([later.house.name, later.canUndo]).toEqual(['Renovation', false])
})

test('undoing the "back to the original" of another window keeps the one from here', () => {
  const storage = new Memory()
  const open = () => new HouseStore({ original, storage, lasting: true, real: () => original })
  const name = (text: string) => [{ op: 'set', id: 'house', name: text }]
  const here = open()
  here.edit(name('First'))
  here.restore()
  here.edit(name('Second'))
  open().restore()
  const names = [here.undo(), here.redo(), here.undo()].map(() => here.house.name)
  const later = open()
  expect([names.at(-1), later.house.name]).toEqual(['Second', 'Second'])
  later.undo()
  later.undo()
  expect(later.house.name).toBe('First')
})

test('what another window changed and brought back can be had here, too', () => {
  const storage = new Memory()
  const open = () => new HouseStore({ original, storage, lasting: true, real: () => original })
  const here = open()
  const there = open()
  there.edit([{ op: 'set', id: 'house', name: 'Theirs' }])
  there.restore()
  here.undo()
  expect(here.house.name).toBe('Theirs')
})
