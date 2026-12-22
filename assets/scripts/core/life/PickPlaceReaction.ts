// @spec-source → Q版生活系統規格書 QLIFE-01 第 6.8.2 節（放到建築：反應演出）與 6.10.4；PROG-2-10301
/**
 * PickPlaceReaction.ts — 抓起放下：武將被放進建築後的反應判定（純邏輯，不依賴 cc）
 *
 * 職責：評價（喜歡／普通／討厭）、打烊／客滿／太累的特殊結果、性格台詞變體、連續討厭拒抓計數、
 *       反應對心情與精力的影響（回增量）。
 * 不負責：拖曳手勢、傳送動畫、台詞文字（只回 i18n key）、心情／精力落地（呼叫端寫入）。
 */
import reactionData from '../../../resources/data/life-pickplace-scene-reactions.json';
import { baseAffinity } from './LifeFactors';
import { DEFAULT_LIFE_ENERGY, energyLevel, isRestScene } from './LifeEnergy';
import type { LifeEnergyConfig } from './LifeEnergy';
import { effectiveChronotype } from './GeneralPrefsWire';
import type { GeneralPrefsTable } from './GeneralPrefs';
import type { LifeSceneDef, ResolvedLifeProfile } from './types';

export type PickPlaceKind = 'love' | 'neutral' | 'hate' | 'closed' | 'full' | 'tooTired';

interface ReactionEntry { symbol: string; lineKey: string; moodDelta: number; stayslots: number; returns: boolean }

export interface PickPlaceConfig {
    schema: string;
    levelThreshold: { love: number; hate: number };
    love: ReactionEntry;
    neutral: ReactionEntry;
    hate: ReactionEntry;
    closed: ReactionEntry;
    full: ReactionEntry;
    tooTired: ReactionEntry;
    traitVariant: Record<string, Partial<Record<PickPlaceKind, string>>>;
    propBonus: { gestureChanceMul: number };
    eventChanceOnLove: number;
    hateStreak: { limit: number; refuseSlots: number; refuseSymbol: string; refuseLineKey: string };
    exhaustedAcceptsRestScenes: boolean;
}

export const DEFAULT_PICKPLACE: PickPlaceConfig = reactionData as unknown as PickPlaceConfig;

export interface PickPlaceInput {
    profile: ResolvedLifeProfile;
    scene: LifeSceneDef;
    /** 放下當下的時段（1～7） */
    slot: number;
    /** 該場景目前人數（不含被放的人） */
    occupants: number;
    /** 武將精力（沒給＝不看疲勞） */
    energy?: number;
    /** 武將喜好表：作息（晚出）與挑場所同一套判斷（effectiveChronotype）；沒給＝照 life-profile */
    prefs?: GeneralPrefsTable | null;
    /** 性格代號（Brave／Loyal 有台詞變體），沒給＝無變體 */
    trait?: string;
}

export interface PickPlaceResult {
    kind: PickPlaceKind;
    /** 喜好原始分 0～100 */
    score: number;
    symbol: string;
    lineKey: string;
    moodDelta: number;
    /** 留在該場景做原本活動的時段數 */
    stayslots: number;
    /** 會自己走回原場景 */
    returns: boolean;
    /** 該場景有武將專屬道具時，稀有舉止機率倍率（1＝無加成） */
    gestureChanceMul: number;
    /** 喜歡時觸發場景事件的機率 */
    eventChance: number;
    /** 要記到精力帳本的事件（LifeEnergyBook.applyEvent） */
    energyEvent: string;
}

function build(cfg: PickPlaceConfig, kind: PickPlaceKind, score: number, input: PickPlaceInput, energyEvent: string): PickPlaceResult {
    const e = cfg[kind];
    const variant = input.trait ? cfg.traitVariant[input.trait]?.[kind] : undefined;
    const hasProp = !!input.profile.props[input.scene.id];
    return {
        kind, score, symbol: e.symbol, lineKey: variant ?? e.lineKey, moodDelta: e.moodDelta, stayslots: e.stayslots, returns: e.returns,
        gestureChanceMul: kind === 'love' && hasProp ? cfg.propBonus.gestureChanceMul : 1,
        eventChance: kind === 'love' ? cfg.eventChanceOnLove : 0,
        energyEvent,
    };
}

function sceneIsOpen(scene: LifeSceneDef, slot: number, nightOwl: boolean): boolean {
    return scene.openSlots.indexOf(slot) >= 0 || (nightOwl && !!scene.nightOwlSlots && scene.nightOwlSlots.indexOf(slot) >= 0);
}

/**
 * 判定順序：打烊 → 客滿 → 太累（精力 ≤ exhausted 且不是休息場景）→ 評價三級。
 * 太累時放進休息場景一律算喜歡（累了誰都愛睡覺），並額外恢復精力（pickRestLove）。
 */
export function resolvePickPlace(
    input: PickPlaceInput, cfg: PickPlaceConfig = DEFAULT_PICKPLACE, energyCfg: LifeEnergyConfig = DEFAULT_LIFE_ENERGY,
): PickPlaceResult {
    const raw = baseAffinity(input.profile, input.scene);
    if (!sceneIsOpen(input.scene, input.slot, effectiveChronotype(input.prefs, input.profile.generalId, input.profile.chronotype) === 'night')) return build(cfg, 'closed', raw, input, 'pickDrag');
    if (input.occupants >= input.scene.capacity) return build(cfg, 'full', raw, input, 'pickDrag');

    const rest = isRestScene(energyCfg, input.scene);
    const exhausted = input.energy !== undefined && energyLevel(energyCfg, input.energy) === 'exhausted';
    if (exhausted && !rest) return build(cfg, 'tooTired', raw, input, 'pickDrag');
    if (exhausted && cfg.exhaustedAcceptsRestScenes) return build(cfg, 'love', Math.max(raw, cfg.levelThreshold.love), input, 'pickRestLove');

    if (raw >= cfg.levelThreshold.love) return build(cfg, 'love', raw, input, rest ? 'pickRestLove' : 'pickLove');
    if (raw <= cfg.levelThreshold.hate) return build(cfg, 'hate', raw, input, 'pickHate');
    return build(cfg, 'neutral', raw, input, 'pickDrag');
}

/** 連續被放進同一個討厭場景的計數；達上限後 refuseSlots 個時段拒絕被抓 */
export class PickPlaceLedger {
    private readonly _streak = new Map<string, { scene: string; n: number }>();
    private readonly _refuseUntil = new Map<string, number>();

    public constructor(private readonly _cfg: PickPlaceConfig = DEFAULT_PICKPLACE) {}

    /** 登記一次結果；hate 且同場景連續達上限時回 true（開始拒抓）。其他結果清掉計數 */
    public record(generalId: string, sceneId: string, kind: PickPlaceKind, slotSeq: number): boolean {
        if (kind !== 'hate') { this._streak.delete(generalId); return false; }
        const cur = this._streak.get(generalId);
        const n = cur && cur.scene === sceneId ? cur.n + 1 : 1;
        this._streak.set(generalId, { scene: sceneId, n });
        if (n < this._cfg.hateStreak.limit) return false;
        this._refuseUntil.set(generalId, slotSeq + this._cfg.hateStreak.refuseSlots);
        this._streak.delete(generalId);
        return true;
    }

    /** 這個時段可否抓起（拒抓期間回 false，頭上冒 refuseSymbol） */
    public canPick(generalId: string, slotSeq: number): boolean {
        const until = this._refuseUntil.get(generalId);
        return until === undefined || slotSeq >= until;
    }
}
