'use strict';

const fs = require('fs');
const path = require('path');

const projectConfig = require('./project-config');
const { readTasksAtmStore } = require('./tasks-atm-shard-store');
const {
  findTaskCardPath,
  listTaskCardFiles,
} = require('./task-card-paths');
const remoteOccupancy = require('./task-id-remote-occupancy');
const lockStore = require('./task-lock-store');
const { appendTaskLockTrace } = require('./handoff-diff-core');

const TASK_CARD_DIR_REL = 'docs/agent-briefs/tasks';
const LOCK_DIR_REL = '.task-locks';
const TASKS_ATM_PARTS_DIR_REL = 'docs/tasks/tasks-atm';

function normalizeTaskId(taskId) {
  return String(taskId || '').trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function taskIdPrefix(taskId) {
  return normalizeTaskId(taskId).replace(/-\d+$/, '');
}

function remoteView(projectRoot, prefix, options = {}) {
  return remoteOccupancy.collectRemoteOccupancy(projectRoot, prefix, options);
}

function sharedReservationLocks(projectRoot, view) {
  return view.reservations.map((entry) => {
    const ownWorktree = remoteOccupancy.sameWorktree(entry, projectRoot);
    return {
      taskId: normalizeTaskId(entry.taskId),
      agentName: ownWorktree
        ? String(entry.agentName || '').trim()
        : `${entry.agentName || 'unknown'} (worktree ${entry.worktree || 'unknown'})`,
      lockedAt: String(entry.reservedAt || '').trim(),
      reservationOnly: true,
      reservationPrefix: taskIdPrefix(entry.taskId),
      path: 'git-common-dir/task-id-reservations.json',
      shared: true,
    };
  });
}

function relPath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).replace(/\\/g, '/');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function storeFor(projectRoot) {
  return lockStore.resolveStore(projectRoot);
}

function listTaskCardIds(projectRoot = projectConfig.ROOT) {
  return listTaskCardFiles(projectRoot, TASK_CARD_DIR_REL)
    .map((filePath) => path.basename(filePath, '.md'))
    .map(normalizeTaskId)
    .filter(Boolean);
}

function listTasksAtmIds(projectRoot = projectConfig.ROOT) {
  try {
    return readTasksAtmStore(projectRoot).tasks
      .map((task) => normalizeTaskId(task && task.id))
      .filter(Boolean);
  } catch {
    const partsDir = path.join(projectRoot, TASKS_ATM_PARTS_DIR_REL);
    if (!fs.existsSync(partsDir)) {
      return [];
    }

    const taskIds = [];
    for (const entryName of fs.readdirSync(partsDir).filter((name) => /^tasks-atm-part-\d+\.json$/i.test(name))) {
      const filePath = path.join(partsDir, entryName);
      const text = fs.readFileSync(filePath, 'utf8');
      const regex = /"id"\s*:\s*"([^"]+)"/g;
      let match = regex.exec(text);
      while (match) {
        const taskId = normalizeTaskId(match[1]);
        if (taskId) {
          taskIds.push(taskId);
        }
        match = regex.exec(text);
      }
    }
    return taskIds;
  }
}

// Another worktree's lock is labelled with it, so a same-named agent there is
// not mistaken for this one.
function lockEntry({ data, path: filePath, worktree }, projectRoot) {
  const agentName = String(data.agentName || '').trim();
  const elsewhere = worktree && !lockStore.samePath(worktree, projectRoot);
  return {
    taskId: normalizeTaskId(data.taskId),
    agentName: elsewhere ? `${agentName || 'unknown'} (worktree ${worktree.replace(/\\/g, '/')})` : agentName,
    lockedAt: String(data.lockedAt || '').trim(),
    reservationOnly: Boolean(data.reservationOnly),
    reservationPrefix: normalizeTaskId(data.reservationPrefix),
    path: relPath(projectRoot, filePath),
  };
}

function listTaskLocks(projectRoot = projectConfig.ROOT) {
  return lockStore.listLocks(storeFor(projectRoot))
    .map((record) => lockEntry(record, projectRoot))
    .filter((entry) => entry.taskId.length > 0)
    .filter((entry) => !lockStore.isStaleReservation(entry))
    .sort((left, right) => left.taskId.localeCompare(right.taskId));
}

