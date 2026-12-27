/**
 * WarShowSeen — 哪些天下戰事已經演過（純邏輯）。記在本機，不是存檔欄位：換裝置會再演一次。
 * 同一個家族重開新局（季號比記過的小）就整份丟掉。
 * Unity 對照：PlayerPrefs 上的一小份清單。
 */
export interface SeenStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const WAR_SHOW_SEEN_MAX = 200;
const keyOf = (clanUuid: string): string => `ucuf.world-war.seen.${clanUuid}`;

function read(storage: SeenStorage, clanUuid: string, season: number): string[] {
    try {
        const raw = JSON.parse(storage.getItem(keyOf(clanUuid)) ?? 'null') as { season?: unknown; keys?: unknown } | null;
        if (!raw || typeof raw.season !== 'number' || raw.season > season || !Array.isArray(raw.keys)) return [];
        return raw.keys.filter((k): k is string => typeof k === 'string');
    } catch {
        return [];
    }
}

/** season＝已過季數；交給 buildWarPlan 的 seen */
export function loadWarShowSeen(storage: SeenStorage, clanUuid: string, season: number): Set<string> {
    return new Set(read(storage, clanUuid, season));
}

export function markWarShowSeen(storage: SeenStorage, clanUuid: string, season: number, keys: readonly string[]): void {
    const all = Array.from(new Set([...read(storage, clanUuid, season), ...keys])).slice(-WAR_SHOW_SEEN_MAX);
    try { storage.setItem(keyOf(clanUuid), JSON.stringify({ season, keys: all })); } catch { /* 寫不進去就下次再演 */ }
}
