import { SPECIES } from '../src/scenery/species'

const SPECIES_IMPORT = "import type { Species } from '../scenery/species.js'"

/** Schema text as shown to agents: with `Species` inlined instead of a relative import. */
export const formatText = (schema: string): string => {
  const inline = `/** Tree species for \`type: 'tree'\`. */\nexport type Species = ${SPECIES.map((s) => `'${s}'`).join(' | ')}`
  return schema.trim().replace(SPECIES_IMPORT, inline)
}

/** What `src/house/format.ts` must be; `bun scripts/format.ts` writes it. */
export const formatFile = (schema: string): string => `/** Written by \`bun scripts/format.ts\` from schema.ts. */

/** The house file field by field: its types in TypeScript, with what each field means. */
export const FORMAT = ${'`'}${formatText(schema).replace(/[\\`$]/g, '\\$&')}${'`'}
`

// ---------------------------------------------------------------- docs/parts.md

/** The comment and the type of every field of a type in schema.ts, in its order. */
export function fieldsIn(schema: string, type: string): { name: string; type: string; about: string }[] {
  const start = schema.indexOf(`export interface ${type} {`)
  const body = schema.slice(start, schema.indexOf('\n}', start))
  const found = body.matchAll(/(?: {2}\/\*\*((?:(?!\*\/)[^])*)\*\/\n)? {2}(\w+)\??:((?: .+)|(?:\n {4}.+)+)/g)
  return [...found].map(([, about = '', name, value]) => ({
    name: name!,
    type: value!.replace(/\s*\n\s*/g, ' ').replace(/^ (\| )?/, ''),
    about: inOneLine(about),
  }))
}
const inOneLine = (comment: string) => comment.replace(/\s*\n\s*\* ?/g, ' ').trim()

/** "Box, outline: radius of its edges. Tube: …" in pieces, each with its shapes; without any it is for all of them. */
export function saidOf(about: string, shapes: string[]): { shapes: string[]; text: string }[] {
  const one = `(?:${shapes.join('|')})`
  const heads = [...about.matchAll(new RegExp(`(?:^|(?<=\\. ))(${one}(?:, ${one})*): `, 'gi'))]
  if (!heads.length) return [{ shapes: [], text: about }]
  return heads.map((head, i) => ({
    shapes: head[1]!.toLowerCase().split(', '),
    text: about.slice(head.index + head[0].length, heads[i + 1]?.index).trim(),
  }))
}

const aboutType = (schema: string, type: string) => {
  const before = schema.slice(0, schema.indexOf(`export interface ${type} {`))
  return inOneLine(before.slice(before.lastIndexOf('/**') + 3, before.lastIndexOf('*/')))
}

/** All shapes with the fields that are only for some of them. */
export function shapesIn(schema: string) {
  const part = fieldsIn(schema, 'Part')
  const { type, about } = part.find(({ name }) => name === 'shape')!
  const fields = part.filter(({ name }) => name !== 'shape')
  const shapes = [...type.matchAll(/'(\w+)'/g)].map(([, one]) => one!)
  const what = new Map(about.split(/; (?=\w+: )/).map((one) => one.split(/: ([^]*)/) as [string, string]))
  return shapes.map((shape) => ({
    shape,
    about: what.get(shape)?.replace(/\.$/, ''),
    own: fields
      .filter((one) => saidOf(one.about, shapes).some((some) => some.shapes.includes(shape)))
      .map(({ name }) => name),
  }))
}

/** What `docs/parts.md` must be; `bun scripts/format.ts` writes it. */
export function partsFile(schema: string, needed: Record<string, string[]>, guides: Record<string, string>): string {
  const code = (names: string[]) => names.map((name) => `\`${name}\``).join(', ')
  const shapes = shapesIn(schema)
  const all = shapes.map(({ shape }) => shape)
  const rows = shapes.map(({ shape, about, own }) => {
    const must = needed[shape]!.filter((name) => name !== 'surface')
    return `| \`${shape}\` | ${about} | ${code(must)} | ${code(own.filter((name) => !must.includes(name)))} |`
  })
  const list = (type: string) =>
    fieldsIn(schema, type)
      .filter(({ name }) => type !== 'Part' || name !== 'shape')
      .map(({ name, type: value, about }) => `- **\`${name}\`**: \`${value}\`${about && `. ${bold(about, all)}`}`)
      .join('\n')
  const more = (['Repeat', 'Joint', 'Cut'] as const).map(
    (type) => `## \`${type}\`\n\n${aboutType(schema, type)}\n\n${list(type)}`,
  )
  const texts = Object.entries(guides).map(([title, text]) => `### ${title}\n\n${asMarkdown(text)}`)
  return `# Parts: all shapes and their fields

<!-- Written by \`bun scripts/format.ts\` from \`Part\` in src/house/schema.ts and the guides in src/agent/parts.ts: change it there. -->

What \`part(name, { … })\` takes in the [file of a piece](props.md#the-file), and \`parts\` in a house.

${aboutType(schema, 'Part')}

## Shapes

All but \`piece\` need a \`surface\`, too. The fields in the last column are only for some shapes, those that are not in the table are for all.

| \`shape\` | What it is | Needs | May have |
| --- | --- | --- | --- |
${rows.join('\n')}

## Fields

${list('Part')}

${more.join('\n\n')}

## How to use them

The texts that agents get in a chat or in the workshop. \`turn(…)\` in them is only there, not in the file of a piece.

${texts.join('\n\n')}
`
}
/** A guide has no empty lines: here lists need them around them, and what is code becomes a block. */
const asMarkdown = (text: string) =>
  text
    .replace(/^\[\{[^]*?\}\]$/gm, (code) => `\`\`\`js\n${code}\n\`\`\``)
    .replace(/^[^-\s[{}`].*$/gm, '\n$&\n')
    .replace(/^`(?!``).*$/gm, '$&\n')
    .replace(/^```js$/gm, '\n$&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
const bold = (about: string, shapes: string[]) =>
  saidOf(about, shapes)
    .map(({ shapes: some, text }) => (some.length ? `*${some.join(', ')}*: ${text}` : text))
    .join(' ')
