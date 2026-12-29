/**
 * WarShowSeen — 本機「看過沒」清單（純邏輯）。記在本機，不是存檔欄位：換裝置會再演一次。
 * 兩種共用同一套讀寫：天下戰事演過哪些（WarShowSeen）、丟城通知看過哪些（SiegeLostSeen）。
 * 同一個家族重開新局（季號比記過的小）就整份丟掉。
 * Unity 對照：PlayerPrefs 上的一小份清單。
 */
import { defaultKeyValueStore } from '../api/remote/ServerLink';

export interface SeenStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const WAR_SHOW_SEEN_MAX = 200;
const keyOf = (clanUuid: string): string => `ucuf.world-war.seen.${clanUuid}`;
const siegeLostKeyOf = (clanUuid: string): string => `ucuf.siege-lost.seen.${clanUuid}`;

function readKeys(storage: SeenStorage, key: string, season: number): string[] {
    try {
        const raw = JSON.parse(storage.getItem(key) ?? 'null') as { season?: unknown; keys?: unknown } | null;
        if (!raw || typeof raw.season !== 'number' || raw.season > season || !Array.isArray(raw.keys)) return [];
        return raw.keys.filter((k): k is string => typeof k === 'string');
    } catch {
        return [];
    }
}

function writeKeys(storage: SeenStorage, key: string, season: number, keys: readonly string[], max: number): void {
    const all = Array.from(new Set(keys)).slice(-max);
    try { storage.setItem(key, JSON.stringify({ season, keys: all })); } catch { /* 寫不進去就下次再演／再跳 */ }
}

/** season＝已過季數；交給 buildWarPlan 的 seen */
export function loadWarShowSeen(storage: SeenStorage, clanUuid: string, season: number): Set<string> {
    return new Set(readKeys(storage, keyOf(clanUuid), season));
}

export function markWarShowSeen(storage: SeenStorage, clanUuid: string, season: number, keys: readonly string[]): void {
    writeKeys(storage, keyOf(clanUuid), season, [...readKeys(storage, keyOf(clanUuid), season), ...keys], WAR_SHOW_SEEN_MAX);
}

// ---- 丟城通知（乙）：season＝總季數；分局用家族 clanUuid ----

export function loadSiegeLostSeen(storage: SeenStorage, clanUuid: string, season: number): Set<string> {
    return new Set(readKeys(storage, siegeLostKeyOf(clanUuid), season));
}

export function markSiegeLostSeen(storage: SeenStorage, clanUuid: string, season: number, keys: readonly string[]): void {
    writeKeys(storage, siegeLostKeyOf(clanUuid), season, [...readKeys(storage, siegeLostKeyOf(clanUuid), season), ...keys], WAR_SHOW_SEEN_MAX);
}

/** 丟城通知的記憶體後備（拿不到本機儲存時用；同一個行程內有效） */
const siegeLostMemory = new Map<string, string>();
const siegeLostMemoryStore: SeenStorage = {
    getItem: (k) => siegeLostMemory.get(k) ?? null,
    setItem: (k, v) => { siegeLostMemory.set(k, v); },
};

/** 丟城通知的已看紀錄存放：本機儲存優先，拿不到才退回記憶體 */
export function siegeLostSeenStore(local: SeenStorage | null = defaultKeyValueStore()): SeenStorage {
    return local ?? siegeLostMemoryStore;
}

/** 開新局：清掉這個 clanUuid 的丟城「看過」紀錄（同種子會撞同一個 clanUuid，不清就漏掉新局的通知） */
export function clearSiegeLostSeen(storage: SeenStorage, clanUuid: string): void {
    try { storage.setItem(siegeLostKeyOf(clanUuid), 'null'); } catch { /* 寫不進去就維持原樣 */ }
}

/** 還沒看過的（保持原順序） */
export function unseenSiegeLost<T extends { readonly key: string }>(list: readonly T[], seen: ReadonlySet<string>): T[] {
    return list.filter((c) => !seen.has(c.key));
}
