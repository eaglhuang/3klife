/**
 * DO 每日冷備份（SRV-11 doc_spec_1619 第 3 章、第 9 章第 2 點），PROG-2-12296。
 *
 * - 玩家 DO 有變動（存檔快照或付費貨幣帳本有新列）時記下當天日期，alarm 排到下一個 UTC 午夜。
 * - alarm 到點寫 R2 `backup/do/<日期>/<玩家>.json.gz`：最新一份存檔快照、上次備份後的帳本列、目前餘額。
 *   每位玩家自己備份，不需要每日 Cron 掃全體玩家（Worker 也列不出所有 DO）。
 * - 保留 90 天：每日 Cron 用 sweepR2 刪；帳號刪除時刪這位玩家最近 91 天的備份。
 * - R2 版本化是 Cloudflare 後台設定，由使用者開啟，不在程式裡。
 *
 * Unity 對照：像每天自動把 PlayerPrefs 與交易紀錄另存一份到雲端，壞了可以拿回來重建。
 */
export const DO_BACKUP_PREFIX = 'backup/do/';
export const DO_BACKUP_DAYS = 90;
export const DO_BACKUP_VERSION = 1;

const DAY = 24 * 3_600_000;

export function utcDayOf(t: number): string {
    return new Date(t).toISOString().slice(0, 10);
}

export function doBackupKey(day: string, playerId: string): string {
    return `${DO_BACKUP_PREFIX}${day}/${playerId}.json.gz`;
}

/** 下一個 UTC 午夜（剛好在午夜時給隔天午夜） */
export function nextUtcMidnight(t: number): number {
    return (Math.floor(t / DAY) + 1) * DAY;
}

/** 帳號刪除用：這位玩家從今天往回 DO_BACKUP_DAYS 天的所有可能路徑（R2 一次最多刪 1000 個） */
export function doBackupKeysForPlayer(playerId: string, now: number): string[] {
    const keys: string[] = [];
    for (let i = 0; i <= DO_BACKUP_DAYS; i++) keys.push(doBackupKey(utcDayOf(now - i * DAY), playerId));
    return keys;
}
