import type { Application } from '@pritzlaff/nano-core'
import { app, head, type HeadClient } from './provider'

type Target = { app: Application; runtime: string; pod: string }
class CheckpointView extends HTMLElement {
  #target?: Target
  #updates?: AsyncIterator<Awaited<ReturnType<HeadClient['current']>>>
  get target() { return this.#target }
  set target(value: Target | undefined) { this.#target = value; this.connectedCallback() }
  disconnectedCallback() {
    void this.#updates?.return?.()
    this.#updates = undefined
    this.replaceChildren()
  }
  connectedCallback() {
    this.disconnectedCallback()
    const t = this.#target
    if (!this.isConnected || !t) return
    const client = t.app.runtime(t.runtime).get(head.interface, { pod: t.pod })
    const updates = this.#updates = client.changed()[Symbol.asyncIterator]()
    this.style.cssText = 'display:block;overflow-wrap:anywhere;padding:1rem;font:14px/1.6 system-ui'
    void (async () => {
      do {
        const point = await client.current()
        if (updates !== this.#updates) return
        if (!point) this.textContent = 'Waiting for a checkpoint'
        else {
          const title = document.createElement('strong')
          title.textContent = 'Block #' + point.number
          this.replaceChildren(title)
          for (const [label, value] of [['Block hash', point.hash], ['State root', point.stateRoot]]) {
            const line = document.createElement('div')
            line.textContent = label + ' · ' + value
            this.append(line)
          }
        }
      } while (!(await updates.next()).done)
    })().catch(() => { if (this.#updates === updates) this.textContent = 'Checkpoint unavailable' })
  }
}
if (!customElements.get('mychain-checkpoint')) customElements.define('mychain-checkpoint', CheckpointView)
export const views = { 'mychain.explorer/head': 'mychain-checkpoint' }
export default app.provider
