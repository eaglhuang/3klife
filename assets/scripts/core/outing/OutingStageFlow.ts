/**
 * OutingStageFlow — 出巡卡局三段流程與三選一（PROG-2-12583，純邏輯，不 import 'cc'）
 *
 * 規則（PM 審定 1220）：
 * - 段數依距離：近 2、中 3、遠 4；獎勵倍率 1.0／1.5／2.2；每多一段失敗風險 +10%。
 * - 段落：抵達 → 進行（遠距多段）→ 收尾。每段抽一張事件卡，卡內三選一。
 * - 武將能力與個性改成功率；伏筆強化的選項成功率加成（±25% 為草案）。
 * - 交給武將：依個性自動選，只在「關鍵卡」停下：會改地圖數值、遇當地武將、或成功率 < 50%。
 * - 種子 = 任務 id + 存檔種子；讀檔結果不變；不新增存檔欄位。
 */
import {
    LANE_POOL_ROLE, OutingCard, OutingCardPool, OutingFamily, OutingOption, OutingRole, addTags, hashSeed, optionState, pickCard, seededRandom,
} from './OutingCardPool';
import { UnitType, counterModifier, enemyUnitFor } from './OutingReveal';

export type OutingDistance = 'near' | 'mid' | 'far';
export type OutingPersonality = 'bold' | 'cautious' | 'crafty' | 'merchant';
export type OutingStageKind = 'arrive' | 'progress' | 'closing';

export const OUTING_STAGES_BY_DISTANCE: Record<OutingDistance, number> = { near: 2, mid: 3, far: 4 };
export const OUTING_REWARD_MULT: Record<OutingDistance, number> = { near: 1.0, mid: 1.5, far: 2.2 };
export const EXTRA_STAGE_RISK = 0.10;
export const BOOST_BONUS = 0.25;
export const KEY_CARD_RATE = 0.5;

export interface OutingActor {
    /** 名冊武將 id；盲盒的武將經驗要記到這位身上（沒有就不入帳） */
    id?: string;
    name: string;
    personality: OutingPersonality;
    /** 豪勇局看 str/lea，商路局看 cha/int */
    stats: { str: number; lea: number; int: number; cha: number };
    /** 領隊武將的兵種（主兵種）；揭曉卡的剋制修正以此為我方兵種 */
    troop?: UnitType | null;
}

export interface OutingRun {
    missionId: string;
    seed: string;
    family: OutingFamily;
    distance: OutingDistance;
    stageIndex: number;
    usedIds: string[];
    tags: string[];
    /** 各段結果紀錄 */
    log: OutingStageLog[];
    /** 岔路：最近一次選的事件類型（穩行＝單張卡、險行＝伏筆卡）；只對 laneStage 那一張卡生效 */
    laneKind?: 'steady' | 'wild';
    /** 岔路：最近一次選岔路時的段序（與 stageIndex 相同代表這一段已選過） */
    laneStage?: number;
    /** 出巡地區代號（地區事件優先抽卡用）；沒有就是一般卡池 */
    region?: string;
}

export interface OutingStageLog {
    stageIndex: number;
    cardId: string;
    optionKey: string;
    success: boolean;
    rate: number;
    boosted: boolean;
}

export function stageCount(distance: OutingDistance): number { return OUTING_STAGES_BY_DISTANCE[distance]; }

export function stageKind(distance: OutingDistance, stageIndex: number): OutingStageKind {
    if (stageIndex <= 0) return 'arrive';
    return stageIndex >= stageCount(distance) - 1 ? 'closing' : 'progress';
}

export function startRun(missionId: string, saveSeed: string, family: OutingFamily, distance: OutingDistance): OutingRun {
    return { missionId, seed: `${missionId}#${saveSeed}`, family, distance, stageIndex: 0, usedIds: [], tags: [], log: [] };
}

export function isFinished(run: OutingRun): boolean { return run.stageIndex >= stageCount(run.distance); }

/** 目前這一張卡該用的事件類型：只有剛選過岔路的那一段才有（判定後自然失效） */
function laneRoleFor(run: OutingRun): OutingRole | undefined {
    if (run.laneKind === undefined || run.laneStage !== run.stageIndex) return undefined;
    return LANE_POOL_ROLE[run.laneKind];
}

export function currentCard(pool: OutingCardPool, run: OutingRun): OutingCard | null {
    if (isFinished(run)) return null;
    return pickCard(pool, { family: run.family, usedIds: run.usedIds, stageIndex: run.stageIndex, seed: run.seed, role: laneRoleFor(run), region: run.region });
}

