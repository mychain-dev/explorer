import { activity, matching, targets, type Block } from './blocks'
import { text, type ContractData } from './contracts'
import { makeHelix } from './helix.js'
import { drawMap, short } from './maps'
import type { Route } from './route'
import { themes } from './themes'

export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const titles = {
  helix: ['Block helix', 'Drag to rotate, scroll through history or select a block to inspect its transactions.'],
  stream: ['Event stream', 'Transactions and their emitted logs, newest blocks first.'],
  constellation: ['Contract constellation', 'Each hub is a contract. Select a satellite to inspect its transaction’s block.'],
  city: ['Block city', 'One district per contract. Each building represents a block, scaled by its transaction count.'],
  table: ['Blocks and transactions', 'Select a row to see the full receipt and block checkpoint.'],
  contracts: ['Contract state', 'Select contracts above. Drag the slider to read their values at the end of a block.'],
  apis: ['HTTP APIs', 'Names entries that are HttpApi contracts. Open docs to try routes in Scalar.'],
  studio: ['Studio', 'Find a username, set up a profile or manage its keys with your wallet.'],
}
const formatTime = (b: Block) => new Date(b.timestamp * 1000).toLocaleTimeString('en-GB')
const swatch = (color: string) => `<span class="sw" style="background:${color}"></span>`
const pre = (v: unknown) => `<pre>${text(JSON.stringify(v, null, 2))}</pre>`

function details(block: Block | undefined, latest: number, demo: boolean) {
  const panel = byId('details')
  panel.hidden = !block
  if (!block) { byId('content').replaceChildren(); return }
  byId('pin').textContent = `Block #${block.number}`
  byId<HTMLButtonElement>('older').disabled = block.number <= 1
  byId<HTMLButtonElement>('newer').disabled = block.number >= latest
  const key = `${block.number}:${block.hash}:${block.stateRoot}`
  if (panel.dataset.point === key && byId('content').childElementCount) return
  panel.dataset.point = key
  byId('content').innerHTML = `<dl class="kv mono">
    <dt>Time</dt><dd>${text(new Date(block.timestamp * 1000).toUTCString())}</dd>
    <dt>Hash</dt><dd>${text(block.hash)}</dd><dt>Parent</dt><dd>${text(block.parent)}</dd>
    <dt>Root</dt><dd>${text(block.stateRoot)}</dd></dl>` +
    block.transactions.map((tx, i) => `<article class="card">
      <strong>Transaction ${i + 1} · ${text(tx.status)}</strong>
      <dl class="kv mono"><dt>Hash</dt><dd>${text(tx.hash)}</dd><dt>From</dt><dd>${text(tx.from)}</dd>
      <dt>Target</dt><dd>${text(tx.target)}</dd><dt>Action</dt><dd>${text(tx.operation)}</dd></dl>
      ${tx.raw ? `<details><summary>Raw transaction</summary><pre>${text(tx.raw)}</pre></details>` : ''}
      <details><summary>${demo ? 'Demo event' : 'Receipt'} · ${tx.logs.length} logs</summary>${pre(tx.receipt ?? tx.logs)}</details>
    </article>`).join('')
  if (demo) {
    const action = block.transactions[0].operation
    const experiment = document.createElement('details')
    experiment.innerHTML = `<summary>Experiment · edit a local copy</summary>
      <label>Action <input></label> <button class="btn">Reset</button><output></output>`
    const input = experiment.querySelector('input')!
    const update = () => {
      experiment.querySelector('output')!.textContent = action === input.value
        ? 'Matches the simulated event.' : 'Changed copy. The original block and shared link are unchanged.'
    }
    input.oninput = update
    const reset = () => { input.value = action; update() }
    experiment.querySelector('button')!.onclick = reset
    reset()
    byId('content').append(experiment)
  }
  byId('content').scrollTop = 0
}

