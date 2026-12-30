/** Places that came of a sentence, as `scripts/look.ts` wrote them: they need no key. */
import type { Scenery } from '../src/scenery/index.js'
import brooklynLook from '../examples/places/brooklyn.look.json'
import brooklyn from '../examples/places/brooklyn.scenery.yaml'
import fishingLook from '../examples/places/fishing-1890.look.json'
import fishing from '../examples/places/fishing-1890.scenery.yaml'
import gnomesLook from '../examples/places/gnomes.look.json'
import gnomes from '../examples/places/gnomes.scenery.yaml'
import goldLook from '../examples/places/gold-rush.look.json'
import gold from '../examples/places/gold-rush.scenery.yaml'
import harbourLook from '../examples/places/harbour-1650.look.json'
import harbour from '../examples/places/harbour-1650.scenery.yaml'
import italyLook from '../examples/places/italy.look.json'
import italy from '../examples/places/italy.scenery.yaml'
import japanLook from '../examples/places/japan-inn.look.json'
import japan from '../examples/places/japan-inn.scenery.yaml'
import wizardsLook from '../examples/places/wizards.look.json'
import wizards from '../examples/places/wizards.scenery.yaml'
import type { Place } from './place.js'

interface LookFile {
  meta: { about: string }
  values: NonNullable<Place['look']['values']>
}

/** As a sentence gives it: with the look in the scenery. */
const example = (name: string, scenery: unknown, { meta, values }: LookFile): [string, Place] => {
  const look = { values }
  return [name, { sentence: meta.about, scenery: { ...(scenery as Scenery), look }, look }]
}

/** The first one is there when the page opens: it is quick to build. */
export const EXAMPLES: readonly (readonly [name: string, place: Place])[] = [
  example('Japanese inn', japan, japanLook),
  example('Gold rush', gold, goldLook),
  example('Harbour, 1650', harbour, harbourLook),
  example('Hill town', italy, italyLook),
  example('Wizards', wizards, wizardsLook),
  example('Fishing village', fishing, fishingLook),
  example('Gnomes', gnomes, gnomesLook),
  example('Brooklyn', brooklyn, brooklynLook),
]
