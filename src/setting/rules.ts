/**
 * The rule core: a list of rules works on a list of things. Each round takes the first rule that has a thing which fits
 * and that it hasn't had yet, one of those by chance, and does one thing to it; then it begins at the top again. It ends
 * whatever the rules say, since no rule makes a thing and each has every thing at most once.
 */
import { chance } from './dice.js'

export type Fact = string | number | boolean | undefined
/** What a fact has to be: this, one of these, or a number between two. Of a list of facts all have to. */
export type Want = string | number | boolean | readonly string[] | { min?: number; max?: number }
type Value = Fact | readonly Fact[]
/** Those that depend on other things are asked for again each time. */
export type Facts = Record<string, Value | (() => Value)>

/** What a rule does: puts something in, or sets facts. */
export type Deed = { put: string } | { set: Record<string, Fact> }

export interface Rule {
  id: string
  /** The kind of thing it is for. */
  find: string
  where?: Record<string, Want>
  /** Of so many that fit, as a share. */
  chance?: number
  do: Deed
}

export interface Thing {
  id: string
  kind: string
  facts: Facts
  /** What it belongs to: it has the facts of that, too. */
  of?: Thing
  /** Whether this has room in it now. */
  takes?(what: string): boolean
  apply(deed: Deed): void
}

function factOf(thing: Thing, name: string): Value {
  if (!(name in thing.facts)) return thing.of && factOf(thing.of, name)
  const fact = thing.facts[name]
  return typeof fact === 'function' ? fact() : fact
}

function fits(fact: Value, want: Want): boolean {
  if (Array.isArray(fact)) return fact.every((one) => fits(one, want))
  if (Array.isArray(want)) return want.includes(fact as string)
  if (typeof want !== 'object') return fact === want
  const { min = -Infinity, max = Infinity } = want as { min?: number; max?: number }
  return typeof fact === 'number' && fact >= min && fact <= max
}

export function grow(rules: readonly Rule[], things: readonly Thing[], seed: string): void {
  const open = rules.map((rule) => ({
    rule,
    where: Object.entries(rule.where ?? {}),
    // The one with the lowest number is the one by chance; it stays so whatever else there is.
    left: things
      .filter(({ kind }) => kind === rule.find)
      .map((thing) => ({ thing, turn: chance(seed, rule.id, thing.id) }))
      .sort((a, b) => a.turn - b.turn),
  }))
  const next = () => {
    for (const { rule, where, left } of open) {
      const at = left.findIndex(({ thing }) => {
        if ('put' in rule.do && !thing.takes?.(rule.do.put)) return false
        return where.every(([name, want]) => fits(factOf(thing, name), want))
      })
      if (at >= 0) return { rule, thing: left.splice(at, 1)[0]!.thing }
    }
    return undefined
  }
  for (let hit = next(); hit; hit = next()) {
    const { rule, thing } = hit
    if (rule.chance === undefined || chance(seed, rule.id, thing.id, 'chance') < rule.chance) thing.apply(rule.do)
  }
}
