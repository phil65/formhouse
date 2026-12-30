/** Which product of a shop a thing is: what may be said of it, and when two are the same. */
import { closest } from './find.js'
import type { Product } from './schema.js'

const FIELDS = ['brand', 'name', 'mpn', 'gtin', 'url'] as const
const LIKE = '{"brand": "Acme", "name": "Fjord", "gtin": "4006381333931"}'
const LONGEST = { brand: 200, name: 200, mpn: 100, url: 2000 }

/** The name of a host, perhaps a port, and what comes after it. A JSON Schema asks for the same, so it is all there is to it. */
const WEB = '^[hH][tT][tT][pP][sS]?://[^\\s!-,/:-@\\[-^`{-~]+(:\\d{1,5})?([/?#]\\S*)?$'

/** The digits below a barcode: EAN and UPC. */
const LENGTHS = [8, 12, 13, 14]

/** The last digit follows from the others: each second one from the end counts three times, and the sum ends in 0. */
function checkDigit(others: string): number {
  const sum = [...others].reverse().reduce((all, digit, i) => all + Number(digit) * (i % 2 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10
}

function gtinFault(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value))
    return 'gtin is the number below the barcode, as a text of digits only: "4006381333931"'
  if (!LENGTHS.includes(value.length)) return `gtin has 8, 12, 13 or 14 digits, not ${value.length}`
  const [last, right] = [Number(value.at(-1)), checkDigit(value.slice(0, -1))]
  return last === right
    ? undefined
    : `gtin "${value}" can't be right: its last digit would have to be ${right}, so one of its digits is wrong`
}

function urlFault(value: string): string | undefined {
  return new RegExp(WEB, 'u').test(value)
    ? undefined
    : 'url is an address such as "https://example.com/fjord", with https or http and without spaces'
}

/** What a product must be, when it is something else; it goes on after "must be". */
export function productFault(value: unknown): string | undefined {
  const say = (what: string) => `like ${LIKE}, with at least one of ${FIELDS.join(', ')} (${what})`
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return say('it is no object')
  const own = value as Record<string, unknown>
  const [odd] = Object.keys(own).filter((key) => !(FIELDS as readonly string[]).includes(key))
  if (odd !== undefined) {
    const [near] = closest(odd.slice(0, 40), [...FIELDS], 1)
    return say(`it has no field "${odd.slice(0, 40)}"${near ? `, did you mean "${near}"?` : ''}`)
  }
  const given = FIELDS.filter((key) => own[key] !== undefined)
  if (!given.length) return say('it says nothing')
  for (const key of given) {
    const text = own[key]
    if (key !== 'gtin' && (typeof text !== 'string' || !text.trim() || text.length > LONGEST[key]))
      return say(`${key} is a text of up to ${LONGEST[key]} characters`)
    const wrong = key === 'gtin' ? gtinFault(text) : key === 'url' ? urlFault(text as string) : undefined
    if (wrong) return say(wrong)
  }
  return undefined
}

/** For a JSON Schema: the check digit it can't know. */
export const PRODUCT_SCHEMA = {
  type: 'object',
  properties: {
    brand: { type: 'string', maxLength: LONGEST.brand, pattern: '\\S' },
    name: { type: 'string', maxLength: LONGEST.name, pattern: '\\S' },
    mpn: { type: 'string', maxLength: LONGEST.mpn, pattern: '\\S' },
    gtin: { type: 'string', pattern: '^(\\d{8}|\\d{12,14})$' },
    url: { type: 'string', maxLength: LONGEST.url, pattern: WEB },
  },
  minProperties: 1,
  additionalProperties: false,
}

/** The same for two that are one product: by the number of its barcode, else by brand and number there, else by all that is said. */
export function productKey({ brand, name, mpn, gtin, url }: Product): string {
  // A number of 12 digits is one of 13 with a 0 before it.
  if (gtin !== undefined) return `gtin ${gtin.padStart(14, '0')}`
  if (brand !== undefined && mpn !== undefined)
    return JSON.stringify([brand, mpn].map((text) => text.trim().toLowerCase()))
  return JSON.stringify([brand, name, mpn, url].map((text) => text ?? null))
}

/** In words: "Acme Fjord", or what else there is. */
export const productName = ({ brand, name, mpn, gtin, url }: Product): string =>
  [brand, name ?? mpn].filter((text) => text !== undefined).join(' ') || (gtin ?? url ?? '')
