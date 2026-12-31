/** The visitor's key, and the decision model it pays for. Only here is anybody asked. */
import type { AcpClient } from 'acp-web'
import type { Decide } from '../src/scenery/index.js'

const STORED = 'formhouse:openrouter-key'

/** Where a key may be remembered; a browser can refuse it. */
function stored(): Storage | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

export class Asker {
  #key = stored()?.getItem(STORED) ?? ''
  #client: Promise<AcpClient> | undefined

  constructor() {
    // Forgotten in another tab, it is forgotten here. One that is only in this page is none of theirs.
    window.addEventListener('storage', ({ key, oldValue, newValue }) => {
      if ((key === STORED || key === null) && newValue === null && (key === null || oldValue === this.#key))
        this.#use('')
    })
  }

  get hasKey(): boolean {
    return this.#key !== ''
  }

  /** Whether it is there again next time: this one, not that of another tab. */
  get isKept(): boolean {
    return this.hasKey && stored()?.getItem(STORED) === this.#key
  }

  /** Another key, or none (''). `keep`: also after the page is closed. */
  use(key: string, keep: boolean): void {
    this.#use(key.trim())
    this.keep(keep)
  }

  #use(key: string): void {
    this.#key = key
    void this.#client?.then(
      (client) => client.dispose(),
      () => {},
    )
    this.#client = undefined
  }

  /** Whether the key is remembered. */
  keep(keep: boolean): void {
    if (!keep || !this.#key) return stored()?.removeItem(STORED)
    try {
      stored()?.setItem(STORED, this.#key)
    } catch {
      // No room left: it is good until the page is closed, and `isKept` says so.
    }
  }

  readonly decide: Decide = async (request, options) => {
    if (!this.#key) throw new Error('No OpenRouter key is set.')
    const own = (this.#client ??= clientFor(this.#key))
    try {
      return await (await own).decide(request, options)
    } catch (error) {
      // One that could not even be loaded is no good for the next try.
      const isThere = await own.then(
        () => true,
        () => false,
      )
      if (!isThere && this.#client === own) this.#client = undefined
      throw error
    }
  }
}

/** An agent in the page that knows no more than to ask OpenRouter with this key. */
async function clientFor(apiKey: string): Promise<AcpClient> {
  // Whoever only looks at the examples doesn't load it.
  const { AcpClient, createByokTransport } = await import('acp-web')
  // It is asked for no chat, so that model has no say: decisions have a default of their own.
  const client = new AcpClient(createByokTransport({ apiKey, model: 'none', discoverModels: false, quota: false }))
  await client.initialize()
  return client
}

/** What went wrong with a request, for the visitor. */
export function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (/\b401\b/.test(text)) return 'OpenRouter does not know this key.'
  if (/\b402\b/.test(text)) return 'There is no credit left on this key.'
  if (/\b429\b/.test(text)) return 'Too many requests just now. Try again in a moment.'
  if (/failed to fetch|networkerror|load failed/i.test(text)) return 'OpenRouter could not be reached.'
  return text.length > 200 ? `${text.slice(0, 199)}…` : text
}
