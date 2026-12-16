import { join, resolve, sep } from 'node:path'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const write = (file: string, data: unknown) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
const pkg = read('package.json')
const slug = pkg.name.slice('@mychain/nano-'.length)
const cmd = Bun.argv[2]
if (cmd === 'registry') {
  // Check the entire install before changing the working manifest or lock.
  const dir = mkdtempSync(join(import.meta.dir, '.registry-'))
  try {
    for (const group of [pkg.dependencies, pkg.devDependencies]) {
      for (const name of Object.keys(group)) {
        if (name.startsWith('@mychain/')) group[name] = pkg.mychainVersion
      }
    }
    delete pkg.overrides
    write(join(dir, 'package.json'), pkg)
    const run = Bun.spawn(['bun','install','--ignore-scripts','--lockfile-only'], { cwd: dir, stderr: 'inherit' })
    if (await run.exited) throw Error('Registry install failed. Local dependencies are unchanged.')
    cpSync(join(dir, 'bun.lock'), 'bun.lock')
    write('package.json', pkg)
  } finally { rmSync(dir, { recursive: true, force: true }) }
} else if (cmd === 'ready') {
  assert(!JSON.stringify(pkg).includes('file:') && !JSON.stringify(pkg).includes('workspace:'), 'Run make registry once the MyChain libraries are published')
} else if (cmd === 'build') {
  const { app } = await import('./provider')
  const version = read('node_modules/@pritzlaff/nano-core/package.json').version
  const bundle = await Bun.build({
    entrypoints: ['./module.ts'], format: 'esm', target: 'browser', minify: true,
    external: ['@pritzlaff/nano-core', 'typebox', 'typebox/*'],
    footer: 'export const built = ' + JSON.stringify({ '@pritzlaff/nano-core': version }),
  })
  if (!bundle.success || bundle.outputs.length !== 1) throw new AggregateError(bundle.logs, 'Expected one Nano provider')
  const deployment = { ...app.deployment, modules: { [pkg.nanoModule]: './module.js' } }
  for (const dir of ['dist', 'component']) {
    mkdirSync(dir, { recursive: true })
    write(join(dir, 'nano.json'), deployment)
    await Bun.write(join(dir, 'module.js'), bundle.outputs[0]!)
  }
  write('component/package.json', {
    name: pkg.name, version: pkg.version, description: pkg.description, type: 'module',
    repository: pkg.repository, homepage: pkg.homepage,
    exports: { '.': './module.js', './nano.json': './nano.json' },
    files: ['module.js', 'nano.json'], peerDependencies: { '@pritzlaff/nano-core': '^' + version, typebox: '^1.4.9' },
  })
  cpSync('COMPONENT.md', 'component/README.md')
  cpSync('menu.js', 'dist/menu.js')
  const menu = `<details class="nano-actions"><summary>Actions</summary><div>
    <a id="open-nano" target="_blank" rel="noopener noreferrer">Deploy to Nano ↗</a>
    <a href="./nano.json" download>Download nano.json</a>
    <small>Imports the component only. No chain data or keys are sent.</small>
  </div></details>`
  const style = `<style>
    .nano-actions{position:relative;display:inline-block;font:500 14px/1.45 system-ui;flex:none;color:inherit}
    .nano-actions summary{cursor:pointer;list-style:none;border:1px solid #87949a77;border-radius:9px;padding:7px 11px}
    .nano-actions summary::after{content:" ▾"}
    .nano-actions div{position:absolute;right:0;top:calc(100% + 6px);background:white;color:#19302b;padding:14px;border-radius:12px;width:min(212px,65vw);box-shadow:0 6px 30px #10182932;z-index:9999;white-space:normal}
    .nano-actions a{display:block;color:#165845;padding:6px 0;font-weight:650;text-decoration:underline}
    .nano-actions small{display:block;margin-top:8px}
  </style><script type="module" src="./menu.js"></script>`
  const html = await Bun.file('dist/index.html').text()
  const slot = slug === 'explorer' ? '<div class="controls">' : '</nav>'
  assert(html.includes(slot), 'App menu slot missing')
  await Bun.write('dist/index.html', html.replace('</head>', style + '</head>')
    .replace(slot, slug === 'explorer' ? slot + menu : menu + slot)
    .replace('href="/docs/', 'href="https://mychain.dev/docs/'))
} else if (cmd === 'serve') {
  const base = resolve('dist')
  const server = Bun.serve({ hostname: '127.0.0.1', port: Number(process.env.PORT || 5173), async fetch(req) {
    const path = new URL(req.url).pathname
    const file = resolve(base, path === '/' ? 'index.html' : path.slice(1))
    if (!file.startsWith(base + sep) || !await Bun.file(file).exists()) return new Response(null, { status: 404 })
    return new Response(Bun.file(file), { headers: { 'Access-Control-Allow-Origin': '*' } })
  } })
  console.log(server.url.href)
} else if (cmd === 'check') {
  const manifest = read('dist/nano.json')
  assert(Object.values(manifest.pods).length)
  for (const pod of Object.values(manifest.pods) as { implementation: string }[])
    assert(pod.implementation.startsWith(pkg.nanoModule + '/'))
  assert.equal(manifest.modules[pkg.nanoModule], './module.js')
  assert.deepEqual(manifest, read('component/nano.json'))
  assert((await Bun.file('dist/index.html').text()).includes('Deploy to Nano'))
  assert((await Bun.file('dist/module.js').text()).includes('@pritzlaff/nano-core'))
} else throw Error('Unknown app command')
