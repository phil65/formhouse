import type { House } from '../src/house/schema'
import { renamed } from '../src/example'
import english from './house.json'

/** What the names in `house.json` are in German. */
export const GERMAN: Record<string, string> = {
  'Example house': 'Beispielhaus',
  'Garden path': 'Gartenweg',
  Driveway: 'Einfahrt',
  Terrace: 'Terrasse',
  'Ground floor': 'Erdgeschoss',
  'Living room': 'Wohnzimmer',
  Hall: 'Flur',
  Kitchen: 'Küche',
  Study: 'Arbeitszimmer',
  Garage: 'Garage',
  Upstairs: 'Obergeschoss',
  Bedroom: 'Schlafzimmer',
  "Children's room": 'Kinderzimmer',
  Landing: 'Diele',
  Bathroom: 'Badezimmer',
  'Craft room': 'Bastelzimmer',
  "Grandma's armchair": 'Omas Sessel',
}

/** A furnished house with two floors, a garage and a garden: what most tests work with. */
export const testHouse = (language: 'en' | 'de'): House =>
  language === 'en' ? structuredClone(english as unknown as House) : renamed(english as unknown as House, GERMAN)
