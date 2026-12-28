#!/usr/bin/env bun
/** Writes src/pieces/ from pieces/*.prop.ts and src/rooms/ from rooms/*.room.ts: what comes along, as texts one can load. */
import { resolve } from 'node:path'
import { standardFiles } from '../test/standard'

const root = resolve(import.meta.dir, '..')
for (const folder of ['pieces', 'rooms'])
  for (const [file, text] of Object.entries(await standardFiles(`${root}/${folder}`)))
    await Bun.write(`${root}/src/${folder}/${file}`, text)
