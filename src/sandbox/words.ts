/** Words for messages about what somebody has written. */

/** A value as it would stand in a file, short. */
export function got(value: unknown): string {
  if (value === undefined) return 'nothing'
  try {
    return (JSON.stringify(value) ?? String(value)).slice(0, 60)
  } catch {
    // It contains itself, or a number JSON doesn't have.
    return 'something no file can hold'
  }
}

export const joined = (parts: readonly string[]): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} or ${parts.at(-1)}`
