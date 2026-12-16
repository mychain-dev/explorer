/** `/c/<id-or-alias>/api/<name>/docs` under the node that serves `chainUri`. */
export function apisDocsHref(chainUri: string, name: string, origin = typeof location !== 'undefined' ? location.origin : '') {
  const abs = chainUri.startsWith('http') ? new URL(chainUri) : new URL(chainUri, origin || 'http://node.invalid')
  const id = abs.pathname.match(/\/chains\/([^/]+)/)?.[1] ?? abs.pathname.replace(/^\//, '')
  return `${abs.origin}/c/${id}/api/${name}/docs`
}

export function apisOpenApiHref(chainUri: string, name: string, origin?: string) {
  return apisDocsHref(chainUri, name, origin).replace(/\/docs$/, '/openapi.json')
}
