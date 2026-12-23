// @spec-source → 離線遊玩同步網路防弊規格書（PR #5350）第 6、7、12、18 章；總PM 2026-12-23 03:36 第 4 點；PROG-2-12703
/**
 * RewardLedger — 兩層領取紀錄（純函式、零依賴 cc，客戶端與伺服器共用）。
 *
 * 每筆：第一層「系統類型＋來源ID」、第二層「獎勵ID或隨機ID＋表格版本」；同一筆只存累計次數 count，
 * 與已被伺服器核對入帳的次數 syncedCount。不存道具數量（數量一律由表算）。不靠刪舊筆數（取代 200 筆上限）。
 *   - 待入帳＝count − syncedCount。
 *   - 離線天數＝(曾出現的最大時間 maxSeenAt − 最後同步的伺服器時間 lastSyncAt) ÷ 1 天；時鐘倒退不算數。
 *   - 滿 14 天停發新的甲級待入帳；終身只領 1 次的固定獎（開新檔、首戰、登錄名冊）例外，永遠照給。
 * 存檔欄位 rewardLedger（使用者 12/22 同意兩層紀錄、12/23 同意兩個時間子欄；SAVE_VERSION 不變，舊存檔視為空）。
 * 寫入只經這裡的函式，由 reward.claim 入帳時一起記（單一入口；守衛測試擋其他寫入）。
 */
import type { ClaimRecord } from './ClaimVerify';

export type RewardLedgerKind = 'fixed' | 'random';

/** 一次領取的身分（兩層），不含次數 */
export interface RewardLedgerClaim {
    readonly systemType: string;
    readonly sourceId: string;
    /** 固定＝A 表獎勵ID；隨機＝B 表隨機ID */
    readonly rewardRef: string;
    readonly kind: RewardLedgerKind;
    readonly tableVer: number;
}

export interface RewardLedgerEntry extends RewardLedgerClaim {
    count: number;
    syncedCount: number;
}

export interface RewardLedger {
    v: 1;
    entries: Record<string, RewardLedgerEntry>;
    /** 最後一次同步成功時伺服器給的時間（ms）；從沒同步過為 undefined */
    lastSyncAt?: number;
    /** 曾出現過的最大時間（ms）；只增不減 */
    maxSeenAt?: number;
}

/**
 * 系統類型共用清單（總PM 統一；12/23 12:59 定案：原 10 個不改名，補 6 個）。
 * 代號只增不改、不重用；缺的類型向總PM 申請。來源ID 由各組沿用自己資料表既有的 ID。
 */
export const REWARD_SYSTEM_TYPES = [
    'start', 'newbie', 'academy', 'battle', 'quest', 'shop', 'box', 'login', 'event', 'mail',
    'gacha', 'instructor', 'dispatch', 'outing', 'life', 'season',
] as const;
export type RewardSystemType = typeof REWARD_SYSTEM_TYPES[number];

export const TIER_A_PENDING_STOP_DAYS = 14;
const DAY_MS = 86_400_000;

/** 開新檔的 10 張教官券：系統類型「開局」 */
export const START_LEDGER_CLAIM: RewardLedgerClaim = { systemType: 'start', sourceId: 'newSave', rewardRef: 'START_WALLET', kind: 'fixed', tableVer: 1 };

export function emptyRewardLedger(): RewardLedger {
    return { v: 1, entries: {} };
}

