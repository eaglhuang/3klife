#!/usr/bin/env node
/**
 * Create a sparse git worktree (works on Windows/macOS/Linux).
 * Usage: node tools_node/new-sparse-worktree.js <branch> <path> [--base <ref>] [--config <file>] [--detach] [--full] [--minimal]
 * The exclude list lives in tools_node/sparse-worktree.json (data, not hard-coded here).
 * --minimal also drops optionalExclude (read-only roles). --full skips sparse entirely.
 * Excluded paths are removed with non-cone sparse-checkout patterns ("/*" minus "!/<path>/").
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function git(cwd, args, opts) {
  return execFileSync('git', args, Object.assign({ cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }, opts || {}));
}

function parseArgs(argv) {
  const out = { pos: [], base: 'origin/master', config: null, detach: false, full: false, minimal: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') out.base = argv[++i];
    else if (a === '--config') out.config = argv[++i];
    else if (a === '--detach') out.detach = true;
    else if (a === '--full') out.full = true;
    else if (a === '--minimal') out.minimal = true;
    else out.pos.push(a);
  }
  return out;
}

function buildPatterns(config, minimal) {
  const exclude = (config.exclude || []).concat(minimal ? (config.optionalExclude || []) : []).map((p) => p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''));
  const never = new Set((config.neverExclude || []).map((p) => p.replace(/\\/g, '/').replace(/\/+$/, '')));
  for (const p of exclude) {
    for (const n of never) {
      if (p === n || p.startsWith(n + '/')) throw new Error(`sparse config excludes "${p}" which is under neverExclude "${n}"`);
    }
  }
  return ['/*', ...exclude.map((p) => `!/${p}/`)];
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.pos.length < 2) {
    console.error('Usage: node tools_node/new-sparse-worktree.js <branch> <path> [--base <ref>] [--config <file>] [--detach] [--full] [--minimal]');
    process.exit(2);
  }
  const [branch, target] = args.pos;
  const repoRoot = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  const configPath = path.resolve(args.config || path.join(repoRoot, 'tools_node', 'sparse-worktree.json'));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const patterns = buildPatterns(config, args.minimal);
  const dest = path.resolve(target);

  const addArgs = ['worktree', 'add', '--no-checkout'];
  if (args.detach) addArgs.push('--detach', dest, args.base);
  else addArgs.push('-b', branch, dest, args.base);
  const t0 = Date.now();
  git(repoRoot, addArgs);
  if (!args.full) {
    git(dest, ['sparse-checkout', 'init', '--no-cone']);
    git(dest, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: patterns.join('\n') + '\n' });
  }
  git(dest, ['checkout']);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);

  console.log(`[new-sparse-worktree] ${args.full ? 'full' : 'sparse'} worktree ready in ${secs}s: ${dest}`);
  if (!args.full) console.log(`[new-sparse-worktree] excluded: ${(config.exclude || []).concat(args.minimal ? (config.optionalExclude || []) : []).join(', ') || '(none)'}`);
  console.log('Next steps:');
  console.log(`  cd ${dest}`);
  console.log('  git config user.name <actor-id> && git config user.email <actor-id>@atm.local');
  console.log('  (node_modules is not created here: run "npm ci" or point NODE_PATH at an existing install)');
  console.log('  Add a path back later:  git sparse-checkout add <path>   (non-cone: edit with "git sparse-checkout list")');
  console.log('  Remove when done:       git worktree remove ' + dest);
}

if (require.main === module) {
  try { main(); } catch (err) { console.error("[new-sparse-worktree] " + err.message); process.exit(1); }
}
module.exports = { buildPatterns };
