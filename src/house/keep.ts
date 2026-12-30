/** A place to keep texts: what `localStorage` has, and a list of the keys. */
export interface Keep {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  keys(): string[]
}

/** Never throws: what can't be written stays in memory, for as long as the page is open. */
export function forgiving(storage: Keep): Keep {
  const memory = new Map<string, string>()
  const attempt = <T>(action: () => T, otherwise: T): T => {
    try {
      return action()
    } catch {
      return otherwise
    }
  }
  return {
    getItem: (key) => memory.get(key) ?? attempt(() => storage.getItem(key), null),
    setItem(key, value) {
      const written = attempt(() => (storage.setItem(key, value), true), false)
      if (written) memory.delete(key)
      else memory.set(key, value)
    },
    removeItem(key) {
      memory.delete(key)
      attempt(() => storage.removeItem(key), undefined)
    },
    keys: () => [...new Set([...attempt(() => storage.keys(), []), ...memory.keys()])],
  }
}

/** The JSON object in a text, or nothing when it is none. */
export function readObject(text: string | null): Record<string, unknown> | undefined {
  try {
    const value: unknown = text ? JSON.parse(text) : undefined
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

/** `name`, or `name 2`, `name 3` … when it is taken. */
export function freeName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((text) => text.toLowerCase()))
  let free = name
  for (let i = 2; used.has(free.toLowerCase()); i++) free = `${name} ${i}`
  return free
}
