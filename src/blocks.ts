import type { BlockRecord } from '@mychain/store'
import { parseTransaction } from 'viem'
import type { Checkpoint } from './source'

export type Transaction = {
  hash: string; from: string; target: string; operation: string; status: string
  logs: unknown[]; receipt?: unknown; raw?: string
}
export type Block = Checkpoint & { parent: string; timestamp: number; transactions: Transaction[] }

export function targets(tx: Transaction) {
  const names = new Set([tx.target.toLowerCase()])
  for (const log of tx.logs) {
    const emitter = (log as { address?: unknown })?.address
    if (typeof emitter === 'string') names.add(emitter.toLowerCase())
  }
  return [...names]
}

export function matching(blocks: Block[], contracts: string[]) {
  if (!contracts.length) return blocks
  const selected = new Set(contracts)
  return blocks.flatMap(b => {
    const transactions = b.transactions.filter(tx => targets(tx).some(a => selected.has(a)))
    return transactions.length ? [{ ...b, transactions }] : []
  })
}

export function project({ header, txs, receipts }: BlockRecord): Block {
  const transactions = txs.map((raw, i) => {
    const tx = parseTransaction(raw)
    const receipt = receipts[i] as { transactionHash?: string; from?: string; contractAddress?: string; status?: number; logs?: unknown[] } | undefined
    return {
      raw, receipt, hash: receipt?.transactionHash ?? header.transactions[i], from: receipt?.from ?? 'Unknown',
      target: tx.to ?? receipt?.contractAddress ?? 'Creation',
      operation: !tx.to ? 'Deploy' : tx.data && tx.data !== '0x' ? tx.data.slice(0, 10) : 'Transfer',
      status: receipt?.status == null ? 'Unknown' : Number(receipt.status) ? 'Success' : 'Reverted',
      logs: receipt?.logs ?? [],
    }
  })
  return { number: header.number, hash: header.hash, stateRoot: header.stateRoot, parent: header.parentHash, timestamp: header.timestamp, transactions }
}

// Deterministic examples: a demo link opens the same simulated block after a reload.
const samples = [
  ['contacts', 'Add contact', 'Update email', 'Delete contact'],
  ['kv-store', 'Set title', 'Save draft', 'Update cart'],
  ['tasks', 'Add task', 'Complete task', 'Assign task'],
  ['prefs', 'Change theme', 'Set locale', 'Change layout'],
]
function word(n: number, seed: number) {
  let x = n ^ seed
  let value = '0x'
  for (let i = 0; i < 8; i++) {
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d) + i
    value += (x >>> 0).toString(16).padStart(8, '0')
  }
  return value
}
export function demoBlock(number: number): Block {
  const hash = word(number, 42)
  const [target, ...actions] = samples[parseInt(hash.slice(2, 4), 16) % 4]
  const operation = actions[parseInt(hash.slice(4, 6), 16) % actions.length]
  return {
    number, hash, stateRoot: word(number, 43), parent: word(number - 1, 42), timestamp: 1796824800 + 2 * number,
    transactions: [{ hash: word(number, 44), from: `user-${number % 9 + 1}`, target, operation, status: 'Simulated', logs: [{ action: operation }] }],
  }
}

export function activity(blocks: Block[]) {
  const groups = new Map<string, { target: string; heights: number[] }>()
  for (const b of blocks) for (const { target } of b.transactions) {
    if (!groups.has(target)) groups.set(target, { target, heights: [] })
    groups.get(target)!.heights.push(b.number)
  }
  return [...groups.values()].sort((a, b) => b.heights.length - a.heights.length)
}
