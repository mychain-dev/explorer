import { markWalletAction } from './wallets'
import { evmChainId } from '@mychain/protocol'
import { ensureIdentity, openIdentity } from '@mychain/sdk/identity'
import { service } from '@mychain/sdk/service'
import { createSessions, createWallets, popupLink, windowWallet } from '@mychain/wallet'
import { getAddress, toFunctionSelector, zeroAddress, type Address } from 'viem'

type User = { owner: Address; profile: string }
type Identity = Awaited<ReturnType<typeof openIdentity>>
const claim = 'claimUser(string,string)'
const deploy = ['register(string,address,bytes32,string)', 'ensureGroup()']
const edit = ['setMetadata(string)', 'invite(address)', 'cancel(address)', 'remove(address)', 'accept()']

export function studio(container: HTMLElement, base: string, selected: string) {
  const panel = document.createElement('div')
  container.replaceChildren(panel)
  panel.innerHTML = `
    <p class="mono" id="studioChain"></p>
    <fieldset><legend>Directory</legend>
      <form class="row"><label for="username">Username</label>
        <input id="username" required maxlength="32" pattern="[a-z0-9\\-]+" placeholder="alice" autocomplete="off">
        <button class="btn" id="lookup">Look up</button></form>
      <p id="directory"></p>
      <div class="row"><label for="walletUrl">Wallet URL</label>
        <input id="walletUrl" type="url" value="http://localhost:5181" autocomplete="off">
        <button class="btn" id="setup" hidden>Claim &amp; set up</button>
        <button class="btn" id="openProfile" hidden>Open profile</button>
        <button class="btn" id="disconnectWallet" hidden>Disconnect</button></div>
      <p class="mono" id="signer"></p>
      <div id="studioStatus" role="status"></div>
    </fieldset>
    <fieldset id="profilePanel" hidden><legend>Profile</legend>
      <p id="membership"></p>
      <button id="accept" class="btn" hidden>Accept invitation</button>
      <label for="metadata">Metadata (JSON)</label>
      <textarea class="mono" rows="4" id="metadata"></textarea>
      <button class="btn" id="saveProfile">Save profile</button>
    </fieldset>
    <fieldset id="keyPanel" hidden><legend>Manage keys</legend>
      <p>Invite a key, cancel its invitation or remove a member. An invited key must sign its own acceptance.</p>
      <div class="row"><input id="memberKey" aria-label="Key address" placeholder="0x…" autocomplete="off">
        <button class="btn" id="invite">Invite</button><button class="btn" id="cancel">Cancel invitation</button>
        <button class="btn" id="remove">Remove member</button></div>
    </fieldset>`
  const el = (id: string) => panel.querySelector<HTMLElement>(`#${id}`)!
  const input = (id: string) => panel.querySelector<HTMLInputElement>(`#${id}`)!
  const name = input('username'), url = input('walletUrl'), status = el('studioStatus')
  const metadata = panel.querySelector('textarea')!
  el('studioChain').textContent = `${base} · ${selected}`
  const wallets = createWallets(), target = createSessions(wallets), directory = createSessions(wallets)
  const closed = new AbortController()
  const request = ((i, o) => fetch(i, { ...o, signal: closed.signal })) as typeof fetch
  let root: string, id: string, user: User | undefined, identity: Identity | undefined
  let busy = false

  function disconnect() {
    target.clear()
    directory.clear()
    identity = undefined
    el('signer').textContent = status.textContent = ''
    el('profilePanel').hidden = el('keyPanel').hidden = el('disconnectWallet').hidden = true
    el('openProfile').hidden = !user?.profile?.startsWith(`mychain:profile:v1:${id}:`)
    url.readOnly = false
    metadata.value = input('memberKey').value = ''
  }
  function reset() {
    user = undefined
    disconnect()
    el('directory').textContent = ''
    el('setup').hidden = true
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    busy = true
    status.textContent = 'Working…'
    panel.querySelectorAll('fieldset').forEach(f => f.disabled = true)
    try {
      await action()
    } catch (e) {
      if (!identity || !target.current()) disconnect()
      status.textContent = e instanceof Error ? e.message : String(e)
    } finally {
      busy = false
      panel.querySelectorAll('fieldset').forEach(f => f.disabled = false)
    }
  }
  async function lookup() {
    reset()
    if (name.value === 'root') throw new Error('The name root is reserved.')
    const health = await request(`${base}/health`)
    root = (await health.json()).root
    if (!health.ok || typeof root !== 'string' || !/^[a-f0-9-]{36}$/.test(root)) throw new Error('This service has no hosted Directory.')
    id = selected === 'root' ? root : selected
    el('studioChain').textContent = `${base} · ${id}`
    const response = await request(`${base}/u/${name.value}`)
    if (!response.ok && response.status !== 404) throw new Error(`Directory: HTTP ${response.status}`)
    user = response.ok ? await response.json() : undefined
    if (user && (typeof user.profile !== 'string' || !user.owner)) throw new Error('Invalid Directory record')
    el('directory').textContent = user ? `Owner ${user.owner} · ${user.profile || 'Profile not linked'}` : 'Available'
    el('setup').hidden = !!user?.profile
    el('setup').textContent = user ? 'Resume setup' : 'Claim & set up'
    markWalletAction(el('setup'))
    markWalletAction(el('openProfile'))
    el('openProfile').hidden = !user?.profile.startsWith(`mychain:profile:v1:${id}:`)
    status.textContent = !user?.profile ? 'Setup needs deployment permission and a Directory claim.' :
      el('openProfile').hidden ? 'Not a Studio profile on this chain.' : ''
  }

  async function connect(setup: boolean) {
    const walletUrl = new URL(url.value)
    if (!/^https?:$/.test(walletUrl.protocol) || walletUrl.username || walletUrl.password) throw new Error('Enter an HTTP(S) wallet URL.')
    const open = popupLink(walletUrl.href)
    open.prime()
    const wallet = windowWallet(open)
    wallets.register('studio', wallet)
    status.textContent = 'Approve in your wallet…'
    const keys = (await wallet.keys()).map(k => k.address)
    closed.signal.throwIfAborted()
    if (!keys.length) throw new Error('Add a key in your wallet, then retry.')
    const purpose = `${setup ? 'Set up' : 'Manage'} ${name.value} on ${base}`
    const session = await target.choose('studio', {
      chain: id, chainId: evmChainId(id), contract: '*', keys, purpose, deploy: setup,
      functions: (setup ? id === root ? [...deploy, claim] : deploy : edit).map(s => toFunctionSelector(s)),
    })
    closed.signal.throwIfAborted()
    el('signer').textContent = `Signer ${session.key}`
    const chain = await service.connectChain({ base, fetch: request, account: session.account }, id)
    if (setup) {
      closed.signal.throwIfAborted()
      const claimant = root === id ? session : await directory.choose('studio', {
        chain: root, chainId: evmChainId(root), contract: '*', keys: [session.key], purpose,
        functions: [toFunctionSelector(claim)],
      })
      const client = await service.connect({ base, fetch: request, account: claimant.account })
      await ensureIdentity(client, chain, name.value)
      await lookup()
      status.textContent = 'Profile linked. Open it to manage keys and metadata.'
    } else {
      const opened = await openIdentity(chain, name.value, user!)
      await refresh(opened, 'Profile opened')
      identity = opened
      url.readOnly = true
      el('openProfile').hidden = true
      el('disconnectWallet').hidden = false
    }
  }

  async function refresh({ profile, keys, group, isMember }: Identity, message: string, keepDraft = false) {
    const key = target.current()!.key
    const [member, invited, data] = await Promise.all([isMember(key), keys.invitedBy(key), profile.metadata()])
    if (invited.status !== 'ok' || data.status !== 'ok') throw new Error('Could not read profile')
    const pending = !member && invited.value !== zeroAddress
    el('membership').textContent = `KeyGroup ${group} · ${member ? 'Member' : pending ? `Invited by ${invited.value}` : 'Not a member'}`
    el('accept').hidden = !pending
    if (!keepDraft || !member || metadata.value === metadata.defaultValue)
      metadata.value = metadata.defaultValue = String(data.value)
    metadata.readOnly = el('keyPanel').hidden = el('saveProfile').hidden = !member
    el('profilePanel').hidden = false
    status.textContent = message
  }
  function write(id: string, message: string, call: (i: Identity) => Promise<{ status: string; reason?: string }>) {
    el(id).onclick = () => run(async () => {
      const r = await call(identity!)
      if (r.status !== 'mined') throw new Error(r.reason || r.status)
      await refresh(identity!, message, id !== 'saveProfile')
    })
  }
  name.oninput = reset
  panel.querySelector('form')!.onsubmit = e => { e.preventDefault(); void run(lookup) }
  el('setup').onclick = () => run(() => connect(true))
  el('openProfile').onclick = () => run(() => connect(false))
  el('disconnectWallet').onclick = disconnect
  write('saveProfile', 'Saved', i => { JSON.parse(metadata.value); return i.profile.setMetadata(metadata.value) })
  write('accept', 'Accepted', i => i.keys.accept())
  const key = () => getAddress(input('memberKey').value.trim())
  write('invite', 'Invited', i => i.keys.invite(key()))
  write('cancel', 'Invitation cancelled', i => i.keys.cancel(key()))
  write('remove', 'Member removed', i => i.keys.remove(key()))
  return () => { closed.abort(); disconnect(); panel.remove() }
}
