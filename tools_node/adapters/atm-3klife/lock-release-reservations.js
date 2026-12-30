'use strict';

/**
 * task-lock release-reservations: batch release of abandoned reservation-only
 * locks (PROG-2-11024).
 *
 *   node tools_node/task-lock.js release-reservations --prefix PROG-2
 *     [--older-than 72h] [--owner <name>] [--ids a,b | --from-file f]
 *     [--apply --confirm <planHash>] [--actor <human-name>] [--root <repo>]
 *
 * Default is a read-only dry-run that prints a classification table and a
 * planHash. --apply requires --confirm <planHash>. There is no --force: any
 * live signal (card, branch/PR/worktree, trace lock, files, promotion, age)
 * refuses the release with a reason code.
 *
 * This module lives next to lock-adapter.js (which is over its line budget)
 * and only uses the adapter's public API plus the shared occupancy helpers.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { findTaskCardPath } = require('../../lib/task-card-paths');
const { listTasksAtmIds } = require('../../lib/task-id-guard');
const remoteOccupancy = require('../../lib/task-id-remote-occupancy');
const lockStore = require('../../lib/task-lock-store');

const DEFAULT_OLDER_THAN_MS = 72 * 3600 * 1000;
const BENIGN_TRACE_COMMANDS = new Set(['reserve', 'check', 'release-reservation']);
const AUDIT_DIR_NAME = 'release-audit';

const USAGE = 'Usage: task-lock.js release-reservations --prefix <PREFIX> [--older-than 72h] [--owner <name>] '
  + '[--ids a,b | --from-file <file>] [--apply --confirm <planHash>] [--actor <human-name>] [--root <repo>]';

function parseDuration(text) {
  const match = /^(\d+(?:\.\d+)?)(m|h|d)$/i.exec(String(text || '').trim());
  if (!match) return null;
  const unit = { m: 60e3, h: 3600e3, d: 86400e3 }[match[2].toLowerCase()];
  return Number(match[1]) * unit;
}

function parseArgs(args) {
  const out = { apply: false };
  const valueFlags = ['prefix', 'older-than', 'owner', 'ids', 'from-file', 'confirm', 'actor', 'root'];
  for (let i = 0; i < args.length; i += 1) {
    const token = String(args[i]);
    if (!token.startsWith('--')) return { error: `unexpected argument "${token}"` };
    const name = token.slice(2);
    if (name === 'apply') { out.apply = true; continue; }
    if (name === 'fetch') { out.fetch = true; continue; }
    if (!valueFlags.includes(name)) return { error: `unknown option "${token}" (there is no --force)` };
    const value = args[i + 1];
    if (value === undefined || String(value).startsWith('--')) return { error: `option ${token} needs a value` };
    out[name] = String(value);
    i += 1;
  }
  if (!out.prefix) return { error: '--prefix is required' };
  if (out['older-than'] !== undefined && parseDuration(out['older-than']) === null) {
    return { error: `invalid --older-than "${out['older-than']}" (use e.g. 72h, 30m, 3d)` };
  }
  return out;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function readTrace(tracePaths) {
  const byTask = new Map();
  const byAgent = new Map();
  const text = tracePaths.map((tracePath) => {
    try { return fs.readFileSync(tracePath, 'utf8'); } catch { return ''; }
  }).join('\n');
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (!event || typeof event !== 'object') continue;
    const taskId = String(event.taskId || '').trim();
    if (taskId) {
      if (!byTask.has(taskId)) byTask.set(taskId, []);
      byTask.get(taskId).push(event);
    }
    const agent = String(event.agentName || '').trim().toLowerCase();
    if (agent && event.command !== 'release-reservation') {
      const at = Date.parse(event.timestamp || '');
      if (Number.isFinite(at)) {
        if (!byAgent.has(`${agent}\u0000tasks`)) byAgent.set(`${agent}\u0000tasks`, []);
        byAgent.get(`${agent}\u0000tasks`).push({ taskId, at });
      }
    }
  }
  return { byTask, byAgent };
}

// A shared lock's history is spread over the traces of every worktree.
function tracePathsFor(adapter) {
  const envName = adapter.config.tracePathEnv || 'TASK_LOCK_TRACE_JSONL';
  const configured = String(process.env[envName] || '').trim();
  if (configured) return [path.resolve(adapter.projectRoot, configured)];
  return [adapter.lockDir, ...adapter.store().foreign.map((entry) => entry.dir)]
    .map((dir) => path.resolve(adapter.projectRoot, dir, 'task-lock-trace.jsonl'));
}

// Other worktrees' legacy locks are never released from here, but they count
// as owner activity.
function activityLocks(adapter, locks) {
  const foreign = lockStore.listLocks(adapter.store(), { skipBroken: true }).filter((record) => record.scope === 'foreign');
  return [...locks.values(), ...foreign];
}

function readLockFiles(adapter) {
  const locks = new Map();
  const store = adapter.store();
  const files = new Map();
  for (const dir of [store.writeDir, store.ownDir]) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names.filter((entry) => entry.endsWith('.lock.json'))) {
      if (!files.has(name)) files.set(name, path.join(dir, name));
    }
  }
  for (const [name, filePath] of Array.from(files).sort((a, b) => a[0].localeCompare(b[0]))) {
    const taskIdFromName = name.replace(/\.lock\.json$/, '');
    try {
      const raw = fs.readFileSync(filePath);
      const data = JSON.parse(raw.toString('utf8'));
      locks.set(taskIdFromName, { taskId: taskIdFromName, path: filePath, raw, sha: sha256(raw), data });
    } catch (error) {
      locks.set(taskIdFromName, { taskId: taskIdFromName, path: filePath, raw: null, sha: '', data: null, parseError: String(error.message || error) });
    }
  }
  return locks;
}

function hasLocalCard(adapter, taskId) {
  const rel = path.relative(adapter.projectRoot, adapter.taskCardDir).replace(/\\/g, '/');
  if (findTaskCardPath(adapter.projectRoot, taskId, rel)) return 'card file';
  try {
    if (listTasksAtmIds(adapter.projectRoot).includes(taskId)) return 'docs/tasks shard';
  } catch { /* store unreadable: remote scan still applies */ }
  return '';
}

