import type { JsonSchema, Test } from '../house/shapes.js'
export interface Field {
  must: Test
  /** One line for the schema. */
  text: string
  /** What applies when it is left out. */
  usual?: number
}
export interface Shape {
  fields: Record<string, Field>
  needed: readonly string[]
}

export function schemaOf({ fields, needed }: Shape): JsonSchema {
  const properties = Object.entries(fields).map(([name, { must, text, usual }]) => [
    name,
    { ...must.schema, ...(usual !== undefined && { default: usual }), description: text },
  ])
  return {
    type: 'object',
    properties: Object.fromEntries(properties),
    ...(needed.length > 0 && { required: [...needed] }),
    additionalProperties: false,
  }
}
