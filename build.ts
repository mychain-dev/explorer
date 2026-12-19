import { scene, sceneStyles } from './src/scene'

// Both hosts ship the same page, including the CLI binary when offline.
const bundle = await Bun.build({
  entrypoints: [`${import.meta.dir}/src/main.ts`],
  target: 'browser', conditions: ['bun'], minify: true,
})
if (!bundle.success) throw new Error(bundle.logs.join('\n'))
if (bundle.outputs.length !== 1) throw new Error('Expected a self-contained explorer bundle')
const file = (name: string) => Bun.file(`${import.meta.dir}/src/${name}`).text()
const [html, base, css, js] = await Promise.all([file('index.html'), file('base.css'), file('style.css'), bundle.outputs[0]!.text()])
await Bun.write(process.argv[2] ?? `${import.meta.dir}/dist/index.html`, html
  .replace('<!-- scene -->', () => scene)
  .replace('/* styles */', () => `${base.replace('/* scene */', sceneStyles)}\n${css}`)
  .replace('/* bundle */', () => js.replace(/<\/script/gi, '<\\/script')))
