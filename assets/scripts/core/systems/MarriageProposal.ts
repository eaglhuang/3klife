// @spec-source → 血統傳承G4百年門閥_開宗立派與天下郡望規格書.md §E #4（天下求親市場）；PROG-2-1811
/**
 * MarriageProposal — 名門上門提親（純邏輯，不依賴 cc）
 *
 * 門第達郡望以上時，每年一筆提親：對方家族、對象、聘禮都在擲出時定好並寫進存檔，
 * 讀檔後再看到的是同一筆。玩家應允時對象才進名冊。
 * 暫定（可逆）：規格沒給家族名單、對象能力與聘禮，這裡都是暫定值。
 *
 * Unity 對照：像一筆排程好的 ScriptableObject 事件資料，UI 只讀，回覆後清掉。
 */
import type { GeneralConfig, GeneralGeneConfig } from '../models/GeneralUnit';
import { BREEDING_MIN_AGE, epRatingLabel, isFemale, type BreedingGeneral } from './BreedingSystem';
import type { ClanTier } from './ClanTier';
import { getClanLineageRules } from './ClanTradition';
import { allianceGiftBonus, isCenturyAlliance, lifetimeQualifiedOf, type FamilySynergyLedger } from './FamilySynergy';
import { matchRumorLine, sameSurnameNote } from './MatchRumor';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import { isYuedanCandidate } from './YuedanReview';

const HEIRLOOM_MAX_LEVEL = 2;
/** 沒有這兩欄時，結緣扣完精力後上限會跟著變 0，再也恢復不了 */
const SUITOR_VITALITY = 100;
export const MARRIAGE_MARKET_MIN_TIER: ClanTier = 2;

/** [郡望, 姓] */
const PROPOSAL_FAMILIES: ReadonlyArray<readonly [string, string]> = Object.freeze([
    ['太原', '王'], ['清河', '崔'], ['范陽', '盧'], ['滎陽', '鄭'],
    ['弘農', '楊'], ['潁川', '荀'], ['河東', '裴'], ['吳郡', '陸'],
]);
const GIVEN_NAMES: Readonly<Record<'男' | '女', readonly string[]>> = Object.freeze({
    男: Object.freeze(['彥', '衡', '昭', '霖', '謙', '朗']),
    女: Object.freeze(['蘭', '婉', '瑤', '芷', '嫻', '容']),
});

interface SuitorProfile {
    giftGold: number;
    min: number;
    max: number;
    ep: number;
}

const PROFILE_BY_TIER: Readonly<Record<number, SuitorProfile>> = Object.freeze({
    2: { giftGold: 500, min: 50, max: 75, ep: 60 },
    3: { giftGold: 1000, min: 60, max: 85, ep: 70 },
});

const SUITOR_MAX_EXTRA_AGE = 6;
const SUITOR_HP = 1000;

export interface MarriageSuitor {
    name: string;
    gender: '男' | '女';
    age: number;
    str: number;
    int: number;
    lea: number;
    pol: number;
    cha: number;
    luk: number;
    ep: number;
}

export interface MarriageProposal {
    id: string;
    targetId: string;
    targetName: string;
    /** 例如「太原王」，句子裡接「氏」 */
    family: string;
    giftGold: number;
    suitor: MarriageSuitor;
    /** 對象帶進門的家學因子，與提親子弟相同，世交合譜才有得鎖（PROG-2-1813） */
    heirloom?: GeneralGeneConfig;
    /** 世交加禮，已含在 giftGold 內（PROG-2-1830） */
    allianceBonusGold?: number;
    /** 擲出時已是百年世交 */
    centuryAlliance?: boolean;
    /** 天下高門（Tier 3）求親標記：結婚時相性 +2（PROG-2-9193） */
    fromHighClanProposal?: boolean;
}

const HIGH_CLAN_FALLBACK_FACTORS: readonly string[] = Object.freeze([
    'gene_str', 'gene_int', 'gene_lea', 'gene_pol', 'gene_cha',
]);

