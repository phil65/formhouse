#!/usr/bin/env bun
/**
 * Writes what is made from the types in src/house/schema.ts: src/house/format.ts, the format as text, for agents and for the
 * descriptions in the JSON Schema, and docs/parts.md, for who writes the file of a piece.
 */
import { resolve } from 'node:path'
import { CUTS_GUIDE, PARTS_GUIDE, SHAPES_GUIDE } from '../src/agent/parts'
import { NEEDED } from '../src/house/validate'
import { formatFile, partsFile } from '../test/format'

const root = resolve(import.meta.dir, '..')
const schema = await Bun.file(`${root}/src/house/schema.ts`).text()
await Bun.write(`${root}/src/house/format.ts`, formatFile(schema))
const guides = {
  'Each shape in short': PARTS_GUIDE,
  'Unusual shapes': SHAPES_GUIDE,
  'Cut out, set back, open': CUTS_GUIDE,
}
await Bun.write(`${root}/docs/parts.md`, partsFile(schema, NEEDED, guides))
