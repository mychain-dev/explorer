import { MyChain, type ChainSource, type Checkpoint, type Connection, type ConnectOptions } from '@mychain/sdk/auth'
import type { BlockRecord } from '@mychain/store'
export { ChooseChain, sourceUrl, type Checkpoint, type Tables } from '@mychain/sdk/auth'

export type Source = ChainSource
export const connect = (uri: string, signer?: ConnectOptions['signer']): Promise<Connection> =>
  MyChain.connect(uri, { app: 'mychain-explorer', signer })

const same = (a: Checkpoint, b: Checkpoint) => a.number === b.number && a.hash === b.hash && a.stateRoot === b.stateRoot

/** Start at the window, not the head: pages are byte-capped and may run past a historical pin. */
export async function readWindow(source: Source, end: number, anchor?: Checkpoint): Promise<BlockRecord[]> {
  if (!Number.isSafeInteger(end) || end < 0) throw new Error(`Invalid block number: ${end}`)
  const out: BlockRecord[] = []
  let after = Math.max(anchor?.number ?? 0, end - 100)
  while (after < end) {
    const { head, blocks } = await source.blocks(after)
    if (head.number < end || !blocks.length) throw new Error(`Unknown block ${head.number < end ? end : after + 1}`)
    for (const b of blocks) {
      const prev = out.at(-1)?.header ?? anchor
      if (b.header.number !== after + 1) throw new Error(`Missing block ${after + 1}`)
      if ((prev && b.header.parentHash !== prev.hash) || (b.header.number === head.number && !same(b.header, head))) {
        throw new Error(`Chain mismatch at block ${b.header.number}`)
      }
      out.push(b)
      if (++after === end) break
    }
  }
  return out
}

/** A matching hash alone does not establish that the saved state root still matches. */
export async function checkPoint(source: Source, point: Checkpoint): Promise<void> {
  const actual = point.number === 0 ? await source.head() : (await source.blocks(point.number - 1)).blocks[0]?.header
  if (!actual || !same(actual, point)) throw new Error(`Checkpoint mismatch at block ${point.number}`)
}
