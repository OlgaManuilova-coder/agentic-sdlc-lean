// Shared helpers for PreToolUse hooks. Contract: JSON on stdin; exit 0 = allow; exit 2 = block (stderr to the agent).
// Hooks fail closed: input they cannot read blocks the call. Each hook loads this file and its libraries with a
// dynamic import() behind its own inline handler, so a missing or broken library and any crash also exit 2 (exit 1
// would be a non-blocking error, i.e. allow); settings.json adds `|| exit 2` for failures no JavaScript can catch.
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The tool call on stdin. Blocks unless it is a JSON object with a tool_input object. */
export function readInput() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    input = null;
  }
  if (!isObject(input) || !isObject(input.tool_input)) block('BLOCKED (hook input): stdin is not a JSON object with a tool_input object; the call is refused, not allowed.');
  return input;
}

export function projectRoot() {
  return process.env.CLAUDE_PROJECT_DIR || process.cwd();
}

/** Repo-relative path of the file a Write/Edit/MultiEdit targets. Blocks when there is no path string. */
export function targetPath(toolInput = {}, root = projectRoot()) {
  const p = toolInput.file_path ?? toolInput.path ?? toolInput.notebook_path;
  if (typeof p !== 'string' || !p) block('BLOCKED (hook input): the tool call has no file path string; the call is refused, not allowed.');
  return relative(root, resolve(root, p)).split('\\').join('/');
}

/** The shell command of a Bash call. Blocks when it is not a non-empty string. */
export function commandOf(toolInput = {}) {
  const c = toolInput.command;
  if (typeof c !== 'string' || !c) block('BLOCKED (hook input): the Bash call has no command string; the call is refused, not allowed.');
  return c;
}

/** All text a Write/Edit/MultiEdit would put into the file. */
export function newText(toolInput = {}) {
  if (typeof toolInput.content === 'string') return toolInput.content;
  if (typeof toolInput.new_string === 'string') return toolInput.new_string;
  if (Array.isArray(toolInput.edits)) return toolInput.edits.map((e) => e.new_string || '').join('\n');
  return '';
}

export function oldText(toolInput = {}) {
  if (typeof toolInput.old_string === 'string') return toolInput.old_string;
  if (Array.isArray(toolInput.edits)) return toolInput.edits.map((e) => e.old_string || '').join('\n');
  return '';
}

export function block(message) {
  process.stderr.write(message.trim() + '\n');
  process.exit(2);
}
