#!/usr/bin/env node
// ENFORCEMENT: no production code before an approved design (framework gate G2).
// Blocks Write/Edit to app/src/** unless the current change (.sdlc/current-change) has passed G1 and G2,
// which includes a human "Approved-by" on design.md.

// Fail closed (installed before anything that can fail): when this file runs as the hook, ANY failure to load
// hook-io or a library (missing, moved, syntax error) and any crash blocks the call with exit 2. Claude Code
// treats exit 1 as a non-blocking error, i.e. it would let the call through.
const MAIN = process.argv[1]?.endsWith('require-approved-design.mjs');
const refuse = (e) => { process.stderr.write(`BLOCKED (hook error): require-approved-design failed (${e?.message || e}); the call is refused, not allowed.\n`); process.exit(2); };
if (MAIN) { process.on('uncaughtException', refuse); process.on('unhandledRejection', refuse); }
let m0, m1, m2, m3;
try {
  [m0, m1, m2, m3] = await Promise.all([import('node:fs'), import('node:path'), import('./hook-io.mjs'), import('../../scripts/lib/gates.mjs')]);
} catch (e) {
  if (MAIN) refuse(e);
  throw e;
}
const { existsSync, readFileSync } = m0;
const { join } = m1;
const { block, projectRoot, readInput, targetPath } = m2;
const { checkChange } = m3;

export function decide(path, root) {
  if (!path.startsWith('app/src/')) return null;
  const curFile = join(root, '.sdlc', 'current-change');
  const id = existsSync(curFile) ? readFileSync(curFile, 'utf8').trim() : '';
  if (!id) return 'No current change. Start one with `npm run change:new -- <ID>`: production code changes belong to a change.';
  const dir = join(root, 'changes', id);
  if (!existsSync(dir)) return `Current change ${id} has no folder changes/${id}/.`;
  const results = checkChange(dir, { root, upTo: 'G2' });
  const notPassed = results.filter((r) => r.status !== 'PASS');
  if (notPassed.length) {
    return `Change ${id}: code is locked until G1 (requirements) and G2 (approved design) pass.\n` +
      notPassed.map((r) => `  ${r.gate} ${r.status}: ${r.problems.join('; ')}`).join('\n') +
      '\nA HUMAN approves the design (npm run approve). Agents cannot approve.';
  }
  return null;
}

if (MAIN) {
  try {
    const input = readInput();
    const root = projectRoot();
    const reason = decide(targetPath(input.tool_input, root), root);
    if (reason) block(`BLOCKED (design gate): ${reason}`);
    process.exit(0);
  } catch (e) {
    refuse(e);
  }
}
