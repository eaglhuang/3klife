// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §3.1、§4.1；PROG-2-12523
/**
 * 伺服器配表包：伺服器重演命令要用的配表（目前只有獎勵設定＝基礎獎池＋轉蛋池）。
 * - configVer ＝ 'cfg1-' ＋ 內容 sha256 前 16 碼：同內容同版本，遊戲的命令紀錄帶它，伺服器依它從 R2 讀同一份。
 * - 轉蛋池在發布時就展開好（武將表、支援卡表都已代入），伺服器不用再讀名單。
 *
 * Unity 對照：像 Addressables 的 content hash，資料一變 hash 就變，伺服器用 hash 找到同一份 catalog。
 */
import { sha256Hex, stableStringify } from '../battle/BattleInputLog';
import { normalizeRewardConfig, type RewardConfigV1, type RewardPoolDef } from '../reward/RewardConfig';

export const SERVER_CONFIG_BUNDLE_VERSION = 1;
const CONFIG_VER_PREFIX = 'cfg1-';

export interface ServerConfigBundle {
    v: number;
    reward: RewardConfigV1;
}

export function configVerOf(bundle: ServerConfigBundle): string {
    return CONFIG_VER_PREFIX + sha256Hex(stableStringify(bundle)).slice(0, 16);
}

/** R2 物件路徑（對應 D1 config_versions.r2_prefix = config/<ver>/） */
export function serverConfigObjectKey(configVer: string): string {
    return `config/${configVer}/server-config.json`;
}

/** 基礎獎勵設定＋轉蛋池：轉蛋池覆蓋同 id 獎池，其他保留；沒有轉蛋池回原設定（ServiceLoader 與發布工具共用） */
export function effectiveRewardConfig(base: RewardConfigV1, extraPools: readonly RewardPoolDef[] | null): RewardConfigV1 {
    if (!extraPools || extraPools.length === 0) return base;
    return { ...base, pools: [...base.pools.filter((p) => !extraPools.some((e) => e.id === p.id)), ...extraPools] };
}

/** 解析並驗證：格式對、而且內容雜湊等於版本才收；否則回 null（不信任被改過或放錯的配表） */
export function parseServerConfigBundle(text: string, configVer: string): ServerConfigBundle | null {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return null; }
    const b = raw as Partial<ServerConfigBundle> | null;
    if (!b || typeof b !== 'object' || b.v !== SERVER_CONFIG_BUNDLE_VERSION || !b.reward || typeof b.reward !== 'object') return null;
    const bundle: ServerConfigBundle = { v: b.v, reward: b.reward as RewardConfigV1 };
    if (configVerOf(bundle) !== configVer) return null;
    // 已驗過雜湊；再正規化一次讓欄位預設值齊全（正規化不改已正規化的內容）
    return { v: bundle.v, reward: normalizeRewardConfig(bundle.reward) };
}