function collectOccupiedTaskIds(projectRoot = projectConfig.ROOT, options = {}) {
  const remoteIds = [];
  if (options.prefix) {
    const view = remoteView(projectRoot, options.prefix, options);
    remoteIds.push(...view.sources.keys(), ...view.reservations.map((entry) => normalizeTaskId(entry.taskId)));
  }
  return Array.from(new Set([
    ...listTaskCardIds(projectRoot),
    ...listTasksAtmIds(projectRoot),
    ...listTaskLocks(projectRoot).map((entry) => entry.taskId),
    ...remoteIds,
  ])).sort((left, right) => left.localeCompare(right, 'en', { numeric: true, sensitivity: 'base' }));
}

function inspectTaskId(projectRoot = projectConfig.ROOT, taskId, options = {}) {
  const normalizedTaskId = normalizeTaskId(taskId);
  const view = remoteView(projectRoot, taskIdPrefix(normalizedTaskId), options);
  const taskCardPath = findTaskCardPath(projectRoot, normalizedTaskId, TASK_CARD_DIR_REL);
  const taskCards = taskCardPath
    ? [relPath(projectRoot, taskCardPath)]
    : [];
  const taskStoreCount = listTasksAtmIds(projectRoot).filter((id) => id === normalizedTaskId).length;
  const localLocks = listTaskLocks(projectRoot).filter((entry) => entry.taskId === normalizedTaskId);
  const sharedLocks = sharedReservationLocks(projectRoot, view)
    .filter((entry) => entry.taskId === normalizedTaskId)
    .filter((entry) => !localLocks.some((local) => local.agentName === entry.agentName));
  const locks = [...localLocks, ...sharedLocks];
  const ownCardPresent = taskCards.length > 0 || taskStoreCount > 0;
  const remoteSources = (view.sources.get(normalizedTaskId) || [])
    // A card committed in this worktree also shows up on its own branch; only
    // count unmerged sources when this worktree holds no local copy of the id.
    .filter((source) => !(ownCardPresent && source.kind === 'unmerged-commit'));

  return {
    taskId: normalizedTaskId,
    occupied: taskCards.length > 0 || taskStoreCount > 0 || locks.length > 0 || remoteSources.length > 0,
    taskCards,
    taskStoreCount,
    locks,
    remoteSources,
    remoteChecked: view.enabled,
    warnings: view.warnings,
  };
}

function formatTaskIdInspection(inspection) {
  const parts = [];
  if (inspection.taskCards.length > 0) {
    parts.push(`task card: ${inspection.taskCards.join(', ')}`);
  }
  if (inspection.taskStoreCount > 0) {
    parts.push(`tasks-atm entries: ${inspection.taskStoreCount}`);
  }
  if (inspection.locks.length > 0) {
    parts.push(`locks: ${inspection.locks.map((entry) => {
      const suffix = entry.reservationOnly ? ' (reservation)' : '';
      return `${entry.agentName || 'unknown'}@${entry.lockedAt || 'unknown'}${suffix}`;
    }).join(', ')}`);
  }
  if (Array.isArray(inspection.remoteSources) && inspection.remoteSources.length > 0) {
    parts.push(`remote: ${inspection.remoteSources.map((source) => `${source.kind} ${source.detail}`).join(', ')}`);
  }
  return parts.join(' | ');
}

function previewNextTaskId(projectRoot = projectConfig.ROOT, prefix, options = {}) {
  const normalizedPrefix = normalizeTaskId(prefix);
  if (!normalizedPrefix) {
    throw new Error('task id prefix is required');
  }

  const matcher = new RegExp(`^${escapeRegExp(normalizedPrefix)}-(\\d+)$`);
  let maxSerial = 0;
  for (const occupiedTaskId of collectOccupiedTaskIds(projectRoot, { ...options, prefix: normalizedPrefix })) {
    const match = occupiedTaskId.match(matcher);
    if (!match) {
      continue;
    }
    const serial = Number.parseInt(match[1], 10);
    if (Number.isFinite(serial) && serial > maxSerial) {
      maxSerial = serial;
    }
  }

  return `${normalizedPrefix}-${String(maxSerial + 1).padStart(4, '0')}`;
}