/** 提親子弟的最高星因子；金因子是自家宗脈，不算。星數最多 2★ */
function heirloomOf(target: GeneralConfig): GeneralGeneConfig | undefined {
    const genes = (target.genes ?? []).filter((gene) => gene.type !== 'gold');
    genes.sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || (a.id ?? '').localeCompare(b.id ?? ''));
    return genes[0] ? { ...genes[0], level: Math.min(HEIRLOOM_MAX_LEVEL, genes[0].level ?? 1) } : undefined;
}

function resolveHighClanHeirloom(
    baseHeirloom: GeneralGeneConfig | undefined,
    minStars: number,
    pick: <T>(list: readonly T[]) => T,
): GeneralGeneConfig {
    if (baseHeirloom) {
        return { ...baseHeirloom, level: Math.max(minStars, baseHeirloom.level ?? 1) };
    }
    const id = pick(HIGH_CLAN_FALLBACK_FACTORS);
    return { id, level: minStars, type: 'blue' };
}

/** 提親對象：族中適齡未婚的子嗣，EP 高者優先 */
export function marriageTargetOf(roster: readonly GeneralConfig[]): GeneralConfig | null {
    const pool = (roster as readonly BreedingGeneral[]).filter((g) => isYuedanCandidate(g) && (!!g.fatherId || !!g.motherId));
    pool.sort((a, b) => (b.ep ?? 0) - (a.ep ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return pool[0] ?? null;
}

/** 門第不足或族中沒有適齡子嗣時回傳 null */
export function rollMarriageProposal(roster: readonly GeneralConfig[], tier: ClanTier, id: string, random: () => number, ledger?: FamilySynergyLedger): MarriageProposal | null {
    if (tier < MARRIAGE_MARKET_MIN_TIER) return null;
    const target = marriageTargetOf(roster);
    if (!target) return null;
    const profile = PROFILE_BY_TIER[tier];
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    const roll = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));
    const stat = (): number => roll(profile.min, profile.max);
    const [commandery, surname] = pick(PROPOSAL_FAMILIES);
    const gender: '男' | '女' = isFemale(target) ? '男' : '女';
    const highRules = getClanLineageRules().highClanProposal;
    const isHighClan = tier >= highRules.minTier;
    const baseHeirloom = heirloomOf(target);
    const heirloom = isHighClan
        ? resolveHighClanHeirloom(baseHeirloom, highRules.minFactorStars, pick)
        : baseHeirloom;
    const baseGiftGold = isHighClan
        ? Math.round(profile.giftGold * highRules.giftMultiplier)
        : profile.giftGold;
    const suitorEp = isHighClan ? Math.max(highRules.minEp, profile.ep) : profile.ep;
    const family = `${commandery}${surname}`;
    const lifetime = lifetimeQualifiedOf(family, ledger);
    const allianceBonusGold = allianceGiftBonus(baseGiftGold, lifetime);
    return {
        ...(heirloom ? { heirloom } : {}),
        ...(allianceBonusGold > 0 ? { allianceBonusGold } : {}),
        ...(isCenturyAlliance(lifetime) ? { centuryAlliance: true } : {}),
        ...(isHighClan ? { fromHighClanProposal: true } : {}),
        id,
        targetId: target.id,
        targetName: target.name,
        family,
        giftGold: baseGiftGold + allianceBonusGold,
        suitor: {
            name: `${surname}${pick(GIVEN_NAMES[gender])}`,
            gender,
            age: roll(BREEDING_MIN_AGE, BREEDING_MIN_AGE + SUITOR_MAX_EXTRA_AGE),
            str: stat(), int: stat(), lea: stat(), pol: stat(), cha: stat(), luk: stat(),
            ep: suitorEp,
        },
    };
}

/** 應允後進名冊的武將；只帶家學因子 */
export function buildSuitorGeneral(proposal: MarriageProposal): GeneralConfig {
    const { name, gender, age, ep, ...stats } = proposal.suitor;
    return {
        id: proposal.id,
        name,
        familyUid: proposal.family,
        faction: 'player',
        gender,
        age,
        status: 'Active',
        role: 'Combat',
        hp: SUITOR_HP,
        currentHp: SUITOR_HP,
        vitality: SUITOR_VITALITY,
        maxVitality: SUITOR_VITALITY,
        ...stats,
        stats,
        ep,
        epRating: epRatingLabel(ep),
        rarityTier: 'rare',
        genes: proposal.heirloom ? [proposal.heirloom] : [],
        hiddenFlags: [],
        ...(proposal.fromHighClanProposal ? { fromHighClanProposal: true } : {}),
    } as unknown as GeneralConfig;
}

