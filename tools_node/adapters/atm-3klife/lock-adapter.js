'use strict';

const fs = require('fs');
const path = require('path');
const handoffDiff = require('../../lib/handoff-diff-core');
const { deriveAgentIdentity } = require('../../lib/agent-identity');
const { findTaskCardPath } = require('../../lib/task-card-paths');
const {
    formatTaskIdInspection,
    inspectTaskId,
    reserveNextTaskId,
    reserveTaskIdOrNext,
} = require('../../lib/task-id-guard');
const { dropSharedReservation } = require('../../lib/task-id-remote-occupancy');
const lockStore = require('../../lib/task-lock-store');
const { describeLockStaleness } = require('../../lib/lock-staleness');
const { conflictNextStep } = require('../../lib/stale-lock-list');
const { createLockAdapterConfig } = require('./lock-adapter-config');

// Path-segment aware overlap: equal paths, or one is a folder containing the other.
// "a/b" does not overlap "a/bc". Backslashes and trailing slashes are normalized.
// Used only for conflict matching. Fingerprint inputs are not touched.
// Case-insensitive on purpose: a false positive blocks a lock, a false negative lets two agents collide.
function normalizeScopeKey(filePath) {
    const slashed = String(filePath || '').replace(/\\/g, '/');
    const collapsed = path.posix.normalize(slashed).replace(/\/+$/, '');
    return (collapsed === '.' ? '' : collapsed).toLowerCase();
}