function records(blocks: Block[], stream: boolean, color: (s: string) => string) {
  const rows = blocks.map(b => b.transactions.map(tx => {
    const target = `${swatch(color(tx.target))} ${text(short(tx.target))}`
    const logs = `<details><summary>${tx.logs.length} logs</summary>${pre(tx.logs)}</details>`
    const number = `<button class="block" data-block="${b.number}">#${b.number}</button>`
    if (stream) return `<article class="card"><div class="between">${number}${formatTime(b)}</div>
      <div>${target} · ${text(tx.operation)} · ${text(tx.status)}</div>
      <div class="mono muted">${text(tx.hash)}</div>${logs}</article>`
    return `<tr data-block="${b.number}"><td>${number}</td><td>${formatTime(b)}</td><td>${target}</td>
      <td>${text(tx.operation)}</td><td>${text(tx.status)}</td><td>${tx.logs.length}</td><td>${text(short(tx.hash))}</td></tr>`
  }).join('')).join('')
  return stream ? rows : `<table><thead><tr><th>Block</th><th>Time</th><th>Target</th>
    <th>Action</th><th>Status</th><th>Logs</th><th>Transaction</th></tr></thead><tbody>${rows}</tbody></table>`
}

export function views(select: (height: number | null) => void) {
  const canvas = byId<HTMLCanvasElement>('cv-helix')
  const map = byId<HTMLCanvasElement>('map')
  const data = byId('data')
  let helix: ReturnType<typeof makeHelix> | undefined
  let frame = 0
  let redraw = () => {}
  let options = ''
  new ResizeObserver(() => redraw()).observe(map)
  document.querySelector('main')!.addEventListener('click', e => {
    const hit = (e.target as Element).closest<HTMLElement>('[data-block]')
    if (hit) select(Number(hit.dataset.block))
  })
  return (r: Route, history: Block[], latest: number, arrived?: number, tables?: ContractData) => {
    cancelAnimationFrame(frame)
    const blocks = matching(history, r.contracts)
    byId('timeline').hidden = r.chain === 'demo' || !latest
    const cursor = byId<HTMLInputElement>('cursor')
    cursor.max = String(latest || 1)
    cursor.value = String(r.block ?? latest)
    byId('cursorLabel').textContent = r.block ? `#${r.block}` : `Latest · #${latest}`
    const choices = new Map<string, string>()
    for (const b of history) for (const tx of b.transactions) for (const a of targets(tx))
      if (/^0x[\da-f]{40}$/.test(a)) choices.set(a, a)
    for (const b of tables?.bindings ?? []) choices.set(b.address.toLowerCase(), `${b.name ?? ''} ${b.address}`)
    for (const a of r.contracts) if (!choices.has(a)) choices.set(a, a)
    byId('filterLabel').textContent = r.contracts.length ? `Contracts (${r.contracts.length})` : 'All contracts'
    const html = Array.from(choices, ([a, label]) =>
      `<label class="mono"><input type="checkbox" value="${text(a)}">${text(label)}</label>`).join('')
    if (html !== options) byId('choices').innerHTML = options = html
    for (const el of byId('choices').querySelectorAll('input')) el.checked = r.contracts.includes(el.value)
    const theme = themes[r.theme]
    const style = document.documentElement.style
    for (const [k, v] of Object.entries(theme)) if (typeof v === 'string') style.setProperty(`--${k}`, v)
    style.setProperty('--hdr-bg', theme.hdr.bg)
    style.setProperty('--gridimg', theme.grid ? `linear-gradient(${theme.grid} 1px,transparent 1px),linear-gradient(90deg,${theme.grid} 1px,transparent 1px)` : 'none')
    document.body.dataset.layout = r.layout
    document.body.dataset.theme = r.theme
    if (r.view === 'helix' && helix === undefined) {
      try { helix = makeHelix(canvas, select) } catch { helix = null }
    }
    const fallback = r.view === 'helix' && !helix
    const view = fallback ? 'table' : r.view
    const list = view === 'stream' || view === 'table' || view === 'contracts' || view === 'apis'
    document.body.dataset.view = view
    const [title, description] = titles[view]
    document.querySelector('h1')!.textContent = title
    document.querySelector('.lede')!.textContent = fallback ? 'WebGL is unavailable. Showing the table instead.' : description
    byId('eyebrow').textContent = blocks.length ? `Blocks ${blocks[0].number} – ${blocks.at(-1)!.number}` : 'Chain explorer'
    canvas.hidden = byId('helixCtl').hidden = view !== 'helix'
    byId('helixTip').hidden = true
    map.hidden = view !== 'constellation' && view !== 'city'
    byId('scene').hidden = list || view === 'studio'
    byId('studio').hidden = view !== 'studio'
    data.hidden = !list
    const groups = activity(blocks)
    const palette = Object.values(theme.c)
    function color(target: string) {
      const index = ['contacts', 'kv-store', 'tasks', 'prefs'].indexOf(target)
      if (index >= 0) return palette[index]
      const hash = [...target].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0), 0)
      return palette[Math.abs(hash) % palette.length]
    }
    const newest = [...blocks].reverse()
    const txs = groups.reduce((sum, g) => sum + g.heights.length, 0)
    byId('contracts').innerHTML = groups.map(g =>
      `<button class="rbtn" data-block="${g.heights.at(-1)}" title="${text(g.target)}">${swatch(color(g.target))}
      <span class="mono grow">${text(short(g.target))}</span>${g.heights.length}</button>`).join('')
    const label = (b: Block) => short(b.transactions[0]?.target ?? 'Empty') + (b.transactions.length > 1 ? ` +${b.transactions.length - 1}` : '')
    const tint = (b: Block) => b.transactions.length ? color(b.transactions[0].target) : theme.mu
    byId('recent').innerHTML = newest.map(b =>
      `<button class="rbtn mono" data-block="${b.number}" aria-pressed="${r.block === b.number}">
      ${swatch(tint(b))}#${b.number}<span class="grow">${text(label(b))}</span><span class="muted">${formatTime(b)}</span></button>`).join('')
    byId('stats').innerHTML = [['Blocks', blocks.length], ['Transactions', txs], ['Targets', groups.length]].map(([key, n]) =>
      `<div class="stat"><div class="l">${key}</div><div class="v mono">${n}</div></div>`).join('')
    if (view === 'apis') data.innerHTML = r.chain === 'demo'
      ? '<p>The demo has no live HttpApi mounts. Connect a chain that deployed an API under Names.</p>'
      : (tables as { apisHtml?: string } | undefined)?.apisHtml ?? '<p>Looking for HttpApi names…</p>'
    else if (view === 'contracts') data.innerHTML = r.chain === 'demo'
      ? '<p>The demo has simulated transactions. Open the Counter example above for live contract state.</p>'
      : tables?.html ?? '<p>Waiting for a contract source…</p>'
    else if (list) data.innerHTML = records(newest, view === 'stream', color)
    redraw = () => { if (!map.hidden && map.clientHeight) drawMap(map, view === 'city', groups, color, select) }
    redraw()
    if (view === 'helix' && helix) {
      const state = {
        source: r.chain, theme, selected: r.block ?? null,
        blocks: blocks.map(b => ({ height: b.number, color: tint(b), label: label(b), arrived: b.number === arrived ? performance.now() : undefined })),
      }
      function animate(now: number) { helix!(state, now); frame = requestAnimationFrame(animate) }
      frame = requestAnimationFrame(animate)
    }
    details(view === 'studio' || view === 'contracts' || view === 'apis' ? undefined : history.find(b => b.number === r.block && (!r.hash || (b.hash === r.hash && b.stateRoot === r.stateRoot))), latest, r.chain === 'demo')
  }
}
