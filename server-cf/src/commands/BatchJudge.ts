/**
 * BatchJudge：/api/v1/commands 一批 B 級命令的裁決（純函式，不碰儲存）。PROG-2-11669
 *
 * M2 只做兩種深度（SRV-01 doc_spec_1609 第 4.1 節）：
 * - 記錄：驗 `seq` 連號、`ruleVer`、命令級別，寫 command_log；不改玩家資料。
 * - 上限檢查：只做加減法，把命令宣稱的產出扣掉額度；額度依兩次上傳之間的伺服器時間回補（SRV-02 第 4 章）。
 *   `enforce = 'log'`（預設）只寫異常紀錄；`'clamp'` 才截斷並回 E106（第 4.2、4.3 節）。
 * 重演（M3）不在這裡：沒有 `localResultHash` 比對，也沒有 `delta`。
 *
 * Unity 對照：像伺服器上的「收貨檢查員」，只核對單據序號與數量上限，不打開箱子重做一次。
 */
import { API_ERRORS } from '../../../assets/scripts/shared/api/ApiErrors';
import { PAID_CURRENCIES, tierOf, type TierContext } from '../../../assets/scripts/shared/api/CommandTier';
import { decideRuleVer, keptRuleVers, RULE_VER } from '../../../assets/scripts/shared/api/RuleVersion';
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';

export type EnforceMode = 'log' | 'clamp';

export interface CommandPolicy {
    /** 'log'＝只記錄不截斷（M2 上線頭幾週）；'clamp'＝超過上限就截斷 */
    enforce: EnforceMode;
    /** 每小時產出上限（指標＝幣別）；數值待企劃（Q-SRV-21），沒列的指標不設限 */
    rateCaps: Record<string, number>;
    /** 本機種子產生的結果，上限乘上這個倍率（SRV-02 第 4 章：預設減半） */
    localSeedFactor: number;
    /** 額度最多累積幾小時（避免久未上線一次領很多）；數值待企劃，先給 72 */
    maxCreditHours: number;
    serverRuleVer: number;
    /** 客戶端時鐘比伺服器快多少以內不算異常（SRV-01 第 6 章；E705） */
    clockSkewToleranceMs: number;
}

export const DEFAULT_COMMAND_POLICY: Readonly<CommandPolicy> = Object.freeze({
    enforce: 'log',
    rateCaps: Object.freeze({}) as Record<string, number>,
    localSeedFactor: 0.5,
    maxCreditHours: 72,
    serverRuleVer: RULE_VER,
    clockSkewToleranceMs: 5 * 60_000,
});

export type CommandStatus = 'logged' | 'clamped' | 'rejected';

export interface JudgedRow {
    seq: number;
    record: CommandRecord;
    status: CommandStatus;
    reason?: string;
    /** 截斷後實際承認的產出 */
    clamped?: Record<string, number>;
    /** 命令宣稱的產出 */
    claimed: Record<string, number>;
}

export interface BatchAdjustment {
    seq: number;
    reason: string;
    clamped?: Record<string, number>;
    /** 連鎖摘要列（SRV-01 第 4.3 節） */
    fromSeq?: number;
    count?: number;
}

export interface BatchAnomaly {
    code: string;
    detail: Record<string, unknown>;
}

export interface JudgeInput {
    commands: readonly CommandRecord[];
    /** 伺服器已確認的最大序號 */
    ackedSeq: number;
    /** 各指標目前可用額度（已含時間回補） */
    credit: Record<string, number>;
    policy: CommandPolicy;
    /** 伺服器現在時間；有給才檢查 clientTime 是否超前（E705） */
    serverNow?: number;
    /** 配表版本狀態（PROG-2-12290）；'expired' 的命令標 E703：照收、只套上限、不重演 */
    configStatus?: (configVer: string) => 'ok' | 'expired' | 'unchecked';
    /** 依命令的配表版本查級別（獎池幣別等，PROG-2-12525）；不給時 reward.roll 視為 A 級被拒 */
    tierContextOf?: (record: CommandRecord) => TierContext;
    /** 合併紀錄跨過已確認水位時，查重疊段已入帳的金額（見 loggedEarnAmount）；沒給就拒收這種批次 */
    loggedEarn?: (record: CommandRecord) => number;
}

export interface JudgeOutput {
    rows: JudgedRow[];
    ackSeq: number;
    adjusted: BatchAdjustment[];
    anomalies: BatchAnomaly[];
    credit: Record<string, number>;
    /** 本批實際承認的產出合計（寫 rate_window） */
    accepted: Record<string, number>;
    errorCode?: string;
    /** ruleVer 比伺服器新、停下來的那一筆（之後都不確認，留在客戶端 outbox） */
    deferredSeq?: number;
}

/** 命令宣稱的產出（只做加減法用）；M2 只認免費貨幣收入，其他命令的產出要等 M3 重演才知道 */
export function claimedOutputOf(record: CommandRecord): Record<string, number> {
    if (record.name !== 'wallet.earn') return {};
    const a = (record.args ?? {}) as Record<string, unknown>;
    const currency = typeof a.currency === 'string' ? a.currency : '';
    const amount = a.amount;
    if (!currency || PAID_CURRENCIES.includes(currency)) return {};
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) return {};
    return { [currency]: amount };
}

