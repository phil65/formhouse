#!/usr/bin/env bun
/**
 * Rebuilds a finished 3D model as a piece of formhouse. Three steps that somebody goes through again and again, see
 * docs/from-models.md:
 *
 *   bun scripts/from-glb.ts measure chair.glb --draft out/chair.prop.ts    # what it is made of, and a first program
 *   bun scripts/from-glb.ts look chair.glb out/chair.prop.ts -o out/chair.png   # both from the same sides
 *   bun scripts/from-glb.ts compare chair.glb out/chair.prop.ts            # how far they are from each other
 *   bun scripts/from-glb.ts measure chair.glb --shape 3 --cut z=0.3        # the outline there, for `outline` or `sections`
 *   bun scripts/from-glb.ts all models/ --about about.json --credit "…" -o out/pieces   # all of a folder without anybody, with a page
 */
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { checkProp } from '../src/index'
import { cutAt, simpler } from './from-glb/cut'
import { all as allOf } from './from-glb/all'
import { compared } from './from-glb/compare'
import { drafted } from './from-glb/names'
import { boundsOf, modelShapes, partShapes, type Shape } from './from-glb/mesh'
import type { Off } from './from-glb/near'
import { sheet, VIEWS } from './from-glb/picture'
import { sizeOf, takenApart } from './from-glb/pieces'
import { triedOut } from './from-glb/tried'

const HOW =
  'bun scripts/from-glb.ts measure|look|compare model.glb [piece.prop.ts] [-o picture.png] [--draft file] [--shape n] [--cut z=0.3] [--turn 90] [--scale 0.01], or all folder -o folder [--about words.json] [--credit whose]'
const { values: args, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    draft: { type: 'string' },
    shape: { type: 'string', multiple: true },
    cut: { type: 'string', multiple: true, default: [] },
    turn: { type: 'string' },
    scale: { type: 'string' },
    about: { type: 'string' },
    credit: { type: 'string' },
    only: { type: 'string' },
  },
})
const [command, file, program] = positionals
if (!command || !file) throw new Error(HOW)

if (command === 'all') {
  const { about, credit, only, out } = args
  if (!out) throw new Error(HOW)
  await allOf(file, {
    out,
    ...(about && { about }),
    ...(credit && { credit }),
    ...(only && { only }),
    turn: Number(args.turn ?? 0),
    scale: Number(args.scale ?? 1),
  })
  process.exit()
}

const title = basename(file, '.glb')
  .replace(/[-_]+/g, ' ')
  .replace(/([a-z])([A-Z])/g, '$1 $2')
  .toLowerCase()
  .replace(/^./, (one) => one.toUpperCase())
const all = await modelShapes(await Bun.file(file).bytes(), {
  turn: Number(args.turn ?? 0),
  scale: Number(args.scale ?? 1),
})
const numbers = args.shape?.flatMap((one) => one.split(',').map(Number))
const model = numbers
  ? numbers.map((n) => all[n] ?? fail(`There is no shape ${n}: they go from 0 to ${all.length - 1}`))
  : all

function fail(message: string): never {
  throw new Error(message)
}
const meters = (list: readonly number[]) =>
  `[${list.map((v) => (Math.round(v * 1000) / 1000 + 0).toString()).join(', ')}]`
const mm = (n: number) => (n * 1000).toFixed(1)

async function pieceShapes(name: string | undefined): Promise<Shape[]> {
  if (!name) throw new Error(HOW)
  const { parts, problems, size } = await checkProp(await Bun.file(name).text())
  for (const { line, message } of problems) console.log(`${name}${line ? `:${line}` : ''}: ${message}`)
  if (!parts) throw new Error('It makes no piece')
  console.log(`piece: ${parts.length} parts, ${meters(size!)}, ${(await Bun.file(name).text()).length} letters`)
  return partShapes(parts)
}

async function measure(): Promise<void> {
  const [low, high] = boundsOf(model)
  console.log(`${title}: ${model.length} shapes, ${meters(high.map((v, k) => v - low[k]!))} m (width, depth, height)`)
  for (const cut of args.cut) {
    const [, axis, at] = /^([xyz])=(-?[\d.]+)$/.exec(cut) ?? fail(`--cut is like z=0.3, not ${cut}`)
    for (const shape of model)
      for (const { points, area, rect } of cutAt(shape, 'xyz'.indexOf(axis!) as 0 | 1 | 2, Number(at))) {
        if (Math.abs(area) < 1e-5) continue
        const few = simpler(points, Math.max(0.002, Math.max(rect[2] - rect[0], rect[3] - rect[1]) * 0.006))
        const size = [rect[2] - rect[0], rect[3] - rect[1]]
        console.log(
          `${cut} shape ${all.indexOf(shape)}${area < 0 ? ' hole' : ''}: from ${meters(rect.slice(0, 2))} to ${meters(rect.slice(2))}, ${meters(size)}; ${few.length} corners [${few.map(meters).join(', ')}]`,
        )
      }
  }
  if (args.cut.length) return
  const { kinds, small, hidden } = takenApart(model)
  console.log('shape | how many | size | from | color, material | fits (mm off on average, and where it is farthest)')
  for (const kind of kinds) {
    const { shape, from, fits } = kind[0]!
    const said = fits
      .slice(0, 3)
      .map(({ part, mean, worst }) => `${part.shape}${part.rotate ? ' turned' : ''} ${mm(mean)}, ${mm(worst)}`)
    const about = [
      all.indexOf(from),
      kind.length,
      meters(sizeOf(shape)),
      meters(shape.low),
      `${shape.color}${shape.metal > 0.6 ? ' metal' : ''} ${shape.material}`,
      said.join('; '),
    ]
    console.log(about.join(' | '))
  }
  console.log(`left out: ${small} smaller than 25 mm, ${hidden} that nobody sees`)
  if (args.draft) {
    const { text, notes, problems } = await triedOut(drafted(kinds), model, args.credit)
    await Bun.write(args.draft, text)
    for (const note of [...notes, ...problems]) console.log(note)
  }
}

async function compare(): Promise<void> {
  const piece = await pieceShapes(program)
  const { mean, lacks, extra, within, worst, outlines, missing, added } = compared(model, piece)
  console.log(
    `off: mean ${mm(mean)} mm (model to piece ${mm(lacks)}, piece to model ${mm(extra)}), 95 % within ${mm(within)} mm, worst ${mm(worst)} mm`,
  )
  const sides = Object.entries(outlines).map(([side, share]) => `${side} ${(share * 100).toFixed(1)} %`)
  console.log(`outlines in common: ${sides.join(', ')}`)
  console.log(`the model is there and the piece is not (its nearest part):\n${places(missing, ({ there }) => there)}`)
  console.log(`the piece is there and the model is not (the part):\n${places(added, ({ here }) => here)}`)
}

const places = (offs: readonly Off[], who: (off: Off) => string) =>
  offs.map((off) => `  ${mm(off.far)} mm at ${meters(off.at)}: ${who(off)}`).join('\n') || '  nowhere more than 3 mm'

async function look(): Promise<void> {
  const out = args.out ?? fail('-o picture.png')
  await Bun.write(out, sheet([model, ...(program ? [await pieceShapes(program)] : [])]))
  console.log(`${out}: ${Object.keys(VIEWS).join(', ')}; above the model${program ? ', below the piece' : ''}`)
}

await ({ measure, look, compare }[command] ?? fail(HOW))()
