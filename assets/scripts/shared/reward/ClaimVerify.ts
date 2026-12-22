// @spec-source → 總PM 2026-12-22 派工信（23:10、23:45、23:55、24:00）；PROG-2-12702
/**
 * ClaimVerify — 領取驗算骨架（純函式、零依賴 cc，客戶端與伺服器共用同一份）。
 *
 * 目的：存檔裡某個道具的張數（例如教官券）若被偷改，用「來源表＋領取紀錄（＋種子）」重算出合理張數；
 * 玩家報的比合理高就改成合理值，比較低就照玩家的（使用者 2026-12-22 的規則）。
 *
 * 兩張表（格式為草案，欄位名稱定案前只依賴這裡的型別）：
 *   - A 固定獎勵表：獎勵ID → 道具ID、數量。帳本重算，不用種子。
 *   - B 隨機表：隨機ID → 道具ID、數量、權重。機率＝權重 ÷ 同隨機ID 權重總和；道具ID 為 null＝沒中。B 不指向別的表。
 * 領取紀錄只記來源代號、第幾次、表格版本（隨機領取多記隨機ID），不記道具數量；舊紀錄用當時的表格版本重算。
 * 表裡沒有的來源、不存在的版本一律不算；同一筆（種類＋來源＋第幾次）重複只算一次。
 *
 * 種子只是函式輸入：本模組不保存、不記錄種子。Unity 對照：一個 static class，沒有任何 MonoBehaviour 狀態。
 */
import { sha256Hex } from '../battle/BattleInputLog';

export interface FixedRewardRow {
    readonly rewardId: string;
    readonly itemId: string;
    readonly count: number;
}

export interface RandomRewardRow {
    readonly randomId: string;
    /** null＝沒中 */
    readonly itemId: string | null;
    readonly count: number;
    readonly weight: number;
}

/** 某一個表格版本的兩張表 */
export interface ClaimTables {
    readonly fixed: readonly FixedRewardRow[];
    readonly random: readonly RandomRewardRow[];
}

/** 領取紀錄：fixed 的 sourceCode 就是 A 表的獎勵ID；random 另帶隨機ID */
export type ClaimRecord =
    | { readonly kind: 'fixed'; readonly sourceCode: string; readonly claimIndex: number; readonly tableVer: number }
    | { readonly kind: 'random'; readonly sourceCode: string; readonly claimIndex: number; readonly tableVer: number; readonly randomId: string };

/** 抽取雜湊的版本前綴；改抽取方式要換前綴（舊紀錄才能用舊方式重算） */
const PICK_PREFIX = 'cv1';
const TWO_POW_52 = 2 ** 52;

/**
 * 種子隨機抽取：輸入種子、來源代號、第幾次、隨機ID，輸出抽到哪一列。
 * 隨機ID 不在表裡、或權重總和不大於 0 → null（不算）。
 */
export function pickRandomRow(
    seed: string, sourceCode: string, claimIndex: number, randomId: string, table: readonly RandomRewardRow[],
): RandomRewardRow | null {
    const rows = table.filter((r) => r.randomId === randomId && Number.isFinite(r.weight) && r.weight > 0);
    const total = rows.reduce((sum, r) => sum + r.weight, 0);
    if (rows.length === 0 || !(total > 0)) return null;
    const hex = sha256Hex(`${PICK_PREFIX}:${seed}:${sourceCode}:${claimIndex}:${randomId}`);
    const u = parseInt(hex.slice(0, 13), 16) / TWO_POW_52; // [0, 1)
    let target = u * total;
    for (const row of rows) {
        if (target < row.weight) return row;
        target -= row.weight;
    }
    return rows[rows.length - 1];
}

function claimKey(c: ClaimRecord): string {
    return `${c.kind}|${c.sourceCode}|${c.claimIndex}`;
}

/** 去掉重複送的同一筆（保留第一筆） */
function uniqueClaims(claims: readonly ClaimRecord[]): ClaimRecord[] {
    const seen = new Set<string>();
    const out: ClaimRecord[] = [];
    for (const c of claims) {
        const key = claimKey(c);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(c);
    }
    return out;
}

function validCount(n: number): number {
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** A 表帳本：某道具由固定獎勵得到的總數（不用種子） */
export function fixedLedgerTotal(itemId: string, claims: readonly ClaimRecord[], tables: Readonly<Record<number, ClaimTables>>): number {
    let total = 0;
    for (const c of uniqueClaims(claims)) {
        if (c.kind !== 'fixed') continue;
        const t = tables[c.tableVer];
        if (!t) continue;
        for (const row of t.fixed) if (row.rewardId === c.sourceCode && row.itemId === itemId) total += validCount(row.count);
    }
    return total;
}

/** B 表帳本：某道具由隨機領取得到的總數（每筆用種子重抽） */
export function randomLedgerTotal(itemId: string, seed: string, claims: readonly ClaimRecord[], tables: Readonly<Record<number, ClaimTables>>): number {
    let total = 0;
    for (const c of uniqueClaims(claims)) {
        if (c.kind !== 'random') continue;
        const t = tables[c.tableVer];
        if (!t) continue;
        const row = pickRandomRow(seed, c.sourceCode, c.claimIndex, c.randomId, t.random);
        if (row && row.itemId === itemId) total += validCount(row.count);
    }
    return total;
}

export interface ReasonableCountInput {
    itemId: string;
    /** 起始值（例如開局贈送） */
    start: number;
    /** 已用掉的數量（例如抽卡次數） */
    spent: number;
    seed: string;
    claims: readonly ClaimRecord[];
    tables: Readonly<Record<number, ClaimTables>>;
}

/** 合理張數＝起始＋固定＋隨機－已用；不小於 0 */
export function reasonableCount(input: Readonly<ReasonableCountInput>): number {
    const gained = fixedLedgerTotal(input.itemId, input.claims, input.tables) + randomLedgerTotal(input.itemId, input.seed, input.claims, input.tables);
    return Math.max(0, validCount(input.start) + gained - validCount(input.spent));
}

export interface VerifyResult {
    /** 驗算後採用的張數 */
    count: number;
    /** 合理張數 */
    reasonable: number;
    /** 玩家報的比合理高（疑似偷改） */
    tampered: boolean;
}

/** 玩家報的比合理高就改成合理值；比較低或相同就照玩家的 */
export function verifyReported(reported: number, input: Readonly<ReasonableCountInput>): VerifyResult {
    const reasonable = reasonableCount(input);
    const r = Number.isFinite(reported) ? Math.max(0, Math.floor(reported)) : 0;
    return r > reasonable ? { count: reasonable, reasonable, tampered: true } : { count: r, reasonable, tampered: false };
}
