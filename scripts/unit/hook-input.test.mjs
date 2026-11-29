// © 2026 Olga Manuilova — Agentic SDLC Framework (lean edition). Keep this notice in all copies. https://github.com/OlgaManuilova-coder/agentic-sdlc-lean
// The hooks fail closed: a tool call they cannot read is refused (exit 2), never allowed. Claude Code treats
// exit 0 as allow and any other non-2 exit (a crash is exit 1) as a non-blocking error, so both must not happen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../lib/gates.mjs';

const HOOKS = ['require-approved-design', 'protect-tests', 'protect-approvals', 'protect-control-plane'];
const run = (hook, stdin) =>
  spawnSync(process.execPath, [join(ROOT, '.claude', 'hooks', `${hook}.mjs`)], { input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT } });

const MALFORMED = [
  '', '{not json', '[]', '42', 'null', '{}', '{"tool_name":"Edit"}', '{"tool_name":"Edit","tool_input":null}',
  '{"tool_name":"Edit","tool_input":{"file_path":5}}', '{"tool_name":"Edit","tool_input":{"file_path":["app/src/x.mjs"]}}',
  '{"tool_name":"Bash","tool_input":{"command":5}}', '{"tool_name":"Bash","tool_input":{}}',
];

test('hooks refuse a tool call they cannot read (malformed stdin, non-object, non-string path or command)', () => {
  for (const hook of HOOKS) for (const stdin of MALFORMED) {
    const r = run(hook, stdin);
    assert.equal(r.status, 2, `${hook} must block ${JSON.stringify(stdin)} (got exit ${r.status}: ${r.stderr.trim().split('\n')[0]})`);
    assert.match(r.stderr, /BLOCKED/);
  }
});

test('hooks still allow a well-formed call they have no reason to block', () => {
  const edit = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: join(ROOT, 'docs', 'notes.md'), old_string: 'a', new_string: 'b' } });
  for (const hook of HOOKS) assert.equal(run(hook, edit).status, 0, hook);
  assert.equal(run('protect-control-plane', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } })).status, 0);
});

// A hook must also fail closed when it cannot load: a library moved away or a syntax error in hook-io is exit 1
// in plain Node (ERR_MODULE_NOT_FOUND / SyntaxError), which Claude Code would treat as allow. Each case breaks a
// temporary copy of the hooks and the libraries they load, never the real repository.
const LIBS = ['scripts/lib/integrity.mjs', 'scripts/lib/gates.mjs', 'scripts/lib/gates-v0.mjs', 'scripts/lib/gitfacts.mjs', 'scripts/lib/approval.mjs', 'scripts/lib/manifest.mjs'];

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lean-hooks-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(ROOT, '.claude'), join(dir, '.claude'), { recursive: true });
  for (const f of [...LIBS, 'sdlc.policy.json', 'package.json']) if (existsSync(join(ROOT, f))) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  return dir;
}
const runIn = (dir, hook, stdin) =>
  spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${hook}.mjs`)], { input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
const EDIT = (dir) => JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: join(dir, 'docs', 'notes.md'), old_string: 'a', new_string: 'b' } });
const BASH = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } });

test('hooks in an intact copy still allow a well-formed call (the sandbox itself is sound)', (t) => {
  const dir = sandbox(t);
  for (const hook of HOOKS) assert.equal(runIn(dir, hook, EDIT(dir)).status, 0, hook);
  assert.equal(runIn(dir, 'protect-control-plane', BASH).status, 0);
});

test('a hook whose library was moved away refuses the call (exit 2), never allows it', (t) => {
  const dir = sandbox(t);
  renameSync(join(dir, 'scripts/lib/integrity.mjs'), join(dir, 'scripts/lib/integrity.mjs.moved'));
  renameSync(join(dir, 'scripts/lib/gates.mjs'), join(dir, 'scripts/lib/gates.mjs.moved'));
  for (const [hook, stdin] of [['protect-control-plane', EDIT(dir)], ['protect-control-plane', BASH], ['require-approved-design', EDIT(dir)]]) {
    const r = runIn(dir, hook, stdin);
    assert.equal(r.status, 2, `${hook}: exit ${r.status} ${r.stderr.trim().split('\n')[0]}`);
    assert.match(r.stderr, /BLOCKED \(hook error\)/);
  }
});

test('a syntax error in hook-io refuses the call in every hook (exit 2)', (t) => {
  const dir = sandbox(t);
  appendFileSync(join(dir, '.claude/hooks/hook-io.mjs'), '\nexport function broken( {\n');
  for (const hook of HOOKS) for (const stdin of [EDIT(dir), BASH]) {
    const r = runIn(dir, hook, stdin);
    assert.equal(r.status, 2, `${hook}: exit ${r.status} ${r.stderr.trim().split('\n')[0]}`);
    assert.match(r.stderr, /BLOCKED \(hook error\)/);
  }
});

test('hook-io moved away, or a crash after loading (unreadable policy), refuses the call (exit 2)', (t) => {
  const dir = sandbox(t);
  writeFileSync(join(dir, 'sdlc.policy.json'), '{ not json');
  const r = runIn(dir, 'protect-control-plane', BASH);
  assert.equal(r.status, 2, r.stderr);
  renameSync(join(dir, '.claude/hooks/hook-io.mjs'), join(dir, '.claude/hooks/hook-io.mjs.moved'));
  for (const hook of HOOKS) assert.equal(runIn(dir, hook, EDIT(dir)).status, 2, hook);
});

test('settings.json runs every hook as `node <hook> || exit 2`: even a hook that cannot be parsed or found blocks', (t) => {
  const dir = sandbox(t);
  const settings = JSON.parse(readFileSync(join(ROOT, '.claude/settings.json'), 'utf8'));
  const entries = settings.hooks.PreToolUse.flatMap((m) => m.hooks.map((h) => ({ command: h.command, stdin: m.matcher === 'Bash' ? BASH : EDIT(dir) })));
  assert.ok(entries.length >= 5);
  for (const { command } of entries) assert.match(command, /^node "\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/[\w-]+\.mjs" \|\| exit 2$/);
  const sh = (command, stdin) => spawnSync('sh', ['-c', command], { input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  for (const { command, stdin } of entries) assert.equal(sh(command, stdin).status, 0, `intact: ${command}`);
  writeFileSync(join(dir, '.claude/hooks/protect-tests.mjs'), 'export const x = ;\n');
  renameSync(join(dir, '.claude/hooks/protect-approvals.mjs'), join(dir, '.claude/hooks/protect-approvals.mjs.moved'));
  const broken = entries.filter((e) => /protect-(tests|approvals)/.test(e.command));
  assert.equal(broken.length, 2);
  for (const { command, stdin } of broken) assert.equal(sh(command, stdin).status, 2, `broken: ${command}`);
});
