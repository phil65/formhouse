/** Written by `bun scripts/styles.ts` from styles/. */
import type { StyleRoom } from '../style.js'

/** Styles that come along: how large their plots are, and their text, which is only loaded when somebody wants it. */
export const SHIPPED: Record<string, { room: StyleRoom; text: () => Promise<{ default: string }> }> = {
  coast: { room: { wide: [11, 14.5], deep: 17 }, text: () => import('./coast.js') },
  harbour: { room: { wide: [11, 14.5], deep: 17 }, text: () => import('./harbour.js') },
  timber: { room: { wide: [11, 14.5], deep: 17 }, text: () => import('./timber.js') },
}