/** showAlliance：世交字樣 G3 起才解鎖（總綱 M_stage 表），預設顯示 */
export function marriageProposalLine(proposal: MarriageProposal, showAlliance = true, tr: ZhTr = zhOnly): string {
    const alliance = showAlliance && proposal.centuryAlliance ? tr('ui.marriage.line.century_alliance', '百年世交') : '';
    return tr('ui.marriage.line.proposal', '{0}{1}氏遣媒人攜重禮上門，願以{2}與{3}結親。', alliance, proposal.family, proposal.suitor.name, proposal.targetName);
}

export function marriageGiftLine(proposal: MarriageProposal, showAlliance = true, showClanBonus = false, tr: ZhTr = zhOnly): string {
    const alliance = proposal.allianceBonusGold ?? 0;
    const clanBonus = proposal.giftGold - alliance - PROFILE_BY_TIER[2].giftGold;
    const allianceNote = showAlliance && alliance ? tr('ui.marriage.gift.alliance_note', '（世交加禮 +{0}）', String(alliance)) : '';
    const clanNote = showClanBonus && clanBonus > 0 ? tr('ui.marriage.gift.clan_note', '（高門加成 +{0}）', String(clanBonus)) : '';
    return tr('ui.marriage.gift.line', '聘禮：黃金 {0}{1}{2}', String(proposal.giftGold), allianceNote, clanNote);
}

/** 只用鄉評公開的資訊（G4 §F-2 Layer 1） */
export function marriageSuitorLine(proposal: MarriageProposal, tr: ZhTr = zhOnly): string {
    const { suitor, targetName } = proposal;
    const surname = sameSurnameNote(suitor.name, targetName);
    return [tr('ui.marriage.suitor.brief', '{0}，{1} 歲', suitor.name, String(suitor.age)), matchRumorLine(suitor), ...(surname ? [surname] : [])].join('｜');
}

/** 女方嫁入、男方入贅 */
export function marriageAcceptLabel(proposal: MarriageProposal, tr: ZhTr = zhOnly): string {
    const how = proposal.suitor.gender === '女' ? tr('ui.marriage.accept.marry_in', '嫁入') : tr('ui.marriage.accept.live_in', '入贅');
    return tr('ui.marriage.accept.label', '應允：{0}{1}我門', proposal.suitor.name, how);
}

const isStat = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** 舊檔沒有此欄位；欄位不齊的提親視同沒有 */
export function normalizeMarriageProposal(raw: unknown): MarriageProposal | null {
    const value = raw as Partial<MarriageProposal> | null | undefined;
    const suitor = value?.suitor;
    if (!value || !suitor || typeof value.id !== 'string' || typeof value.targetId !== 'string') return null;
    if (typeof value.targetName !== 'string' || typeof value.family !== 'string' || !isStat(value.giftGold)) return null;
    if (typeof suitor.name !== 'string' || (suitor.gender !== '男' && suitor.gender !== '女')) return null;
    const numbers = [suitor.age, suitor.str, suitor.int, suitor.lea, suitor.pol, suitor.cha, suitor.luk, suitor.ep];
    if (!numbers.every(isStat)) return null;
    const heirloom = value.heirloom && typeof value.heirloom.id === 'string' ? { heirloom: { ...value.heirloom } } : {};
    const alliance = {
        ...(isStat(value.allianceBonusGold) ? { allianceBonusGold: value.allianceBonusGold } : {}),
        ...(value.centuryAlliance === true ? { centuryAlliance: true } : {}),
        ...(value.fromHighClanProposal === true ? { fromHighClanProposal: true } : {}),
    };
    return { ...heirloom, ...alliance, id: value.id, targetId: value.targetId, targetName: value.targetName, family: value.family, giftGold: value.giftGold, suitor: { ...suitor } };
}
