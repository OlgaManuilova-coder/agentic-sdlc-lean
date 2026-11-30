#!/usr/bin/env node
// ENFORCEMENT: tests may be added or strengthened, never weakened (framework gate G3).
// Blocks edits under app/test/** that skip or focus tests, or that remove assertions.

// Fail closed (installed before anything that can fail): when this file runs as the hook, ANY failure to load
// hook-io or a library (missing, moved, syntax error) and any crash blocks the call with exit 2. Claude Code
// treats exit 1 as a non-blocking error, i.e. it would let the call through.
const MAIN = process.argv[1]?.endsWith('protect-tests.mjs');
const refuse = (e) => { process.stderr.write(`BLOCKED (hook error): protect-tests failed (${e?.message || e}); the call is refused, not allowed.\n`); process.exit(2); };
if (MAIN) { process.on('uncaughtException', refuse); process.on('unhandledRejection', refuse); }
let m0;
try {
  [m0] = await Promise.all([import('./hook-io.mjs')]);
} catch (e) {
  if (MAIN) refuse(e);
  throw e;
}
const { block, newText, oldText, readInput, targetPath } = m0;

const WEAKENERS = [/\.(skip|only|todo)\s*\(/, /\{\s*skip\s*:/, /\{\s*only\s*:/, /\bxit\s*\(/, /\bxdescribe\s*\(/];
const countAsserts = (s) => (s.match(/\bassert(\.\w+)?\s*\(|\bexpect\s*\(/g) || []).length;

export function decide(path, toolInput) {
  if (!path.startsWith('app/test/')) return null;
  const added = newText(toolInput);
  const hit = WEAKENERS.find((re) => re.test(added));
  if (hit) return `the edit skips or focuses tests (${hit}).`;
  const removed = oldText(toolInput);
  if (removed && countAsserts(added) < countAsserts(removed)) return 'the edit removes assertions.';
  return null;
}

if (MAIN) {
  try {
    const input = readInput();
    const reason = decide(targetPath(input.tool_input), input.tool_input);
    if (reason) block(`BLOCKED (test integrity): ${reason} Fix the code, not the test. If a test is genuinely wrong, say so in build.md for the reviewer and a human to decide.`);
    process.exit(0);
  } catch (e) {
    refuse(e);
  }
}
