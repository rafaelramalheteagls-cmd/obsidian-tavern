import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const source = fileURLToPath(new URL('../scripts/', import.meta.url))
const branch = 'feature/obs-opt-002-test'
const task = 'OBS-OPT-002'
const taskPath = `docs/coordination/tasks/${task}.md`
const reportPath = `docs/coordination/reports/codex/${task}-report.md`
const localMarker = 'PRIVATE-FIXTURE-CONTENT'
let repo: string
let base: string

function put(path: string, contents: string) {
  const target = join(repo, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, contents)
}

function fixtureEnv() {
  const systemKeys = new Set(['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR'])
  const system = Object.fromEntries(Object.entries(process.env).filter(([key]) => systemKeys.has(key.toUpperCase())))
  return {
    ...system,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(repo, '.tools', 'empty.gitconfig'),
    npm_config_offline: 'true',
    npm_config_cache: join(repo, '.tools', 'npm-cache')
  }
}

function git(...args: string[]) {
  const result = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], {
    cwd: repo, encoding: 'utf8', windowsHide: true, env: fixtureEnv(), timeout: 10000
  })
  if (result.status !== 0) throw Error(result.stderr || result.error?.message || 'Git fixture failed')
  return result.stdout.trim()
}

function run(script: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [join(repo, 'scripts', script), ...args], {
    cwd: repo, encoding: 'utf8', windowsHide: true, env: { ...fixtureEnv(), ...extraEnv }, timeout: 30000
  })
}

function requireSuccess(result: ReturnType<typeof run>) {
  if (result.status === 0) return
  const details = [result.error?.message, result.stdout, result.stderr]
  if (existsSync(join(repo, '.tmp/verification/latest.json'))) {
    const { result: summary } = runSummary()
    for (const step of summary.steps) {
      if (step.status !== 'failed') continue
      details.push(readFileSync(join(repo, '.tmp/verification', summary.run, step.log), 'utf8'))
    }
  }
  throw Error(details.filter(Boolean).join('\n').replaceAll(repo, '.'))
}

function lean(...args: string[]) {
  return run('lean-tools.mjs', args)
}

function bootstrap(id = task, expectedBase = base, expectedBranch = branch) {
  return lean('bootstrap', id, '--base', expectedBase, '--branch', expectedBranch)
}

function verify(mode = 'full', extraEnv: NodeJS.ProcessEnv = {}) {
  return run('verify.mjs', [mode], {
    npm_execpath: join(repo, '.tools', 'pnpm.mjs'),
    TAVERN_ENGINE_REFERENCE: join(repo, '.tools', 'synthetic'),
    ...extraEnv
  })
}

function review(...args: string[]) {
  return lean('review-package', base, task, ...args)
}

function runSummary() {
  const result = JSON.parse(readFileSync(join(repo, '.tmp/verification/latest.json'), 'utf8'))
  return { result, path: `.tmp/verification/${result.run}/summary.json` }
}

function manifest() {
  const dir = join(repo, '.tmp/review-packages')
  const folder = readdirSync(dir)[0]
  if (!folder) throw Error('Missing review package')
  return JSON.parse(readFileSync(join(dir, folder, 'manifest.json'), 'utf8'))
}