function formatAge(ms) {
  if (!Number.isFinite(ms)) return '?';
  const hours = ms / 3600e3;
  return hours >= 48 ? `${(hours / 24).toFixed(1)}d` : `${hours.toFixed(1)}h`;
}

/**
 * Classify one lock. Pure function of its inputs so apply can re-run it under
 * the fence on freshly read state.
 */
function classify(entry, ctx) {
  const codes = [];
  const reasons = [];
  const add = (code, reason) => { codes.push(code); reasons.push(`${code}: ${reason}`); };
  const taskId = entry.taskId;
  const data = entry.data;
  if (!data) {
    add('CORRUPT_LOCK', entry.parseError || 'unreadable lock file');
    return { taskId, owner: '', lockedAt: '', status: 'refused', codes, reasons, signals: {} };
  }
  const owner = String(data.agentName || '').trim();
  const lockedAt = String(data.lockedAt || '').trim();
  const lockedMs = Date.parse(lockedAt);
  const ageMs = Number.isFinite(lockedMs) ? ctx.now - lockedMs : NaN;
  const files = Array.isArray(data.files) ? data.files : [];
  const events = ctx.trace.byTask.get(taskId) || [];
  const signals = {
    reservationOnly: data.reservationOnly === true,
    fileCount: files.length,
    scopeFingerprint: Boolean(String(data.scopeFingerprint || '').trim()),
    ageMs: Number.isFinite(ageMs) ? ageMs : null,
    traceCommands: Array.from(new Set(events.map((event) => event.command))).sort(),
    hadCheckEvent: events.some((event) => event.command === 'check'),
    cardSignal: '',
    remoteSources: [],
    ledgerHolders: [],
  };

  if (data.reservationOnly !== true) add('PROMOTED', 'lock is no longer reservation-only');
  if (lockStore.isOtherWorktree(data, ctx.projectRoot) && fs.existsSync(data.worktree)) {
    add('OTHER_WORKTREE', `reserved from ${data.worktree}; release it from there`);
  }
  if (files.length > 0 || signals.scopeFingerprint) add('FILES_PRESENT', 'lock carries files or a scopeFingerprint');
  if (!Number.isFinite(ageMs)) add('TOO_RECENT', 'lockedAt is missing or unparseable');
  else if (ageMs < ctx.olderThanMs) add('TOO_RECENT', `age ${formatAge(ageMs)} < threshold ${formatAge(ctx.olderThanMs)}`);
  const badCommands = signals.traceCommands.filter((command) => !BENIGN_TRACE_COMMANDS.has(command));
  if (badCommands.length > 0) add('HAS_TRACE_LOCK', `trace has ${badCommands.join(',')} event(s)`);

  const localCard = ctx.hasLocalCard(taskId);
  if (localCard) { signals.cardSignal = localCard; add('HAS_CARD', `${localCard} exists`); }
  const sources = ctx.occupancy.sources.get(taskId) || [];
  signals.remoteSources = sources.map((source) => `${source.kind} ${source.detail}`);
  if (sources.some((source) => source.kind === 'base-ref')) {
    add('HAS_CARD', `on ${ctx.occupancy.baseRef || 'base ref'}: ${sources.filter((s) => s.kind === 'base-ref').map((s) => s.detail).join('; ')}`);
  }
  const branchSources = sources.filter((source) => source.kind !== 'base-ref');
  if (branchSources.length > 0) add('HAS_BRANCH', branchSources.map((s) => `${s.kind} ${s.detail}`).join('; '));
  for (const holder of ctx.occupancy.reservations.filter((r) => r.taskId === taskId)) {
    const own = holder.agentName === owner && remoteOccupancy.sameWorktree(holder, ctx.projectRoot);
    if (!own) {
      signals.ledgerHolders.push(`${holder.agentName}@${holder.worktree}`);
      add('HAS_BRANCH', `shared ledger holder ${holder.agentName} (worktree ${holder.worktree})`);
    }
  }
  if (ctx.remoteUnverified) add('REMOTE_UNVERIFIED', ctx.remoteUnverified);

  if (codes.length > 0) return { taskId, owner, lockedAt, status: 'refused', codes, reasons, signals };

  // Consent gates: releasable only with a human actor.
  const consent = [];
  if (!ctx.config.isRecognizedAgentName(owner)) {
    consent.push(`owner "${owner}" is not an AI-style agent name`);
  }
  const ownerKey = owner.toLowerCase();
  const recentOther = ctx.locks.some((other) => other.taskId !== taskId && other.data
    && String(other.data.agentName || '').trim().toLowerCase() === ownerKey
    && !(ctx.now - Date.parse(other.data.lockedAt || '') >= ctx.olderThanMs));
  const recentTrace = (ctx.trace.byAgent.get(`${ownerKey}\u0000tasks`) || [])
    .some((item) => item.taskId !== taskId && ctx.now - item.at < ctx.olderThanMs);
  if (recentOther || recentTrace) consent.push(`owner "${owner}" has other recently-active locks or trace activity`);
  if (consent.length > 0) {
    if (ctx.actorIsHuman) {
      return { taskId, owner, lockedAt, status: 'releasable', override: true, codes: [], reasons: consent.map((c) => `OVERRIDE: ${c}`), signals };
    }
    return { taskId, owner, lockedAt, status: 'needs-consent', codes: ['NEEDS_CONSENT'], reasons: consent.map((c) => `NEEDS_CONSENT: ${c}`), signals };
  }
  return { taskId, owner, lockedAt, status: 'releasable', override: false, codes: [], reasons: [], signals };
}

