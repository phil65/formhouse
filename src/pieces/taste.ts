/** Written by `bun scripts/pieces.ts` from pieces/. */

/** What of the pieces is a matter of taste, with what the first one that has it says about it: to ask which fits a place. */
export const TASTE: Record<string, { about: string; names: string[] }> = {
  cloth: {
    about: 'A light armchair: cushions in an open wooden frame. cloth',
    names: ['fabric', 'velvet', 'leather', 'checked', 'stripes'],
  },
  era: {
    about:
      'One or two washbasins above drawers, a pedestal or a washstand with towels. Drawer chest, pedestal or open washstand',
    names: ['modern', 'classic', 'rustic'],
  },
  cover: {
    about: 'A bed with its head at the back, for one or two. Of the blanket',
    names: ['fabric', 'knit', 'checked', 'floral', 'patchwork'],
  },
  back: {
    about: 'A chair for a table or a desk. What is in its back',
    names: ['slats', 'rails', 'panel', 'curved', 'padded'],
  },
  top: {
    about: 'A low table before a sofa, or a small high one beside a seat. top',
    names: ['wood', 'marble', 'glass'],
  },
  handles: {
    about: 'A chest of drawers. handles',
    names: ['knobs', 'bars', 'none'],
  },
  foot: {
    about: 'A floor lamp with a shade of cloth. A metal plate, or three legs of wood',
    names: ['plate', 'tripod'],
  },
  shadeShape: {
    about: 'A floor lamp with a shade of cloth. shadeShape',
    names: ['cone', 'drum', 'bell'],
  },
  motif: {
    about:
      'A framed print in a deep paper mount, from a portrait to a city skyline. Subject of the print, chosen by seed if auto',
    names: ['hills', 'fields', 'portrait', 'still', 'city', 'sea'],
  },
  pot: {
    about: 'A plant with large leaves in a pot: each seed grows in its own way. pot',
    names: ['ceramic', 'wicker', 'wood'],
  },
  pattern: {
    about: 'A rug. pattern',
    names: ['plain', 'border', 'bands', 'medallion'],
  },
}
