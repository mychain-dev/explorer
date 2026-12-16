import { Nano, type Interface } from '@pritzlaff/nano-core'
import { Type } from 'typebox'

// Accept public checkpoint fields only. A host chooses the authorized source.
const hash = Type.String({ minLength: 66, maxLength: 66 })
const checkpoint = Type.Object({ number: Type.Integer({ minimum: 0 }), hash, stateRoot: hash }, { additionalProperties: false })
const latest = Type.Union([checkpoint, Type.Null()])
type Point = { number: number; hash: string; stateRoot: string }
export const head = Nano.create('mychain.explorer.Head')
  .state(() => ({ point: null as Point | null }))
  .emit('changed', latest)
  .action('display', checkpoint, Type.Null(), async ({ number, hash, stateRoot }, { state, publish }) => {
    if (![hash, stateRoot].every(h => /^0x[0-9a-f]{64}$/i.test(h))) throw Error('Invalid checkpoint hash')
    state.point = { number, hash, stateRoot }
    await publish('changed', state.point)
    return null
  })
  .action('current', latest, ({ state }) => state.point)
  .action('clear', Type.Null(), async ({ state, publish }) => {
    state.point = null
    await publish('changed', null)
    return null
  })
export const app = Nano.app('mychain.explorer').use({ head })
export type HeadClient = Interface.Type<typeof head.interface>
