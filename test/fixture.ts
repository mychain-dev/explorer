import type { Block } from '../src/blocks'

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
