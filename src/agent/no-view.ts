import type { ViewControl } from './tools.js'

/** Without a picture, on a server: the agent goes by the numbers, and hears nothing of what a person would see. */
export const NO_VIEW: ViewControl = {
  current: () => ({ view: 'outside' }),
  selected: () => null,
  show: () => {},
  capture: () => Promise.reject(new Error('there is no picture here')),
}