function acquireTaskIdFence(projectRoot, prefix, agentName) {
  const fenceData = {
    prefix: normalizeTaskId(prefix),
    agentName: String(agentName || '').trim(),
    acquiredAt: new Date().toISOString(),
    pid: process.pid,
  };

  try {
    return lockStore.acquireFence(storeFor(projectRoot), fenceData);
  } catch (error) {
    if (!error || error.code !== 'EEXIST') throw error;
    const existing = error.holder;
    const busyError = new Error(existing
      ? `task id reservation busy: ${existing.prefix || existing.taskId || 'unknown'} / ${existing.agentName || 'unknown'} 正在保留新卡號（${error.fencePath}）`
      : `task id reservation busy: 另一個 agent 正在保留新卡號（${error.fencePath}）`);
    busyError.code = 'TASK_ID_RESERVATION_BUSY';
    busyError.fence = existing;
    throw busyError;
  }
}

function taskLockPath(projectRoot, taskId) {
  return lockStore.lockPathFor(storeFor(projectRoot), normalizeTaskId(taskId));
}

function writeJsonFile(filePath, data, options = {}) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, {
    encoding: 'utf8',
    flag: options.flag || 'w',
  });
}

function hasOnlyOwnReservation(inspection, agentName) {
  const normalizedAgentName = String(agentName || '').trim();
  return inspection.taskCards.length === 0
    && inspection.taskStoreCount === 0
    && (inspection.remoteSources || []).length === 0
    && inspection.locks.length > 0
    && inspection.locks.every((entry) => entry.agentName === normalizedAgentName && entry.reservationOnly);
}

function reserveTaskIdWithActiveFence(projectRoot, taskId, agentName, options = {}) {
  const normalizedTaskId = normalizeTaskId(taskId);
  const normalizedAgentName = String(agentName || '').trim();
  const prefix = normalizeTaskId(options.prefix) || taskIdPrefix(normalizedTaskId);
  const inspection = inspectTaskId(projectRoot, normalizedTaskId, options);
  if (hasOnlyOwnReservation(inspection, normalizedAgentName)) {
    let reusedWarning = '';
    if (!options.dryRun) {
      reusedWarning = claimSharedReservation(projectRoot, normalizedTaskId, normalizedAgentName, inspection, prefix, options);
    }
    return {
      taskId: normalizedTaskId,
      prefix: normalizeTaskId(options.prefix),
      agentName: normalizedAgentName,
      dryRun: Boolean(options.dryRun),
      reused: true,
      ...(reusedWarning ? { crossCloneWarning: reusedWarning } : {}),
    };
  }
  if (inspection.occupied) {
    throw buildCollisionError(projectRoot, normalizedTaskId, prefix, inspection, options);
  }

  let crossCloneWarning = '';
  if (!options.dryRun) {
    crossCloneWarning = claimSharedReservation(projectRoot, normalizedTaskId, normalizedAgentName, inspection, prefix, options);
    const now = new Date().toISOString();
    const lockData = {
      taskId: normalizedTaskId,
      agentName: normalizedAgentName,
      lockedAt: now,
      files: [],
      scopeFingerprint: '',
      scopeFingerprintVersion: 'scope-fingerprint/v1',
      scopeSnapshotAt: now,
      reservationOnly: true,
      reservationPrefix: normalizeTaskId(options.prefix),
    };
    const store = storeFor(projectRoot);
    // An expired reservation-only lock file for this id is dead: clear it so
    // the id can be re-reserved instead of failing on EEXIST.
    for (const record of lockStore.findLocks(store, normalizedTaskId)) {
      if (record.scope !== 'foreign' && lockStore.isStaleReservation(record.data)) {
        // The only silent lock deletion: leave an audit trail before removing it.
        appendTaskLockTrace({
          command: 'expire-reservation',
          outcome: 'success',
          taskId: normalizedTaskId,
          agentName: record.data.agentName || '',
          lockedAt: record.data.lockedAt || '',
          lockPath: String(record.path).replace(/\\/g, '/'),
          reason: 'stale-reservation-reused',
          reassignedTo: normalizedAgentName,
        }, { repositoryRoot: projectRoot, taskLockDir: store.ownDir, tracePath: process.env.TASK_LOCK_TRACE_JSONL || '' });
        fs.unlinkSync(record.path);
      }
    }
    const lockPath = taskLockPath(projectRoot, normalizedTaskId);
    writeJsonFile(lockPath, { ...lockData, ...lockStore.worktreeTag(store, lockPath) }, { flag: 'wx' });
  }

  return {
    taskId: normalizedTaskId,
    prefix: normalizeTaskId(options.prefix),
    agentName: normalizedAgentName,
    dryRun: Boolean(options.dryRun),
    reused: false,
    ...(crossCloneWarning ? { crossCloneWarning } : {}),
  };
}