function computePlanHash(rows, locks) {
  const items = rows.filter((row) => row.status === 'releasable').map((row) => ({
    taskId: row.taskId,
    lockedAt: row.lockedAt,
    sha: (locks.get(row.taskId) || {}).sha || '',
  })).sort((a, b) => a.taskId.localeCompare(b.taskId));
  return sha256(JSON.stringify(items));
}

function buildPlan(adapter, options, deps = {}) {
  const now = Number(options.now) || Date.now();
  const olderThanMs = options.olderThanMs;
  const locks = readLockFiles(adapter);
  const trace = readTrace(tracePathsFor(adapter));
  const prefixDash = `${options.prefix}-`;
  const explicit = new Set(options.ids || []);
  const ownerFilter = options.owner ? options.owner.toLowerCase() : '';

  const candidates = [];
  const skippedNonReservation = [];
  const missing = [];
  for (const entry of locks.values()) {
    if (!entry.taskId.startsWith(prefixDash)) continue;
    const isReservation = entry.data && entry.data.reservationOnly === true;
    if (explicit.size > 0 ? !explicit.has(entry.taskId) : false) continue;
    if (explicit.size === 0 && entry.data && !isReservation) { skippedNonReservation.push(entry.taskId); continue; }
    if (ownerFilter && String((entry.data || {}).agentName || '').trim().toLowerCase() !== ownerFilter) continue;
    candidates.push(entry);
  }
  for (const id of explicit) if (!locks.has(id)) missing.push(id);
  candidates.sort((a, b) => a.taskId.localeCompare(b.taskId, 'en', { numeric: true }));

  const collect = deps.collectRemoteOccupancy || remoteOccupancy.collectRemoteOccupancy;
  const occupancy = candidates.length > 0
    ? collect(adapter.projectRoot, options.prefix, { noCache: true, skipFetch: !options.fetch })
    : { enabled: true, baseRef: 'n/a', sources: new Map(), reservations: [], warnings: [] };
  let remoteUnverified = '';
  if (!occupancy.enabled) remoteUnverified = 'remote/branch occupancy scan disabled (not a git toplevel or TASK_ID_REMOTE_CHECK=0)';
  else if (!occupancy.baseRef) remoteUnverified = 'base ref unavailable; branch/card scan incomplete';
  else if ((occupancy.warnings || []).some((w) => /unavailable|failed/.test(w))) remoteUnverified = `scan warnings: ${occupancy.warnings.join(' | ')}`;

  const ctx = {
    now, olderThanMs, trace, occupancy, remoteUnverified,
    actorIsHuman: options.actorIsHuman,
    config: adapter.config,
    projectRoot: adapter.projectRoot,
    locks: activityLocks(adapter, locks),
    hasLocalCard: (taskId) => hasLocalCard(adapter, taskId),
  };
  const rows = candidates.map((entry) => classify(entry, ctx));
  return {
    rows, locks, ctx, missing, skippedNonReservation, occupancy,
    planHash: computePlanHash(rows, locks),
  };
}

