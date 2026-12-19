import { strict as assert } from 'node:assert'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const read = (path: string) => readFileSync(path, 'utf8')
const pkg = JSON.parse(read('package.json'))
const cmd = Bun.argv[2]
function run(cwd: string, ...args: string[]) {
  const result = Bun.spawnSync(args, { cwd })
  assert.equal(result.exitCode, 0, result.stderr.toString())
  return result.stdout.toString().trim()
}

if (cmd === 'ready') {
  for (const path of ['package.json', 'bun.lock'])
    assert(!/(?:workspace|file|link|portal):/.test(read(path)), path + ' contains local dependencies')
  assert(!pkg.overrides, 'Remove local package overrides')
  assert(/^\d+\.\d+\.\d+$/.test(pkg.version), 'Expected a stable package version')
} else if (cmd === 'clean' || cmd === 'tagged') {
  assert.equal(run('.', 'git', 'rev-parse', '--show-prefix'), '', 'Run from the repository root')
  assert.equal(run('.', 'git', 'status', '--porcelain'), '', 'Commit all changes first')
  run('.', 'git', 'ls-files', '--error-unmatch', 'package.json', 'bun.lock')
  if (cmd === 'tagged') {
    assert(pkg.nanoModule || !pkg.private, 'Platform still owns this npm package')
    assert.equal(run('.', 'git', 'rev-parse', 'refs/tags/v' + pkg.version + '^{commit}'), run('.', 'git', 'rev-parse', 'HEAD'))
  }
} else if (cmd === 'pack') {
  const manifest = pkg.nanoModule ? JSON.parse(read('component/package.json')) : pkg
  // npm rejects Bun's local overrides of direct dependencies. Preview the
  // registry manifest with the same built files, leaving the checkout intact.
  const stage = manifest.overrides ? mkdtempSync(join(tmpdir(), 'library-')) : undefined
  const cwd = stage ?? (pkg.nanoModule ? 'component' : '.')
  let pack
  try {
    if (stage) {
      const { overrides, ...portable } = manifest
      writeFileSync(join(stage, 'package.json'), JSON.stringify(portable))
      for (const file of ['dist', 'README.md', 'LICENSE'])
        if (existsSync(file)) cpSync(file, join(stage, file), { recursive: true })
    }
    pack = JSON.parse(run(cwd, 'npm', 'pack', '--dry-run', '--ignore-scripts', '--json'))[0]
  } finally {
    if (stage) rmSync(stage, { recursive: true, force: true })
  }
  assert.equal(pack.name, pkg.name)
  assert.equal(pack.version, pkg.version)
  const files = new Set(pack.files.map((f: { path: string }) => f.path))
  for (const entry of Object.values(manifest.exports)) {
    for (const path of typeof entry === 'string' ? [entry] : Object.values(entry as Record<string, string>))
      assert(files.has(path.replace(/^\.\//, '')), 'Missing export ' + path)
  }
  console.log(pack.id, ...files)
} else throw Error('Unknown release command')