function isRecord(raw: unknown): raw is CommandRecord {
    if (!raw || typeof raw !== 'object') return false;
    const r = raw as Record<string, unknown>;
    return Number.isInteger(r.seq) && (r.seq as number) > 0 && typeof r.name === 'string' && typeof r.idemKey === 'string'
        && r.idemKey.length > 0 && typeof r.configVer === 'string' && Number.isInteger(r.ruleVer) && typeof r.clientTime === 'number';
}

/** command_log 重疊段裡，與這筆合併紀錄同幣別、同理由的 wallet.earn 金額合計 */
export function loggedEarnAmount(record: CommandRecord, rows: readonly { name: string; args: unknown }[]): number {
    const a = (record.args ?? {}) as Record<string, unknown>;
    let sum = 0;
    for (const row of rows) {
        const b = (row.args ?? {}) as Record<string, unknown>;
        if (row.name === 'wallet.earn' && b.currency === a.currency && b.reason === a.reason && Number.isInteger(b.amount)) sum += b.amount as number;
    }
    return sum;
}

/** 合併紀錄只認客戶端壓縮規則產得出來的樣子（wallet.earn、無亂數、範圍合理） */
function isValidMerge(r: CommandRecord): boolean {
    const m = r.merged;
    return !!m && r.name === 'wallet.earn' && !r.seedRef && Number.isInteger((r.args as { amount?: unknown } | null)?.amount)
        && Number.isInteger(m.fromSeq) && m.fromSeq > 0 && m.fromSeq < r.seq
        && Number.isInteger(m.count) && m.count > 1 && m.count <= r.seq - m.fromSeq + 1;
}

