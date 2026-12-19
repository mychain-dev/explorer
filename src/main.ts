import { defaultWallet, preferredWallet, loadDirectory, markWalletAction } from './wallets'
import { newKey } from '@mychain/signer'
import { snapshot, type Snapshot } from './history'
import { link, parse, pin, sourceUri, type Route } from './route'
import { checkPoint, ChooseChain, connect, chooseWalletChain } from './source'
import { byId, views } from './views'
import { apisDocsHref, apisOpenApiHref } from './apis'
import { apisPanel, contractTables, text, type ContractData } from './contracts'
import { studio } from './studio'

const uri = byId<HTMLInputElement>('uri')
const wallet = byId<HTMLSelectElement>('wallet')
const directory = new URLSearchParams(location.search).get('wallets') || (location.hostname === 'mychain.dev' ? '/wallets.json' : '')
const preferred = preferredWallet(location.hostname)
wallet.add(new Option(defaultWallet.name, defaultWallet.origin))
if (preferred !== defaultWallet.origin) wallet.add(new Option('Local wallet', preferred, true, true))
if (directory) void loadDirectory(directory).then(items => {
  for (const item of items) if (![...wallet.options].some(o => o.value === item.origin))
    wallet.add(new Option(item.name + ' · ' + item.origin, item.origin))
}).catch(() => { notice.hidden = false; notice.textContent = 'Could not load wallet directory.' })
function updateWalletAction() {
  const chain = uri.value.trim()
  wallet.hidden = !!chain
  markWalletAction(byId('connect'), !chain || !!URL.parse(chain)?.hash)
}
uri.oninput = updateWalletAction
const jump = byId<HTMLInputElement>('jump')
const notice = byId('notice')
const draw = views(select)
const nav = document.querySelectorAll<HTMLAnchorElement>('[data-view]')
const themes = document.querySelectorAll<HTMLButtonElement>('[data-act=theme]')
const message = (e: unknown) => e instanceof Error ? e.message : String(e)
let route = parse('')
let source: Awaited<ReturnType<typeof connect>> | undefined
// A denied HTTP reader needs the same public address when the operator grants access.
let reader: { uri: string; key: ReturnType<typeof newKey> } | undefined
let last: Snapshot | undefined
let tables: ReturnType<typeof contractTables> | undefined
let data: ContractData | undefined
let pending: AbortController | undefined
let unsubscribe: (() => void) | undefined
let generation = 0
let closeStudio: (() => void) | undefined

function status(label: string, note = '') {
  byId('portLabel').textContent = label
  byId('portDot').classList.toggle('on', label.endsWith('Live'))
  notice.textContent = note
  notice.hidden = !note
}

