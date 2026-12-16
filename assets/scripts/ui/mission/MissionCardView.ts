// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§5.1；任務新畫面（PROG-2-12393）
/**
 * MissionCardView — 任務新畫面的顯示規則：誰拿手、推薦誰、要花什麼、可得什麼。純邏輯，不依賴 cc。
 *
 * 彩圈只代表「任務看重的能力強不強」，門檻和內政頁同一份；成功機會一律用服務層投影後的文字，
 * 這裡拿不到也不推算真正的成功率。
 *
 * Unity 對照：像一個只讀的 ViewModel 工具類，畫面元件只負責照著畫。
 */
import type { MissionStatKey, Revealable } from '../../core/mission/MissionTypes';
import { DEFAULT_DOMESTIC_UX, type DomesticLineLevel, type DomesticRingTier } from '../../core/systems/DomesticGovernorView';
import type { MissionTr } from '../core/HallDetailActionStates';
import { missionRewardIcon, type MissionIcon } from './MissionIconModel';
import { resolveOne, revealableText } from './MissionProjectionText';

export type MissionStatWeights = Readonly<Partial<Record<MissionStatKey, number>>>;

/** 任務看重的能力加權平均（0～100）；任務沒寫看重什麼就當普通 */
export function missionAptitude(weights: MissionStatWeights, stats: MissionStatWeights): number {
    let sum = 0;
    let total = 0;
    for (const key of Object.keys(weights) as MissionStatKey[]) {
        const w = weights[key] ?? 0;
        if (w <= 0) continue;
        sum += (stats[key] ?? 0) * w;
        total += w;
    }
    return total > 0 ? sum / total : 60;
}

/** 彩圈等級 1 灰～5 金；門檻與內政頁相同 */
export function missionRingTier(weights: MissionStatWeights, stats: MissionStatWeights, thresholds: readonly number[] = DEFAULT_DOMESTIC_UX.ringThresholds): DomesticRingTier {
    const value = missionAptitude(weights, stats);
    return (1 + thresholds.filter((min) => value >= min).length) as DomesticRingTier;
}

/** 服務層 CandidateView 的必要欄位 */
export interface MissionCandidateInput {
    generalId: string;
    name: string;
    blockText: string;
    volunteer: boolean;
    rate: Pick<Revealable, 'text' | 'lo' | 'hi' | 'i18n'>;
}

export interface MissionPickRow {
    id: string;
    name: string;
    tier: DomesticRingTier;
    /** 依底細能看到的成功機會，例「高」「80～100%」 */
    chanceText: string;
    volunteer: boolean;
    /** 不能派的原因；可派為空字串 */
    blockedText: string;
}

/** 服務層的「成功率：高」「約 80～100%」只留後半，前面由畫面寫「成功機會」 */
export function missionChanceText(rate: Pick<Revealable, 'text' | 'lo' | 'hi' | 'i18n'>, tr?: MissionTr): string {
    if (rate.lo !== undefined && rate.hi !== undefined) return `${rate.lo}～${rate.hi}%`;
    const level = rate.i18n?.[0]?.args?.[0];
    return level && typeof level === 'object' && 'key' in level ? resolveOne(level, tr, level.fb ?? '') : revealableText(rate, tr);
}

/** 選人列：順序照服務層（可派、舉手、成功機會），不重排，才會和「交給阿米選」挑到同一個人 */
export function buildMissionPickRows(
    candidates: readonly MissionCandidateInput[],
    statsOf: (generalId: string) => MissionStatWeights | undefined,
    weights: MissionStatWeights,
    thresholds?: readonly number[],
    tr?: MissionTr,
): MissionPickRow[] {
    return candidates.map((c) => ({
        id: c.generalId,
        name: c.name,
        tier: missionRingTier(weights, statsOf(c.generalId) ?? {}, thresholds),
        chanceText: missionChanceText(c.rate, tr),
        volunteer: c.volunteer && !c.blockText,
        blockedText: c.blockText,
    }));
}

/** 「交給阿米選」挑的人：第一位能派的；全員都不能派回 null */
export const pickMissionBest = (rows: readonly MissionPickRow[]): MissionPickRow | null => rows.find((r) => !r.blockedText) ?? null;

/** 台詞程度：舉手或紫金圈＝自薦；灰圈＝推薦別人 */
export function missionLineLevel(row: Readonly<MissionPickRow>): DomesticLineLevel {
    if (row.volunteer || row.tier >= 4) return 'strong';
    return row.tier >= 2 ? 'mid' : 'weak';
}

/** 不拿手的人推薦誰：能派、圈比他高的人裡圈最高的一位（同圈取排前面的）；沒有就回 null，不亂報名字 */
export function recommendForMission(rows: readonly MissionPickRow[], speakerId: string): MissionPickRow | null {
    const speaker = rows.find((r) => r.id === speakerId);
    if (!speaker) return null;
    let best: MissionPickRow | null = null;
    for (const r of rows) {
        if (r.id === speakerId || r.blockedText || r.tier <= speaker.tier) continue;
        if (!best || r.tier > best.tier) best = r;
    }
    return best;
}

/** 底細條旁邊那句白話的翻譯鍵；每一段對應看得到的東西變多 */
export function missionIntelHintKey(intel: number): string {
    const step = intel >= 100 ? 100 : intel >= 90 ? 90 : intel >= 60 ? 60 : intel >= 30 ? 30 : 0;
    return `ui.mission.ux.intel_${step}`;
}

export interface MissionStock { grain: number; troops: number; gold: number; silver: number }
export interface MissionCostItem { icon: MissionIcon; amount: number; /** 還缺多少；夠就是 0 */ short: number; /** 付完剩多少 */ left: number }

/** 要花的資源：0 的不列；精力與時間由畫面另外寫 */
export function buildMissionCostItems(cost: Readonly<MissionStock>, stock: Readonly<MissionStock>): MissionCostItem[] {
    return (['grain', 'troops', 'gold', 'silver'] as const)
        .filter((k) => cost[k] > 0)
        .map((k) => ({ icon: k, amount: cost[k], short: Math.max(0, cost[k] - stock[k]), left: Math.max(0, stock[k] - cost[k]) }));
}

export interface MissionGainItem { icon: MissionIcon; kind: string; text: string }

/** 可得：還不知道數量寫「？」，固定數寫一個數字，有機率的寫最少～最多 */
export function buildMissionGainItems(items: ReadonlyArray<{ kind: string; lo?: number; hi?: number }>): MissionGainItem[] {
    return items.map(({ kind, lo, hi }) => ({
        icon: missionRewardIcon(kind),
        kind,
        text: lo === undefined || hi === undefined ? '？' : lo === hi ? `${hi}` : `${lo}～${hi}`,
    }));
}
