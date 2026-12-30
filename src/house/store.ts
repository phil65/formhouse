import { type EditOptions, type EditResult, EditError, type FindPiece, applyOps } from './edit.js'
import type { Keep } from './keep.js'
import { inOrder } from './plan.js'
import { refuseFilled, type WrittenHouse } from './props.js'
import type { House } from './schema.js'
import { validateHouse } from './validate.js'

export interface StoreOptions {
  /** The house as it really is; `restore()` comes back to it. */
  original: WrittenHouse
  /** Where the changed house is kept, usually `localStorage`. */
  storage?: Pick<Keep, 'getItem' | 'setItem' | 'removeItem'>
  key?: string
  /** Adds the photos a changed house uses, and takes out those it doesn't use any more. */
  photos?: { fill(house: House, original?: House): House }
  /**
   * One of the person's houses: a saved one that was put aside comes back once it passes the check, and what
   * another window saves is taken over.
   */
  lasting?: boolean
  /**
   * With `lasting`: the house as it really is by now, undefined when this one was deleted. Tells whether nothing is
   * kept because another window took all changes back.
   */
  real?: () => House | undefined
}

interface Step {
  house: House
  label: string
  /** Steps with the same one are one: what a slider does while it is moved. */
  merge?: string | undefined
  /** The next step belongs to this one. */
  open?: boolean
  /** This step went back to the original: what it left behind must survive a reload. */
  restore?: true
  /** Of a step of another window: what its last one of these left behind. */
  before?: Step | undefined
}
/** The same step from the other side. */
const turned = ({ label, restore, before }: Step, house: House): Step => ({
  house,
  label,
  ...(restore && { restore }),
  ...(before && { before }),
})

interface Saved {
  version: 1
  /** Hash of the original these changes were made to. */
  base: string
  /** Absent: the original. */
  house?: House
  /** The changed house before the last "back to the original", so undo still finds it. */
  before?: { house: House; label: string }
}

type Listener = (house: House, elsewhere: boolean) => void

const MAX_STEPS = 200
/** For an agent, whose program was made for the house as it was. */
const MEANWHILE = 'Nothing was changed: somebody else changed it just now. Run it again.'
const ELSEWHERE = 'changed in another window'

/** The current house with undo; saves itself. Houses are never changed in place. */
export class HouseStore {
  original!: House
  /** The original file is another one than when the saved changes were made. */
  originalChanged = false
  /** False when the browser refused to keep the last change. */
  saved = true
  /** What was saved doesn't pass the check: another version of the program wrote it, or it is damaged. */
  unreadable = false
  /** Another window saved something newer that this version can't read: until it can, nothing is saved here. */
  behind = false

  /** The original as it was given: older houses may have a cellar last in the list, which `original` has not. */
  #given!: House
  #house: House
  #past: Step[] = []
  #future: Step[] = []
  #listeners = new Set<Listener>()
  #storage: StoreOptions['storage']
  #photos: StoreOptions['photos']
  #key: string
  #base: string
  /** What is kept under our key as far as we know. */
  #text: string | null = null
  #lasting: boolean
  #real: StoreOptions['real']
  /** What is saved can neither be used nor put aside: nothing is written over it. */
  #locked = false
  /** Of the houses in the store, which nobody changes; what someone hands in may still be changed by them. */
  #json = new WeakMap<House, string>()

  constructor({ original, storage, key = 'formhouse:house', photos, lasting = false, real }: StoreOptions) {
    // Whoever has no types gives the house itself.
    if (!original) throw new TypeError('new HouseStore({ original: house }): there is no `original`')
    this.#lasting = lasting
    this.#real = real
    this.#photos = photos
    this.#setOriginal(original)
    this.#storage = storage
    this.#key = key
    this.#base = hash(original)
    this.#house = this.#load() ?? this.original
  }

  /** The house as shown now; don't change it, use `edit`. */
  get house(): House {
    return this.#house
  }

