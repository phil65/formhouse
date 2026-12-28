/** What lies in snow: its houses are in winter, too, though the data of them says summer. */
import type { House } from '../../house/schema.js'
import type { Grown } from '../../scenery/schema.js'

export const isWinter = ({ ground }: Grown): boolean => ground.kind === 'snow'

const inWinter = (house: House): House => ({ ...house, scene: { ...house.scene, season: 'winter' } })

export const inSeason = (grown: Grown): Grown =>
  isWinter(grown) ? { ...grown, houses: grown.houses.map((one) => ({ ...one, house: inWinter(one.house) })) } : grown