function scopePathsOverlap(left, right) {
    const a = normalizeScopeKey(left);
    const b = normalizeScopeKey(right);
    if (!a || !b) return false;
    return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

let yamlParser = null;
try {
    yamlParser = require('yaml');
} catch (_error) {
    yamlParser = null;
}

class LockAdapter {
    constructor(config = {}) {
        this.config = createLockAdapterConfig(config);
        this.projectRoot = this.config.projectRoot;
        this.lockDir = this.config.lockDir;
        this.taskCardDir = this.config.taskCardDir;
    }

    normalizeRel(filePath) {
        return path.relative(this.projectRoot, path.resolve(this.projectRoot, filePath)).replace(/\\/g, '/');
    }

    appendTrace(event) {
        return handoffDiff.appendTaskLockTrace(event, {
            repositoryRoot: this.projectRoot,
            taskLockDir: this.lockDir,
            tracePath: process.env[this.config.tracePathEnv || 'TASK_LOCK_TRACE_JSONL'] || '',
        });
    }

    store() {
        return lockStore.resolveStore(this.projectRoot, this.lockDir);
    }

    acquireLockFence(taskId, agentName, files = [], options = {}) {
        this.ensureLockDir();
        const fenceData = {
            taskId,
            agentName,
            files: Array.from(new Set((files || []).map((filePath) => this.normalizeRel(filePath)).filter(Boolean))),
            acquiredAt: new Date().toISOString(),
            pid: process.pid,
        };

        try {
            return lockStore.acquireFence(this.store(), fenceData, options);
        } catch (error) {
            if (!error || error.code !== 'EEXIST') {
                throw error;
            }
            const existing = error.holder;
            const busyError = new Error(existing
                ? `task-lock acquisition busy: ${existing.taskId || existing.prefix || 'unknown'} / ${existing.agentName || 'unknown'} 正在變更 task scope`
                : 'task-lock acquisition busy: 另一個 agent 正在變更 task scope');
            busyError.code = 'TASK_LOCK_BUSY';
            busyError.fence = existing;
            throw busyError;
        }
    }

    releaseLockFence(fence) {
        lockStore.releaseFence(fence);
    }

    buildScopeFingerprint(files) {
        return handoffDiff.buildScopeFingerprint(this.projectRoot, files);
    }

    getDefaultAgentSource() {
        const derived = deriveAgentIdentity({ cwd: this.projectRoot });
        const labels = { env: 'AGENT_IDENTITY 環境變數', 'claude-code-env': 'Claude Code 環境', originator: 'Codex originator', 'git-config': 'git user.name' };
        return derived && derived.ok ? (labels[derived.source] || derived.source || '') : '';
    }

    getDefaultAgentSourceKey() {
        const derived = deriveAgentIdentity({ cwd: this.projectRoot });
        return derived && derived.ok ? String(derived.source || '') : '';
    }

    getDefaultAgentName() {
        const derived = deriveAgentIdentity({ cwd: this.projectRoot });
        if (derived && derived.ok && derived.agentName) {
            return derived.agentName;
        }
        return '';
    }

    ensureLockDir() {
        if (!fs.existsSync(this.lockDir)) {
            fs.mkdirSync(this.lockDir, { recursive: true });
            const gitignorePath = path.join(this.projectRoot, '.gitignore');
            if (fs.existsSync(gitignorePath)) {
                const content = fs.readFileSync(gitignorePath, 'utf8');
                if (!content.includes('.task-locks')) {
                    fs.appendFileSync(gitignorePath, '\n# Agent task locks\n.task-locks/\n');
                }
            }
        }
    }

    lockPath(taskId) {
        return lockStore.lockPathFor(this.store(), taskId);
    }

    /**
     * Reserve a task id. A prefix (e.g. PROG-2) reserves the next free id; a
     * full id (e.g. PROG-2-9990) reserves it when free, otherwise the next free
     * id under the same prefix (broker ticket, never a bare refusal).
     */
    reserve(prefixOrTaskId, agentName) {
        const isFullId = /-\d{4,}$/.test(String(prefixOrTaskId || '').trim());
        const reservation = isFullId
            ? reserveTaskIdOrNext(this.projectRoot, prefixOrTaskId, agentName)
            : reserveNextTaskId(this.projectRoot, prefixOrTaskId, agentName);
        const lockPath = this.lockPath(reservation.taskId);
        this.appendTrace({
            command: 'reserve',
            outcome: 'success',
            taskId: reservation.taskId,
            agentName,
            lockPath: this.normalizeRel(lockPath),
            files: [],
            scopeFingerprint: '',
            scopeFingerprintVersion: 'scope-fingerprint/v1',
            conflictCount: 0,
        });
        if (reservation.reassigned) {
            console.log(`⚠️ "${reservation.requestedTaskId}" 已被占用，改保留下一個可用卡號 "${reservation.taskId}" → ${agentName}`);
            console.log(`   ${reservation.collision}`);
        } else {
            console.log(`🆔 已保留新卡號 "${reservation.taskId}" → ${agentName}`);
        }
        return reservation;
    }

    readJson(filePath) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }

    readAllLocks({ ensure = true } = {}) {
        if (ensure) this.ensureLockDir();
        return lockStore.listLocks(this.store())
            .map(({ data: parsed, path: filePath, scope, worktree }) => ({
                scope,
                worktree: String(worktree || ''),
                holderWorktree: String(parsed.worktree || '').trim(),
                taskId: String(parsed.taskId || '').trim(),
                agentName: String(parsed.agentName || '').trim(),
                lockedAt: String(parsed.lockedAt || '').trim(),
                scopeFingerprint: String(parsed.scopeFingerprint || '').trim(),
                scopeFingerprintVersion: String(parsed.scopeFingerprintVersion || '').trim(),
                reservationOnly: Boolean(parsed.reservationOnly),
                reservationPrefix: String(parsed.reservationPrefix || '').trim(),
                files: Array.from(new Set((Array.isArray(parsed.files) ? parsed.files : []).map((file) => this.normalizeRel(file)).filter(Boolean))),
                path: filePath,
            }))
            .sort((left, right) => left.taskId.localeCompare(right.taskId));
    }

    extractFrontmatter(text) {
        const lines = String(text || '').split(/\r?\n/);
        if (lines[0] !== '---') {
            return '';
        }
        const frontmatterLines = [];
        for (let index = 1; index < lines.length; index += 1) {
            if (lines[index] === '---') {
                return frontmatterLines.join('\n');
            }
            frontmatterLines.push(lines[index]);
        }
        return '';
    }

    parseSimpleFrontmatter(rawFrontmatter) {
        const parsed = {};
        for (const line of String(rawFrontmatter || '').split(/\r?\n/)) {
            const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
            if (!match) {
                continue;
            }
            parsed[match[1]] = match[2].replace(/^"|"$/g, '').trim();
        }
        return parsed;
    }

    readTaskFrontmatter(taskId) {
        const taskCardDirRel = path.relative(this.projectRoot, this.taskCardDir).replace(/\\/g, '/');
        const filePath = findTaskCardPath(this.projectRoot, taskId, taskCardDirRel);
        if (!fs.existsSync(filePath)) {
            return {};
        }
        const rawFrontmatter = this.extractFrontmatter(fs.readFileSync(filePath, 'utf8'));
        if (!rawFrontmatter) {
            return {};
        }
        if (yamlParser && typeof yamlParser.parse === 'function') {
            try {
                return yamlParser.parse(rawFrontmatter) || {};
            } catch (_error) {
                return this.parseSimpleFrontmatter(rawFrontmatter);
            }
        }
        return this.parseSimpleFrontmatter(rawFrontmatter);
    }

    normalizeRange(filePath, start, end) {
        const lineStart = Number(start);
        const lineEnd = Number(end);
        if (!Number.isFinite(lineStart) || !Number.isFinite(lineEnd) || lineStart <= 0 || lineEnd <= 0) {
            return null;
        }
        return {
            file: this.normalizeRel(filePath),
            start: Math.min(lineStart, lineEnd),
            end: Math.max(lineStart, lineEnd),
        };
    }

    parseRangeString(value) {
        const text = String(value || '').trim();
        const match = text.match(/^(.+?)(?:#L|:|\s+)(\d+)(?:-|:|\.\.|-L)(\d+)$/);
        if (!match) {
            return null;
        }
        return this.normalizeRange(match[1].trim(), match[2], match[3]);
    }

    collectRangesFromValue(value, output) {
        if (!value) {
            return;
        }
        if (typeof value === 'string') {
            for (const segment of value.split(',')) {
                const parsed = this.parseRangeString(segment);
                if (parsed) {
                    output.push(parsed);
                }
            }
            return;
        }
        if (Array.isArray(value)) {
            value.forEach((entry) => this.collectRangesFromValue(entry, output));
            return;
        }
        if (typeof value === 'object') {
            if (value.file && (value.start || value.from) && (value.end || value.to)) {
                const parsed = this.normalizeRange(value.file, value.start || value.from, value.end || value.to);
                if (parsed) {
                    output.push(parsed);
                }
                return;
            }
            for (const [filePath, rangeValue] of Object.entries(value)) {
                if (typeof rangeValue === 'string') {
                    const parsed = this.parseRangeString(`${filePath}:${rangeValue}`);
                    if (parsed) {
                        output.push(parsed);
                    }
                }
            }
        }
    }

    getCoexistencePolicy(taskId) {
        const frontmatter = this.readTaskFrontmatter(taskId);
        const coexistence = frontmatter.coexistence;
        const mode = typeof coexistence === 'string'
            ? coexistence
            : coexistence && typeof coexistence === 'object'
                ? coexistence.mode || coexistence.type || ''
                : frontmatter.coexistence_mode || '';
        const ranges = [];
        if (coexistence && typeof coexistence === 'object') {
            this.collectRangesFromValue(coexistence.ranges || coexistence.files || coexistence.line_ranges, ranges);
        }
        this.collectRangesFromValue(frontmatter.coexistence_ranges || frontmatter.line_ranges, ranges);
        return {
            mode: String(mode || '').trim(),
            ranges,
        };
    }

    rangesForFile(policy, filePath) {
        return policy.ranges.filter((range) => range.file === filePath);
    }

    rangesOverlap(left, right) {
        return left.start <= right.end && right.start <= left.end;
    }

    coexistenceAllowsOverlap(requestingTaskId, existingTaskId, filePath) {
        const requestingPolicy = this.getCoexistencePolicy(requestingTaskId);
        const existingPolicy = this.getCoexistencePolicy(existingTaskId);
        if (requestingPolicy.mode !== 'parallel' || existingPolicy.mode !== 'parallel') {
            return false;
        }
        const requestingRanges = this.rangesForFile(requestingPolicy, filePath);
        const existingRanges = this.rangesForFile(existingPolicy, filePath);
        if (requestingRanges.length === 0 || existingRanges.length === 0) {
            return false;
        }
        return !requestingRanges.some((requestingRange) => existingRanges.some((existingRange) => this.rangesOverlap(requestingRange, existingRange)));
    }

    checkCrossShard(taskId, files = []) {
        const normalizedFiles = Array.from(new Set((files || []).map((filePath) => this.normalizeRel(filePath)).filter(Boolean)));
        const conflicts = [];
        const errors = [];
        let locks = [];
        try {
            locks = this.readAllLocks();
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }

        for (const existing of locks) {
            if (!existing.taskId || existing.taskId === taskId) {
                continue;
            }
            for (const filePath of normalizedFiles) {
                if (!existing.files.some((held) => scopePathsOverlap(held, filePath))) {
                    continue;
                }
                if (this.coexistenceAllowsOverlap(taskId, existing.taskId, filePath)) {
                    continue;
                }
                const conflict = {
                    file: filePath,
                    taskId: existing.taskId,
                    agentName: existing.agentName,
                    lockedAt: existing.lockedAt,
                    worktree: existing.holderWorktree || '未知',
                };
                // Read-only hint: a blocking lock that looks abandoned says so, but is never released from here.
                const staleHint = describeLockStaleness(existing);
                if (staleHint) conflict.staleHint = staleHint;
                conflicts.push(conflict);
            }
        }

        return {
            ok: conflicts.length === 0 && errors.length === 0,
            taskId,
            files: normalizedFiles,
            conflicts,
            errors,
        };
    }

    validateScope(taskId, files = []) {
        return this.checkCrossShard(taskId, files);
    }

    assertNoCrossShardConflicts(taskId, files) {
        const result = this.checkCrossShard(taskId, files);
        if (result.ok) {
            return result;
        }
        const error = new Error(`cross-shard 檔案鎖定衝突: "${taskId}"`);
        error.result = result;
        throw error;
    }

    lock(taskId, agentName, files = []) {
        this.ensureLockDir();
        const lp = this.lockPath(taskId);
        const normalizedFiles = Array.from(new Set((files || []).map((filePath) => this.normalizeRel(filePath)).filter(Boolean)));
        const fence = this.acquireLockFence(taskId, agentName, normalizedFiles);
        try {
            const conflictResult = this.assertNoCrossShardConflicts(taskId, normalizedFiles);
            const records = lockStore.findLocks(this.store(), taskId)
                .filter((record) => !(record.scope === 'foreign' && lockStore.isStaleReservation(record.data)));
            const held = records.find((record) => record.data.agentName !== agentName) || records[0];
            if (held) {
                const existing = held.data;
                if (existing.agentName === agentName) {
                    const nextFiles = normalizedFiles.length > 0 ? normalizedFiles : Array.from(new Set((Array.isArray(existing.files) ? existing.files : []).map((filePath) => this.normalizeRel(filePath)).filter(Boolean)));
                    const currentFingerprint = this.buildScopeFingerprint(nextFiles);
                    const promotedReservation = Boolean(existing.reservationOnly);
                    const updated = {
                        ...existing,
                        ...lockStore.worktreeTag(this.store(), lp),
                        reservationOnly: undefined,
                        reservationPrefix: undefined,
                        lockedAt: new Date().toISOString(),
                        files: nextFiles,
                        scopeFingerprint: currentFingerprint.fingerprint,
                        scopeFingerprintVersion: currentFingerprint.version,
                        scopeSnapshotAt: new Date().toISOString(),
                    };
                    fs.writeFileSync(lp, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
                    this.appendTrace({
                        command: 'lock',
                        outcome: 'success',
                        taskId,
                        agentName,
                        lockPath: this.normalizeRel(lp),
                        files: updated.files,
                        scopeFingerprint: updated.scopeFingerprint,
                        scopeFingerprintVersion: updated.scopeFingerprintVersion,
                        conflictCount: conflictResult.conflicts.length,
                        promotedReservation,
                    });
                    console.log(promotedReservation
                        ? `🔒 "${taskId}" 已由你 (${agentName}) 將預留號升級為正式鎖`
                        : `🔒 "${taskId}" 已由你 (${agentName}) 鎖定，更新時間戳`);
                    return;
                }
                const holderWorktree = String(existing.worktree || '').trim() || '未知';
                const lockError = new Error(`鎖定失敗: "${taskId}" 已被 "${existing.agentName}" 於 ${existing.lockedAt} 鎖定（${held.path}）；持鎖者工作目錄: ${holderWorktree}；${conflictNextStep()}`);
                lockError.result = {
                    ok: false,
                    taskId,
                    files: normalizedFiles,
                    conflicts: [{ taskId: existing.taskId, agentName: existing.agentName, lockedAt: existing.lockedAt }],
                    errors: [],
                };
                throw lockError;
            }
            const currentFingerprint = this.buildScopeFingerprint(normalizedFiles);
            const lockData = {
                taskId,
                agentName,
                lockedAt: new Date().toISOString(),
                files: normalizedFiles,
                scopeFingerprint: currentFingerprint.fingerprint,
                scopeFingerprintVersion: currentFingerprint.version,
                scopeSnapshotAt: new Date().toISOString(),
                ...lockStore.worktreeTag(this.store(), lp),
            };
            fs.writeFileSync(lp, `${JSON.stringify(lockData, null, 2)}\n`, 'utf8');
            this.appendTrace({
                command: 'lock',
                outcome: 'success',
                taskId,
                agentName,
                lockPath: this.normalizeRel(lp),
                files: normalizedFiles,
                scopeFingerprint: lockData.scopeFingerprint,
                scopeFingerprintVersion: lockData.scopeFingerprintVersion,
                conflictCount: conflictResult.conflicts.length,
            });
            console.log(`🔒 已鎖定 "${taskId}" → ${agentName}`);
            if (normalizedFiles.length > 0) {
                console.log(`   files: ${normalizedFiles.join(', ')}`);
            }
            if (lockData.scopeFingerprint) {
                console.log(`   scopeFingerprint: ${lockData.scopeFingerprint}`);
            }
        } catch (error) {
            this.appendTrace({
                command: 'lock',
                outcome: 'fail',
                taskId,
                agentName,
                lockPath: this.normalizeRel(lp),
                files: normalizedFiles,
                error: error instanceof Error ? error.message : String(error),
                conflicts: error && error.result && Array.isArray(error.result.conflicts) ? error.result.conflicts : [],
            });
            throw error;
        } finally {
            this.releaseLockFence(fence);
        }
    }

    unlock(taskId, agentName) {
        this.ensureLockDir();
        const records = lockStore.findLocks(this.store(), taskId).filter((record) => record.scope !== 'foreign');
        if (records.length === 0) {
            console.error(`❌ 解鎖失敗: "${taskId}" 沒有鎖檔（未被鎖定）`);
            process.exitCode = 1;
            return;
        }
        const isHuman = this.config.isHumanOverrideAgentName(agentName);
        const mine = records.filter((record) => record.data.agentName === agentName || isHuman);
        const { data: existing, path: lp } = mine[0] || records[0];
        const humanOverride = existing.agentName !== agentName && isHuman;
        if (mine.length === 0) {
            console.error(`❌ 解鎖失敗: "${taskId}" 由 "${existing.agentName}" 鎖定，你是 "${agentName}"`);
            process.exitCode = 1;
            return;
        }
        mine.forEach((record) => fs.unlinkSync(record.path));
        // A reservation that never became a card is abandoned: release the
        // shared claim too, so other worktrees can use the id again.
        const holderRoot = existing.worktree || this.projectRoot;
        const abandonedReservation = existing.reservationOnly && !findTaskCardPath(holderRoot, taskId);
        const sharedReleased = abandonedReservation
            ? dropSharedReservation(holderRoot, { taskId, agentName: existing.agentName })
            : false;
        this.appendTrace({
            command: 'unlock',
            outcome: 'success',
            taskId,
            agentName,
            lockPath: this.normalizeRel(lp),
            files: Array.isArray(existing.files) ? existing.files : [],
            scopeFingerprint: String(existing.scopeFingerprint || '').trim(),
            humanOverride,
            sharedReleased,
        });
        if (humanOverride) {
            console.log(`🔓 已由人類 "${agentName}" 覆寫解鎖 "${taskId}"（原鎖定者: "${existing.agentName}"）`);
            return;
        }
        console.log(`🔓 已解鎖 "${taskId}"`);
    }

    check(taskId) {
        this.ensureLockDir();
        const lp = this.lockPath(taskId);
        if (!fs.existsSync(lp)) {
            const inspection = inspectTaskId(this.projectRoot, taskId);
            if (!inspection.occupied) {
                console.log(`✅ "${taskId}" 未被鎖定，且尚未被任務卡 / task store 佔用，可作為新卡號`);
                return;
            }
            console.log(`⚠️  "${taskId}" 未被鎖定，但已被佔用`);
            console.log(`   ${formatTaskIdInspection(inspection)}`);
            return;
        }
        const existing = this.readJson(lp);
        const reservationLabel = existing.reservationOnly ? '（reservation-only）' : '';
        console.log(`🔒 "${taskId}" 已被 "${existing.agentName}" 鎖定${reservationLabel}`);
        console.log(`   鎖定時間: ${existing.lockedAt}`);
        if (existing.files && existing.files.length > 0) {
            console.log(`   修改檔案: ${existing.files.join(', ')}`);
        }
        const elsewhere = lockStore.isOtherWorktree(existing, this.projectRoot);
        if (elsewhere) {
            console.log(`   工作樹: ${existing.worktree}`);
        }
        if (existing.scopeFingerprint && !elsewhere) {
            const currentFingerprint = this.buildScopeFingerprint(existing.files || []);
            const fingerprintMatch = currentFingerprint.fingerprint === existing.scopeFingerprint;
            console.log(`   scopeFingerprint: ${existing.scopeFingerprint}${fingerprintMatch ? '' : ' (stale)'}`);
            if (!fingerprintMatch) {
                console.log(`   currentFingerprint: ${currentFingerprint.fingerprint}`);
            }
            this.appendTrace({
                command: 'check',
                outcome: fingerprintMatch ? 'success' : 'fail',
                taskId,
                agentName: existing.agentName,
                lockPath: this.normalizeRel(lp),
                files: Array.isArray(existing.files) ? existing.files : [],
                scopeFingerprint: String(existing.scopeFingerprint || '').trim(),
                currentFingerprint: currentFingerprint.fingerprint,
                fingerprintMatch,
            });
        } else {
            this.appendTrace({
                command: 'check',
                outcome: 'success',
                taskId,
                agentName: existing.agentName,
                lockPath: this.normalizeRel(lp),
                files: Array.isArray(existing.files) ? existing.files : [],
                scopeFingerprint: '',
                currentFingerprint: '',
                fingerprintMatch: null,
            });
        }
    }

    // Read-only: locks older than thresholdHours. Never releases or edits a lock.
    staleLocks(options = {}) {
        const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
        const thresholdHours = Number.isFinite(options.thresholdHours) ? options.thresholdHours : 24;
        return this.readAllLocks({ ensure: false })
            .map((lock) => {
                const lockedMs = Date.parse(lock.lockedAt);
                const ageHours = Number.isFinite(lockedMs) ? Math.round(((nowMs - lockedMs) / 3600e3) * 100) / 100 : NaN;
                return {
                    taskId: lock.taskId,
                    agentName: lock.agentName,
                    lockedAt: lock.lockedAt,
                    ageHours,
                    reservationOnly: lock.reservationOnly,
                    lockFile: this.normalizeRel(lock.path),
                    lockFileExists: fs.existsSync(lock.path),
                    worktree: lock.worktree || "",
                };
            })
            .filter((row) => Number.isFinite(row.ageHours) && row.ageHours > thresholdHours);
    }
    list() {
        this.ensureLockDir();
        const locks = this.readAllLocks();
        if (locks.length === 0) {
            console.log('✅ 目前無任何任務鎖定');
            return locks;
        }
        console.log(`🔒 ${locks.length} 個任務被鎖定:\n`);
        for (const lock of locks) {
            const reservationLabel = lock.reservationOnly ? ' reservation-only' : '';
            console.log(`  ${lock.taskId} → ${lock.agentName} (${lock.lockedAt})${reservationLabel}`);
        }
        return locks;
    }
}

function createLockAdapter(config = {}) {
    return new LockAdapter(config);
}

module.exports = {
    LockAdapter,
    createLockAdapter,
};
