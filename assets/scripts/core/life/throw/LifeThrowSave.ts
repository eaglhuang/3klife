// @spec-source → 總PM 12/28 01:40／05:24／13:00 存檔選填欄位 lifeThrow；使用者 12/29 04:04「欄位也同意」（PROG-2-12721）
/**
 * LifeThrowSave — 生活圈丟擲的存檔欄位（純函式，不依賴 cc）。
 * 記：丟擲帳本（每日／每季計數）、哪一季決鬥過、每位武將決鬥的季、誰受了輕傷（到哪一季）。
 * - 沒用到就不寫：全空回 undefined。
 * - 整包上限 4KB，超過整欄不收（伺服器白名單同一個上限）。
 * - SAVE_VERSION 不變；舊存檔沒有就當空的。
 * Unity 對照：像一個 [Serializable] 小類別，加上讀檔時的 Sanitize。
 */
import type { ThrowLedgerState } from './LifeThrow';

export const LIFE_THROW_SAVE_MAX_BYTES = 4096;

export interface LifeThrowSave {
    /** 丟擲帳本（LifeThrowLedger.snapshot()）；沒丟過可缺 */
    ledger?: ThrowLedgerState;
    /** 最近一次決鬥的季（totalSeasonsElapsed）；0＝沒有 */
    duelSeason: number;
    /** 武將 id → 決鬥的季 */
    duelByGeneral: Record<string, number>;
    /** 武將 id → 輕傷到哪一季為止；跨存檔保留 */
    lightInjury: Record<string, number>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function seasonMap(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!isRecord(raw)) return out;
    for (const [id, v] of Object.entries(raw)) if (id && nonNeg(v)) out[id] = v;
    return out;
}

function ledgerOf(raw: unknown): ThrowLedgerState | undefined {
    if (!isRecord(raw) || !nonNeg(raw.day) || !nonNeg(raw.season)) return undefined;
    return raw as unknown as ThrowLedgerState;
}

export function normalizeLifeThrowSave(raw: unknown): LifeThrowSave | undefined {
    if (!isRecord(raw)) return undefined;
    const ledger = ledgerOf(raw.ledger);
    const out: LifeThrowSave = {
        ...(ledger ? { ledger } : {}),
        duelSeason: nonNeg(raw.duelSeason) ? raw.duelSeason : 0,
        duelByGeneral: seasonMap(raw.duelByGeneral),
        lightInjury: seasonMap(raw.lightInjury),
    };
    const empty = !ledger && out.duelSeason === 0 && Object.keys(out.duelByGeneral).length === 0 && Object.keys(out.lightInjury).length === 0;
    if (empty) return undefined;
    return new TextEncoder().encode(JSON.stringify(out)).length > LIFE_THROW_SAVE_MAX_BYTES ? undefined : out;
}
