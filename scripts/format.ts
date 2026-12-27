#!/usr/bin/env bun
/** Writes src/house/format.ts: the format as text, for agents and for the descriptions in the JSON Schema. */
import { resolve } from 'node:path'
import { formatFile } from '../test/format'

const root = resolve(import.meta.dir, '..')
const schema = await Bun.file(`${root}/src/house/schema.ts`).text()
await Bun.write(`${root}/src/house/format.ts`, formatFile(schema))
