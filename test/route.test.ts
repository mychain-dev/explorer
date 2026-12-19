import { expect, test } from 'bun:test'
import { link, parse, pin, sourceUri, verifyPin } from '../src/route'

const origin = 'http://localhost:8787'
const point = { number: 42, hash: `0x${'ab'.repeat(32)}`, stateRoot: `0x${'cd'.repeat(32)}` }

test('contract filters and the cursor survive a link and are set-valued', () => {
  const contracts = ['1', '2'].map(c => `0x${c.repeat(40)}`)
  const route = { ...parse(''), view: 'contracts' as const, contracts, ...pin(point) }
  expect(parse(link(route))).toEqual(route)
  expect(parse(`${link(route)}&contract=${contracts[0]}`).contracts).toEqual(contracts)
  expect(() => parse('?contract=not-an-address')).toThrow()
})

test('an exact block link round trips with the nested wallet fragment and all controls', () => {
  const chain = 'https://wallet.example/#chain=game'
  const route = { ...parse('?layout=full&follow=0&view=city&theme=warm'), chain, ...pin(point) }
  expect(parse(link(route))).toEqual(route)
  expect(() => verifyPin(route, { ...point, stateRoot: point.hash })).toThrow(/mismatch/i)
  expect(() => verifyPin(parse('?block=42'), point)).not.toThrow()
  expect(parse(link({ ...route, ...pin(null) })).hash).toBeUndefined()
})

test('relative folder URLs resolve on the listener; malformed links fail closed', () => {
  expect(sourceUri('/chains/game', origin)).toBe(`${origin}/chains/game`)
  expect(parse('').chain).toBe('')
  expect(() => sourceUri('demo', origin)).toThrow()
  expect(parse('?view=unknown').view).toBe('helix')
  expect(parse('?view=apis').view).toBe('apis')
  expect(parse('?view=studio').view).toBe('studio')
  for (const query of ['?block=-1', '?block=0.1', '?block=1&hash=abc', '?chain=']) expect(() => parse(query)).toThrow()
  for (const value of ['file:///tmp/a', '//other/chains/foo', 'https://u:p@example.com', 'https://example.com/?key=abc'])
    expect(() => sourceUri(value, origin)).toThrow()
})

test('apisDocsHref builds /c/<chain>/api/<name>/docs from the connection URI', async () => {
  const { apisDocsHref } = await import('../src/apis')
  expect(apisDocsHref('http://127.0.0.1:8799/chains/abc-def', 'token'))
    .toBe('http://127.0.0.1:8799/c/abc-def/api/token/docs')
  expect(apisDocsHref('/chains/orchard', 'token', 'http://node.invalid'))
    .toBe('http://node.invalid/c/orchard/api/token/docs')
})
