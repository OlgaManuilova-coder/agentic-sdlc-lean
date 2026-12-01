// © 2026 Olga Manuilova — Agentic SDLC Framework (lean edition). Keep this notice in all copies. https://github.com/OlgaManuilova-coder/agentic-sdlc-lean
// CR-01 Intent. The intended outcome is stated in words before any design, a human approves it with the design, and
// it cannot change silently afterwards: verification and evidence are judged against it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addChange, approve, deliver, edit, gates, problemsOf, sealedSandbox, statuses } from './helpers.mjs';

const ALL_PASS = Array(7).fill('PASS');
const has = (problems, re) => problems.some((p) => re.test(p));
const INTENT = 'Protect the quote service from oversized requests while keeping every valid quote unchanged.';

test('CR-01: an intent with only a version and no stated outcome fails Discover (G1)', () => {
  const d = sealedSandbox();
  addChange(d, 'FIX-201', { 'requirements.md': (t) => t.replace(`${INTENT}\n`, '') });
  const g1 = gates(d, 'FIX-201').find((r) => r.gate === 'G1');
  assert.equal(g1.status, 'FAIL');
  assert.ok(has(g1.problems, /must state the business outcome/));
});

test('CR-01: a placeholder or a few words is not an intent', () => {
  const d = sealedSandbox();
  addChange(d, 'FIX-202', { 'requirements.md': (t) => t.replace(INTENT, 'TBD') });
  addChange(d, 'FIX-203', { 'requirements.md': (t) => t.replace(INTENT, 'Fix the bug.') });
  assert.ok(has(problemsOf(d, 'FIX-202', 'G1'), /must state the business outcome/));
  assert.ok(has(problemsOf(d, 'FIX-203', 'G1'), /must state the business outcome/));
});

test('CR-01: a stated intent passes Discover, and the whole change passes', () => {
  const d = sealedSandbox();
  addChange(d, 'FIX-204');
  deliver(d, 'FIX-204');
  assert.deepEqual(statuses(d, 'FIX-204'), ALL_PASS);
});

test('CR-01 + CR-08: changing the intent after the human approved it stops delivery until a human re-approves', () => {
  const d = sealedSandbox();
  addChange(d, 'FIX-205');
  deliver(d, 'FIX-205');
  assert.deepEqual(statuses(d, 'FIX-205'), ALL_PASS);
  edit(d, 'FIX-205', 'requirements.md', (t) => t.replace(INTENT, 'Accept requests of any size and keep every valid quote unchanged.'));
  const g2 = gates(d, 'FIX-205').find((r) => r.gate === 'G2');
  assert.equal(g2.status, 'AWAITING_HUMAN');
  assert.ok(has(g2.problems, /content changed after approval/));
  approve(d, 'FIX-205', 'design');
  assert.equal(gates(d, 'FIX-205').find((r) => r.gate === 'G2').status, 'PASS', 'the human re-approved the new intent');
});
