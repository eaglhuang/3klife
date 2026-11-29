// @spec-source → Q版生活技能與生活白因子同好相性規格書 QLIFE-03 §5～§6（doc_spec_1499）；PROG-2-10343
/**
 * StreetSkillModel — 市井大街 Q 頭的生活技能純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 職責：
 *  1. 時段結算：每位在店裡的武將依所在場景練技能（走路中不算，精力走既有帳本）；
 *  2. 同道中人偵測：同場景、閒置、同一技能雙方 ≥ 同好門檻（預設 Lv3）→ 回該對與技能，附冷卻避免洗版；
 *  3. 靠攏位置：兩位 Q 頭走到彼此身旁（保持 separateActors 的最小間距，不疊在一起）。
 * 不負責：畫面泡泡、點擊說明的繪製（StreetQHeadProto）。
 */
import { DEFAULT_LIFE_SKILLS, DEFAULT_LINEAGE_COMPAT, peerBubbleSkill } from '../../core/life/LifeSkills';
import type { LifeSkillBook, LifeSkillsConfig, LineageCompatConfig, PracticeResult } from '../../core/life/LifeSkills';
import type { EnergyLevel } from '../../core/life/LifeEnergy';
import { lifeIdOfCast } from './LifeSkillPresenter';

export type { StreetSkillCfg } from './StreetQHeadModel';

export interface StreetSkillActor {
    /** 街道名冊 id（底線）。 */
    castId: string;
    venue: string;
    /** true＝已站定在店前（不是走路中、不是正在聊天） */
    settled: boolean;
    x: number;
}

/** 時段結算：只算站定的人。回傳每位武將本次練到的技能（空陣列不列）。 */
export function settleStreetSlot(
    book: LifeSkillBook, actors: readonly StreetSkillActor[], energyLevelOf: (castId: string) => EnergyLevel,
    festivals?: string[],
): Record<string, PracticeResult[]> {
    const out: Record<string, PracticeResult[]> = {};
    for (const a of actors) {
        if (!a.settled) continue;
        const r = book.practiceSlot(lifeIdOfCast(a.castId), a.venue, { energyLevel: energyLevelOf(a.castId), festivals });
        if (r.length > 0) out[a.castId] = r;
    }
    return out;
}

export interface PeerPair { aId: string; bId: string; skillId: string }

export function pairKey(aId: string, bId: string): string { return aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`; }

/**
 * 找一對該冒「同道中人」的人：兩人都站定、同場景、同技能都達門檻、這一對不在冷卻。
 * 多對符合時取名冊順序最前的一對（穩定、可重現）。
 */
export function findPeerPair(
    book: LifeSkillBook, actors: readonly StreetSkillActor[], coolingPairs: ReadonlySet<string>,
    cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS, compat: LineageCompatConfig = DEFAULT_LINEAGE_COMPAT,
): PeerPair | null {
    const ready = actors.filter((a) => a.settled);
    for (let i = 0; i < ready.length; i++) {
        for (let j = i + 1; j < ready.length; j++) {
            const a = ready[i];
            const b = ready[j];
            if (a.venue !== b.venue || coolingPairs.has(pairKey(a.castId, b.castId))) continue;
            const skill = peerBubbleSkill(cfg, compat,
                { scene: a.venue, levels: book.levels(lifeIdOfCast(a.castId)) },
                { scene: b.venue, levels: book.levels(lifeIdOfCast(b.castId)) });
            if (skill) return { aId: a.castId, bId: b.castId, skillId: skill };
        }
    }
    return null;
}

/** 靠攏：兩人往中點各退半個間距；先天在左的仍在左，間距＝need（頭徑 × gatherGapD）。 */
export function gatherTargets(ax: number, bx: number, need: number): { ax: number; bx: number } {
    const mid = (ax + bx) / 2;
    const left = ax <= bx;
    return left ? { ax: mid - need / 2, bx: mid + need / 2 } : { ax: mid + need / 2, bx: mid - need / 2 };
}
