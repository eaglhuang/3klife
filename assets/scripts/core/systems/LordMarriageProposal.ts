// @spec-source → 治理模式他國AI系統.md（doc_spec_0020）；PROG-2-11363 姻親
/**
 * LordMarriageProposal — 諸侯向玩家家族提親（純邏輯，不依賴 cc）。
 *
 * 每季依諸侯個性（重信、好排場）與邦交擲一次提親機率，成功時從該國武將名冊挑一位候選人，
 * 產生一則 kind 為 marriage 的 WorldEvent（involvesPlayer）。玩家二選一：
 * 答應（邦交 +）或婉拒（邦交 -）。
 *
 * 合法性只讀 ClanMarriageRule.clanMarriageBlock（同宗、近親擋下）；不改傳承檔。
 * 暫定（可逆）：諸侯個性來源規格沒寫，由呼叫端傳入 traits；機率與邦交增減在 lord-marriage-rules.json。
 *
 * Unity 對照：像一筆排程好的事件資料，UI 只讀，選擇後套用邦交變化。
 */
import { clanMarriageBlock } from './ClanMarriageRule';
import type { Pedigree } from '../services/BloodlineGraph';
import rulesJson from '../../../resources/data/lord-marriage-rules.json';

export type LordTrait = 'trust' | 'showy';

export interface LordMarriageRules {
    readonly baseChance: number;
    readonly maxChance: number;
    readonly relationChancePerPoint: number;
    readonly traitChance: Readonly<Record<LordTrait, number>>;
    readonly responseRelation: Readonly<{ accept: number; decline: number }>;
}

export const LORD_MARRIAGE_RULES: LordMarriageRules = rulesJson as LordMarriageRules;

export type MarriageChoiceId = 'accept' | 'decline';

export interface WorldEventChoice {
    readonly id: MarriageChoiceId;
    readonly labelKey: string;
    readonly relationDelta: number;
}

/** 世界事件（本檔自帶；專案目前沒有共用的 WorldEvent 型別） */
export interface WorldEvent {
    readonly id: string;
    readonly kind: 'marriage';
    readonly involvesPlayer: true;
    readonly nationId: string;
    readonly lordId: string;
    readonly candidateId: string;
    readonly season: number;
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly choices: readonly WorldEventChoice[];
}

export interface LordMarriageInput {
    readonly nationId: string;
    readonly lordId: string;
    /** 諸侯個性（暫定由呼叫端提供，沒有就傳空陣列） */
    readonly traits: readonly LordTrait[];
    /** 與玩家的邦交（-100..100） */
    readonly relation: number;
    /** 該國武將名冊（rival-rosters.json），不含君主自己 */
    readonly candidates: readonly string[];
    readonly season: number;
    readonly random: () => number;
    /** 有給就只留下合法對象（讀取族譜，不寫入） */
    readonly pedigrees?: { getPedigree(uid: string): Pedigree };
    readonly rules?: LordMarriageRules;
}

/** 提親機率；個性加成相加，邦交只算正值部分 */
export function lordMarriageChance(lordTraits: readonly LordTrait[], relation: number, rules: LordMarriageRules = LORD_MARRIAGE_RULES): number {
    const traitSum = lordTraits.reduce((sum, trait) => sum + (rules.traitChance[trait] ?? 0), 0);
    const raw = rules.baseChance + traitSum + Math.max(0, relation) * rules.relationChancePerPoint;
    return Math.max(0, Math.min(rules.maxChance, raw));
}

/** 擲一次提親；不成功或沒有合法候選人時回傳 null */
export function rollLordMarriageProposal(input: LordMarriageInput): WorldEvent | null {
    const rules = input.rules ?? LORD_MARRIAGE_RULES;
    const chance = lordMarriageChance(input.traits, input.relation, rules);
    if (input.random() >= chance) return null;
    const legal = input.candidates.filter((candidateId) => {
        if (candidateId === input.lordId) return false;
        if (!input.pedigrees) return true;
        return clanMarriageBlock(input.lordId, candidateId, input.pedigrees) === null;
    });
    if (legal.length === 0) return null;
    const candidateId = legal[Math.floor(input.random() * legal.length)];
    const base = `lordMarriage.${input.nationId}.${input.season}`;
    return {
        id: `${base}.${candidateId}`,
        kind: 'marriage',
        involvesPlayer: true,
        nationId: input.nationId,
        lordId: input.lordId,
        candidateId,
        season: input.season,
        titleKey: 'lordMarriage.title',
        bodyKey: 'lordMarriage.body',
        choices: [
            { id: 'accept', labelKey: 'lordMarriage.accept', relationDelta: rules.responseRelation.accept },
            { id: 'decline', labelKey: 'lordMarriage.decline', relationDelta: rules.responseRelation.decline },
        ],
    };
}

/** 套用玩家選擇後的邦交（-100..100） */
export function applyMarriageChoice(relation: number, event: WorldEvent, choice: MarriageChoiceId): number {
    const picked = event.choices.find((c) => c.id === choice);
    if (!picked) return relation;
    return Math.max(-100, Math.min(100, relation + picked.relationDelta));
}
