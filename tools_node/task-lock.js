#!/usr/bin/env node
'use strict';

const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { LockAdapter } = require('./adapters/atm-3klife/lock-adapter');
const { createLockAdapterConfig } = require('./adapters/atm-3klife/lock-adapter-config');
const { assertTaskIdFree, releaseReservedTaskId } = require('./lib/task-id-guard');

function parseFiles(rawArgs) {
  const filesFlagIndex = rawArgs.findIndex((arg) => /^--files(=|$)/.test(String(arg)));
  if (filesFlagIndex < 0) {
    return [];
  }
  const inline = String(rawArgs[filesFlagIndex]).slice('--files='.length);
  const tokens = [inline, ...rawArgs.slice(filesFlagIndex + 1)].filter((arg) => !String(arg).startsWith('--'));
  const files = [];
  for (const token of tokens) {
    for (const piece of String(token).split(',')) {
      const file = piece.trim();
      if (file && !files.includes(file)) {
        files.push(file);
      }
    }
  }
  return files;
}

// Arguments that lock/reserve would silently ignore. A file list typed without
// --files used to leave a lock with an empty scope while reporting success.
function ignoredArgs(command, rawArgs) {
  const rest = rawArgs.slice(2);
  if (rest[0] && !String(rest[0]).startsWith('--')) {
    rest.shift(); // agent-name
  }
  const allowedFlags = command === 'reserve' ? ['--no-reassign', '--strict-exit'] : [];
  const ignored = [];
  for (const arg of rest) {
    if (command === 'lock' && /^--files(=|$)/.test(String(arg))) {
      break; // everything after --files is the scope
    }
    if (!allowedFlags.includes(arg)) {
      ignored.push(arg);
    }
  }
  return ignored;
}