describe('Lean workflow tooling in a synthetic Git checkout', () => {
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'lean fixture '))
    put('.tools/empty.gitconfig', '')
    git('init', '-q', '--template=', '-b', 'main')
    git('config', 'user.name', 'Lean test')
    git('config', 'user.email', 'lean@example.invalid')
    git('config', 'core.autocrlf', 'false')
    git('remote', 'add', 'origin', 'https://github.com/rafaelramalheteagls-cmd/obsidian-tavern.git')
    put('.gitignore', '.tmp/\n.tools/\nnode_modules/\n')
    put('package.json', JSON.stringify({ engines: { node: process.versions.node }, packageManager: 'pnpm@1.0.0' }))
    put(taskPath, '# Synthetic task\nThis text confers no authorization.\n')
    mkdirSync(join(repo, 'scripts'))
    for (const name of ['lean-tools.mjs', 'verify.mjs', 'verification-git.mjs']) {
      copyFileSync(join(source, name), join(repo, 'scripts', name))
    }
    git('add', '.')
    git('commit', '-qm', 'fixture base')
    base = git('rev-parse', 'HEAD')
    git('update-ref', 'refs/remotes/origin/main', base)
    git('switch', '-qc', branch)
    put('node_modules/.keep', '')
    put('.tools/lean-local.json', JSON.stringify({ pnpmEntry: join(repo, '.tools', 'pnpm.mjs') }))
    put('.tools/pnpm.mjs', `
      import {spawnSync} from 'node:child_process'
      import {writeFileSync} from 'node:fs'
      import {fileURLToPath} from 'node:url'
      const [, , action, script, ...rest] = process.argv
      if (action === '--version') {
        console.log('1.0.0')
        process.exit(0)
      }
      if (script?.startsWith('verify:')){
        const run = spawnSync(process.execPath, ['scripts/verify.mjs', script.slice(7), ...rest], {
          env: {...process.env, npm_execpath: fileURLToPath(import.meta.url)}, stdio: 'inherit'
        })
        process.exit(run.status ?? 1)
      }
      if (script === 'test') {
        const path = rest.find(a => a.startsWith('--outputFile=')).slice(13)
        writeFileSync(path, JSON.stringify({numPassedTests:2,numFailedTests:0,numPendingTests:0,numTodoTests:0}))
      }
      if (script === 'browser') {
        writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({
          stats:{expected:1,unexpected:0,skipped:0,flaky:0},
          errors:process.env.LEAN_FIXTURE_ERROR ? ['private error'] : [],
          suites:[{specs:[{tests:[{results:[{retry:Number(process.env.LEAN_FIXTURE_RETRY ?? 0)}]}]}]}]
        }))
        if (process.env.LEAN_FIXTURE_DIRTY) writeFileSync('package.json', '{}')
      }
      console.log('${localMarker}')
    `)
  })

  afterEach(() => rmSync(repo, { recursive: true, force: true }))

  it('reports the exact dispatch state without writes or private absolute paths', () => {
    const before = readdirSync(repo)
    const result = bootstrap()
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      task, taskPath, root: '.', branch, base, head: base, tree: git('rev-parse', 'HEAD^{tree}'), dirty: false,
      preflight: { nodeMatches: true, dependenciesPresent: true, localConfigPresent: true, executed: false }
    })
    expect(result.stdout).not.toContain('lean fixture ')
    expect(readdirSync(repo)).toEqual(before)
  })

  it('rejects mismatched branch, merge base and origin', () => {
    expect(bootstrap(task, base, 'feature/wrong').stderr).toContain('branch mismatch')
    git('commit', '--allow-empty', '-qm', 'not the base')
    expect(bootstrap(task, git('rev-parse', 'HEAD')).stderr).toContain('local origin/main merge base')
    git('remote', 'set-url', 'origin', 'https://example.invalid/private')
    const result = bootstrap()
    expect(result.stderr).toContain('Unexpected origin')
    expect(result.stderr).not.toContain('example.invalid')
  })

  it('rejects invalid task IDs, missing paths and tracked symlinks', () => {
    for (const id of ['OBS-../outside', 'OBS-X\\outside', 'OBS-..', 'OBS-X'.padEnd(65, 'X')])
      expect(bootstrap(id).stderr).toContain('Invalid task ID')
    expect(bootstrap('OBS-UNKNOWN').stderr).toContain('Task path is missing or unsafe')
    const blob = git('rev-parse', `HEAD:${taskPath}`)
    git('update-index', '--cacheinfo', `120000,${blob},${taskPath}`)
    git('commit', '-qm', 'synthetic symlink blob')
    // A clean tracked symlink has Git mode 120000 even on hosts that materialize it as plain text.
    git('config', 'core.symlinks', 'false')
    git('checkout-index', '-f', '--', taskPath)
    expect(bootstrap().stderr).toContain('Task path is missing or unsafe')
  })

  it('rejects dirty state and lists untracked and staged paths in a local checkpoint', () => {
    put('untracked fixture.txt', localMarker)
    put('staged fixture.txt', localMarker)
    git('add', 'staged fixture.txt')
    expect(bootstrap().stderr).toContain('Dirty checkout')
    expect(review().stderr).toContain('dirty changes')
    const checkpoint = lean('checkpoint', task, 'IN_PROGRESS', 'Run quick', '--base', base)
    expect(checkpoint.status, checkpoint.stderr).toBe(0)
    expect(JSON.parse(checkpoint.stdout)).toMatchObject({
      base, head: base, dirty: true, changed: ['staged fixture.txt', 'untracked fixture.txt']
    })
    expect(checkpoint.stdout).not.toContain(localMarker)
  })

  it('requires completed full evidence, including after a newer run has started', () => {
    expect(review().stderr).toContain('evidence is missing')
    requireSuccess(verify('quick'))
    expect(review().stderr).toContain('evidence is missing')
    requireSuccess(verify())
    put('.tmp/verification/latest-full.json', JSON.stringify({ run: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }))
    expect(review().stderr).toContain('evidence is missing')
  })

  it('binds verification to the exact SHA and tree and excludes private log data', () => {
    requireSuccess(verify())
    const { result, path } = runSummary()
    const corrupted = { ...result, tree: '0'.repeat(40) }
    put(path, JSON.stringify(corrupted))
    expect(review().stderr).toContain('evidence is stale')
    put(path, JSON.stringify({ ...result, steps: result.steps.slice(1) }))
    expect(review().stderr).toContain('evidence is incomplete')
    put(path, JSON.stringify({ ...result, private: localMarker }))
    expect(review().status).toBe(0)
    expect(manifest()).toMatchObject({
      base, handoffHead: base, handoffTree: result.tree,
      verification: { run: result.run, testedHead: base, testedTree: result.tree, steps: [
        { kind: 'check' }, { kind: 'build' }, { kind: 'unit', counts: { passed: 2 } },
        { kind: 'browser', counts: { expected: 1, retries: 0, errors: 0 } }
      ] }
    })
    expect(JSON.stringify(manifest())).not.toMatch(/PRIVATE-FIXTURE-CONTENT|lean fixture |\.log/)
    git('commit', '--allow-empty', '-qm', 'same tree, different SHA')
    expect(git('rev-parse', 'HEAD^{tree}')).toBe(result.tree)
    expect(review().stderr).toContain('evidence is stale')
  })

  it('allows a single explicit report handoff and rejects subsequent code changes', () => {
    requireSuccess(verify())
    put(reportPath, '# Sanitized report\n')
    git('add', reportPath)
    git('commit', '-qm', 'report')
    expect(review().stderr).toContain('evidence is stale')
    expect(review('--tested', base).status).toBe(0)
    expect(manifest()).toMatchObject({
      handoffHead: git('rev-parse', 'HEAD'), changed: [reportPath], verification: { testedHead: base }
    })
    put('scripts/implementation.mjs', '')
    git('add', 'scripts/implementation.mjs')
    git('commit', '--amend', '-qm', 'report and implementation')
    expect(review('--tested', base).stderr).toContain('changing only the report or current state')
  })

  it('cannot verify a run that ends dirty even if the checkout later becomes clean', () => {
    expect(verify('full', { LEAN_FIXTURE_DIRTY: '1' }).status).toBe(1)
    expect(runSummary().result).toMatchObject({ dirty: false, cleanTreeStable: false, status: 'needs-review' })
    git('checkout-index', '-f', '--', 'package.json')
    expect(review().stderr).toContain('evidence is stale')
  })

  it.each([['LEAN_FIXTURE_ERROR', 'errors'], ['LEAN_FIXTURE_RETRY', 'retries']])('rejects browser errors or retries (%s)', (envKey, count) => {
    expect(verify('full', { [envKey]: '1' }).status).toBe(1)
    expect(runSummary().result.steps).toContainEqual(expect.objectContaining({ kind: 'browser', counts: expect.objectContaining({ [count]: 1 }) }))
    expect(review().stderr).toContain('evidence is incomplete')
  })

  it('preserves quick, report and the three-argument checkpoint', () => {
    requireSuccess(lean('verify', 'quick'))
    const report = lean('verify', 'report')
    expect(report.status, report.stderr).toBe(0)
    expect(report.stdout).toContain('"mode": "quick"')
    const checkpoint = lean('checkpoint', task, 'IN_PROGRESS', 'Continue')
    expect(checkpoint.status, checkpoint.stderr).toBe(0)
    expect(JSON.parse(checkpoint.stdout)).toMatchObject({ base: null, verification: { status: 'verified', mode: 'quick' } })
  })
})
