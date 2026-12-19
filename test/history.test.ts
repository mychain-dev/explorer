import { expect, test } from 'bun:test'
import { newKey } from '@mychain/signer'
import type { BlockRecord } from '@mychain/store'
import { demoBlock } from './fixture'
import { activity, matching, project } from '../src/blocks'
import { contractTables } from '../src/contracts'
import { snapshot } from '../src/history'
import { parse } from '../src/route'
import type { Source } from '../src/source'

test('matches deployment, calls and indirect logs without renumbering or modifying history', () => {
  const tx = demoBlock(1).transactions[0]
  const blocks = [
    { ...demoBlock(4), transactions: [{ ...tx, target: 'foo', operation: 'Deploy' }] },
    { ...demoBlock(5), transactions: [{ ...tx, target: 'bar' }] },
    { ...demoBlock(6), transactions: [{ ...tx, target: 'FOO' }] },
    { ...demoBlock(7), transactions: [{ ...tx, target: 'bar', logs: [{ address: 'Foo' }] }, tx] },
  ]
  expect(matching(blocks, ['foo']).map(b => b.number)).toEqual([4, 6, 7])
  expect(matching(blocks, ['foo']).at(-1)?.transactions.length).toBe(1)
  expect(matching(blocks, [])).toEqual(blocks)
})

test('one block can contain multiple calls and receipts on one contract', async () => {
  const signer = newKey()
  const txs = await Promise.all([0, 1].map(nonce => signer.signTransaction({
    type: 'eip1559', chainId: 31337, nonce, to: signer.address, data: '0x12345678ff',
    gas: 50000n, maxFeePerGas: 0n, maxPriorityFeePerGas: 0n,
  })))
  const receipts = [1, 0].map(status => ({ status, transactionHash: `0x${status}`, logs: status ? [{ data: '0x12' }] : [] }))
  const b = project({ header: { number: 5 } as BlockRecord['header'], txs, receipts })
  expect(b.transactions.map(tx => tx.status)).toEqual(['Success', 'Reverted'])
  expect(b.transactions[0].operation).toBe('0x12345678')
  expect(b.transactions[0].logs).toEqual(receipts[0].logs)
  expect(activity([b]).map(g => g.heights)).toEqual([[5, 5]])
})

test('an expired registry still permits revisiting an observed checkpoint', async () => {
  const b = demoBlock(1)
  let expired = false
  const tables = contractTables({
    bindingsAtBlock: true,
    async bindings() {
      if (expired) throw new Error('Registry read unavailable')
      return [{ address: newKey().address, abi: [
        { type: 'function', name: 'value', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
      ] }]
    },
    point: async () => b, blocks: async () => ({ blocks: [] }),
    read: async () => expired ? { status: 'unavailable' } : { status: 'ok', value: 42n },
  })
  const first = await tables(b, [])
  expect(first.html).toContain('>42<')
  expired = true
  expect(await tables(b, [])).toEqual(first)
  await expect(tables(demoBlock(2), [])).rejects.toThrow(/unavailable/)
})

test('a historical window stays pinned as the head moves; divergence stops following', async () => {
  let head = demoBlock(900)
  const calls: number[] = []
  const source: Source = {
    id: 'game', uri: 'https://node/chains/game', close() {}, head: async () => head,
    async blocks(after) {
      calls.push(after)
      const b = demoBlock(after + 1)
      return { head, blocks: [{ header: { ...b, parentHash: b.parent }, txs: [], receipts: [] } as unknown as BlockRecord] }
    },
  }
  const route = parse('?block=2')
  const first = await snapshot(source, route)
  head = demoBlock(901)
  const next = await snapshot(source, route, first)
  expect(calls).toEqual([0, 1, 899])
  expect(next.blocks).toBe(first.blocks)
  expect(next.head.number).toBe(901)
  head = { ...head, stateRoot: 'different' }
  await expect(snapshot(source, route, next)).rejects.toThrow(/mismatch/)
})