function samePathKey(value) {
  let resolved = path.resolve(value);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // missing directory: compare the plain path
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

// .task-locks/ is per checkout: a lock taken in one worktree is invisible to the
// copy of this tool in another. Look for the same task id in the other
// worktrees of this clone. Read-only; foreign locks are never modified.
function findLocksInOtherWorktrees(adapter, taskId) {
  if (!adapter.projectRoot || !fs.existsSync(path.join(adapter.projectRoot, '.git'))) {
    return [];
  }
  const listed = cp.spawnSync('git', ['-c', 'core.quotepath=off', 'worktree', 'list', '--porcelain'], {
    cwd: adapter.projectRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (listed.status !== 0) {
    return [];
  }
  const lockDirRel = path.relative(adapter.projectRoot, adapter.lockDir);
  const own = samePathKey(adapter.projectRoot);
  const found = [];
  for (const line of String(listed.stdout).split(/\r?\n/)) {
    const worktree = line.startsWith('worktree ') ? line.slice('worktree '.length).trim() : '';
    if (!worktree || samePathKey(worktree) === own) {
      continue;
    }
    const candidate = path.join(worktree, lockDirRel, `${taskId}.lock.json`);
    if (!fs.existsSync(candidate)) {
      continue;
    }
    let data = {};
    try {
      data = JSON.parse(fs.readFileSync(candidate, 'utf8'));
    } catch {
      data = {};
    }
    found.push({
      worktree: worktree.split(path.sep).join('/'),
      agentName: String(data.agentName || 'unknown'),
      lockedAt: String(data.lockedAt || 'unknown'),
      reservationOnly: Boolean(data.reservationOnly),
      files: Array.isArray(data.files) ? data.files : [],
    });
  }
  return found;
}

function describeForeignLocks(locks) {
  return locks.map((entry) => `   ${entry.worktree} → ${entry.agentName} (${entry.lockedAt})${entry.reservationOnly ? ' reservation-only' : ''}, files: ${entry.files.length}`).join('\n');
}

function hasLocalLock(adapter, taskId) {
  return !adapter.lockDir || fs.existsSync(path.join(adapter.lockDir, `${taskId}.lock.json`));
}

function warnAfterLock(adapter, taskId) {
  if (!adapter.lockDir) {
    return;
  }
  let files = [];
  try {
    files = JSON.parse(fs.readFileSync(path.join(adapter.lockDir, `${taskId}.lock.json`), 'utf8')).files || [];
  } catch {
    return;
  }
  if (files.length === 0) {
    console.error(`⚠️  "${taskId}" 的 scope 是空的（沒有任何檔案受保護）。請用 task-lock.js lock ${taskId} <agent-name> --files <file...> 補上。`);
  }
  const elsewhere = findLocksInOtherWorktrees(adapter, taskId);
  if (elsewhere.length > 0) {
    console.error(`⚠️  "${taskId}" 在其他工作樹也有鎖檔（鎖檔不跨工作樹共用）:\n${describeForeignLocks(elsewhere)}`);
  }
}

// Identity sources that count as a deliberate choice when reserving a task id.
// Anything else (Codex originator default, git user.name, Claude Code env) is an
// ambient default that subagents have repeatedly reused by mistake, leaving
// orphan reservations nobody owns.
const DELIBERATE_RESERVE_IDENTITY_SOURCES = ['env'];

function printUsage() {
  console.log('Usage: task-lock.js <lock|reserve|unlock|check|check-cross-shard|validateScope|list|release-reservations> [task-id|task-prefix] [agent-name]');
  console.log('       task-lock.js release-reservations --prefix <PREFIX> [--older-than 72h] [--apply --confirm <planHash>] (dry-run by default)');
}

function printIdentityHint() {
  console.log('Tip: run `node tools_node/agent-identity.js ensure --write-git` first if agent name is missing.');
}

function reserveErrorMessage(error, requestedId) {
  const message = error instanceof Error ? error.message : String(error);
  if (error && error.code === 'TASK_ID_COLLISION') {
    return `TASK_ID_COLLISION requestedId=${requestedId}: ${message}`;
  }
  return message;
}

function runReserve(adapter, requestedId, agentName, rawArgs) {
  const noReassign = rawArgs.includes('--no-reassign');
  const strictExit = rawArgs.includes('--strict-exit');
  const isFullId = /-\d{4,}$/.test(String(requestedId || '').trim());
  try {
    if (noReassign && isFullId && adapter.projectRoot) {
      // Pre-check so a collision creates neither a lock file nor a ledger entry.
      assertTaskIdFree(adapter.projectRoot, requestedId, agentName);
    }
    const reservation = adapter.reserve(requestedId, agentName);
    const reassigned = Boolean(reservation.reassigned);
    const assignedId = reservation.taskId;
    if (noReassign && reassigned) {
      // Lost a race between the pre-check and reserve: undo the silent reassignment.
      if (adapter.projectRoot) {
        releaseReservedTaskId(adapter.projectRoot, assignedId, agentName, { dropShared: true });
      }
      const raced = new Error(reservation.collision || `task id "${requestedId}" is occupied`);
      raced.code = 'TASK_ID_COLLISION';
      throw raced;
    }
    const output = {
      ...reservation,
      requestedId: reservation.requestedTaskId || requestedId,
      assignedId,
      reassigned,
      reason: reassigned ? 'ID_OCCUPIED' : 'NONE',
    };
    if (reassigned) {
      output.detail = reservation.collision || '';
      if (typeof adapter.appendTrace === 'function') {
        adapter.appendTrace({
          command: 'reserve-reassign',
          outcome: 'reassigned',
          taskId: assignedId,
          requestedId: output.requestedId,
          assignedId,
          reassigned: true,
          reason: output.reason,
          agentName,
          files: [],
        });
      }
      console.error(`TASK_ID_REASSIGNED requested=${output.requestedId} assigned=${assignedId} reason=${output.reason}`);
    }
    console.log(JSON.stringify(output, null, 2));
    return reassigned && strictExit ? 3 : 0;
  } catch (error) {
    console.error(reserveErrorMessage(error, requestedId));
    return 1;
  }
}

function main(argv = process.argv.slice(2), adapter = new LockAdapter(createLockAdapterConfig())) {
  const rawArgs = Array.isArray(argv) ? argv : [];
  const command = rawArgs[0];
  const taskIdOrPrefix = rawArgs[1];
  const explicitAgentName = rawArgs[2] && !String(rawArgs[2]).startsWith('--') ? rawArgs[2] : '';
  const agentName = explicitAgentName || adapter.getDefaultAgentName();
  if (!explicitAgentName && agentName && ['lock', 'reserve', 'unlock'].includes(command)) {
    const source = typeof adapter.getDefaultAgentSource === 'function' ? adapter.getDefaultAgentSource() : '';
    console.error(`ℹ️ 未傳入 agent-name，改用預設身分 "${agentName}"${source ? `（來源：${source}）` : ''}；若不是你，請在卡號後面直接傳入你的 agent-name。`);
  }
  const files = parseFiles(rawArgs);

  if (command === 'lock' || command === 'reserve') {
    const ignored = ignoredArgs(command, rawArgs);
    if (ignored.length > 0) {
      console.error(`${command} refused: unsupported argument(s) would be ignored: ${ignored.join(' ')}. Nothing was changed.`);
      console.error(command === 'reserve'
        ? 'reserve only holds a task id (empty scope). Set the scope afterwards: task-lock.js lock <task-id> <agent-name> --files <file...>'
        : 'Pass the scope after --files: task-lock.js lock <task-id> <agent-name> --files <file...>');
      return 1;
    }
  }

  switch (command) {
    case 'lock':
      if (!taskIdOrPrefix || !agentName) {
        console.error('Usage: task-lock.js lock <task-id> <agent-name> (or resolve identity first)');
        printIdentityHint();
        return 1;
      }
      try {
        adapter.lock(taskIdOrPrefix, agentName, files);
        warnAfterLock(adapter, taskIdOrPrefix);
        return 0;
      } catch (error) {
        if (error && error.result) {
          console.error(`cross-shard scope conflict: "${taskIdOrPrefix}"`);
          console.error(JSON.stringify(error.result, null, 2));
        } else {
          console.error(error instanceof Error ? error.message : String(error));
        }
        return 1;
      }

    case 'reserve':
      if (!explicitAgentName && agentName && typeof adapter.getDefaultAgentSourceKey === 'function') {
        const sourceKey = adapter.getDefaultAgentSourceKey();
        if (!DELIBERATE_RESERVE_IDENTITY_SOURCES.includes(sourceKey)) {
          console.error('reserve refused: agent-name was not passed and the ambient default identity "' + agentName + '" (source: ' + (sourceKey || 'unknown') + ') is not a deliberate choice. Pass your own agent-name: task-lock.js reserve <task-prefix|task-id> <agent-name>, or set AGENT_IDENTITY.');
          return 1;
        }
      }
      if (!taskIdOrPrefix || !agentName) {
        console.error('Usage: task-lock.js reserve <task-prefix|task-id> <agent-name> (or resolve identity first)');
        printIdentityHint();
        return 1;
      }
      return runReserve(adapter, taskIdOrPrefix, agentName, rawArgs);

    case 'unlock':
      if (!taskIdOrPrefix || !agentName) {
        console.error('Usage: task-lock.js unlock <task-id> <agent-name> (agent name is required)');
        printIdentityHint();
        return 1;
      }
      if (!hasLocalLock(adapter, taskIdOrPrefix)) {
        const elsewhere = findLocksInOtherWorktrees(adapter, taskIdOrPrefix);
        if (elsewhere.length > 0) {
          console.error(`❌ 解鎖失敗: "${taskIdOrPrefix}" 不在本工作樹（${adapter.lockDir.split(path.sep).join('/')}），但在其他工作樹仍被鎖定:\n${describeForeignLocks(elsewhere)}`);
          console.error(`   請改用該工作樹的工具解鎖: node <worktree>/tools_node/task-lock.js unlock ${taskIdOrPrefix} <agent-name>`);
          return 1;
        }
      }
      adapter.unlock(taskIdOrPrefix, agentName);
      return Number(process.exitCode || 0);

    case 'check':
      if (!taskIdOrPrefix) {
        console.error('Usage: task-lock.js check <task-id>');
        return 1;
      }
      if (!hasLocalLock(adapter, taskIdOrPrefix)) {
        const elsewhere = findLocksInOtherWorktrees(adapter, taskIdOrPrefix);
        if (elsewhere.length > 0) {
          console.log(`🔒 "${taskIdOrPrefix}" 在其他工作樹被鎖定（本工作樹沒有鎖檔）:\n${describeForeignLocks(elsewhere)}`);
          return 0;
        }
      }
      adapter.check(taskIdOrPrefix);
      return 0;

    case 'check-cross-shard':
    case 'validateScope':
    case 'validate-scope': {
      if (!taskIdOrPrefix) {
        console.error('Usage: task-lock.js check-cross-shard <task-id> --files <file...>');
        return 1;
      }
      const result = adapter.validateScope(taskIdOrPrefix, files);
      adapter.appendTrace({
        command,
        outcome: result.ok ? 'success' : 'fail',
        taskId: taskIdOrPrefix,
        agentName,
        files,
        conflicts: result.conflicts,
        errors: result.errors,
      });
      console.log(JSON.stringify(result, null, 2));
      return result.ok ? 0 : 1;
    }

    case 'release-reservations':
      return require('./adapters/atm-3klife/lock-release-reservations').main(rawArgs.slice(1), adapter);

    case 'list':
      adapter.list();
      return 0;

    default:
      printUsage();
      return 1;
  }
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  main,
  parseFiles,
};
