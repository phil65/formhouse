/** What was made for one place and may serve the next. */

/** The making of one place: takes what is there already, and notes all that it needs. */
export interface Round<T> {
  get(key: string): T | undefined
  set(key: string, one: T): void
  /** Whether nothing that began later is done, and nothing was forgotten meanwhile. */
  isLatest(): boolean
  /** The place is complete. */
  done(): void
  /** It never will be. What was made for it serves the next one. */
  stop(): void
}

/**
 * All of the latest place and, for going back, of the last one that was different. What neither has goes. With more than
 * `most` in all, the older things go first; what then still is too much isn't kept at all.
 */
export class Kept<T> {
  #latest = new Map<string, T>()
  #before = new Map<string, T>()
  /**
   * Of the last round that made something and isn't done, also while it is still at it: who was stopped notices that only at
   * the next break, when another one may have begun.
   */
  #begun = new Map<string, T>()
  /** What began before everything was forgotten leaves nothing here. */
  #age = 0
  /** Rounds are numbered as they begin, and may end in any other order: which ones these are from. */
  #count = 0
  #latestOf = 0
  #beforeOf = 0
  #begunOf = 0

  constructor(
    private readonly weigh: (one: T) => number = () => 0,
    private readonly most = Infinity,
  ) {}

  round(): Round<T> {
    const own = new Map<string, T>()
    const age = this.#age
    const number = ++this.#count
    let made = false
    return {
      get: (key) => {
        const one = [own, this.#latest, this.#begun, this.#before].find((map) => map.has(key))?.get(key)
        if (one !== undefined) own.set(key, one)
        return one
      },
      set: (key, one) => {
        own.set(key, one)
        if (!made && age === this.#age && number > this.#begunOf) {
          this.#begun = own
          this.#begunOf = number
        }
        made = true
      },
      isLatest: () => age === this.#age && number > this.#latestOf,
      done: () => {
        if (age !== this.#age) return
        const same = own.size === this.#latest.size && [...own.keys()].every((key) => this.#latest.has(key))
        // The place of a round that began later stays the latest, whoever is done first, and so does the one before it.
        const isLate = number < this.#latestOf
        const [next, nextOf] = isLate ? [own, number] : [this.#latest, this.#latestOf]
        if (!same && nextOf >= this.#beforeOf) {
          this.#before = next
          this.#beforeOf = nextOf
        }
        if (!isLate) {
          this.#latest = own
          this.#latestOf = number
        }
        if (this.#begunOf <= number) this.#begun = new Map()
        this.#lighten()
      },
      stop: () => this.#lighten(),
    }
  }

  /** What all it holds weighs together. */
  get weight(): number {
    const all = new Set([this.#latest, this.#begun, this.#before].flatMap((map) => [...map.values()]))
    return [...all].reduce((sum, one) => sum + this.weigh(one), 0)
  }

  clear(): void {
    this.#age++
    this.#latest = new Map()
    this.#begun = new Map()
    this.#before = new Map()
  }

  #lighten(): void {
    const seen = new Set<T>()
    let sum = 0
    for (const map of [this.#latest, this.#begun, this.#before])
      for (const [key, one] of map) {
        if (seen.has(one)) continue
        const more = this.weigh(one)
        if (sum + more > this.most) map.delete(key)
        else {
          seen.add(one)
          sum += more
        }
      }
  }
}
