import { expect, test } from 'bun:test'
import { app } from './provider'

test('the Nano display accepts a checkpoint and clears it on disconnect', async () => {
  const client = await app.deploy()
  try {
    const hash = '0x' + 'a'.repeat(64)
    const point = { number: 42, hash, stateRoot: hash }
    await client.head.display(point)
    expect(await client.head.current()).toEqual(point)
    await expect(client.head.display({ ...point, hash: 'z'.repeat(66) })).rejects.toThrow()
    expect(await client.head.current()).toEqual(point)
    await client.head.clear()
    expect(await client.head.current()).toBeNull()
  } finally { await client.app.close() }
})
