/** What was made for one place and may serve the next. */

/** The making of one place: takes what is there already, and notes all that it needs. */
export interface Round<T> {
  get(key: string): T | undefined
  set(key: string, one: T): void
  /** The place is complete. */
  done(): void
  /** It never will be. What was made for it is there for the next one. */
  stop(): void
}

/**
 * All of the latest place and, for going back, of the last one that was different. What neither has goes. With more than
 * `most` in all, the older things go first; what then still is too much isn't kept at all.
 */
export class Kept<T> {
  #latest = new Map<string, T>()
  #before = new Map<string, T>()
  /** Of a round that was stopped. */
  #begun = new Map<string, T>()

  constructor(
    private readonly weigh: (one: T) => number = () => 0,
    private readonly most = Infinity,
  ) {}

  round(): Round<T> {
    const own = new Map<string, T>()
    return {
      get: (key) => {
        const one = [own, this.#latest, this.#begun, this.#before].find((map) => map.has(key))?.get(key)
        if (one !== undefined) own.set(key, one)
        return one
      },
      set: (key, one) => void own.set(key, one),
      done: () => {
        const same = own.size === this.#latest.size && [...own.keys()].every((key) => this.#latest.has(key))
        if (!same) this.#before = this.#latest
        this.#latest = own
        this.#begun = new Map()
        this.#lighten()
      },
      stop: () => {
        this.#begun = own
        this.#lighten()
      },
    }
  }

  /** What all it holds weighs together. */
  get weight(): number {
    const all = new Set([this.#latest, this.#begun, this.#before].flatMap((map) => [...map.values()]))
    return [...all].reduce((sum, one) => sum + this.weigh(one), 0)
  }

  clear(): void {
    for (const map of [this.#latest, this.#begun, this.#before]) map.clear()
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
