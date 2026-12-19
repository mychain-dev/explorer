import { sourceKind } from '@mychain/protocol/authWire'

export const defaultWallet = { name: 'MyChain Wallet', origin: 'https://wallet.mychain.dev' }

// Only the local preview can preselect the known make wallet origin.
export function preferredWallet(hostname: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? 'http://localhost:5181' : defaultWallet.origin
}

export function directory(data: unknown) {
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 ||
    !('wallets' in data) || !Array.isArray(data.wallets)) throw Error('Invalid wallet directory')
  const wallets = [defaultWallet]
  for (const item of data.wallets) {
    if (typeof item?.name !== 'string' || !item.name.trim() || typeof item.url !== 'string') continue
    const source = sourceKind(item.url)
    if (source.kind !== 'url' || source.url.href !== source.url.origin + '/') continue
    const origin = source.url.origin
    if (!wallets.some(w => w.origin === origin)) wallets.push({ name: item.name.trim(), origin })
  }
  return wallets
}

export async function loadDirectory(url: string) {
  const source = sourceKind(new URL(url, location.href).href)
  if (source.kind !== 'url') throw Error('Invalid wallet directory URL')
  const response = await fetch(source.url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw Error('Cannot load wallet directory')
  return directory(await response.json())
}

export function markWalletAction(button: HTMLElement, opens = true) {
  const icon = button.querySelector('svg')
  if (opens) {
    button.setAttribute('aria-description', 'Opens the wallet in a new window')
    if (!icon) button.insertAdjacentHTML('beforeend', '<svg style="vertical-align:middle;margin-left:6px" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7m0-7L10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/></svg>')
  } else {
    button.removeAttribute('aria-description')
    icon?.remove()
  }
}
