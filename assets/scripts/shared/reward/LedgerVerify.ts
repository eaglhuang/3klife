/**
 * LedgerVerify — 伺服器核對兩層領取紀錄（PROG-2-12706，離線防弊規格書第 16 章）。
 *
 * 純函式，伺服器與測試共用。總PM 12/23 15:30：
 *   (a) 同一批送兩次結果一樣（與順序無關；已承認的次數只增不減）；
 *   (b) 核對失敗或查不到一律不扣玩家已拿到的券，只記警示——這裡只回「承認幾次」，從不回扣減；
 * 第一輪只有教官券五個來源與開局。其他系統類型列為查不到，之後各系統補規則。
 */
import { ledgerKey, type RewardLedgerEntry } from './RewardLedger';

export interface LedgerVerifyRule {
    systemType: string;
    /** 來源ID 格式 */
    source: RegExp;
    /** 這個來源可以給的獎勵ID（二擇一的放一起，例：S 與一般結業） */
    rewardRefs: readonly string[];
    /** 同一個來源ID 最多幾次（所有獎勵ID 合計） */
    maxPerSource: number;
}

/** 第一輪規則：開局、教官券五個來源（獎勵ID 與 SupportTicketSources 對齊，測試鎖住） */
export const LEDGER_VERIFY_RULES: readonly LedgerVerifyRule[] = Object.freeze([
    { systemType: 'start', source: /^newSave$/, rewardRefs: ['START_WALLET'], maxPerSource: 1 },
    { systemType: 'academy', source: /^graduation:[^|]+$/, rewardRefs: ['BUNDLE_SUPPORT_TICKET_GRAD', 'BUNDLE_SUPPORT_TICKET_GRAD_S'], maxPerSource: 1 },
    { systemType: 'academy', source: /^term:[^|]+:\d+$/, rewardRefs: ['BUNDLE_SUPPORT_TICKET_TERM'], maxPerSource: 1 },
    { systemType: 'login', source: /^week:\d{4}-\d{2}-\d{2}$/, rewardRefs: ['BUNDLE_SUPPORT_TICKET_LOGIN7'], maxPerSource: 1 },
    { systemType: 'battle', source: /^first-battle$/, rewardRefs: ['BUNDLE_SUPPORT_TICKET_FIRST_BATTLE'], maxPerSource: 1 },
]);

/** 核對端點（PROG-2-12706） */
export const LEDGER_VERIFY_ROUTE = '/api/v1/ledger/verify';

/** 異常紀錄的代碼（只記警示，不扣券）。正式錯誤碼段落是使用者定案的，之後要不要給 E 碼再決定 */
export const LEDGER_ANOMALY_CODE = 'LEDGER_CLAIM_EXCESS';

/** 一批最多幾筆 */
export const LEDGER_VERIFY_MAX_ENTRIES = 500;

export interface LedgerVerifyWarning {
    key: string;
    code: 'excess' | 'unknown_reward';
    reported: number;
    allowed: number;
}

export interface LedgerVerifyResult {
    /** 紀錄鍵 → 伺服器承認的次數（含之前承認過的） */
    verified: Record<string, number>;
    /** 沒有核對規則的紀錄鍵（照常可用，不承認也不扣） */
    unchecked: string[];
    warnings: LedgerVerifyWarning[];
}

const ruleOf = (e: RewardLedgerEntry): LedgerVerifyRule | undefined =>
    e.kind === 'fixed' ? LEDGER_VERIFY_RULES.find((r) => r.systemType === e.systemType && r.source.test(e.sourceId)) : undefined;

/**
 * 核對一批紀錄。prev 是伺服器之前承認過的次數（紀錄鍵 → 次數），只增不減。
 * 同一來源的額度先給之前承認過的，剩下的照紀錄鍵排序分配，所以結果與上傳順序無關。
 */
export function verifyLedgerEntries(entries: readonly RewardLedgerEntry[], prev: Readonly<Record<string, number>>): LedgerVerifyResult {
    const byKey = new Map<string, RewardLedgerEntry>();
    for (const e of entries) {
        const k = ledgerKey(e);
        const old = byKey.get(k);
        if (!old || e.count > old.count) byKey.set(k, e);
    }
    const keys = Array.from(byKey.keys()).sort();
    const verified: Record<string, number> = {};
    const unchecked: string[] = [];
    const warnings: LedgerVerifyWarning[] = [];
    const prevOf = (k: string): number => Math.max(0, Math.floor(prev[k] ?? 0));
    const used = new Map<string, number>();
    const groupOf = (e: RewardLedgerEntry): string => `${e.systemType}|${e.sourceId}`;
    // 之前承認過的先占額度（含不在這一批的紀錄鍵）
    for (const [k, n] of Object.entries(prev)) {
        const parts = k.split('|');
        if (parts.length >= 2) used.set(`${parts[0]}|${parts[1]}`, (used.get(`${parts[0]}|${parts[1]}`) ?? 0) + Math.max(0, Math.floor(n)));
    }
    for (const k of keys) {
        const e = byKey.get(k)!;
        const rule = ruleOf(e);
        if (!rule) { unchecked.push(k); continue; }
        const before = prevOf(k);
        if (rule.rewardRefs.indexOf(e.rewardRef) < 0) {
            verified[k] = before;
            warnings.push({ key: k, code: 'unknown_reward', reported: e.count, allowed: before });
            continue;
        }
        const g = groupOf(e);
        const room = Math.max(0, rule.maxPerSource - (used.get(g) ?? 0));
        const extra = Math.min(Math.max(0, e.count - before), room);
        verified[k] = before + extra;
        used.set(g, (used.get(g) ?? 0) + extra);
        if (verified[k] < e.count) warnings.push({ key: k, code: 'excess', reported: e.count, allowed: verified[k] });
    }
    return { verified, unchecked, warnings };
}
