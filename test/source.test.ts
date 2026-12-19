import { afterEach, expect, test } from 'bun:test'
import { MyChain, portFetch, servePort, type AuthOptions, type ManifestOptions } from '@mychain/sdk/auth'
import { recoverSigner } from '@mychain/signer'
import { parseAbiItem } from 'viem'
import type { BlockRecord } from '@mychain/store'
import { checkPoint, ChooseChain, connect, readWindow, type Source } from '../src/source'

const point = (number: number) => ({ number, hash: `0x${number}`, stateRoot: `0xa${number}` })
const block = (n: number): BlockRecord => ({
  header: {
    ...point(n), parentHash: point(n - 1).hash, timestamp: 1000 + n, transactions: [],
    gasUsed: '0x0', gasLimit: '0x1', baseFeePerGas: '0x0', logsCount: 0,
  },
  txs: [], receipts: [],
})
const source = (blocks: Source['blocks']): Source => ({
  uri: 'https://node/chains/game', id: 'game', head: async () => point(0), blocks, close() {},
})

test('a distant pin reads just its 100 blocks, across short pages, trimming the last', async () => {
  const calls: number[] = []
  const s = source(async after => {
    calls.push(after)
    return { head: point(1_000_000), blocks: Array.from({ length: 31 }, (_, i) => block(after + i + 1)) }
  })
  expect(await readWindow(s, 0)).toEqual([])
  expect(await readWindow(s, 500)).toEqual(Array.from({ length: 100 }, (_, i) => block(401 + i)))
  expect(calls).toEqual([400, 431, 462, 493])
  expect(await readWindow(s, 500, undefined, 25)).toEqual(Array.from({ length: 25 }, (_, i) => block(476 + i)))
  expect(await readWindow(s, 2)).toEqual([block(1), block(2)])
})

test('a missing height, stalled page or changed parent never yields a partial window', async () => {
  for (const blocks of [[], [block(1), block(3)], [block(1), block(1)]]) {
    await expect(readWindow(source(async () => ({ head: point(3), blocks })), 3)).rejects.toThrow(/block/i)
  }
  const fork = block(2)
  fork.header.parentHash = '0xdead'
  await expect(readWindow(source(async after => ({ head: point(2), blocks: [after ? fork : block(1)] })), 2)).rejects.toThrow(/mismatch/i)
})

test('checkpoint re-reads the selected height, comparing number, hash and state root', async () => {
  const calls: number[] = []
  const s = source(async after => {
    calls.push(after)
    return { head: point(999), blocks: [block(5)] }
  })
  await checkPoint(s, point(0))
  await checkPoint(s, point(5))
  for (const change of [{ hash: '0xbad' }, { stateRoot: '0xbad' }, { number: 6 }]) {
    await expect(checkPoint(s, { ...point(5), ...change })).rejects.toThrow(/mismatch/i)
  }
  expect(calls).toEqual([4, 4, 4, 5])
  await expect(checkPoint(source(async () => ({ head: point(4), blocks: [] })), point(5))).rejects.toThrow(/mismatch/i)
})

const originalFetch = globalThis.fetch
const originalAuth = MyChain.auth
afterEach(() => { globalThis.fetch = originalFetch; MyChain.auth = originalAuth })

test('contract reads use the selected block; denial and missing history stay distinct', async () => {
  const address = '0x0000000000000000000000000000000000000011'
  const fn = parseAbiItem('function size() view returns (uint256)')
  const s = await connect('https://node/chains/game')
  try {
    respond(() => Response.json({ error: 'no rights' }, { status: 403 }))
    await expect(s.tables!.bindings()).rejects.toThrow(/denied/i)
    expect((await s.tables!.read(address, fn, [], 9)).status).toBe('denied')
    let at = ''
    globalThis.fetch = (async (input, init) => {
      const { method, params } = await new Request(input, init).json()
      at = `${method} ${params[1]}`
      return Response.json({ error: { message: 'history expired' } })
    }) as typeof fetch
    expect((await s.tables!.read(address, fn, [], 9)).status).toBe('unavailable')
    expect(at).toBe('eth_call 0x9')
  } finally { s.close() }
})

function respond(handle: (r: Request) => Response) {
  globalThis.fetch = (async (input, init) => handle(new Request(input, init))) as typeof fetch
}

async function signer(r: Request) {
  const h = r.headers
  return recoverSigner(r.method, new URL(r.url), '', { ts: h.get('x-ts')!, nonce: h.get('x-nonce')!, sig: h.get('x-sig')! })
}

