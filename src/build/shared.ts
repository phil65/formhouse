/**
 * Materials and textures that all houses on a page share. Every renderer that has shown one listens for its end, so
 * they would keep hold of it: a view that goes disposes of them all, and another one gets them anew with its next
 * picture.
 */
export const shared = new Set<{ dispose(): void }>()

/** Counts something among them. */
export function share<T extends { dispose(): void }>(one: T): T {
  shared.add(one)
  return one
}
