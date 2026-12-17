import { spawnSync } from 'node:child_process'

export const shaPattern = /^[a-f0-9]{40}$/

export function git(root, args, encoding = 'utf8') {
  const result = spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
    cwd: root, encoding, windowsHide: true, maxBuffer: 32 * 1024 * 1024
  })
  if (result.status !== 0 || result.error) throw Error('Git operation failed: ' + args[0])
  return encoding ? result.stdout.trimEnd() : result.stdout
}

export function snapshot(root) {
  const [head, tree] = git(root, ['show', '-s', '--format=%H%n%T', 'HEAD']).split(/\r?\n/)
  const branch = git(root, ['branch', '--show-current'])
  const dirty = Boolean(git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']))
  if (!shaPattern.test(head) || !shaPattern.test(tree)) throw Error('Invalid Git identity')
  return { branch, head, tree, dirty }
}

export function changedPaths(root, base, head, dirty = false) {
  const diff = (...refs) => git(root, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '--no-renames', '-z', ...refs, '--']).split('\0')
  const paths = diff(base, head)
  if (dirty) {
    paths.push(...diff('--cached', head), ...diff(), ...git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0'))
  }
  return [...new Set(paths.filter(Boolean))].sort()
}