function paint(arrived?: number) {
  for (const a of nav) {
    a.href = link({ ...route, view: a.dataset.view as Route['view'] })
    if (route.view === a.dataset.view) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  for (const b of themes) b.setAttribute('aria-pressed', String(b.dataset.arg === route.theme))
  byId('layout').textContent = route.layout === 'split' ? 'Full' : 'Split'
  byId('pause').textContent = route.follow ? 'Pause' : 'Follow'
  byId('latest').hidden = !route.block
  byId<HTMLButtonElement>('pause').disabled = !source
  jump.disabled = byId<HTMLButtonElement>('go').disabled = !source
  byId('head').textContent = last ? `Head #${last.head.number}` : ''
  byId('copy').textContent = 'Copy block link'
  draw(route, last?.blocks ?? [], last?.head.number ?? 0, arrived, data)
}

function stop() {
  generation++
  pending?.abort()
  pending = undefined
  unsubscribe?.()
  unsubscribe = undefined
}
function disconnect() {
  stop()
  closeStudio?.()
  closeStudio = undefined
  source?.close()
  source = undefined
  tables = undefined
}

function failed(e: unknown) {
  disconnect()
  paint()
  status(last ? 'Stale' : 'Offline', `${last ? 'Showing last known data. ' : ''}${message(e)} Select Connect to retry.`)
  if (reader && e instanceof Error && 'status' in e && e.status === 403) {
    notice.append(' Ask the operator for read access for this tab, then reconnect. Reader address ')
    const address = document.createElement('code')
    address.id = 'readerAddress'
    address.textContent = reader.key.address
    notice.append(address)
  }
  if (e instanceof ChooseChain) for (const chain of e.uris) {
    const a = document.createElement('a')
    a.href = link({ ...route, ...pin(null), chain })
    a.textContent = chain.split('/').at(-1)!
    notice.append(a)
  }
}

// A head is a hint. Serialize snapshots and coalesce hints during a slow read.
function follow(ticket: number, current: NonNullable<typeof source>) {
  let busy = false, pending = false
  const fail = (error: Error) => { if (ticket === generation) failed(error) }
  const refresh = async () => {
    pending = true
    if (busy) return
    busy = true
    while (pending && ticket === generation) {
      pending = false
      await read(ticket, true)
    }
    busy = false
  }
  const heads = current.heads.subscribe(h => {
    if (h.number !== last?.head.number || h.hash !== last.head.hash) void refresh()
  }, fail)
  let online = false, interrupted = false
  const state = current.status.subscribe(s => {
    if (ticket !== generation) return
    // A wallet starts offline until the signed subscription is acknowledged.
    if (s === 'offline') {
      if (online) {
        interrupted = true
        status('Stale', 'Connection interrupted. Reconnecting…')
      }
      online = false
    } else {
      if (interrupted) void refresh()
      interrupted = false
      online = true
    }
  }, fail)
  const off = () => { heads(); state() }
  if (ticket === generation) unsubscribe = off
  else off()
}

async function read(ticket: number, tick = false) {
  try {
    if (!source) return
    const next = await snapshot(source, route, last)
    if (generation !== ticket) return
    const advanced = last && next.head.number > last.head.number
    const changed = next.blocks !== last?.blocks
    if (tables && route.view === 'contracts' && (!tick || changed)) {
      const selected = next.blocks.find(b => b.number === (route.block ?? next.head.number))
      if (selected) {
        try {
          const result = await tables(selected, route.contracts)
          if (generation !== ticket) return
          data = result
        } catch (e) {
          if (generation !== ticket) return
          if (/mismatch/i.test(message(e))) throw e
          data = { bindings: [], html: `<p>${text(message(e))}. Use Table to inspect raw activity.</p>` }
        }
      }
    }
    if (source?.tables && route.view === 'apis' && (!tick || changed)) {
      try {
        const bindings = await source.tables.bindings()
        if (generation !== ticket) return
        const http = bindings.filter(b =>
          !!b.name && !b.name.includes('/') &&
          b.abi.some(x => x.type === 'function' && x.name === 'routes') &&
          b.abi.some(x => x.type === 'function' && x.name === 'target'))
        const entries = http.map(b => ({
          name: b.name!, address: b.address,
          docs: apisDocsHref(source!.uri, b.name!),
          openapi: apisOpenApiHref(source!.uri, b.name!),
        }))
        data = { bindings: http, html: '', apisHtml: apisPanel(entries) }
      } catch (e) {
        if (generation !== ticket) return
        data = { bindings: [], html: '', apisHtml: `<p>${text(message(e))}</p>` }
      }
    }
    last = next
    status(route.follow ? 'Live' : 'Paused',
      next.head.number === 0 ? 'Genesis only. No blocks yet.' : '')
    if (!tick || changed) paint(advanced ? next.head.number : undefined)
    else if (advanced) byId('head').textContent = `Head #${next.head.number}`
    if (route.follow && source && !tick) follow(ticket, source)
  } catch (e) { if (generation === ticket) failed(e) }
}

async function open(next: Route, gesture: boolean) {
  disconnect()
  const ticket = generation
  if (!next.chain || next.chain !== route.chain || next.view === 'studio') last = undefined
  data = undefined
  route = next
  uri.value = route.chain
  updateWalletAction()
  jump.value = ''
  paint()
  try {
    const chain = sourceUri(route.chain, location.origin)
    if (reader?.uri !== chain) reader = undefined
    if (route.view === 'studio') {
      const panel = byId('studio')
      const target = /^(https?:\/\/[^?#]+)\/chains\/(root|[0-9a-f-]{36})\/?$/.exec(chain)
      status('Studio')
      if (!target) panel.textContent = 'Connect a hosted chain URI ending in /chains/root or /chains/<chain UUID>.'
      else closeStudio = studio(panel, target[1], target[2])
      return
    }
    let connected: Awaited<ReturnType<typeof connect>>
    if (!chain) {
      if (!gesture) {
        status('Disconnected', 'Select Connect to choose a chain in your wallet.')
        return
      }
      status('Connecting', 'Waiting for wallet approval…')
      pending = new AbortController()
      connected = await chooseWalletChain(wallet.value, pending.signal)
      if (ticket === generation) pending = undefined
    } else {
      const url = new URL(chain)
      if (url.hash && !gesture) {
        status('Wallet', 'Select Connect to request wallet approval. The explorer only reads; the wallet may grant broader access.')
        return
      }
      if (!url.hash && url.origin !== location.origin && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
        status('Local node', 'Use the explorer served by this listener. ')
        const a = document.createElement('a')
        a.href = `${url.origin}/explorer/${link({ ...route, chain })}`
        a.textContent = `Open ${url.host}/explorer/`
        notice.append(a)
        return
      }
      status('Connecting', url.hash ? 'Waiting for wallet approval…' : 'Reading chain…')
      if (!url.hash && url.protocol !== 'tab:') reader ??= { uri: chain, key: newKey() }
      connected = await connect(chain, reader?.key)
    }
    if (ticket !== generation) { connected.close(); return }
    source = connected
    if (source.tables) tables = contractTables(source.tables)
    if (source.uri !== chain) {
      if (last || route.hash) throw new Error('The returned chain is not the requested source.')
      if (reader) reader.uri = source.uri
      route = { ...route, chain: source.uri }
      history.replaceState(null, '', link(route))
      uri.value = source.uri
      updateWalletAction()
    }
    if (last?.head.number) {
      await checkPoint(connected, last.head)
      if (ticket !== generation) return
    }
    await read(ticket)
  } catch (e) { if (ticket === generation) failed(e) }
}

function navigate(next: Route, push = true) {
  if (push) history.pushState(null, '', link(next))
  if (next.chain !== route.chain || (next.view === 'studio') !== (route.view === 'studio')) return void open(next, false)
  const refresh = route.block !== next.block || route.hash !== next.hash ||
    route.stateRoot !== next.stateRoot || route.follow !== next.follow ||
    (route.view === 'contracts') !== (next.view === 'contracts') ||
    (route.view === 'apis') !== (next.view === 'apis') ||
    route.contracts.join() !== next.contracts.join()
  route = next
  if (refresh && source) {
    stop()
    if (next.view === 'contracts') {
      data = { bindings: data?.bindings ?? [], html: '<p>Reading contract state…</p>' }
      paint()
    }
    if (next.view === 'apis') {
      data = { bindings: [], html: '', apisHtml: '<p>Looking for HttpApi names…</p>' }
      paint()
    }
    void read(generation)
  } else if (refresh && !source && !pending && !next.block && !next.chain.includes('#')) {
    void open(next, false)
  } else paint()
}
function select(height: number | null) {
  navigate({ ...route, ...pin(null), block: height ?? undefined })
}
function restore() {
  try {
    const next = parse(location.search)
    sourceUri(next.chain, location.origin)
    if (source || last) navigate(next, false)
    else void open(next, false)
  } catch (e) {
    disconnect()
    last = undefined
    paint()
    status('Invalid link', message(e))
  }
}

byId('source').onsubmit = e => {
  e.preventDefault()
  try {
    const chain = uri.value.trim()
    sourceUri(chain, location.origin)
    const next = chain === route.chain ? route : { ...route, ...pin(null), chain, contracts: [] }
    if (location.search !== link(next)) history.pushState(null, '', link(next))
    void open(next, true)
  } catch (error) { notice.hidden = false; notice.textContent = message(error) }
}
for (const a of nav) a.onclick = e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  navigate({ ...route, view: a.dataset.view as Route['view'] })
}
for (const b of themes) b.onclick = () => navigate({ ...route, theme: b.dataset.arg as Route['theme'] })
byId('layout').onclick = () => navigate({ ...route, layout: route.layout === 'split' ? 'full' : 'split' })
const cursor = byId<HTMLInputElement>('cursor')
cursor.oninput = () => { byId('cursorLabel').textContent = `#${cursor.value}` }
cursor.onchange = () => select(cursor.value === cursor.max ? null : cursor.valueAsNumber)
byId('choices').onchange = () => navigate({ ...route, contracts: Array.from(
  document.querySelectorAll<HTMLInputElement>('#choices input:checked'), el => el.value) })
byId('clearFilters').onclick = () => navigate({ ...route, contracts: [] })
document.addEventListener('click', e => {
  if (!(e.target as Element).closest('#filters')) byId<HTMLDetailsElement>('filters').open = false
})
byId('pause').onclick = () => navigate({ ...route, follow: !route.follow })
byId('close').onclick = byId('latest').onclick = () => select(null)
byId('older').onclick = () => select(route.block! - 1)
byId('newer').onclick = () => select(route.block! + 1)
byId('go').onclick = () => {
  if (jump.reportValidity() && Number.isSafeInteger(jump.valueAsNumber)) select(jump.valueAsNumber)
}
jump.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); byId('go').click() } }
byId('copy').onclick = async () => {
  const block = last?.blocks.find(b => b.number === route.block)
  if (!block) return
  const url = new URL(link({ ...route, ...pin(block) }), location.href)
  try { await navigator.clipboard.writeText(url.href); byId('copy').textContent = 'Copied' }
  catch { window.prompt('Copy this block link', url.href) }
}
window.addEventListener('keydown', e => { if (e.key === 'Escape' && route.block) select(null) })
window.addEventListener('popstate', restore)
window.addEventListener('pagehide', disconnect)
window.addEventListener('pageshow', e => { if (e.persisted) void open(route, false) })
restore()