  /** Someone else (another window) has saved this house since. */
  get stale(): boolean {
    try {
      if (this.#locked || !this.#storage) return this.#locked
      return this.#storage.getItem(this.#key) !== this.#text
    } catch {
      return false
    }
  }

  /** What is kept can't be read here and must not be written over or removed. */
  get locked(): boolean {
    return this.#locked
  }

  get isOriginal(): boolean {
    return this.#house === this.original || this.#jsonOf(this.#house) === this.#jsonOf(this.original)
  }

  /** Applies ops as one undo step; throws `EditError` and changes nothing when one is wrong. */
  edit(ops: unknown, label?: string, findPiece?: FindPiece, merge?: string, options?: EditOptions): EditResult {
    this.refresh()
    const applied = applyOps(this.#house, ops, findPiece, options)
    const result = this.#photos ? { ...applied, house: this.filled(applied.house) } : applied
    if (!this.#same(result.house, this.#house)) this.#step(result.house, label ?? result.summary.join('; '), { merge })
    return result
  }

  /** A house as `commit` would keep it: with the photos it uses. Changes nothing. */
  filled(house: House): House {
    return this.#photos ? this.#photos.fill(house, this.original) : house
  }

  /**
   * Shows a house that `applyOps` made from the current one, as one undo step (`merge`: with the last one of it). `from`:
   * the house it was made from. It throws and changes nothing when that is another one by now, with `lasting` also in
   * another window: whoever takes time to make a house would write over what was done meanwhile. That is about the seconds
   * a program runs. Two windows that save at the very same instant are not kept apart: no storage has a lock.
   */
  commit(house: WrittenHouse, label: string, merge?: string, from?: WrittenHouse): void {
    if (from) {
      this.refresh()
      if (!this.#same(from, this.#house)) throw new Error(MEANWHILE)
    }
    const next = this.filled(house)
    if (!this.#same(next, this.#house)) this.#step(next, label, { merge })
  }

  /**
   * Back to an earlier house to begin again from there. It is one step with the next change: undoing that leads
   * to what was there before, not to the state in between.
   */
  retry(from: WrittenHouse, label: string): void {
    if (this.#same(from, this.#house)) return
    this.#step(from, label)
    this.#past.at(-1)!.open = true
  }

  /** Takes back the last step and returns its label. */
  undo(): string | undefined {
    this.refresh()
    const step = this.#past.pop()
    if (!step) return undefined
    this.#future.push(turned(step, this.#house))
    this.#show(step.house)
    return step.label
  }

  redo(): string | undefined {
    this.refresh()
    const step = this.#future.pop()
    if (!step) return undefined
    this.#past.push(turned(step, this.#house))
    this.#show(step.house)
    return step.label
  }

  /** What is shown now is the beginning: `undo` ends here. */
  forget(): void {
    this.#past = []
    this.#future = []
  }

  get canUndo(): boolean {
    return this.#past.length > 0
  }

  get canRedo(): boolean {
    return this.#future.length > 0
  }

  /** What `undo` can take back, oldest first. */
  get history(): string[] {
    return this.#past.map((step) => step.label)
  }

  /** Back to the original; can be undone, also after a reload. False when nothing was changed. */
  restore(label = 'back to the original'): boolean {
    this.refresh()
    this.#base = hash(this.#given)
    this.originalChanged = false
    if (this.isOriginal) return false
    this.#step(this.original, label, { restore: true })
    return true
  }

  /** Shows another house (an opened file); can be undone. Throws `EditError` when it isn't valid. */
  replace(house: WrittenHouse, label = 'opened a house'): void {
    const problems = validateHouse(house)
    if (problems.length) throw new EditError(problems)
    refuseFilled(house)
    this.#step(structuredClone(inOrder(house)), label)
  }

  /** Takes over what another window has saved since, as a step to undo. False when there is nothing new. */
  refresh(): boolean {
    if (!this.#lasting || !this.stale) return false
    const text = this.#kept(this.#key)
    const saved = parse(text)
    if (text && !saved) {
      // By a newer version, which goes on with it: only the start of the page puts aside.
      if (!this.#locked) this.#locked = this.behind = true
      this.saved = false
      return false
    }
    this.#locked = this.behind = false
    const real = this.#real?.()
    // Deleted there, or put aside by an older version: what is shown here is all that is left.
    if (!text && (!real || this.#isAside())) return false
    if (real && !this.#same(real, this.#given)) this.#setOriginal(real)
    this.#text = text
    this.saved = true
    const house = saved?.house ?? this.original
    this.#base = saved?.house ? saved.base : hash(this.#given)
    const before = saved && beforeOf(saved)
    if (!saved?.house) this.originalChanged = false
    const last = this.#past.at(-1)
    if (this.#same(house, this.#house)) {
      const known = this.#leftBehind()
      if (!before || (known && this.#same(before.house, known.house))) return false
      // Changed and brought back there: what that was can be had here, too, as after a reload.
      if (last?.open) last.open = false
      this.#remember(before)
      this.#future = []
      this.#tell(true)
      return true
    }
    if (last?.open) last.open = false
    // All that is done there until something is done here is one step.
    if (last?.merge === ELSEWHERE) last.before = before
    else this.#remember({ house: this.#house, label: ELSEWHERE, merge: ELSEWHERE, before })
    this.#future = []
    this.#house = house
    this.#tell(true)
    return true
  }

  /** What was put aside so far doesn't come back by itself any more: the person has gone on without it. */
  goOn(): void {
    let n = this.#passed()
    if (this.#kept(aside(this.#key, n + 1)) === null) return
    this.unreadable = false
    while (this.#kept(aside(this.#key, n + 1)) !== null) n++
    try {
      this.#storage!.setItem(passed(this.#key), String(n))
    } catch {
      // The next change tries again.
    }
  }

  /** Calls the listener after every change (`elsewhere`: another window made it); returns the function that stops it. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  #setOriginal(original: House) {
    refuseFilled(original)
    this.#given = original
    this.original = inOrder(original)
  }

  /** What the last "back to the original" left behind, here or in another window. */
  #leftBehind(): Step | undefined {
    const step = this.#past.findLast((one) => one.restore || one.before)
    return step?.before ?? step
  }

  #remember(step: Step) {
    this.#past.push(step)
    if (this.#past.length > MAX_STEPS) this.#past.shift()
  }

  #step(house: House, label: string, { merge, restore }: Pick<Step, 'merge' | 'restore'> = {}) {
    refuseFilled(house)
    this.refresh()
    const last = this.#past.at(-1)
    if (last?.open) Object.assign(last, { label, merge, open: false }, restore && { restore })
    else if (!merge || last?.merge !== merge)
      this.#remember({ house: this.#house, label, merge, ...(restore && { restore }) })
    this.#future = []
    this.#show(house)
  }

  #show(house: House) {
    this.#house = house
    this.#save()
    this.#tell()
  }

  #tell(elsewhere = false) {
    const house = this.#house
    for (const listener of [...this.#listeners]) {
      try {
        listener(house, elsewhere)
      } catch (error) {
        // The edit is done; a view that fails must not make it look undone.
        reportError(error)
      }
    }
  }

  #jsonOf(house: House): string {
    let text = this.#json.get(house)
    if (text === undefined) {
      text = JSON.stringify(house)
      this.#json.set(house, text)
    }
    return text
  }

  /** Whether what someone hands in is the same as one of ours. */
  #same(theirs: House, ours: House): boolean {
    return theirs === ours || JSON.stringify(theirs) === this.#jsonOf(ours)
  }

  #save() {
    try {
      if (this.#locked) throw new Error('Something else is kept there')
      const before = this.#leftBehind()
      const isOriginal = this.isOriginal
      if (isOriginal && !before) {
        this.#storage?.removeItem(this.#key)
        this.#text = null
      } else {
        const saved: Saved = {
          version: 1,
          base: this.#base,
          ...(!isOriginal && { house: this.#house }),
          ...(before && { before: { house: before.house, label: before.label } }),
        }
        const text = JSON.stringify(saved)
        this.#storage?.setItem(this.#key, text)
        this.#text = text
      }
      this.saved = true
    } catch {
      this.saved = false
      return
    }
    if (this.#lasting) this.goOn()
  }

  #load(): House | undefined {
    const text = this.#kept(this.#key)
    const saved = parse(text)
    if (saved) return this.#take(saved, text)
    if (text) {
      this.unreadable = true
      this.#putAside(text)
    } else if (this.#lasting) return this.#recover()
    return undefined
  }

  #kept(key: string): string | null {
    try {
      return this.#storage?.getItem(key) ?? null
    } catch {
      this.saved = false
      return null
    }
  }

  /** The house of a saved text, with what undo needs. */
  #take(saved: Saved, text: string | null): House {
    const { house, base } = saved
    const before = beforeOf(saved)
    if (before) {
      this.#past.push(before)
      // The steps after it are gone; together they are one.
      if (house) this.#past.push({ house: this.original, label: 'changes' })
    }
    if (house) {
      this.originalChanged = base !== this.#base && !this.#same(house, this.original)
      // Kept until `restore`, so the page can say so again next time.
      this.#base = base
    }
    this.#text = text
    return house ?? this.original
  }

  /** How many of those put aside don't come back by themselves. */
  #passed(): number {
    const n = Number(this.#kept(passed(this.#key)))
    return Number.isSafeInteger(n) && n > 0 ? n : 0
  }

  /** What we know as kept was put aside meanwhile. */
  #isAside(): boolean {
    let n = this.#passed()
    for (let there; (there = this.#kept(aside(this.#key, ++n))) !== null;) if (there === this.#text) return true
    return false
  }

  /** Under a key of its own, never over another one there. */
  #putAside(text: string): void {
    let n = this.#passed() + 1
    for (let there; (there = this.#kept(aside(this.#key, n))) !== null && there !== text;) n++
    if (this.#move(text, this.#key, aside(this.#key, n))) return
    this.#locked = true
    this.saved = false
  }

  /** Nothing is saved: the house that was put aside last, if it passes by now and nothing was saved since. */
  #recover(): House | undefined {
    const gone = this.#passed()
    let n = gone
    while (this.#kept(aside(this.#key, n + 1)) !== null) n++
    // Said again at every start, for as long as it could come back.
    this.unreadable = n > gone
    for (; n > gone; n--) {
      const text = this.#kept(aside(this.#key, n))
      const saved = parse(text)
      if (!saved) continue
      this.unreadable = false
      return this.#take(saved, this.#move(text!, aside(this.#key, n), this.#key) ? text : null)
    }
    return undefined
  }

  /** First there, so another window never finds it gone; a large house doesn't fit twice, that goes away first. */
  #move(text: string, from: string, to: string): boolean {
    const storage = this.#storage!
    try {
      try {
        storage.setItem(to, text)
        storage.removeItem(from)
        return true
      } catch {
        storage.removeItem(from)
      }
      try {
        storage.setItem(to, text)
        return true
      } catch {
        storage.setItem(from, text)
      }
    } catch {
      // Neither can be written.
    }
    return false
  }
}

/** Where a saved house goes that doesn't pass the check. */
const aside = (key: string, n: number) => (n > 1 ? `${key}:broken-${n}` : `${key}:broken`)
/** Where it is kept how many of those the person has gone on without. */
const passed = (key: string) => `${key}:passed`

/** A saved text; undefined when it is none, or its house doesn't pass the check. */
function parse(text: string | null): Saved | undefined {
  try {
    const saved = JSON.parse(text ?? 'null') as Saved | null
    if (saved?.version !== 1 || (saved.house ? validateHouse(saved.house).length > 0 : !saved.before)) return undefined
    // Earlier versions put a cellar that was added last, as if it stood on the roof.
    return saved.house ? { ...saved, house: inOrder(saved.house) } : saved
  } catch {
    return undefined
  }
}

/** The step back over the last "back to the original" of a saved text. */
function beforeOf({ before }: Saved): Step | undefined {
  if (!before || validateHouse(before.house).length) return undefined
  return { house: inOrder(before.house), label: before.label, restore: true }
}

/** FNV-1a over the JSON text. */
function hash(value: unknown): string {
  let h = 0x811c9dc5
  for (const char of JSON.stringify(value)) h = Math.imul(h ^ char.codePointAt(0)!, 0x01000193)
  return (h >>> 0).toString(16)
}
