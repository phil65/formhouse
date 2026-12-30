/** Long work in small steps: done at once, or with a break now and then in which a page can draw and hear its user. */
import type { Signal } from './sandbox/code.js'

/** At each `yield` whoever runs it may do something else first. */
export type Steps<T = void> = Generator<undefined, T, undefined>

/** Milliseconds from one break to the next. */
const STINT = 8

/** To the end, without a break. */
export function atOnce<T>(steps: Steps<T>): T {
  while (true) {
    const { done, value } = steps.next()
    if (done) return value
  }
}

/** Until everything else that waits has had its turn. A timer would wait far longer, in a hidden page a whole second. */
const others = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      done()
    }
    port2.postMessage(null)
  })

/** One long piece of work, which others may interrupt or stop. */
export class Turns {
  #since = performance.now()

  constructor(private readonly signal?: Signal) {}

  /** Between two steps. Throws what `signal` was stopped with. */
  async next(): Promise<void> {
    this.signal?.throwIfAborted()
    if (performance.now() - this.#since < STINT) return
    await others()
    this.#since = performance.now()
    this.signal?.throwIfAborted()
  }

  async run<T>(steps: Steps<T>): Promise<T> {
    this.signal?.throwIfAborted()
    while (true) {
      const { done, value } = steps.next()
      if (done) return value
      // Without a promise for each of the many short steps.
      if (this.signal?.aborted || performance.now() - this.#since >= STINT) await this.next()
    }
  }
}