export function judgeBatch(input: JudgeInput): JudgeOutput {
    const { policy } = input;
    const credit: Record<string, number> = { ...input.credit };
    const out: JudgeOutput = { rows: [], ackSeq: input.ackedSeq, adjusted: [], anomalies: [], credit, accepted: {} };

    // 格式與序號：重送的（seq ≤ 已確認）略過，其餘嚴格遞增；跳號要有下列其一才收：
    // 帳號還沒收過任何命令（水位 0，沒有可重放或覆蓋的歷史）、prevSeq 接得上、或合併紀錄涵蓋缺口
    const fresh: CommandRecord[] = [];
    const gaps: [number, number][] = [];
    let last = input.ackedSeq;
    for (const raw of input.commands) {
        const bad = { ...out, errorCode: API_ERRORS.INVALID_SCHEMA.code };
        if (!isRecord(raw)) return bad;
        if (raw.seq <= input.ackedSeq) continue;
        if (!Number.isSafeInteger(raw.seq) || raw.seq <= last) return bad;
        if (raw.merged && !isValidMerge(raw)) return bad;
        const overlap = !!raw.merged && raw.merged.fromSeq <= last;
        if (overlap && fresh.length > 0) return bad;
        const covered = !!raw.merged && raw.merged.fromSeq <= last + 1;
        if (raw.seq !== last + 1 && !covered) {
            if (last !== 0 && raw.prevSeq !== last) return bad;
            gaps.push([last, raw.seq]);
        }
        let record = raw;
        if (overlap) {
            if (!input.loggedEarn) return bad;
            const args = raw.args as { amount: number };
            record = {
                ...raw,
                args: { ...args, amount: Math.max(0, args.amount - input.loggedEarn(raw)) },
                merged: { ...raw.merged!, fromSeq: last + 1 },
            };
        }
        fresh.push(record);
        last = raw.seq;
    }
    if (gaps.length > 0) {
        out.anomalies.push({ code: API_ERRORS.INVALID_SCHEMA.code, detail: { kind: 'seq_gap', count: gaps.length, gaps: gaps.slice(0, 20) } });
    }

    const kept = keptRuleVers(policy.serverRuleVer);
    let breakSeq: number | undefined;
    let over: { fromSeq: number; toSeq: number; count: number; claimed: Record<string, number>; allowed: Record<string, number>; configVer: string } | undefined;
    let rejected = false;

    for (const record of fresh) {
        const rule = decideRuleVer(record.ruleVer, policy.serverRuleVer, kept);
        if (rule.mode === 'defer') {
            out.deferredSeq = record.seq;
            break;
        }
        const claimed = claimedOutputOf(record);
        const row: JudgedRow = { seq: record.seq, record, status: 'logged', claimed };
        if (rule.mode === 'clamp') row.reason = rule.reason;
        else if (input.configStatus?.(record.configVer) === 'expired') row.reason = API_ERRORS.CONFIG_VERSION_EXPIRED.code;

        if (tierOf(record.name, record.args, input.tierContextOf?.(record)) !== 'B') {
            row.status = 'rejected';
            row.reason = API_ERRORS.COMMAND_UNKNOWN.code;
            rejected = true;
            if (breakSeq === undefined) breakSeq = record.seq;
            out.rows.push(row);
            out.ackSeq = record.seq;
            continue;
        }

        const factor = record.seedRef?.kind === 'local' ? policy.localSeedFactor : 1;
        const allowed: Record<string, number> = {};
        let exceeded = false;
        for (const [metric, amount] of Object.entries(claimed)) {
            const cap = policy.rateCaps[metric];
            if (cap === undefined) {
                allowed[metric] = amount;
                continue;
            }
            const room = Math.max(0, Math.floor((credit[metric] ?? 0) * factor));
            const ok = Math.min(amount, room);
            if (ok < amount) exceeded = true;
            allowed[metric] = policy.enforce === 'clamp' ? ok : amount;
            credit[metric] = Math.max(0, (credit[metric] ?? 0) - (policy.enforce === 'clamp' ? ok / factor : amount / factor));
        }
        if (exceeded) {
            if (!over) over = { fromSeq: record.seq, toSeq: record.seq, count: 0, claimed: {}, allowed: {}, configVer: record.configVer };
            over.toSeq = record.seq;
            over.count += 1;
            for (const [m, v] of Object.entries(claimed)) over.claimed[m] = (over.claimed[m] ?? 0) + v;
            for (const [m, v] of Object.entries(allowed)) over.allowed[m] = (over.allowed[m] ?? 0) + v;
            if (policy.enforce === 'clamp' && breakSeq === undefined) breakSeq = record.seq;
        }
        // 截斷之後的命令前提已變（第 4.3 節）：照樣在修正後的額度上檢查，一律標為 clamped
        if (policy.enforce === 'clamp' && breakSeq !== undefined && (exceeded || breakSeq < record.seq)) {
            row.status = 'clamped';
            row.clamped = allowed;
            if (!exceeded && over && breakSeq < record.seq) {
                over.toSeq = record.seq;
                over.count += 1;
            }
        }
        for (const [m, v] of Object.entries(allowed)) out.accepted[m] = (out.accepted[m] ?? 0) + v;
        out.rows.push(row);
        out.ackSeq = record.seq;
    }

    // adjusted：第一筆＋連鎖摘要列；errorCode：有截斷或拒絕就是部分拒絕
    const affected = out.rows.filter(r => r.status !== 'logged');
    if (affected.length > 0) {
        const first = affected[0];
        out.adjusted.push({ seq: first.seq, reason: first.status === 'clamped' ? API_ERRORS.RATE_CLAMPED.code : (first.reason ?? API_ERRORS.BATCH_PARTIAL_REJECT.code), ...(first.clamped ? { clamped: first.clamped } : {}) });
        if (affected.length > 1) out.adjusted.push({ seq: affected[1].seq, reason: API_ERRORS.BATCH_PARTIAL_REJECT.code, fromSeq: first.seq, count: affected.length });
        out.errorCode = API_ERRORS.BATCH_PARTIAL_REJECT.code;
    }
    if (over) {
        out.anomalies.push({
            code: API_ERRORS.RATE_CLAMPED.code,
            detail: { enforce: policy.enforce, ...(breakSeq !== undefined && policy.enforce === 'clamp' ? { breakSeq } : {}), fromSeq: over.fromSeq, toSeq: over.toSeq, count: over.count, claimed: over.claimed, allowed: over.allowed, configVer: over.configVer },
        });
    }
    // 時間差（SRV-01 第 6 章）：產出額度只依伺服器時間回補，調快手機時鐘拿不到更多；超前的命令只留紀錄供營運查
    if (input.serverNow !== undefined) {
        const limit = input.serverNow + policy.clockSkewToleranceMs;
        const ahead = out.rows.filter(r => r.record.clientTime > limit);
        if (ahead.length > 0) {
            for (const r of ahead) if (!r.reason) r.reason = API_ERRORS.TIME_SKEW.code;
            out.anomalies.push({
                code: API_ERRORS.TIME_SKEW.code,
                detail: { seqs: ahead.map(r => r.seq), maxAheadMs: Math.max(...ahead.map(r => r.record.clientTime - input.serverNow!)) },
            });
        }
    }
    if (rejected) {
        const r = out.rows.filter(x => x.status === 'rejected');
        out.anomalies.push({ code: API_ERRORS.BATCH_PARTIAL_REJECT.code, detail: { kind: 'tier_not_b', seqs: r.map(x => x.seq), names: r.map(x => x.record.name) } });
    }
    return out;
}

/** 依兩次上傳之間的伺服器時間回補額度；第一次上傳給 1 小時 */
export function refillCredit(prev: Record<string, number>, lastAt: number | undefined, now: number, policy: CommandPolicy): Record<string, number> {
    const hours = lastAt === undefined ? 1 : Math.max(0, now - lastAt) / 3_600_000;
    const out: Record<string, number> = {};
    for (const [metric, cap] of Object.entries(policy.rateCaps)) {
        const base = lastAt === undefined ? 0 : (prev[metric] ?? 0);
        out[metric] = Math.min(cap * policy.maxCreditHours, base + cap * hours);
    }
    return out;
}
