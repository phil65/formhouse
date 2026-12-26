/** A `KeyStorage` for tests. */
export class Memory {
  items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
  keys = () => [...this.items.keys()]
}