export function ledgerKey(c: RewardLedgerClaim): string {
    return `${c.systemType}|${c.sourceId}|${c.kind}|${c.rewardRef}|${c.tableVer}`;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const wholeOr = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const timeOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

/** 讀檔容錯：壞筆丟掉；syncedCount 不超過 count；時間不合法就不帶 */
export function normalizeRewardLedger(raw: unknown): RewardLedger {
    const out = emptyRewardLedger();
    if (!raw || typeof raw !== 'object') return out;
    const r = raw as Record<string, unknown>;
    const entries = r.entries && typeof r.entries === 'object' ? (r.entries as Record<string, unknown>) : {};
    for (const value of Object.values(entries)) {
        if (!value || typeof value !== 'object') continue;
        const e = value as Record<string, unknown>;
        if (!isText(e.systemType) || !isText(e.sourceId) || !isText(e.rewardRef) || (e.kind !== 'fixed' && e.kind !== 'random')) continue;
        const count = wholeOr(e.count, -1);
        if (count < 1) continue;
        const claim: RewardLedgerClaim = { systemType: e.systemType, sourceId: e.sourceId, rewardRef: e.rewardRef, kind: e.kind, tableVer: wholeOr(e.tableVer, 1) };
        out.entries[ledgerKey(claim)] = { ...claim, count, syncedCount: Math.min(count, wholeOr(e.syncedCount, 0)) };
    }
    const lastSyncAt = timeOf(r.lastSyncAt);
    const maxSeenAt = timeOf(r.maxSeenAt);
    if (lastSyncAt !== undefined) out.lastSyncAt = lastSyncAt;
    if (maxSeenAt !== undefined) out.maxSeenAt = maxSeenAt;
    return out;
}

export function isEmptyRewardLedger(l: Readonly<RewardLedger>): boolean {
    return Object.keys(l.entries).length === 0 && l.lastSyncAt === undefined && l.maxSeenAt === undefined;
}

function withSeen(l: RewardLedger, nowMs: number): RewardLedger {
    const t = timeOf(nowMs);
    if (t === undefined) return l;
    return { ...l, maxSeenAt: Math.max(l.maxSeenAt ?? 0, t) };
}

/** 記一次領取（次數 +1）；不改傳入物件 */
export function recordLedgerClaim(l: Readonly<RewardLedger>, claim: RewardLedgerClaim, nowMs: number): RewardLedger {
    const key = ledgerKey(claim);
    const prev = l.entries[key];
    const entry: RewardLedgerEntry = prev ? { ...prev, count: prev.count + 1 } : { ...claim, count: 1, syncedCount: 0 };
    return withSeen({ ...l, entries: { ...l.entries, [key]: entry } }, nowMs);
}

/** 開新檔記一筆「開局」；已經有就不動 */
export function withStartEntry(l: Readonly<RewardLedger>, nowMs: number): RewardLedger {
    return l.entries[ledgerKey(START_LEDGER_CLAIM)] ? (l as RewardLedger) : recordLedgerClaim(l, START_LEDGER_CLAIM, nowMs);
}

export function pendingCount(e: Readonly<RewardLedgerEntry>): number {
    return Math.max(0, e.count - e.syncedCount);
}

/** 同步成功：全部轉為已入帳，記伺服器時間 */
export function markLedgerSynced(l: Readonly<RewardLedger>, serverNowMs: number): RewardLedger {
    const entries: Record<string, RewardLedgerEntry> = {};
    for (const [k, e] of Object.entries(l.entries)) entries[k] = { ...e, syncedCount: e.count };
    return withSeen({ ...l, entries, lastSyncAt: serverNowMs }, serverNowMs);
}

/**
 * 套用伺服器核對結果（PROG-2-12706）：只把伺服器承認的次數標成已同步；超過的留待入帳，
 * 查不到（沒出現在 verified）的不動；已同步次數只增不減；記伺服器時間。
 */
export function applyLedgerVerify(l: Readonly<RewardLedger>, verified: Readonly<Record<string, number>>, serverNowMs: number): RewardLedger {
    const entries: Record<string, RewardLedgerEntry> = {};
    for (const [k, e] of Object.entries(l.entries)) {
        const v = verified[k];
        entries[k] = typeof v === 'number' && Number.isFinite(v) ? { ...e, syncedCount: Math.max(e.syncedCount, Math.min(e.count, Math.floor(v))) } : e;
    }
    return withSeen({ ...l, entries, lastSyncAt: serverNowMs }, serverNowMs);
}

/** 離線天數；從沒同步過回 null（試玩版、還沒首次連線） */
export function ledgerOfflineDays(l: Readonly<RewardLedger>, nowMs: number): number | null {
    if (l.lastSyncAt === undefined) return null;
    const latest = Math.max(l.maxSeenAt ?? 0, timeOf(nowMs) ?? 0);
    return Math.max(0, Math.floor((latest - l.lastSyncAt) / DAY_MS));
}

/** 能不能再累積新的甲級待入帳：滿 14 天停發；終身 1 次的固定獎例外；沒同步過不擋（照現在本機入帳） */
export function canAccrueTierAPending(l: Readonly<RewardLedger>, nowMs: number, opts: { lifetimeOnce: boolean }, stopDays = TIER_A_PENDING_STOP_DAYS): boolean {
    if (opts.lifetimeOnce) return true;
    const days = ledgerOfflineDays(l, nowMs);
    return days === null || days < stopDays;
}

/** 轉成 ClaimVerify 的驗算紀錄：每筆展開成第 1～count 次；來源代號＝「系統類型|來源ID」 */
export function ledgerToClaimRecords(l: Readonly<RewardLedger>): ClaimRecord[] {
    const out: ClaimRecord[] = [];
    for (const e of Object.values(l.entries)) {
        const sourceCode = `${e.systemType}|${e.sourceId}`;
        for (let i = 1; i <= e.count; i++) {
            out.push(e.kind === 'fixed'
                ? { kind: 'fixed', sourceCode, rewardId: e.rewardRef, claimIndex: i, tableVer: e.tableVer }
                : { kind: 'random', sourceCode, randomId: e.rewardRef, claimIndex: i, tableVer: e.tableVer });
        }
    }
    return out;
}
