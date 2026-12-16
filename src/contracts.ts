import { createIndex, type Binding, type Snapshot } from '@mychain/projections'
import type { Tables } from './source'
import type { Block } from './blocks'

export const text = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const format = (value: unknown) => typeof value === 'object'
  ? JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v) : String(value)

export type ContractData = { bindings: Binding[]; html: string; apisHtml?: string }

export function apisPanel(entries: { name: string; address: string; docs: string; openapi: string }[]) {
  if (!entries.length) return '<p>No HttpApi names on this chain yet. Deploy one under Names to see it here.</p>'
  return `<table><thead><tr><th>Name</th><th>Address</th><th>Docs</th><th>OpenAPI</th></tr></thead><tbody>${
    entries.map(e => `<tr><td class="mono">${text(e.name)}</td><td class="mono">${text(e.address)}</td>
      <td><a href="${text(e.docs)}" target="_blank" rel="noopener">docs</a></td>
      <td><a href="${text(e.openapi)}" target="_blank" rel="noopener">openapi.json</a></td></tr>`).join('')
  }</tbody></table>`
}

/** Keep queries between heads (and rewinds) but never across connections. */
export function contractTables(source: Tables) {
  const index = createIndex(source)
  const registry = new Map<string, Binding[]>()
  return async (block: Block, selected: string[]): Promise<ContractData> => {
    // A tab's catalog can grow even when revisiting a pin. Only the on-chain registry is pinned.
    const key = `${block.number}:${block.hash}:${block.stateRoot}`
    const bindings = registry.get(key) ?? await source.bindings(block.number)
    if (source.bindingsAtBlock) registry.set(key, bindings)
    const summaries: Record<string, unknown>[] = []
    const sections: string[] = []
    for (const b of bindings) {
      if (selected.length && !selected.includes(b.address.toLowerCase())) continue
      const name = b.name ?? 'Contract'
      if (!b.abi.length) {
        sections.push(`<p>${text(name)} · ${text(b.address)} · ABI unavailable</p>`)
        continue
      }
      const view = index.project(b)
      for (const recipe of [undefined, ...b.recipes ?? []]) {
        const result = await view.query(recipe).at(block.number)
        if (result.point.hash !== block.hash || result.point.stateRoot !== block.stateRoot)
          throw new Error(`Checkpoint mismatch at #${block.number}`)
        const values = rows(result)
        if (!recipe) {
          for (const row of values) summaries.push({ Contract: name, ...row })
          continue
        }
        const label = 'expand' in recipe ? recipe.expand : recipe.label
        sections.push(`<h3>${text(name)} · ${text(label)}</h3>`)
        if (!result.complete) sections.push('<p>Incomplete event history. Some keys may be missing.</p>')
        sections.push(table(values))
        if ('event' in recipe && result.events.length) {
          sections.push(`<h3>${text(recipe.event)} · events</h3>`, table(result.events.slice().reverse().map(e => ({
            Block: e.block, Time: time(e.timestamp), ...fields(e.args),
          }))))
        }
      }
    }
    const html = (summaries.length ? table(summaries) : '') + sections.join('')
    return { bindings, html: html || '<p>No matching ABI. Use Table to inspect raw activity.</p>' }
  }
}

const time = (t: number) => new Date(t * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
// Separate metadata from user-defined names, even "Block" and "Address".
const fields = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).map(([k, v]) => [`:${k}`, v]))
function rows(snapshot: Snapshot) {
  return snapshot.rows.map(r => ({
    Address: r.address, Block: r.block, Time: time(r.timestamp),
    ...(r.key !== undefined ? { Key: r.key } : {}),
    ...fields(Object.fromEntries(Object.entries(r.fields).map(([k, v]) => [k, v.status === 'ok' ? v.value : v.status.replace('-', ' ')]))),
  }))
}

function table(rows: Record<string, unknown>[]) {
  if (!rows.length) return '<p>No rows at this block.</p>'
  const keys = [...new Set(rows.flatMap(row => Object.keys(row)))]
  return `<table><thead><tr>${keys.map(k => `<th>${text(k.replace(/^:/, ''))}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${keys.map(k => `<td>${Object.hasOwn(row, k) ? text(format(row[k])) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}