function printPlan(plan, options, log) {
  const { rows } = plan;
  log(`release-reservations plan  prefix=${options.prefix}  older-than=${formatAge(options.olderThanMs)}  actor=${options.actor || '(ai default)'}${options.actorIsHuman ? ' [human override]' : ''}`);
  log(`remote scan: ${plan.occupancy.enabled ? `baseRef=${plan.occupancy.baseRef || 'none'}${options.fetch || options.apply ? '' : ' (no fetch in dry-run)'}` : 'DISABLED'}`);
  for (const warning of plan.occupancy.warnings || []) log(`  warning: ${warning}`);
  log('');
  log('taskId\towner\tlockedAt\tage\tstatus\tcodes\tflags');
  for (const row of rows) {
    const age = row.signals.ageMs === null || row.signals.ageMs === undefined ? '?' : formatAge(row.signals.ageMs);
    const flags = [row.signals.hadCheckEvent ? 'had-check' : '', row.override ? 'override' : ''].filter(Boolean).join(',');
    log([row.taskId, row.owner || '-', row.lockedAt || '-', age, row.status.toUpperCase(), row.codes.join(',') || '-', flags || '-'].join('\t'));
  }
  const releasable = rows.filter((row) => row.status === 'releasable');
  const consent = rows.filter((row) => row.status === 'needs-consent');
  const refused = rows.filter((row) => row.status === 'refused');
  log('');
  log(`summary: releasable=${releasable.length} needs-consent=${consent.length} refused=${refused.length}`
    + (plan.skippedNonReservation.length ? ` (non-reservation locks ignored: ${plan.skippedNonReservation.length})` : ''));
  const byCode = {};
  for (const row of refused) for (const code of row.codes) byCode[code] = (byCode[code] || 0) + 1;
  if (Object.keys(byCode).length > 0) log(`refusals by code: ${Object.entries(byCode).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  for (const id of plan.missing) log(`  note: ${id} has no lock file (already released?)`);
  for (const row of refused) log(`  refused ${row.taskId}: ${row.reasons.join(' ; ')}`);
  for (const row of consent) log(`  needs-consent ${row.taskId}: ${row.reasons.join(' ; ')} (re-run with a human --actor to release)`);

  const checked = releasable.filter((row) => row.signals.hadCheckEvent).map((row) => row.taskId);
  if (checked.length > 0) log(`\ncards that had a check event (someone looked at them; review before release): ${checked.join(', ')}`);

  const groups = new Map();
  for (const row of releasable) {
    if (!groups.has(row.owner)) groups.set(row.owner, []);
    groups.get(row.owner).push(row.taskId);
  }
  if (groups.size > 0) {
    log('\nnotification list (paste-ready, grouped by agentName):');
    for (const [owner, ids] of Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      log(`- ${owner} (${ids.length}): ${ids.join(', ')}`);
    }
  }
  log(`\nplanHash: ${plan.planHash}`);
  if (!options.apply) log(`dry-run only. To apply: add --apply --confirm ${plan.planHash}`);
}

function timestampForFile(now) {
  return new Date(now).toISOString().replace(/[:.]/g, '-');
}

// How long apply waits for another agent's lock fence before giving up (policy data).
function fenceWaitMs(options) {
  const explicit = Number(options.fenceWaitMs);
  if (Number.isFinite(explicit) && explicit >= 0) return explicit;
  const configured = Number(remoteOccupancy.DEFAULT_POLICY.releaseReservationsFenceWaitMs);
  return Number.isFinite(configured) && configured >= 0 ? configured : 60000;
}

function applyPlan(adapter, plan, options, deps, log, errLog) {
  const releasable = plan.rows.filter((row) => row.status === 'releasable');
  const actor = options.actor || adapter.getDefaultAgentName() || 'unknown';
  const results = [];
  if (releasable.length === 0) {
    log('nothing to release.');
    return { results, code: 0 };
  }
  const now = Number(options.now) || Date.now();
  const auditDir = path.join(adapter.lockDir, AUDIT_DIR_NAME);
  const auditPath = path.join(auditDir, `${timestampForFile(now)}.json`);
  const audit = {
    schema: 'task-lock-release-audit/v1',
    actor,
    actorIsHuman: Boolean(options.actorIsHuman),
    planHash: plan.planHash,
    prefix: options.prefix,
    olderThanMs: options.olderThanMs,
    appliedAt: new Date(now).toISOString(),
    entries: releasable.map((row) => ({
      taskId: row.taskId,
      agentName: row.owner,
      lockedAt: row.lockedAt,
      lockFileName: `${row.taskId}.lock.json`,
      originalLockRaw: plan.locks.get(row.taskId).raw.toString('utf8'),
      originalLock: plan.locks.get(row.taskId).data,
      signals: row.signals,
      override: Boolean(row.override),
      result: 'pending',
    })),
  };
  const writeAudit = () => fs.writeFileSync(auditPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
  fs.mkdirSync(auditDir, { recursive: true });
  writeAudit();

  let fence;
  try {
    fence = adapter.acquireLockFence('release-reservations', actor, [], { waitMs: fenceWaitMs(options) });
  } catch (error) {
    for (const entry of audit.entries) entry.result = 'ABORTED_FENCE_BUSY';
    writeAudit();
    errLog(error instanceof Error ? error.message : String(error));
    errLog(`release-reservations: could not take the lock fence within ${Math.round(fenceWaitMs(options) / 1000)}s; 0 of ${releasable.length} reservations released (plan and approval unchanged). Please rerun later.`);
    return { results, code: 1 };
  }
  let failures = 0;
  try {
    for (const row of releasable) {
      const auditEntry = audit.entries.find((entry) => entry.taskId === row.taskId);
      let result = 'RELEASED';
      let sharedReleased = false;
      try {
        if (deps.afterPlan) deps.afterPlan(row.taskId, adapter);
        const lockPath = adapter.lockPath(row.taskId);
        const fresh = readLockFiles(adapter).get(row.taskId);
        if (!fresh || !fs.existsSync(lockPath)) {
          result = 'ALREADY_RELEASED';
        } else if (!fresh.data) {
          result = 'SKIPPED_CHANGED';
        } else if (fresh.data.reservationOnly !== true) {
          result = 'SKIPPED_PROMOTED';
        } else if (fresh.sha !== plan.locks.get(row.taskId).sha) {
          result = 'SKIPPED_CHANGED';
        } else {
          const reCtx = Object.assign({}, plan.ctx, {
            locks: activityLocks(adapter, readLockFiles(adapter)),
            trace: readTrace(tracePathsFor(adapter)),
          });
          const again = classify(fresh, reCtx);
          if (again.status !== 'releasable') {
            result = `SKIPPED_${again.codes[0] || 'INELIGIBLE'}`;
          } else {
            fs.unlinkSync(lockPath);
            sharedReleased = Boolean(remoteOccupancy.dropSharedReservation(adapter.projectRoot, { taskId: row.taskId, agentName: row.owner }));
            adapter.appendTrace({
              command: 'release-reservation',
              outcome: 'success',
              taskId: row.taskId,
              actor,
              agentName: row.owner,
              lockedAt: row.lockedAt,
              planHash: plan.planHash,
              lockPath: adapter.normalizeRel(lockPath),
              signals: row.signals,
              humanOverride: Boolean(row.override),
              sharedReleased,
              auditSnapshot: adapter.normalizeRel(auditPath),
            });
          }
        }
      } catch (error) {
        result = `ERROR: ${error instanceof Error ? error.message : String(error)}`;
        failures += 1;
      }
      auditEntry.result = result;
      auditEntry.sharedReleased = sharedReleased;
      results.push({ taskId: row.taskId, result, sharedReleased });
      writeAudit();
      log(`${row.taskId}\t${result}${sharedReleased ? '\t(shared ledger dropped)' : ''}`);
    }
  } finally {
    adapter.releaseLockFence(fence);
  }
  log(`audit snapshot: ${adapter.normalizeRel(auditPath)}`);
  return { results, code: failures > 0 ? 1 : 0 };
}

function resolveAdapter(adapter, rootArg) {
  if (!rootArg) return adapter;
  const { LockAdapter } = require('./lock-adapter');
  const root = path.resolve(rootArg);
  return new LockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
}

function main(args, adapter, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const errLog = deps.errLog || ((line) => console.error(line));
  const parsed = parseArgs(Array.isArray(args) ? args : []);
  if (parsed.error) {
    errLog(`release-reservations: ${parsed.error}`);
    errLog(USAGE);
    return 1;
  }
  const active = resolveAdapter(adapter, parsed.root);
  const actor = parsed.actor || '';
  const actorIsHuman = Boolean(actor) && active.config.isHumanOverrideAgentName(actor);
  const olderThanMs = parsed['older-than'] !== undefined ? parseDuration(parsed['older-than']) : DEFAULT_OLDER_THAN_MS;
  if (olderThanMs < DEFAULT_OLDER_THAN_MS && !actorIsHuman) {
    errLog(`release-reservations: --older-than below ${formatAge(DEFAULT_OLDER_THAN_MS)} needs a human --actor (AI agents cannot shorten the expiry)`);
    return 1;
  }
  let ids = [];
  if (parsed.ids) ids.push(...parsed.ids.split(','));
  if (parsed['from-file']) {
    try {
      ids.push(...fs.readFileSync(path.resolve(parsed['from-file']), 'utf8').split(/[\s,]+/));
    } catch (error) {
      errLog(`release-reservations: cannot read --from-file: ${error.message}`);
      return 1;
    }
  }
  ids = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  const foreign = ids.filter((id) => !id.startsWith(`${parsed.prefix}-`));
  if (foreign.length > 0) {
    errLog(`release-reservations: ids outside prefix ${parsed.prefix}: ${foreign.join(', ')}`);
    return 1;
  }
  const options = {
    prefix: parsed.prefix, owner: parsed.owner || '', ids, olderThanMs, actor, actorIsHuman,
    apply: parsed.apply, fetch: Boolean(parsed.fetch) || parsed.apply, now: deps.now,
  };

  const plan = buildPlan(active, options, deps);
  printPlan(plan, options, log);
  if (!parsed.apply) return 0;

  if (!parsed.confirm) {
    errLog('release-reservations: --apply requires --confirm <planHash> (run the dry-run first)');
    return 1;
  }
  if (parsed.confirm !== plan.planHash) {
    errLog(`release-reservations: planHash mismatch (confirm ${parsed.confirm} != current ${plan.planHash}); state changed or wrong hash, nothing released`);
    return 1;
  }
  log('\napplying...');
  return applyPlan(active, plan, options, deps, log, errLog).code;
}

module.exports = {
  AUDIT_DIR_NAME,
  DEFAULT_OLDER_THAN_MS,
  buildPlan,
  classify,
  main,
  parseArgs,
  parseDuration,
};
