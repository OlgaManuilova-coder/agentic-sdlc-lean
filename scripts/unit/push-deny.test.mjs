// © 2026 Olga Manuilova — Agentic SDLC Framework (lean edition). Keep this notice in all copies. https://github.com/OlgaManuilova-coder/agentic-sdlc-lean
// The settings deny list refuses forced and destructive pushes and pushes to main, wherever the flag or
// refspec sits in the command. Rules are matched here the way a permission rule reads: `*` is any text and
// the whole command must match. Global options before `push` and combined short flags (`-vf`) are not
// covered by a pattern list; that needs a push-guard hook (see the README).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../lib/gates.mjs';

const settings = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8'));
const toRegExp = (rule) => new RegExp(`^${rule.slice('Bash('.length, -1).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
const denied = (cmd) => settings.permissions.deny.filter((r) => r.startsWith('Bash(')).some((r) => toRegExp(r).test(cmd));

test('forced and destructive pushes, and pushes to main, are denied wherever the flag or refspec sits', () => {
  for (const cmd of [
    'git push origin main', 'git push --force origin x', 'git push -f origin x', 'git push origin x --force', 'git push origin x -f',
    'git push origin x --force-with-lease', 'git push origin +x', 'git push origin +HEAD:x', 'git push --mirror origin',
    'git push --del origin x', 'git push origin --delete x', 'git push -d origin x', 'git push origin -d x', 'git push origin :x',
    'git push origin HEAD:main', 'git push origin x:refs/heads/main',
  ]) assert.ok(denied(cmd), cmd);
});

test('an ordinary push of a feature branch is not denied (it still asks a human)', () => {
  for (const cmd of ['git push origin fix/deny-forced-push', 'git push -u origin feature/x', 'git push --dry-run origin x'])
    assert.ok(!denied(cmd), cmd);
  assert.ok(settings.permissions.ask.includes('Bash(git push *)'));
});