function buildCollisionError(projectRoot, taskId, prefix, inspection, options = {}) {
  let suggestedTaskId = '';
  try {
    suggestedTaskId = prefix ? previewNextTaskId(projectRoot, prefix, options) : '';
  } catch {
    suggestedTaskId = '';
  }
  const hint = suggestedTaskId
    ? ` 下一個可用卡號：${suggestedTaskId}（\`task-lock.js reserve ${prefix}\` 或 \`task-card-opener --next-id-prefix ${prefix}\` 會直接保留它）`
    : '';
  const error = new Error(`task id reservation collision for "${taskId}": ${formatTaskIdInspection(inspection)}.${hint}`);
  error.code = 'TASK_ID_COLLISION';
  error.taskId = taskId;
  error.suggestedTaskId = suggestedTaskId;
  error.inspection = inspection;
  return error;
}

function claimSharedReservation(projectRoot, taskId, agentName, inspection, prefix, options = {}) {
  if (!inspection.remoteChecked) {
    return '';
  }
  const view = remoteView(projectRoot, prefix, options);
  const landedIds = new Set();
  for (const [id, sources] of view.sources) {
    if (sources.some((source) => source.kind === 'base-ref')) landedIds.add(id);
  }
  const outcome = remoteOccupancy.recordSharedReservation(projectRoot, { taskId, agentName }, undefined, { landedIds });
  if (!outcome.ok) {
    const holder = outcome.holder || {};
    const raced = {
      ...inspection,
      occupied: true,
      locks: [...inspection.locks, {
        taskId,
        agentName: `${holder.agentName || 'unknown'} (worktree ${holder.worktree || 'unknown'})`,
        lockedAt: holder.reservedAt || '',
        reservationOnly: true,
        shared: true,
      }],
    };
    throw buildCollisionError(projectRoot, taskId, prefix, raced, { ...options, noCache: true });
  }
  if (outcome.warning && !options.quiet) {
    process.stderr.write(`[task-id] WARNING: ${taskId}: ${outcome.warning}\n`);
  }
  return outcome.warning || '';
}

function reserveTaskId(projectRoot = projectConfig.ROOT, taskId, agentName, options = {}) {
  const normalizedTaskId = normalizeTaskId(taskId);
  const normalizedAgentName = String(agentName || '').trim();
  if (!normalizedTaskId) {
    throw new Error('task id is required');
  }
  if (!normalizedAgentName) {
    throw new Error('agent name is required to reserve task id');
  }

  const prefix = normalizeTaskId(options.prefix || normalizedTaskId.replace(/-\d+$/, ''));
  const fencePath = acquireTaskIdFence(projectRoot, prefix || normalizedTaskId, normalizedAgentName);
  try {
    return reserveTaskIdWithActiveFence(projectRoot, normalizedTaskId, normalizedAgentName, {
      ...options,
      prefix,
    });
  } finally {
    lockStore.releaseFence(fencePath);
  }
}

/**
 * Release the worktree-local reservation lock. The shared ledger entry is kept
 * (it protects an uncommitted card from other worktrees until it lands on the
 * base ref or the TTL expires) unless options.dropShared is set, e.g. when card
 * creation failed and the id is genuinely abandoned.
 */