test('a bare node ignores root and uses one ephemeral signer for all GETs, without redirects', async () => {
  const requests: Request[] = []
  respond(r => {
    requests.push(r)
    if (r.url.endsWith('/chains')) return Response.json([{ chainId: 'root', root: true }, { chainId: 'game' }])
    if (r.url.endsWith('/game')) return Response.json({ chainId: 'game', head: point(1) })
    return Response.json({ head: point(1), blocks: [block(1)] })
  })
  const s = await connect('https://node/')
  expect(s.uri).toBe('https://node/chains/game')
  expect(await s.head()).toEqual(point(1))
  expect(await readWindow(s, 1)).toEqual([block(1)])
  expect(requests.map(r => r.url)).toEqual(['https://node/chains', s.uri, `${s.uri}/blocks?after=0`])
  expect(requests.every(r => r.method === 'GET' && r.redirect !== 'follow')).toBe(true)
  expect(new Set(await Promise.all(requests.map(signer))).size).toBe(1)
  s.close()
  await expect(s.head()).rejects.toThrow(/closed/i)
})

test('a picker offers only non-root chains under the same prefix; explicit URLs bypass listing', async () => {
  respond(() => Response.json([{ chainId: 'root', root: true }, { chainId: 'a' }, { chainId: 'b' }]))
  const result = await connect('https://node/prefix/').catch(e => e)
  expect(result).toBeInstanceOf(ChooseChain)
  expect(result.uris).toEqual(['https://node/prefix/chains/a', 'https://node/prefix/chains/b'])
  respond(() => Response.json({ error: 'not allowed' }, { status: 403 }))
  const s = await connect(result.uris[0])
  await expect(s.head()).rejects.toThrow(/denied.*not allowed/i)
  s.close()
})

test('a root-only node, a redirect and an unavailable node are not empty histories', async () => {
  respond(() => Response.json([{ chainId: 'root', root: true }]))
  await expect(connect('https://node')).rejects.toThrow(/no non-root chains/i)
  respond(() => Response.redirect('https://elsewhere/'))
  await expect(connect('https://node')).rejects.toThrow(/redirect/i)
  respond(() => { throw new TypeError('Failed to fetch') })
  await expect(connect('https://node')).rejects.toThrow(/unavailable/i)
})

test('a malformed reply is not a genesis head or empty block page', async () => {
  respond(() => Response.json({ chainId: 'game', head: { number: 0 }, blocks: [] }))
  const s = await connect('https://node/chains/game')
  await expect(s.head()).rejects.toThrow(/invalid chain/i)
  await expect(s.blocks(0)).rejects.toThrow(/invalid block/i)
  s.close()
})

test('wallet approval asks for no contracts and reads the granted chain over its signed port', async () => {
  const requested = 'https://wallet/#chain=game', granted = 'https://wallet/#chain=other'
  const ch = new MessageChannel()
  const seen: string[] = []
  const served = servePort(ch.port1, async r => {
    seen.push(`${r.method} ${new URL(r.url).pathname} ${await signer(r)}`)
    return Response.json({ chainId: 'other', head: point(2) })
  })
  let key = ''
  MyChain.auth = async (wallet: unknown, o: AuthOptions<{}> | ManifestOptions) => {
    if ('manifest' in o) throw new Error('Expected a chain request')
    expect(wallet).toBe('https://wallet')
    expect(o.chain).toBe(requested)
    expect(Object.keys(o.contracts)).toEqual([])
    key = o.key!.address.toLowerCase()
    return { status: 'granted', chainUri: granted, chains: { c1: { chain: 'other', url: 'port:' } }, fetch: portFetch(ch.port2) } as never
  }
  respond(() => { throw new Error('unexpected network call') })
  try {
    const s = await connect(requested)
    expect([s.uri, s.id]).toEqual([granted, 'other'])
    expect(await s.head()).toEqual(point(2))
    s.close()
    await expect(s.head()).rejects.toThrow(/closed/i)
    expect(seen).toEqual([`GET /chains/other ${key}`])
  } finally { served.close(); ch.port1.close(); ch.port2.close() }
})

test('wallet denial and missing port are distinct errors', async () => {
  respond(() => { throw new Error('unexpected network call') })
  MyChain.auth = async () => ({ status: 'denied', error: { message: 'user refused' } } as never)
  await expect(connect('https://wallet/#chain=game')).rejects.toThrow(/denied.*user refused/i)
  MyChain.auth = async () => ({ status: 'granted', chains: {} } as never)
  await expect(connect('https://wallet/#chain=game')).rejects.toThrow(/port/i)
})
