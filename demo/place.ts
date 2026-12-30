/** What came of a sentence: in words, and as the two files one goes on with. */
import { type PlaceFrom, type Scenery, STOCK } from '../src/scenery/index.js'
import { USES } from '../src/scenery/uses.js'

export interface Place extends Pick<PlaceFrom, 'scenery' | 'look'>, Partial<Pick<PlaceFrom, 'weights' | 'missing'>> {
  sentence: string
}

export interface Fact {
  name: string
  text: string
  /** Colors that belong to it. */
  colors?: string[]
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const plain = (name: string) => name.replaceAll('-', ' ')
const listOf = (one: unknown): string[] =>
  typeof one === 'string' ? [one] : typeof one === 'object' && one !== null ? Object.keys(one) : []

function layoutOf({ village, city, layout }: Scenery): string {
  if (village) return `village, ${village.houses} houses`
  if (city) return 'city blocks'
  return typeof layout === 'string' ? plain(layout) : 'main street'
}

function outsideOf({ outside }: Scenery): string[] {
  if (typeof outside !== 'object') return []
  const { cars, stalls, lamps, fields } = outside
  return [
    cars === 0 ? 'no cars' : '',
    stalls ? 'market stalls' : '',
    lamps ? 'street lamps' : '',
    fields ? 'fields around it' : '',
  ].filter(Boolean)
}

/** The shops there are most of, and how many more kinds. */
function shopsOf({ uses }: Scenery): string | undefined {
  if (typeof uses !== 'object') return undefined
  const all = Object.entries(uses).sort((a, b) => b[1] - a[1])
  const names = all.slice(0, 5).map(([name]) => USES[name as keyof typeof USES].name.toLowerCase())
  return [...names, ...(all.length > 5 ? [`${all.length - 5} more`] : [])].join(', ')
}

const RUNG: Record<string, string> = {
  wood: 'Wood',
  fabric: 'Seats',
  soft: 'Rugs, curtains',
  accent: 'Accent',
  metal: 'Metal',
}

export function factsOf({ scenery, look, weights = {} }: Place): Fact[] {
  const { style, options = {}, landmark, climate, water, trees, ground = {} } = scenery
  const about = STOCK.find((one) => one.level === 'style' && one.name === style)?.about
  const second = Object.entries(weights.style ?? {})[1]
  const also = second && second[1] >= 15 ? ` It could also have been ${second[0]} (${second[1]} of 100).` : ''
  const values = look.values ?? {}
  const facts: (Fact | undefined)[] = [
    { name: 'Style', text: `${capital(style)}. ${about ? `${about}.` : ''}${also}` },
    Object.keys(options).length
      ? {
          name: 'Set in it',
          text: Object.entries(options)
            .map(([name, one]) => `${plain(name)}: ${one}`)
            .join(', '),
        }
      : undefined,
    { name: 'Laid out as', text: capital(layoutOf(scenery)) },
    landmark ? { name: 'Landmark', text: capital(landmark) } : undefined,
    {
      name: 'Land',
      text: capital(
        [
          // Without one it is what the style lies on.
          ground.kind ?? '',
          climate ? `${climate} climate` : '',
          typeof trees === 'object' && trees.season ? trees.season : '',
          typeof water === 'string' && water !== 'none' ? water : '',
          ground.horizon ? `${ground.horizon} far away` : '',
          ground.unpaved ? 'unpaved' : '',
        ]
          .filter(Boolean)
          .join(', '),
      ),
    },
    { name: 'Shops', text: capital(shopsOf(scenery) ?? '') },
    { name: 'Streets', text: capital(outsideOf(scenery).join(', ')) },
    { name: 'Furniture', text: capital(listOf(values.era).join(' or ')) },
    ...Object.entries(RUNG).map(([key, name]) => {
      const colors = listOf(values[key])
      return colors.length ? { name, text: '', colors } : undefined
    }),
  ]
  return facts.filter((one): one is Fact => one !== undefined && Boolean(one.text || one.colors))
}

/** Words that say how many or how much, and not of what: "two" storeys, "rich" carving. */
const AMOUNT = /^(one|two|three|four|five|some|many|full|scattered|lush|plain|rich)$/
const amountOf = (name: string, one: string) => `${one} ${one === 'one' ? name.replace(/s$/, '') : name}`

/** In one line, for a small screen. */
export function shortOf({ scenery }: Place): string {
  const { style, options = {}, water, ground = {} } = scenery
  const kept = Object.entries(options).flatMap(([name, one]) =>
    typeof one !== 'string' || one === 'none' ? [] : [AMOUNT.test(one) ? amountOf(name, one) : one],
  )
  const lies = typeof water === 'string' && water !== 'none' ? water : ground.kind
  return capital([style, ...kept, layoutOf(scenery).replace(/, .*/, ''), lies].filter(Boolean).join(', '))
}

/** A name for its files: "gold-rush-town". */
export function nameOf(sentence: string): string {
  const small = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'with', 'and', 'where', 'who', 'that'])
  const words =
    sentence
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[a-z0-9]+/g) ?? []
  return (
    words
      .filter((word) => !small.has(word))
      .slice(0, 3)
      .join('-') || 'town'
  )
}

/** YAML for plain data. A text is written as JSON unless it is a harmless word: that is YAML, too. */
export function yamlOf(value: unknown, indent = ''): string {
  if (typeof value === 'string') {
    const isWord = /^[A-Za-z][\w .-]*$/.test(value) && !/^(true|false|null|yes|no|on|off|y|n)$|\s$/i.test(value)
    return isWord ? value : JSON.stringify(value)
  }
  if (typeof value !== 'object' || value === null) return String(value)
  // Points and lines in one row each.
  if (Array.isArray(value)) {
    if (value.every((one) => typeof one !== 'object' || Array.isArray(one))) return JSON.stringify(value)
    return value.map((one) => `\n${indent}- ${yamlOf(one, `${indent}  `).trimStart()}`).join('')
  }
  const all = Object.entries(value).filter(([, one]) => one !== undefined)
  if (!all.length) return '{}'
  return all
    .map(([name, one]) => {
      const text = yamlOf(one, `${indent}  `)
      return `\n${indent}${yamlOf(name)}:${text.startsWith('\n') ? '' : ' '}${text}`
    })
    .join('')
}

/** As `scripts/look.ts` writes them. */
export function filesOf({ sentence, scenery, look }: Place): { name: string; text: string }[] {
  const name = nameOf(sentence)
  const about = sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence
  const file = { ...scenery, look: `${name}.look.json` }
  return [
    { name: `${name}.scenery.yaml`, text: `# ${sentence.replace(/\s+/g, ' ')}${yamlOf(file)}\n` },
    { name: `${name}.look.json`, text: `${JSON.stringify({ meta: { about }, ...look }, null, 2)}\n` },
  ]
}
