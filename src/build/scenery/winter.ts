/** What lies in snow: its houses are in winter, too, though the data of them says summer. */
import type { House } from '../../house/schema.js'
import type { Grown, GrownHouse } from '../../scenery/schema.js'

export const isWinter = ({ ground }: Grown): boolean => ground.kind === 'snow'

const inWinter = (house: House): House => ({ ...house, scene: { ...house.scene, season: 'winter' } })

/** All there are, also those beyond the last ways of a city. */
export const housesOf = (grown: Grown): GrownHouse[] => {
  const all = [...grown.houses, ...(grown.city?.outskirts?.houses ?? [])]
  return isWinter(grown) ? all.map((one) => ({ ...one, house: inWinter(one.house) })) : all
}