function releaseReservedTaskId(projectRoot = projectConfig.ROOT, taskId, agentName, options = {}) {
  const normalizedTaskId = normalizeTaskId(taskId);
  const normalizedAgentName = String(agentName || '').trim();
  if (!normalizedTaskId || !normalizedAgentName) {
    return false;
  }
  if (options.dropShared) {
    try {
      remoteOccupancy.dropSharedReservation(projectRoot, { taskId: normalizedTaskId, agentName: normalizedAgentName });
    } catch {
      // best effort only
    }
  }
  const lockPath = taskLockPath(projectRoot, normalizedTaskId);
  if (!fs.existsSync(lockPath)) {
    return false;
  }
  const data = readJson(lockPath);
  if (normalizeTaskId(data.taskId) !== normalizedTaskId || String(data.agentName || '').trim() !== normalizedAgentName || !data.reservationOnly
    || lockStore.isOtherWorktree(data, projectRoot)) {
    return false;
  }
  fs.unlinkSync(lockPath);
  return true;
}

function reserveNextTaskId(projectRoot = projectConfig.ROOT, prefix, agentName, options = {}) {
  const normalizedPrefix = normalizeTaskId(prefix);
  const normalizedAgentName = String(agentName || '').trim();
  if (!normalizedPrefix) {
    throw new Error('task id prefix is required');
  }
  if (!normalizedAgentName) {
    throw new Error('agent name is required to reserve task id');
  }

  const fencePath = acquireTaskIdFence(projectRoot, normalizedPrefix, normalizedAgentName);
  try {
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taskId = previewNextTaskId(projectRoot, normalizedPrefix, { ...options, noCache: attempt > 0 || options.noCache });
      try {
        return reserveTaskIdWithActiveFence(projectRoot, taskId, normalizedAgentName, {
          ...options,
          prefix: normalizedPrefix,
        });
      } catch (error) {
        if (!error || error.code !== 'TASK_ID_COLLISION') throw error;
        lastError = error;
      }
    }
    throw lastError;
  } finally {
    lockStore.releaseFence(fencePath);
  }
}

/**
 * Throw TASK_ID_COLLISION when taskId is already occupied (card, ledger entry,
 * lock or remote source) by anything other than agentName's own reservation.
 * Read-only: creates no lock file and no ledger entry.
 */
function assertTaskIdFree(projectRoot = projectConfig.ROOT, taskId, agentName, options = {}) {
  const normalizedTaskId = normalizeTaskId(taskId);
  const inspection = inspectTaskId(projectRoot, normalizedTaskId, options);
  if (inspection.occupied && !hasOnlyOwnReservation(inspection, String(agentName || '').trim())) {
    throw buildCollisionError(projectRoot, normalizedTaskId, taskIdPrefix(normalizedTaskId), inspection, options);
  }
  return inspection;
}

/**
 * Broker-style exact reservation: reserve taskId when it is free, otherwise
 * reserve the next free id under the same prefix and report the reassignment
 * instead of refusing.
 */
function reserveTaskIdOrNext(projectRoot = projectConfig.ROOT, taskId, agentName, options = {}) {
  try {
    return { ...reserveTaskId(projectRoot, taskId, agentName, options), requestedTaskId: normalizeTaskId(taskId), reassigned: false };
  } catch (error) {
    if (!error || error.code !== 'TASK_ID_COLLISION') throw error;
    const next = reserveNextTaskId(projectRoot, taskIdPrefix(taskId), agentName, { ...options, noCache: true });
    return {
      ...next,
      requestedTaskId: normalizeTaskId(taskId),
      reassigned: true,
      collision: error.message,
    };
  }
}

module.exports = {
  TASK_CARD_DIR_REL,
  assertTaskIdFree,
  LOCK_DIR_REL,
  collectOccupiedTaskIds,
  formatTaskIdInspection,
  inspectTaskId,
  listTaskCardIds,
  listTaskLocks,
  listTasksAtmIds,
  previewNextTaskId,
  releaseReservedTaskId,
  reserveNextTaskId,
  reserveTaskId,
  reserveTaskIdOrNext,
  taskIdPrefix,
};
