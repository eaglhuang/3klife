/**
 * ConfigVersions：配表版本保留與 E703 判定。PROG-2-12290
 *
 * - 規格：SRV-01（doc_spec_1609）第 9 章：配表版本已退役的命令照收，標 E703，不重演，只套產出上限。
 * - 資料：D1 config_versions（doc_spec_1615 第 3.7 節）；retired_at 有值＝已退役。
 * - 保留政策（Q-SRV-10 建議值，企劃可改）：最新 3 版一律保留，30 天內發布的也保留，兩者取較寬。
 * - 表是空的（還沒正式發布過配表）就不做檢查，避免開發期所有命令都被標 E703。
 *
 * Unity 對照：像 Addressables 的舊 catalog 保留幾版；太舊的 catalog 下架後，玩家用舊版算的結果只收不驗。
 */
export interface ConfigVersionRow {
    config_ver: string;
    published_at: number;
    retired_at: number | null;
}

export interface ConfigRetention {
    keepLatest: number;
    keepDays: number;
}

export const DEFAULT_CONFIG_RETENTION: Readonly<ConfigRetention> = Object.freeze({ keepLatest: 3, keepDays: 30 });

export type ConfigVerStatus = 'ok' | 'expired' | 'unchecked';

export function decideConfigVer(ver: string, rows: readonly ConfigVersionRow[]): ConfigVerStatus {
    if (rows.length === 0) return 'unchecked';
    const hit = rows.find(r => r.config_ver === ver);
    return hit && hit.retired_at === null ? 'ok' : 'expired';
}

export function versionsToRetire(rows: readonly ConfigVersionRow[], now: number, retention: ConfigRetention = DEFAULT_CONFIG_RETENTION): string[] {
    const active = rows.filter(r => r.retired_at === null).sort((a, b) => b.published_at - a.published_at);
    const cutoff = now - retention.keepDays * 24 * 3_600_000;
    return active.slice(retention.keepLatest).filter(r => r.published_at < cutoff).map(r => r.config_ver);
}

export async function loadConfigVersions(db: D1Database): Promise<ConfigVersionRow[]> {
    const r = await db.prepare('SELECT config_ver, published_at, retired_at FROM config_versions').all<ConfigVersionRow>();
    return r.results ?? [];
}

/** 每日 Cron：把超出保留範圍的版本標退役；回傳退役的版本 */
export async function retireConfigVersions(db: D1Database, now: number, retention: ConfigRetention = DEFAULT_CONFIG_RETENTION): Promise<string[]> {
    const retire = versionsToRetire(await loadConfigVersions(db), now, retention);
    if (retire.length > 0) {
        await db.batch(retire.map(v => db.prepare('UPDATE config_versions SET retired_at = ? WHERE config_ver = ? AND retired_at IS NULL').bind(now, v)));
    }
    return retire;
}
