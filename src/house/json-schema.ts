/** The house file as a JSON Schema, for editors and models. `checkHouse` knows more: how things fit together. */
import { FORMAT } from './format.js'
import { type JsonSchema, type Shape, SHAPES } from './shapes.js'

/** The kinds whose types have another name in the format. */
const NAMES: Record<string, string> = { material: 'PhotoMaterial', object: 'HouseObject', film: 'KeptFilm' }
const nameOf = (kind: string) => NAMES[kind] ?? kind[0]!.toUpperCase() + kind.slice(1)

/** A schema (draft 2020-12) with every field, what may be in it and what it means. */
export function houseSchema(): JsonSchema {
  const { house, ...kinds } = SHAPES
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'House',
    ...schemaOf('house', house),
    $defs: Object.fromEntries(Object.entries(kinds).map(([kind, shape]) => [kind, schemaOf(kind, shape)])),
  }
}

function schemaOf(kind: string, shape: Shape): JsonSchema {
  const about = meanings(nameOf(kind))
  const fields = Object.entries(shape)
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields.map(([field, rule]) => {
        const { schema } = typeof rule === 'function' ? rule : rule.optional
        const description = [about.get(field), schema.description].filter(Boolean).join(' ')
        return [field, { ...schema, ...(description && { description }) }]
      }),
    ),
    required: fields.filter(([, rule]) => typeof rule === 'function').map(([field]) => field),
    additionalProperties: false,
  }
}

/** The comments on the fields of a type, by field. */
function meanings(type: string): Map<string, string> {
  const start = FORMAT.indexOf(`export interface ${type} {`)
  const body = FORMAT.slice(start, FORMAT.indexOf('\n}', start))
  const found = body.matchAll(/^ {2}\/\*\*((?:(?!\*\/)[^])*)\*\/\n {2}(\w+)\??:/gm)
  return new Map([...found].map(([, words, field]) => [field!, words!.replace(/\s*\n\s*\* ?/g, ' ').trim()]))
}
