/** What `src/house/format.ts` must be; `bun scripts/format.ts` writes it. */
export const formatFile = (schema: string): string => `/** Written by \`bun scripts/format.ts\` from schema.ts. */

/** The house file field by field: its types in TypeScript, with what each field means. */
export const FORMAT = ${'`'}${schema.trim().replace(/[\\`$]/g, '\\$&')}${'`'}
`
