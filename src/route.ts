import { sourceUrl, type Checkpoint } from './source'
import { themes } from './themes'

const views = ['helix', 'stream', 'constellation', 'city', 'table', 'contracts', 'apis', 'studio'] as const
export type Route = {
  chain: string
  contracts: string[]
  view: typeof views[number]
  layout: 'split' | 'full'
  theme: keyof typeof themes
  follow: boolean
  block?: number
  hash?: string
  stateRoot?: string
}

export function parse(search: string): Route {
  const q = new URLSearchParams(search)
  const chain = q.get('chain') ?? ''
  const contracts = [...new Set(q.getAll('contract').map(s => s.toLowerCase()))]
  if (contracts.some(a => !/^0x[\da-f]{40}$/.test(a))) throw new Error('Expected a contract address.')
  if (q.has('chain') && !chain.trim()) throw new Error('Enter a chain URI.')
  const theme = q.get('theme') as Route['theme']
  const block = q.has('block') ? Number(q.get('block')) : undefined
  if (block !== undefined && (!Number.isSafeInteger(block) || block < 1)) throw new Error('Expected a positive block number.')
  const hash = q.get('hash') ?? undefined, stateRoot = q.get('stateRoot') ?? undefined
  const word = /^0x[\da-f]{64}$/i
  if ((q.has('hash') || q.has('stateRoot')) && (!block || !word.test(hash ?? '') || !word.test(stateRoot ?? '')))
    throw new Error('An exact link needs a block number, hash and state root.')
  return {
    chain, contracts, view: views.find(v => v === q.get('view')) ?? 'helix',
    layout: q.get('layout') === 'full' ? 'full' : 'split',
    theme: Object.hasOwn(themes, theme) ? theme : 'dark',
    follow: q.get('follow') !== '0', block, hash, stateRoot,
  }
}

export function link(r: Route) {
  const q = new URLSearchParams({ view: r.view })
  if (r.chain) q.set('chain', r.chain)
  for (const address of r.contracts) q.append('contract', address)
  if (r.theme !== 'dark') q.set('theme', r.theme)
  if (r.layout !== 'split') q.set('layout', r.layout)
  if (!r.follow) q.set('follow', '0')
  if (r.block) q.set('block', String(r.block))
  if (r.hash && r.stateRoot) { q.set('hash', r.hash); q.set('stateRoot', r.stateRoot) }
  return `?${q}`
}

export const pin = (p: Checkpoint | null) => ({ block: p?.number, hash: p?.hash, stateRoot: p?.stateRoot })
export function verifyPin(r: Route, point: Checkpoint) {
  if (r.block !== point.number || (r.hash && (point.hash !== r.hash || point.stateRoot !== r.stateRoot)))
    throw new Error(`Checkpoint mismatch at #${r.block}. This isn’t the shared block.`)
}

export function sourceUri(value: string, origin: string) {
  if (!value) return ''
  if (/^\/chains\/[\w-]{1,64}$/.test(value)) return origin + value
  return sourceUrl(value).href
}