const PERSONALITY_BONUS: Record<OutingPersonality, Record<OutingFamily, number>> = {
    bold: { H: 0.05, M: -0.03 },
    cautious: { H: 0.0, M: 0.02 },
    crafty: { H: 0.02, M: 0.03 },
    merchant: { H: -0.03, M: 0.05 },
};

function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

/** 揭曉卡的剋制修正（+0.25／-0.25／0）：我方兵種對上種子決定的敵方兵種；非揭曉卡恆為 0 */
export function revealShift(actor: OutingActor, run: OutingRun, card: OutingCard): number {
    if (card.role !== 'reveal') return 0;
    return counterModifier(actor.troop ?? null, enemyUnitFor(run.seed, card.id));
}

/** 該選項的成功率：能力、個性、伏筆強化、段數風險、揭曉剋制 */
export function successRate(actor: OutingActor, run: OutingRun, option: OutingOption, card: OutingCard): number {
    const power = run.family === 'H' ? Math.max(actor.stats.str, actor.stats.lea) : Math.max(actor.stats.cha, actor.stats.int);
    let rate = 0.6 + (power - 70) * 0.004;
    rate += PERSONALITY_BONUS[actor.personality][run.family];
    if (optionState(option, run.tags) === 'boost') rate += BOOST_BONUS;
    rate -= (stageCount(run.distance) - 2) * EXTRA_STAGE_RISK;
    rate += revealShift(actor, run, card);
    return clamp(rate, 0.05, 0.95);
}

const MAP_EFFECT = /民心|治安|糧產/;

/** 關鍵卡：改地圖數值、遇當地武將、或最佳選項成功率 < 50% */
export function isKeyCard(card: OutingCard, actor: OutingActor, run: OutingRun): boolean {
    if (card.generalName && card.generalName !== '通用') return true;
    if (card.options.some(o => MAP_EFFECT.test(o.effectsText))) return true;
    const best = Math.max(...card.options.map(o => successRate(actor, run, o, card)));
    return best < KEY_CARD_RATE;
}

/** 依個性自動選：優先伏筆強化選項；否則謹慎者選成功率最高、其餘選首選項 */
export function autoPickOption(card: OutingCard, actor: OutingActor, run: OutingRun): OutingOption {
    const boosted = card.options.filter(o => optionState(o, run.tags) === 'boost');
    if (boosted.length > 0) return boosted[0];
    if (actor.personality === 'cautious' || actor.personality === 'crafty') {
        return card.options.reduce((a, b) => (successRate(actor, run, b, card) > successRate(actor, run, a, card) ? b : a));
    }
    return card.options[0];
}

/** 選一個選項：決定成功與否（種子固定）、加標籤、進下一段 */
export function chooseOption(card: OutingCard, optionKey: string, actor: OutingActor, run: OutingRun): OutingRun {
    const option = card.options.find(o => o.key === optionKey);
    if (!option) throw new Error(`OutingStageFlow: ${card.id} 沒有選項 ${optionKey}`);
    const rate = successRate(actor, run, option, card);
    const roll = seededRandom(hashSeed(`${run.seed}#roll#${run.stageIndex}#${card.id}#${optionKey}`))();
    const success = roll < rate;
    const entry: OutingStageLog = {
        stageIndex: run.stageIndex, cardId: card.id, optionKey, success, rate,
        boosted: optionState(option, run.tags) === 'boost',
    };
    return {
        ...run,
        stageIndex: run.stageIndex + 1,
        usedIds: run.usedIds.concat(card.id),
        tags: addTags(run.tags, option),
        log: run.log.concat(entry),
    };
}

export interface AutoResult { run: OutingRun; stoppedAt: OutingCard | null }

/** 交給武將：連續自動選，遇關鍵卡停下（不替玩家決定）；全程無關鍵卡則跑完 */
export function autoAdvance(pool: OutingCardPool, run: OutingRun, actor: OutingActor): AutoResult {
    let cur = run;
    while (!isFinished(cur)) {
        const card = currentCard(pool, cur);
        if (!card) break;
        if (isKeyCard(card, actor, cur)) return { run: cur, stoppedAt: card };
        cur = chooseOption(card, autoPickOption(card, actor, cur).key, actor, cur);
    }
    return { run: cur, stoppedAt: null };
}
