import { demoBlock, project, type Block } from './blocks'
import { checkPoint, readWindow, type Checkpoint, type Source } from './source'
import { verifyPin, type Route } from './route'

export type Snapshot = { head: Checkpoint; blocks: Block[] }

/** Keep the selected window stable while watching the tip independently. */
export async function snapshot(source: Source | undefined, route: Route, previous?: Snapshot, tick = false): Promise<Snapshot> {
  const pin = route.block
  const head = source ? await source.head() : demoBlock(Math.max(pin ?? 0, (previous?.head.number ?? 140) + Number(tick)))
  if (source && previous) {
    if (head.number < previous.head.number) throw new Error('Checkpoint mismatch: chain is shorter than before.')
    if (head.number === previous.head.number) {
      if (head.hash !== previous.head.hash || head.stateRoot !== previous.head.stateRoot)
        throw new Error(`Checkpoint mismatch at #${head.number}.`)
    } else if (previous.head.number) await checkPoint(source, previous.head)
  }
  if (pin && pin > head.number) throw new Error(`Unknown block #${pin}. Latest is #${head.number}.`)
  const end = pin && pin <= head.number - 100 ? pin : head.number
  let blocks = previous?.blocks
  if (!blocks || blocks.at(-1)?.number !== end) {
    if (source) {
      // After checking the old tip, fetch just the new records when the windows overlap.
      const tip = blocks?.at(-1)
      const append = tip && tip.number === previous?.head.number && tip.number < end && end - tip.number < 100
      const fresh = (await readWindow(source, end, append ? tip : undefined)).map(project)
      blocks = append ? [...blocks!, ...fresh].slice(-100) : fresh
    } else {
      blocks = Array.from({ length: Math.min(100, end) }, (_, i) => demoBlock(Math.max(0, end - 100) + i + 1))
    }
  }
  const last = blocks.at(-1)
  if (last && end === head.number && (last.hash !== head.hash || last.stateRoot !== head.stateRoot))
    throw new Error(`Checkpoint mismatch at #${end}.`)
  if (pin) {
    const block = blocks.find(b => b.number === pin)
    if (!block) throw new Error(`Unknown block #${pin}.`)
    verifyPin(route, block)
  }
  return { head, blocks }
}
