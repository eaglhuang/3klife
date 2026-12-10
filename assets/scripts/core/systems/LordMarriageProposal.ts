// @spec-source → 治理模式他國AI系統.md（doc_spec_0020）；PROG-2-11363 姻親
/**
 * LordMarriageProposal — 諸侯向玩家家族提親（純邏輯，不依賴 cc）。
 *
 * 每季每國依君主個性（lord-personality.json 的 honor＝重信、charm＝好排場）與邦交擲一次提親機率，
 * 成功時從該國名冊（nation-generals）挑一位候選人，產出 kind 為 marriage、involvesPlayer 的 WorldEventInput，
 * 由 WorldStageDirector 推進事件佇列。玩家二選一：答應（邦交 +）或婉拒（邦交 -）。
 *
 * 合法性由呼叫端以 isLegalMatch 傳入（可接 ClanMarriageRule.clanMarriageBlock）；本檔不改傳承檔。
 * 暫定（可逆）：世界層候選人只有名字、沒有族譜，目前沒接 isLegalMatch；機率與邦交增減在 lord-marriage-rules.json。
 *
 * Unity 對照：像一筆排程好的事件資料，UI 只讀，選擇後套用邦交變化。
 */
import type { WorldEventEffect, WorldEventInput, WorldEventPlayerChoice } from './RivalWorldEvents';
import { SeededRandom } from './SeededRandom';
import rulesJson from '../../../resources/data/lord-marriage-rules.json';

export interface LordMarriageRules {
    readonly baseChance: number;
    readonly maxChance: number;
    readonly honorWeight: number;
    readonly charmWeight: number;
    readonly relationChancePerPoint: number;
    readonly responseRelation: Readonly<{ accept: number; decline: number }>;
}

export const LORD_MARRIAGE_RULES: LordMarriageRules = rulesJson as LordMarriageRules;

export type MarriageChoiceId = 'accept' | 'decline';

/** 諸侯個性的兩個軸（0～100）；未知時視為 0，不加成 */
export interface LordMarriageAxes {
    readonly honor?: number;
    readonly charm?: number;
}

export const MARRIAGE_HEADLINE_KEY = 'lordMarriage.title';
export const MARRIAGE_BODY_KEY = 'lordMarriage.body';

/** 提親機率；個性軸依 0～100 比例加成，邦交只算正值 */
export function lordMarriageChance(axes: LordMarriageAxes, relation: number, rules: LordMarriageRules = LORD_MARRIAGE_RULES): number {
    const honor = Math.max(0, Math.min(100, axes.honor ?? 0));
    const charm = Math.max(0, Math.min(100, axes.charm ?? 0));
    const raw = rules.baseChance
        + (honor / 100) * rules.honorWeight
        + (charm / 100) * rules.charmWeight
        + Math.max(0, relation) * rules.relationChancePerPoint;
    return Math.max(0, Math.min(rules.maxChance, raw));
}

export interface LordMarriageInput {
    readonly season: number;
    readonly nationId: string;
    readonly lordName: string;
    readonly axes: LordMarriageAxes;
    /** 與玩家的邦交（-100..100） */
    readonly relation: number;
    /** 該國名冊的候選人名字（nation-generals：main＋minor，不含君主） */
    readonly candidates: readonly string[];
    readonly random: () => number;
    /** 合法性檢查（呼叫端可接 ClanMarriageRule）；沒給就視為合法 */
    readonly isLegalMatch?: (candidate: string) => boolean;
    readonly rules?: LordMarriageRules;
}

/** 玩家選擇的效果：邦交變動記在該國對玩家的邦交上 */
export function marriageChoiceEffects(nationId: string, choice: MarriageChoiceId, rules: LordMarriageRules = LORD_MARRIAGE_RULES): readonly WorldEventEffect[] {
    const delta = choice === 'accept' ? rules.responseRelation.accept : rules.responseRelation.decline;
    return [{ factionId: nationId, stat: 'relation', delta }];
}

function marriageChoices(nationId: string, rules: LordMarriageRules): readonly WorldEventPlayerChoice[] {
    return [
        { id: 'accept', labelKey: 'lordMarriage.accept', effects: marriageChoiceEffects(nationId, 'accept', rules) },
        { id: 'decline', labelKey: 'lordMarriage.decline', effects: marriageChoiceEffects(nationId, 'decline', rules) },
    ];
}

/** 擲一次提親；不成功或名冊沒有候選人時回傳 null */
export function rollLordMarriageProposal(input: LordMarriageInput): WorldEventInput | null {
    const rules = input.rules ?? LORD_MARRIAGE_RULES;
    const chance = lordMarriageChance(input.axes, input.relation, rules);
    if (input.random() >= chance) return null;
    const legal = input.isLegalMatch ? input.candidates.filter((c) => input.isLegalMatch!(c)) : input.candidates;
    if (legal.length === 0) return null;
    const candidate = legal[Math.floor(input.random() * legal.length)];
    return {
        id: `ws-marriage-${input.season}-${input.nationId}`,
        season: input.season,
        kind: 'marriage',
        source: 'ai',
        nationId: input.nationId,
        message: `${input.lordName}遣使來訪，願將${candidate}許配貴府子弟，請示意。`,
        headlineKey: MARRIAGE_HEADLINE_KEY,
        targetNationId: 'player',
        involvesPlayer: true,
        playerChoices: marriageChoices(input.nationId, rules),
        effects: [],
    };
}

/** 套用玩家選擇後的邦交（-100..100） */
export function applyMarriageChoice(relation: number, choice: MarriageChoiceId, rules: LordMarriageRules = LORD_MARRIAGE_RULES): number {
    const delta = marriageChoiceEffects('', choice, rules)[0].delta;
    return Math.max(-100, Math.min(100, relation + delta));
}

/** 每國一個獨立亂數流（依季與勢力 id 定種子），不影響 WorldStageDirector 的其他擲骰 */
export function marriageRandomFor(season: number, nationId: string): () => number {
    let seed = (season + 1) * 2246822519;
    for (const ch of nationId) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    const rng = new SeededRandom(seed >>> 0);
    return () => rng.next();
}
