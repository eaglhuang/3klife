// 非戰場音效表：純資料解析，不依賴 cc，方便測試。設定檔見 resources/data/ui-audio.json。
import uiAudioJson from '../../../resources/data/ui-audio.json';

export interface UiSfxEntry {
    /** audio bundle 的 clip 名（不含副檔名）；空字串表示靜默 */
    clip: string;
    volume: number;
}

export type UiSfxTable = Readonly<Record<string, UiSfxEntry>>;

/** 解析設定物件；格式不對的條目直接忽略（不丟例外）。 */
export function parseUiSfxTable(raw: unknown): UiSfxTable {
    const out: Record<string, UiSfxEntry> = {};
    const sfx = (raw as { sfx?: unknown } | null | undefined)?.sfx;
    if (!sfx || typeof sfx !== 'object') return out;
    for (const key of Object.keys(sfx as Record<string, unknown>)) {
        const row = (sfx as Record<string, unknown>)[key] as { clip?: unknown; volume?: unknown } | null;
        if (!row || typeof row !== 'object') continue;
        const clip = typeof row.clip === 'string' ? row.clip.trim() : '';
        const volume = typeof row.volume === 'number' && Number.isFinite(row.volume) ? Math.min(1, Math.max(0, row.volume)) : 1;
        out[key] = { clip, volume };
    }
    return out;
}

export const UI_SFX_TABLE: UiSfxTable = parseUiSfxTable(uiAudioJson);

/** 查一個音效 key；未知 key 或 clip 留空回傳 null（呼叫端直接靜默）。 */
export function resolveUiSfx(key: string, table: UiSfxTable = UI_SFX_TABLE): UiSfxEntry | null {
    const entry = table[key];
    if (!entry || entry.clip === '') return null;
    return entry;
}

/** gacha 稀有度 → 出貨音效 key；未知稀有度視為 R。 */
export function gachaRevealSfxKey(rarityTier: string | null | undefined): string {
    const tier = (rarityTier ?? '').toUpperCase();
    if (tier === 'SSR') return 'gacha.reveal.ssr';
    if (tier === 'SR') return 'gacha.reveal.sr';
    return 'gacha.reveal.r';
}

/** 一次十連取最高稀有度的出貨音效 key（SSR > SR > R）；空陣列視為 R。 */
export function bestGachaRevealSfxKey(tiers: readonly (string | null | undefined)[]): string {
    const rank = (tier: string | null | undefined): number => {
        const t = (tier ?? '').toUpperCase();
        return t === 'SSR' ? 0 : t === 'SR' ? 1 : 2;
    };
    let best: string | null | undefined = null;
    for (const tier of tiers) {
        if (best === null || rank(tier) < rank(best)) best = tier;
    }
    return gachaRevealSfxKey(best);
}

/**
 * 節流閘：兩次通過之間至少相隔 minIntervalMs 毫秒，連點不重複觸發。
 * 純函式（不依賴 cc），供 UiClickSfx 與測試共用。
 */
export function createIntervalGate(minIntervalMs: number): (nowMs: number) => boolean {
    let last = Number.NEGATIVE_INFINITY;
    return (nowMs: number): boolean => {
        if (nowMs - last < minIntervalMs) return false;
        last = nowMs;
        return true;
    };
}

/** 全域點擊音的最短間隔（ms）。 */
export const UI_CLICK_MIN_INTERVAL_MS = 80;

const WRAPPED_FLAG = '__uiClickSfxWrapped';

/**
 * 包住物件上的方法（只包一次）：先照呼叫原本的方法，原方法回傳值照回；
 * 之後才依 shouldPlay（呼叫前判斷）決定要不要播音效。音效丟例外只吞掉，不影響原方法。
 * 回傳 true 表示這次真的完成包裝；重複呼叫回傳 false。
 */
export function wrapMethodOnce(
    target: Record<string, unknown>,
    methodName: string,
    shouldPlay: (self: unknown) => boolean,
    onPlayed: () => void,
): boolean {
    if (target[WRAPPED_FLAG] === true) return false;
    const original = target[methodName];
    if (typeof original !== 'function') return false;
    target[methodName] = function (this: unknown, ...args: unknown[]): unknown {
        let play = false;
        try { play = shouldPlay(this); } catch { play = false; }
        const result = (original as (...a: unknown[]) => unknown).apply(this, args);
        if (play) {
            try { onPlayed(); } catch { /* 音效失敗不影響按鈕 */ }
        }
        return result;
    };
    target[WRAPPED_FLAG] = true;
    return true;
}

/** 表內所有用到的 clip 名（去重、略過留空）；預載介面音效只載這幾個檔。 */
export function uiSfxClipNames(table: UiSfxTable = UI_SFX_TABLE): string[] {
    const seen = new Set<string>();
    for (const key of Object.keys(table)) {
        const clip = table[key].clip;
        if (clip) seen.add(clip);
    }
    return Array.from(seen);
}

/**
 * clip 載入追蹤：沒登記過的才載；同一個 clip 同時只載一次；載好後登記。
 * 載入失敗靜默（不丟例外），之後再要求時會重試。
 */
export function createClipLoadTracker(
    hasClip: (name: string) => boolean,
    loadClip: (name: string, done: (clip: unknown | null) => void) => void,
    onLoaded: (name: string, clip: unknown) => void,
): { ensure(names: readonly string[]): void; pendingCount(): number } {
    const pending = new Set<string>();
    return {
        ensure(names: readonly string[]): void {
            for (const name of names) {
                if (!name || hasClip(name) || pending.has(name)) continue;
                pending.add(name);
                try {
                    loadClip(name, (clip) => {
                        pending.delete(name);
                        if (clip) onLoaded(name, clip);
                    });
                } catch {
                    pending.delete(name);
                }
            }
        },
        pendingCount(): number { return pending.size; },
    };
}

/**
 * 介面音效播放器：未登記的 clip 先觸發載入（當次不響）；已登記則依 key 做 80ms 節流後播放。
 * deps 皆為注入點，方便測試；AudioSystem 只負責接上實際的快取與播放。
 */
export function createUiSfxPlayer(deps: {
    table?: UiSfxTable;
    hasClip: (name: string) => boolean;
    ensure: (names: readonly string[]) => void;
    play: (clip: string, volume: number) => void;
    now?: () => number;
    minIntervalMs?: number;
}): (key: string) => void {
    const table = deps.table ?? UI_SFX_TABLE;
    const now = deps.now ?? Date.now;
    const interval = deps.minIntervalMs ?? UI_CLICK_MIN_INTERVAL_MS;
    const gates = new Map<string, (nowMs: number) => boolean>();
    return (key: string): void => {
        const entry = resolveUiSfx(key, table);
        if (!entry) return;
        if (!deps.hasClip(entry.clip)) {
            deps.ensure([entry.clip]);
            return;
        }
        let gate = gates.get(key);
        if (!gate) { gate = createIntervalGate(interval); gates.set(key, gate); }
        if (!gate(now())) return;
        deps.play(entry.clip, entry.volume);
    };
}
