/** Numbers by names that the caller chose: "toString" and "__proto__" are names as any other. */

/** The number of this name, if there is one: every object has a `toString` that is none. */
export const numberOf = (numbers: Record<string, number>, name: string): number | undefined =>
  Object.hasOwn(numbers, name) ? numbers[name] : undefined

/** Writes it as the object's own, where `numbers.__proto__ = 1` writes nothing. */
export function setNumber(numbers: Record<string, number>, name: string, value: number): void {
  Object.defineProperty(numbers, name, { value, enumerable: true, writable: true, configurable: true })
}
