// @spec-source → 羈絆收藏懷念館總規格（1226）第二部收藏庫；神秘圖鑑總規格書 (doc_spec_1350) §6.1
/**
 * KeepsakeCollection — 收藏庫在共用 COL 收藏框架上的純規則與接口（不 import cc）。
 *
 * - 解鎖、階梯領取沿用 collection.unlock／claim 與 collectionState；本層不寫狀態、不新增存檔欄位。
 * - 不列入集滿的藏品放進同主題的另一本（`<themeId>_extra`，無階梯），框架的收集度因此不必改。
 * - 加成自成一層：同類同子項只相加，不與其他加成相乘，各類別有獨立上限。
 *   數值與上限由呼叫端資料提供，0 表示未定（不生效）。
 */
import {
    computeStats,
    unlockedEntries,
    type CollectionConfigV1,
    type CollectionDefV1,
    type CollectionStateV1,
} from './CollectionRules';

export type KeepsakeBonusCategory = 'troopAttack' | 'armyWide' | 'domestic' | 'commerce' | 'lifeCircle';

export interface KeepsakeBonusDef {
    category: KeepsakeBonusCategory;
    /** 子項代號（兵種、內政分項等）；分項各算 */
    key: string;
    /** 0 = 未定 */
    value: number;
}

export interface KeepsakeEntryDef {
    entryId: string;
    rarity: 'common' | 'rare';
    /** 解鎖事件代號；條件（次數、對象）是否達成由玩法系統判定 */
    unlockOn: string;
    /** 預設列入集滿 */
    countsTowardFull?: boolean;
}

export interface KeepsakeThemeDef {
    themeId: string;
    entries: KeepsakeEntryDef[];
    /** 空字串 = 獎勵未定 */
    halfRewardId: string;
    fullRewardId: string;
    /** 集滿後永久生效的加成 */
    fullBonuses: KeepsakeBonusDef[];
}

/** 各類別上限；缺或 0 = 未定 */
export type KeepsakeBonusCaps = Partial<Record<KeepsakeBonusCategory, number>>;

export interface KeepsakeUnlockWrite {
    collectionId: string;
    entryId: string;
}

export interface KeepsakeProgress {
    themeId: string;
    total: number;
    unlockedCount: number;
    half: boolean;
    full: boolean;
}

export interface KeepsakeBonusView {
    /** 各來源相加（未套上限） */
    raw: number;
    /** 實際生效值 */
    value: number;
    cap: number;
    atCap: boolean;
}

const HALF_RATIO = 0.5;
const FULL_RATIO = 1;

const extraId = (themeId: string): string => `${themeId}_extra`;
const counts = (entry: KeepsakeEntryDef): boolean => entry.countsTowardFull !== false;

/** 主題的主冊：只含列入集滿的藏品；階梯 0 = 半數、1 = 集滿（索引固定） */
function mainDef(theme: KeepsakeThemeDef): CollectionDefV1 {
    return {
        collectionId: theme.themeId,
        scope: 'global',
        entries: theme.entries.filter(counts).map(({ entryId, rarity }) => ({ entryId, rarity })),
        tiers: [
            { ratio: HALF_RATIO, rewardId: theme.halfRewardId },
            { ratio: FULL_RATIO, rewardId: theme.fullRewardId },
        ],
    };
}

/** 主題定義轉成框架的 collection-def.v1（併入 CollectionPorts.config.collections） */
export function buildKeepsakeCollections(themes: readonly KeepsakeThemeDef[]): CollectionConfigV1['collections'] {
    const out: CollectionDefV1[] = [];
    for (const theme of themes) {
        const main = mainDef(theme);
        if (main.entries.length > 0) out.push(main);
        const extras = theme.entries.filter((e) => !counts(e)).map(({ entryId, rarity }) => ({ entryId, rarity }));
        if (extras.length > 0) out.push({ collectionId: extraId(theme.themeId), scope: 'global', entries: extras, tiers: [] });
    }
    return out;
}

/** 解鎖事件入口：回傳要交給 collection.unlock 的項目（已解鎖者略過） */
export function planKeepsakeUnlocks(
    themes: readonly KeepsakeThemeDef[],
    state: CollectionStateV1,
    event: string,
): KeepsakeUnlockWrite[] {
    const writes: KeepsakeUnlockWrite[] = [];
    for (const theme of themes) {
        for (const entry of theme.entries) {
            if (entry.unlockOn !== event) continue;
            const collectionId = counts(entry) ? theme.themeId : extraId(theme.themeId);
            const owned = state.unlocked[collectionId] ?? [];
            if (owned.indexOf(entry.entryId) < 0) writes.push({ collectionId, entryId: entry.entryId });
        }
    }
    return writes;
}

/** 集半／集滿判定；沒有可計藏品的主題兩者都是 false */
export function keepsakeProgress(state: CollectionStateV1, theme: KeepsakeThemeDef): KeepsakeProgress {
    const def = mainDef(theme);
    // 只算定義內的條目，存檔殘留的舊條目不灌水
    const owned = unlockedEntries(state, def, null);
    const known = def.entries.map((e) => e.entryId).filter((id) => owned.indexOf(id) >= 0);
    const stats = computeStats({ unlocked: { [theme.themeId]: known }, claimed: {} }, def, null);
    return {
        themeId: theme.themeId,
        total: stats.total,
        unlockedCount: stats.unlockedCount,
        half: stats.tiers[0].reached,
        full: stats.tiers[1].reached,
    };
}

/** 加成查詢：只回收藏庫這一層，呼叫端不得再拿它去乘其他加成 */
export function keepsakeBonus(
    themes: readonly KeepsakeThemeDef[],
    state: CollectionStateV1,
    category: KeepsakeBonusCategory,
    key: string,
    caps: KeepsakeBonusCaps,
): KeepsakeBonusView {
    let raw = 0;
    for (const theme of themes) {
        if (!keepsakeProgress(state, theme).full) continue;
        for (const bonus of theme.fullBonuses) {
            if (bonus.category === category && bonus.key === key) raw += bonus.value;
        }
    }
    const cap = caps[category] ?? 0;
    return { raw, value: Math.min(raw, cap), cap, atCap: cap > 0 && raw >= cap };
}
