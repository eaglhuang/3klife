// @spec-source → 生活技能專屬玩法企劃表；店面／熱區入口對照；PROG-2-12252
/**
 * SkillEntryMap.ts — 生活技能入口對照（純邏輯，不依賴 cc）
 *
 * 資料：assets/resources/data/life-skill-entry-map.json（skillId → 洛陽景點 → 練習熱區 → 圖示 → 解鎖）。
 * 熱區本身（座標、game）仍在 life-practice-hotspots.json；本表只回答「這項技能從哪個景點點進去、現在能不能玩」。
 */
import entryMapJson from '../../../../resources/data/life-skill-entry-map.json';

export interface SkillEntryIcon {
    /** 技能相關圖示代號（畫面用它挑圖形；不以文字當唯一標示） */
    id: string;
    /** 有技能插圖時的 resources 路徑（不含副檔名）；沒有則為 null */
    artPath: string | null;
}

export interface SkillEntry {
    skillId: string;
    /** 接線批次（1～5，一批約 10 項一張 PR） */
    batch: number;
    /** 熱區是否已搬到 spotId 對應的景點，玩家在該景點內點得到 */
    wired: boolean;
    /** 尚未接線的原因：景點場景還不在街道場景清單（籌備中，掛到最合適景點等場景上線） */
    pendingReason?: 'scene_not_in_street';
    /** 洛陽城景點 id（life-city-map.luoyang.json spots） */
    spotId: string;
    spotStatus: 'open' | 'preparing';
    /** life-practice-hotspots.json 的熱區 id */
    hotspotId: string;
    /** 熱區顯示名的 i18n 鍵 */
    hotspotName: string;
    icon: SkillEntryIcon;
    unlock: { minSeason: number };
}

export interface SkillEntryFacts {
    /** 目前遊戲季序號（第一季＝1） */
    seasonIndex: number;
}

export type SkillEntryLockReason = 'season' | 'preparing';

export interface SkillEntryAvailability {
    playable: boolean;
    /** 不能玩的原因：未到開放季、或景點籌備中 */
    reason: SkillEntryLockReason | null;
}

const ENTRIES: readonly SkillEntry[] = (entryMapJson as unknown as { entries: SkillEntry[] }).entries;
const BY_SKILL = new Map<string, SkillEntry>(ENTRIES.map((e) => [e.skillId, e]));

export function listSkillEntries(): readonly SkillEntry[] {
    return ENTRIES;
}

/** 技能 → 入口；查不到回 null */
export function resolveSkillEntry(skillId: string | null | undefined): SkillEntry | null {
    return (skillId && BY_SKILL.get(skillId)) || null;
}

/** 景點 → 此處可練的技能入口（預設只列已接線的；includePlanned 可含尚未接線的） */
export function listEntriesForSpot(spotId: string, opts: { includePlanned?: boolean } = {}): SkillEntry[] {
    return ENTRIES.filter((e) => e.spotId === spotId && (opts.includePlanned || e.wired));
}

/** 某接線批次的所有入口 */
export function listEntriesForBatch(batch: number): SkillEntry[] {
    return ENTRIES.filter((e) => e.batch === batch);
}

/** 此刻能不能從該入口進去玩 */
export function entryAvailability(entry: SkillEntry, facts: SkillEntryFacts): SkillEntryAvailability {
    if (facts.seasonIndex < entry.unlock.minSeason) return { playable: false, reason: 'season' };
    if (entry.spotStatus === 'preparing') return { playable: false, reason: 'preparing' };
    return { playable: true, reason: null };
}
