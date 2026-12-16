// @spec-source → 戰場部署系統.md (doc_spec_0040) §E 第 9 項「編制預設 / 推薦」P2：儲存 sortie loadout 與戰前推薦
/**
 * SortieLoadoutPreset — 出征編制預設與推薦（純邏輯，不依賴 cc）
 *
 * 每位主將各存一組編制預設（參謀官 / 後勤官）。開戰前套用時，只保留目前仍可出戰、
 * 不是主將、且不重複的人選；失效的欄位回傳 null（視為不派），不自動替換成別人。
 *
 * 暫定（規格沒寫清楚）：
 *   - 一位主將只存一組預設，重新儲存會覆寫。
 *   - 推薦 = 套用預設的結果；不另外挑人，避免替玩家做決定（規格：推薦需玩家確認）。
 *
 * Unity 對照：像存讀一組「隊伍編成」：存的是 ID，讀回時逐一檢查角色是否還在名冊、還能上場。
 */
import type { SortieSupport } from '../managers/GameSession';

/**
 * 儲存的預設一筆（相容舊版）：舊版只有參謀 / 後勤；版本 2 多了卡槽 deck、帶隊武將 slotLeaders、儲存季。
 * 欄位都是選填，讀舊檔時由 normalizePresetV2 補預設，不丟棄。
 */
export interface SortiePresetEntry extends SortieSupport {
    readonly version?: number;
    readonly commanderId?: string;
    readonly deck?: readonly string[];
    readonly slotLeaders?: readonly (string | null)[];
    readonly savedAtSeason?: number | null;
}

/** 版本 2 預設（欄位齊全） */
export interface SortieLoadoutPresetV2 extends SortieSupport {
    readonly version: 2;
    readonly commanderId: string;
    /** 卡槽（虎符卡 id） */
    readonly deck: readonly string[];
    /** 帶隊武將（§8.2-6，卡 D 之後才有值） */
    readonly slotLeaders: readonly (string | null)[];
    readonly savedAtSeason: number | null;
}

/** 主將 id → 編制預設（參謀官 / 後勤官的武將 id，null 表示不派；可含版本 2 欄位） */
export type SortiePresetStore = Readonly<Record<string, SortiePresetEntry>>;

/** 把任何版本的一筆預設補成版本 2：缺 deck / slotLeaders 補空陣列，欄位型別不對的視為沒有 */
export function normalizePresetV2(entry: SortiePresetEntry | undefined, commanderId: string): SortieLoadoutPresetV2 | undefined {
    if (!entry || typeof entry !== 'object') return undefined;
    const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
    const deck = Array.isArray(entry.deck) ? entry.deck.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
    const slotLeaders = Array.isArray(entry.slotLeaders) ? entry.slotLeaders.map(str) : [];
    return {
        version: 2,
        commanderId,
        strategistUid: str(entry.strategistUid),
        deputyUid: str(entry.deputyUid),
        deck,
        slotLeaders,
        savedAtSeason: typeof entry.savedAtSeason === 'number' ? entry.savedAtSeason : null,
    };
}

export interface SortiePresetExtras {
    readonly deck?: readonly string[];
    readonly slotLeaders?: readonly (string | null)[];
    readonly savedAtSeason?: number | null;
}

/** 把目前的編制存成主將的預設（版本 2）；回傳新的 store，不修改舊的 */
export function savePresetFor(
    store: SortiePresetStore,
    commanderId: string,
    support: SortieSupport,
    extras: SortiePresetExtras = {},
): SortiePresetStore {
    const entry: SortieLoadoutPresetV2 = {
        version: 2,
        commanderId,
        strategistUid: support.strategistUid,
        deputyUid: support.deputyUid,
        deck: [...(extras.deck ?? [])],
        slotLeaders: [...(extras.slotLeaders ?? [])],
        savedAtSeason: extras.savedAtSeason ?? null,
    };
    return { ...store, [commanderId]: entry };
}

/**
 * 解析預設的卡槽：不在可用名單的卡 id 去掉並列入 dropped（不自動替補）；重複的只留第一張。
 * usableCardIds 是玩家持有且在目錄內的虎符 id。
 */
export function resolvePresetDeck(
    deck: readonly string[] | undefined,
    usableCardIds: ReadonlySet<string>,
): { deck: string[]; dropped: string[] } {
    const kept: string[] = [];
    const dropped: string[] = [];
    for (const id of deck ?? []) {
        if (usableCardIds.has(id) && !kept.includes(id)) kept.push(id);
        else if (!usableCardIds.has(id)) dropped.push(id);
    }
    return { deck: kept, dropped };
}

/** 解析預設的帶隊武將：不可出戰或是主將本人的欄位置空（位置保留，不補人） */
export function resolveSlotLeaders(
    leaders: readonly (string | null)[] | undefined,
    commanderId: string,
    deployableIds: ReadonlySet<string>,
): (string | null)[] {
    return (leaders ?? []).map((uid) => (uid && uid !== commanderId && deployableIds.has(uid) ? uid : null));
}

/**
 * 依目前可出戰名單解析預設：
 *   - 不是可出戰的人、或是主將本人 → 該欄 null
 *   - 參謀官與後勤官同一人 → 後勤官欄 null（保留先出現的參謀官）
 */
export function resolvePreset(
    preset: SortieSupport | undefined,
    commanderId: string,
    deployableIds: ReadonlySet<string>,
): SortieSupport {
    if (!preset) return { strategistUid: null, deputyUid: null };
    const usable = (uid: string | null): string | null =>
        uid && uid !== commanderId && deployableIds.has(uid) ? uid : null;
    const strategistUid = usable(preset.strategistUid);
    const deputyCandidate = usable(preset.deputyUid);
    return { strategistUid, deputyUid: deputyCandidate === strategistUid ? null : deputyCandidate };
}

/** 預設是否有任何一位仍然有效（沒有才不需要推薦） */
export function hasUsablePreset(resolved: SortieSupport): boolean {
    return resolved.strategistUid !== null || resolved.deputyUid !== null;
}
