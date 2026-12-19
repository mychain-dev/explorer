import { dirname, join } from 'node:path'

// One provider format for the standalone build and the MyChain directory.
export async function buildProvider(dir: string, name: string, outputs: string[]) {
  const { app } = await import(join(dir, 'provider.ts'))
  const core = Bun.resolveSync('@pritzlaff/nano-core', dir)
  const { version } = await Bun.file(join(dirname(core), 'package.json')).json()
  const bundle = await Bun.build({
    entrypoints: [join(dir, 'module.ts')], format: 'esm', target: 'browser', minify: true,
    external: ['@pritzlaff/nano-core', 'typebox', 'typebox/*'],
    footer: 'export const built = ' + JSON.stringify({ '@pritzlaff/nano-core': version }),
  })
  if (!bundle.success || bundle.outputs.length !== 1) throw new AggregateError(bundle.logs, 'Expected one Nano provider')
  const deployment = { ...app.deployment, modules: { [name]: './module.js' } }
  const pods = Object.values(deployment.pods) as { implementation: string }[]
  if (!pods.length || pods.some(p => !p.implementation.startsWith(name + '/'))) throw Error('Invalid provider for ' + name)
  for (const out of outputs) {
    await Bun.write(join(out, 'nano.json'), JSON.stringify(deployment, null, 2) + '\n')
    await Bun.write(join(out, 'module.js'), bundle.outputs[0]!)
  }
  return version
}
