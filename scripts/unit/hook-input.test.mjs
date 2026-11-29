// © 2026 Olga Manuilova — Agentic SDLC Framework (lean edition). Keep this notice in all copies. https://github.com/OlgaManuilova-coder/agentic-sdlc-lean
// The hooks fail closed: a tool call they cannot read is refused (exit 2), never allowed. Claude Code treats
// exit 0 as allow and any other non-2 exit (a crash is exit 1) as a non-blocking error, so both must not happen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
