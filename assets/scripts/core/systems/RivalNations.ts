// @spec-source → 治理模式他國AI系統.md（doc_spec_0020）E-1、E-2、E-3、E-4、E-5、E-7、E-12；PROG-2-1087、PROG-2-1502、PROG-2-1503、PROG-2-1505
/**
 * RivalNations — 他國 AI 勢力的純邏輯：勢力清單、與玩家的邦交、外交指令、季度行動、自動模擬戰鬥。
 * 不依賴 cc；狀態是可序列化的純資料，所有函式都回傳新狀態，不改輸入。
 *
 * MVP 簡化（使用者裁定 2026-10-25）：
 * - 只記「各勢力 ↔ 玩家」的邦交，勢力彼此之間的外交延後。
 * - 戰鬥不進戰場，直接用武將五維與勢力兵力自動模擬，算出勝負與結算。
 *
 * Unity 對照：像 Campaign AI 的資料層（ScriptableObject + 純 C# 規則），畫面只讀狀態、送指令。
 */

export type NationProfile =
    | 'MILITARIST' | 'DIPLOMAT' | 'GUARDIAN' | 'WARLORD'
    | 'EXPANSIONIST' | 'PASSIVE' | 'CAVALRY_LORD' | 'RAIDER';

import {
    AI_STARTING_RESOURCES, INTEL_CAP, NATION_PRIMARY_TASK, NATION_SECONDARY_TASK, RULER_GOVERNANCE_STATS, aiGovernanceTick,
    rollRecruitQuality, shouldRecruitThisSeason, type NationResources, type RecruitQuality,
} from './RivalGovernance';
import { clampResource } from './ResourceCap';
import { SeededRandom } from './SeededRandom';
import { shouldEvaluateStanding, shouldTriggerEraShift, strongestDomainRatioOf } from './RivalRiseFall';
import { bondStep, type AiGeneral, type BondPair } from './RivalBonding';
import { evaluateExpansion } from './RivalExpansion';
import { coalitionStatusOf } from './RivalHegemony';
import { formatRivalDeclareWar } from './RivalRulerLines';
import type { TreatyWorld } from './diplomacy/AllianceTreaty';
import { adjustedAttackChance, averageMilitaryIndex, isWeakNation, militaryIndexOf, usesOfficerPower } from './RivalMilitaryIndex';
import { advanceRivalRoster, evaluateRivalRoster, type RivalPowerContext } from './RivalOfficerSeason';
import type { RivalNationRoster, RivalOfficer, RivalTally } from './RivalOfficers';

export interface NationDef {
    readonly id: string;
    readonly name: string;
    /** 君主武將 id（generals.json） */
    readonly leaderId: string;
    readonly profile: NationProfile;
    readonly territories: number;
    readonly troops: number;
    /** 與玩家的初始邦交 */
    readonly relation: number;
}

/** 規格 E-1；初始邦交依 E-5「史實宿敵 -30／史實盟友 +20」，玩家家族以蜀漢舊部出身 */
export const NATION_DEFS: readonly NationDef[] = [
    { id: 'wei', name: '魏', leaderId: 'cao-cao', profile: 'MILITARIST', territories: 5, troops: 9000, relation: -30 },
    { id: 'shu', name: '蜀', leaderId: 'liu-bei', profile: 'DIPLOMAT', territories: 3, troops: 5000, relation: 20 },
    { id: 'wu', name: '吳', leaderId: 'sun-quan', profile: 'GUARDIAN', territories: 4, troops: 7000, relation: 20 },
    { id: 'lvbu', name: '呂布軍', leaderId: 'lu-bu', profile: 'WARLORD', territories: 1, troops: 4000, relation: -30 },
    { id: 'yuan', name: '袁紹軍', leaderId: 'yuan-shao', profile: 'EXPANSIONIST', territories: 4, troops: 8000, relation: 0 },
    { id: 'liuzhang', name: '劉璋軍', leaderId: 'liu-zhang', profile: 'PASSIVE', territories: 2, troops: 3000, relation: 0 },
    { id: 'mateng', name: '馬騰軍', leaderId: 'ma-teng', profile: 'CAVALRY_LORD', territories: 2, troops: 4000, relation: 0 },
    { id: 'nanman', name: '南蠻', leaderId: 'meng-huo', profile: 'RAIDER', territories: 2, troops: 3500, relation: -10 },
    // 六位諸侯由演出用 extraLords 升格為正式勢力（使用者 2026-12-09 裁定）；根據地見 hall-map-events.json nationSeats，個性見 lord-personality.json
    { id: 'dongzhuo', name: '董卓軍', leaderId: 'dong-zhuo', profile: 'WARLORD', territories: 2, troops: 7000, relation: -30 },
    { id: 'sunjian', name: '孫堅軍', leaderId: 'sun-jian', profile: 'MILITARIST', territories: 1, troops: 3500, relation: 0 },
    { id: 'liubiao', name: '劉表軍', leaderId: 'liu-biao', profile: 'PASSIVE', territories: 2, troops: 4000, relation: 10 },
    { id: 'gongsunzan', name: '公孫瓚軍', leaderId: 'gongsun-zan', profile: 'MILITARIST', territories: 1, troops: 3500, relation: -10 },
    { id: 'taoqian', name: '陶謙軍', leaderId: 'tao-qian', profile: 'GUARDIAN', territories: 1, troops: 2500, relation: 10 },
    { id: 'kongrong', name: '孔融軍', leaderId: 'kong-rong', profile: 'DIPLOMAT', territories: 1, troops: 2000, relation: 10 },
];

/** 他國等待玩家回覆的提議（PROG-2-1770） */
export type RivalProposal =
    | { readonly kind: 'ALLIANCE' }
    | { readonly kind: 'TRADE'; readonly giveGold: number; readonly askFood: number };

export interface NationState {
    readonly id: string;
    readonly troops: number;
    readonly territories: number;
    readonly relation: number;
    readonly allied: boolean;
    readonly atWar: boolean;
    /** 最近一次交易的季序號（E-6 每季上限，PROG-2-1358） */
    readonly tradeSeason?: number;
    /** 該季已交易次數 */
    readonly tradeCount?: number;
    /** 最近一次用通商節鉞刷新令的季序號（OFC-12，單季每國 1 次） */
    readonly tradeRefreshSeason?: number;
    /** 最近一次用外交拜帖錦囊的季序號（OFC-12） */
    readonly giftLetterSeason?: number;
    /** 該季對這國用過幾次外交拜帖錦囊（上限 GIFT_LETTERS_PER_SEASON） */
    readonly giftLetterCount?: number;
    /** 內政資源（RAI-01）；舊存檔缺漏時補 AI_STARTING_RESOURCES */
    readonly resources?: NationResources;
    /** 已完成的內政季數（RAI-03 招募每 2 季一次的計數） */
    readonly governedSeasons?: number;
    /** 累計招募品質數（E-7，各品質一次一名） */
    readonly recruits?: Readonly<Record<RecruitQuality, number>>;
    /** 待命池：招募後尚未結緣的武將（RAI-08，PROG-2-1507） */
    readonly roster?: readonly AiGeneral[];
    /** 已結緣的配對紀錄（RAI-08，PROG-2-1507） */
    readonly bonds?: readonly BondPair[];
    /** 逐將名冊（E-9，PROG-2-1714）；舊存檔缺漏 */
    readonly officerRoster?: RivalNationRoster;
    /** 逐將總戰力加總（E-9 Phase 4），每季推進後更新 */
    readonly officerPower?: number;
    /** 領地歸零而滅亡（PROG-2-1769）；滅亡後不再出兵，領地恢復時解除 */
    readonly fallen?: boolean;
    /** 等待玩家回覆的提議（PROG-2-1770） */
    readonly proposal?: RivalProposal;
    /** 到這一季（totalSeasonsElapsed）之前不再提議（PROG-2-1770） */
    readonly proposalBlockedUntil?: number;
    /** 毀約後到這一季之前不可重新結盟（AllianceTreaty） */
    readonly rejoinBlockedUntil?: number;
    /** 最近一次對這國征伐的季序號（RivalCampaignQuota，每季次數上限）；舊存檔缺漏＝本季 0 次 */
    readonly campaignSeason?: number;
    /** 該季對這國征伐了幾次；全部勢力加總才是玩家本季用掉的次數 */
    readonly campaignCount?: number;
}

/** 招募擲骰的獨立亂數（依勢力與季數定種子），不消耗局內亂數流，免得改動其他既有擲骰結果 */
function recruitRandom(id: string, seasons: number): () => number {
    let seed = seasons;
    for (const ch of id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    const rng = new SeededRandom(seed);
    return () => rng.next();
}

export const EMPTY_RECRUITS: Readonly<Record<RecruitQuality, number>> = Object.freeze({ S: 0, A: 0, B: 0, C: 0 });

export interface RivalWorld {
    readonly nations: readonly NationState[];
}

export type RelationTier = 'ally' | 'friendly' | 'neutral' | 'cold' | 'hostile' | 'nemesis';

export const RELATION_TIER_LABEL: Readonly<Record<RelationTier, string>> = {
    ally: '同盟', friendly: '友好', neutral: '中立', cold: '冷淡', hostile: '敵對', nemesis: '宿敵',
};

/** 送禮花費與邦交增加（規格 +10~+30 依價值，MVP 固定一檔） */
export const GIFT_GOLD_COST = 1000;
export const GIFT_RELATION_GAIN = 15;
/** 外交拜帖錦囊（doc_spec_0634 §2）：單次送禮額外邦交，單季對同一勢力最多生效次數 */
export const GIFT_LETTER_RELATION_BONUS = 10;
export const GIFT_LETTERS_PER_SEASON = 2;
/** 每季邦交向 0 回歸 */
export const RELATION_DRIFT = 2;

const clampRelation = (value: number): number => Math.max(-100, Math.min(100, Math.round(value)));

export function createRivalWorld(defs: readonly NationDef[] = NATION_DEFS): RivalWorld {
    return {
        nations: defs.map((def) => ({
            id: def.id, troops: def.troops, territories: def.territories,
            relation: def.relation, allied: false, atWar: false, resources: { ...AI_STARTING_RESOURCES },
            governedSeasons: 0, recruits: { ...EMPTY_RECRUITS }, roster: [], bonds: [],
        })),
    };
}

export function nationDef(id: string): NationDef | undefined {
    return NATION_DEFS.find((def) => def.id === id);
}

export function relationTier(nation: Pick<NationState, 'relation' | 'allied'>): RelationTier {
    const v = nation.relation;
    if (nation.allied || v >= 80) return 'ally';
    if (v >= 40) return 'friendly';
    if (v >= 0) return 'neutral';
    if (v >= -39) return 'cold';
    if (v >= -79) return 'hostile';
    return 'nemesis';
}

function updateNation(world: RivalWorld, id: string, fn: (n: NationState) => NationState): RivalWorld {
    return { nations: world.nations.map((n) => (n.id === id ? fn(n) : n)) };
}

function findNation(world: RivalWorld, id: string): NationState {
    const nation = world.nations.find((n) => n.id === id);
    if (!nation) throw new Error(`[RivalNations] 找不到勢力 ${id}`);
    return nation;
}

export interface DiplomacyResult {
    readonly ok: boolean;
    readonly world: RivalWorld;
    /** 給玩家看的結果句 */
    readonly message: string;
    /** 這個指令花掉的黃金 */
    readonly goldSpent: number;
}

/** 送禮：花黃金提升邦交；宿敵（≤ -80）拒收 */
export function sendGift(world: RivalWorld, id: string, gold: number): DiplomacyResult {
    const nation = findNation(world, id);
    const name = nationDef(id)?.name ?? id;
    if (nation.relation <= -80) return { ok: false, world, goldSpent: 0, message: `${name} 視我方為宿敵，拒收禮物` };
    if (gold < GIFT_GOLD_COST) return { ok: false, world, goldSpent: 0, message: `黃金不足，送禮需要 ${GIFT_GOLD_COST}` };
    const next = updateNation(world, id, (n) => ({ ...n, relation: clampRelation(n.relation + GIFT_RELATION_GAIN) }));
    return { ok: true, world: next, goldSpent: GIFT_GOLD_COST, message: `向 ${name} 送禮，邦交 +${GIFT_RELATION_GAIN}` };
}

/** 本季已對該國用過幾次外交拜帖錦囊（記錄的季不是本季時視為 0） */
export function giftLettersUsed(nation: NationState, season: number): number {
    return nation.giftLetterSeason === season ? nation.giftLetterCount ?? 0 : 0;
}

/** 附外交拜帖錦囊送禮：一般送禮再加額外邦交；本季次數用完就整筆拒絕，不白花黃金 */
export function sendGiftWithLetter(world: RivalWorld, id: string, gold: number, season: number): DiplomacyResult {
    const name = nationDef(id)?.name ?? id;
    const used = giftLettersUsed(findNation(world, id), season);
    if (used >= GIFT_LETTERS_PER_SEASON) {
        return { ok: false, world, goldSpent: 0, message: `本季對 ${name} 已用過 ${GIFT_LETTERS_PER_SEASON} 次外交拜帖` };
    }
    const gift = sendGift(world, id, gold);
    if (!gift.ok) return gift;
    const next = updateNation(gift.world, id, (n) => ({
        ...n,
        relation: clampRelation(n.relation + GIFT_LETTER_RELATION_BONUS),
        giftLetterSeason: season,
        giftLetterCount: used + 1,
    }));
    return { ok: true, world: next, goldSpent: gift.goldSpent, message: `向 ${name} 送禮並附拜帖，邦交 +${GIFT_RELATION_GAIN + GIFT_LETTER_RELATION_BONUS}` };
}

/** 勢力是否拒絕任何結盟（WARLORD／RAIDER；原 proposeAlliance 的規則，交給 AllianceTreaty 的 refusesAlliance 判斷） */
export function nationRefusesAlliance(id: string): boolean {
    const profile = nationDef(id)?.profile;
    return profile === 'WARLORD' || profile === 'RAIDER';
}

/** 勢力世界 → AllianceTreaty 輸入（國力以兵力代替；個性缺漏取中性值） */
export function toTreatyWorld(world: RivalWorld): TreatyWorld {
    return { nations: world.nations.map((n) => ({ ...n, power: n.troops, refusesAlliance: nationRefusesAlliance(n.id) })) };
}

/** AllianceTreaty 回傳的結盟相關欄位寫回勢力世界 */
export function fromTreatyWorld(world: RivalWorld, treaty: TreatyWorld): RivalWorld {
    return {
        ...world,
        nations: world.nations.map((n) => {
            const t = treaty.nations.find((x) => x.id === n.id);
            if (!t) return n;
            return {
                ...n,
                relation: t.relation,
                allied: t.allied,
                proposalBlockedUntil: t.proposalBlockedUntil,
                rejoinBlockedUntil: t.rejoinBlockedUntil,
            };
        }),
    };
}

/** 宣戰：邦交歸 -100、解除同盟、進入交戰 */
export function declareWar(world: RivalWorld, id: string): DiplomacyResult {
    findNation(world, id);
    const name = nationDef(id)?.name ?? id;
    const next = updateNation(world, id, (n) => ({ ...n, relation: -100, allied: false, atWar: true }));
    return { ok: true, world: next, goldSpent: 0, message: `向 ${name} 宣戰！` };
}

/** 各性格每季兵力成長率與對玩家發動進攻的機率（敵對以下才會打） */
const PROFILE_TUNING: Readonly<Record<NationProfile, { growth: number; attack: number }>> = {
    MILITARIST: { growth: 0.04, attack: 0.3 },
    DIPLOMAT: { growth: 0.02, attack: 0.05 },
    GUARDIAN: { growth: 0.03, attack: 0.1 },
    WARLORD: { growth: 0.05, attack: 0.5 },
    EXPANSIONIST: { growth: 0.04, attack: 0.25 },
    PASSIVE: { growth: 0.02, attack: 0 },
    CAVALRY_LORD: { growth: 0.03, attack: 0.2 },
    RAIDER: { growth: 0.03, attack: 0.2 },
};

export interface SeasonEvent {
    readonly nationId: string;
    readonly kind: 'attack';
    readonly message: string;
}

export interface SeasonTickResult {
    readonly world: RivalWorld;
    /** 本季對玩家發動的進攻（呼叫端用自動戰鬥結算） */
    readonly events: SeasonEvent[];
}

/** 玩家的出征判定數值（RAI-05）：兵力取城防兵，黃金暫由呼叫端傳入（沒有就傳 0） */
export interface RivalPlayerStats {
    readonly troops: number;
    readonly food: number;
    readonly gold: number;
    /** 玩家領土數（E-8 霸權判定用；沒傳視為 0） */
    readonly territories?: number;
}

/**
 * RAI-12 天下大亂重組（E-10 最小版）：每年評估一次，最強勢力（含玩家）領土佔比 ≥ 0.9 即觸發，
 * AI 國家回到新局初始值；玩家資產不在本函式內，不受影響。玩家崩潰分支延後。
 */
export function applyEraShift(world: RivalWorld, season: number, playerTerritories: number): RivalWorld {
    if (!shouldEvaluateStanding(season)) return world;
    const territoryCounts = [...world.nations.map((n) => n.territories), playerTerritories];
    const triggered = shouldTriggerEraShift({
        strongestDomainRatio: strongestDomainRatioOf(territoryCounts),
        playerTerritories,
        playerCollapseSeasons: 0,
    });
    return triggered ? createRivalWorld() : world;
}

/**
 * 季度推進：兵力成長、內政結算（RAI-03）、邦交向 0 回歸（交戰中不回歸）、敵對勢力進攻玩家。
 * 進攻要過兩關（RAI-05 方案 b，暫定）：先擲性格的固定機率，再由 E-4 出征判定（兵力、糧草門檻與效用分數）給 ATTACK。
 */
export function advanceRivalSeason(
    world: RivalWorld,
    random: () => number,
    player: RivalPlayerStats = { troops: 0, food: 0, gold: 0 },
    officerContext?: RivalPowerContext,
): SeasonTickResult {
    const events: SeasonEvent[] = [];
    // E-9 Phase 4~5：以季初兵力算軍力指數，弱勢國家本季偏防守（PROG-2-1706）
    const averageIndex = averageMilitaryIndex(world.nations);
    const byOfficers = usesOfficerPower(world.nations);
    // E-8 霸權反制：玩家與各勢力一起算領土佔比，聯盟成員邦交回歸較快（PROG-2-1709）
    const holders = [...world.nations.map((n) => ({ id: n.id, territories: n.territories })), { id: 'player', territories: player.territories ?? 0 }];
    const nations = world.nations.map((n) => {
        const def = nationDef(n.id);
        const profile = def?.profile ?? 'PASSIVE';
        const tuning = PROFILE_TUNING[profile];
        const troops = Math.round(n.troops * (1 + tuning.growth));
        // 兵力傳 0 作為基底，只取內政產出的增量，封頂不會誤砍既有兵力
        const governed = aiGovernanceTick(
            { ...(n.resources ?? AI_STARTING_RESOURCES), troops: 0 },
            profile,
            [
                { type: NATION_PRIMARY_TASK[profile], general: RULER_GOVERNANCE_STATS },
                { type: NATION_SECONDARY_TASK[profile], general: RULER_GOVERNANCE_STATS },
            ],
        );
        let relation = n.relation;
        if (!n.atWar && !n.allied) {
            const drift = coalitionStatusOf(n.id, holders).relationDecayRate;
            relation = relation > 0 ? Math.max(0, relation - drift) : Math.min(0, relation + drift);
        }
        const hostile = n.atWar || relation <= -40;
        const attackChance = adjustedAttackChance(tuning.attack, isWeakNation(militaryIndexOf(n, byOfficers), averageIndex));
        if (hostile && !n.allied && !n.fallen && random() < attackChance) {
            const decision = evaluateExpansion(
                { troops, food: governed.food, intel: governed.intel, profile },
                [{ id: 'player', troops: player.troops, food: player.food, gold: player.gold, hatred: Math.max(0, -relation), relation }],
                random,
            );
            if (decision.kind === 'ATTACK') {
                events.push({ nationId: n.id, kind: 'attack', message: formatRivalDeclareWar(n.id, def?.name ?? n.id) });
            }
        }
        const resources = { food: governed.food, gold: governed.gold, fame: governed.fame, intel: governed.intel };
        const governedSeasons = (n.governedSeasons ?? 0) + 1;
        const recruits = { ...(n.recruits ?? EMPTY_RECRUITS) };
        const roster = [...(n.roster ?? [])];
        // E-7 每 2 季招募 1 名，品質依名聲擲骰；新武將進待命池
        if (shouldRecruitThisSeason(governedSeasons)) {
            const quality = rollRecruitQuality(resources.fame, recruitRandom(n.id, governedSeasons));
            recruits[quality] += 1;
            roster.push({ id: `${n.id}-${governedSeasons}`, quality, recruitedSeason: governedSeasons });
        }
        // E-7 結緣：糧草達門檻時從待命池配對（RAI-08 最小切片）
        const bonded = bondStep(roster, n.bonds ?? [], resources.food, governedSeasons);
        // E-9 Phase 1~4：有名冊且帶入逐將情境時推進名冊並重算軍力
        const officers = n.officerRoster && officerContext ? advanceRivalRoster(n.officerRoster, officerContext) : null;
        return {
            ...n,
            troops: troops + governed.troops,
            relation,
            resources,
            governedSeasons,
            recruits,
            roster: bonded.roster,
            bonds: bonded.bonds,
            ...(officers && officerContext
                ? { officerRoster: officers, officerPower: evaluateRivalRoster(officers, officerContext).militaryIndex }
                : {}),
        };
    });
    return { world: { nations }, events };
}

/** 出戰武將的戰力：五維加權（武力、統率為主） */
export interface BattleGeneral {
    readonly name: string;
    readonly str: number;
    readonly int: number;
    readonly lea: number;
}

export function generalPower(g: BattleGeneral): number {
    return Math.round((g.str ?? 0) * 0.4 + (g.lea ?? 0) * 0.4 + (g.int ?? 0) * 0.2);
}

/** 1 點戰力折合多少兵力（隊伍戰力 × 此值 = 我方等效兵力） */
export const TROOPS_PER_POWER = 80;

export interface AutoBattleResult {
    readonly win: boolean;
    readonly world: RivalWorld;
    /** 我方等效兵力與敵方兵力，給結算畫面顯示 */
    readonly playerStrength: number;
    readonly enemyStrength: number;
    readonly enemyLosses: number;
    readonly goldReward: number;
    /** 打贏且敵方領地 > 0 時奪得 1 塊領地 */
    readonly territoryGained: boolean;
    readonly lines: string[];
}

/** 出征分出勝負後對那一家的影響。自動結算與親自指揮共用，數值只在這裡。 */
export function applySortieOutcome(world: RivalWorld, id: string, win: boolean): { world: RivalWorld; enemyLosses: number; goldReward: number; territoryGained: boolean } {
    const nation = findNation(world, id);
    const enemyLosses = Math.round(nation.troops * (win ? 0.3 : 0.1));
    const territoryGained = win && nation.territories > 0;
    const goldReward = win ? 500 + Math.round(enemyLosses / 10) : 0;
    const next = updateNation(world, id, (n) => ({
        ...n,
        troops: Math.max(0, n.troops - enemyLosses),
        territories: territoryGained ? n.territories - 1 : n.territories,
        relation: clampRelation(n.relation - 50),
        allied: false,
        atWar: true,
    }));
    return { world: next, enemyLosses, goldReward, territoryGained };
}

/** 敵方有效兵力（浮動前）：自動結算與出征前估算共用 */
export function enemyEffectiveTroops(troops: number, enemyFactor = 1): number {
    return troops * enemyFactor;
}

/**
 * 自動模擬戰鬥：我方等效兵力 = Σ 武將戰力 × 80 × 浮動(0.8~1.2)，敵方 = 兵力 × 浮動(0.8~1.2)。
 * 我方較高則勝：敵方損失 30% 兵力、我方得黃金、奪 1 塊領地；敗則敵方只損失 10%。
 * 開戰即視為交戰狀態（邦交 -50，最低 -100）。
 */
export function autoResolveBattle(
    world: RivalWorld,
    id: string,
    generals: readonly BattleGeneral[],
    random: () => number,
    /** 敵方戰力倍率（假消息讓對方鬆懈或戒備）；不給＝1 */
    enemyFactor = 1,
): AutoBattleResult {
    const nation = findNation(world, id);
    const name = nationDef(id)?.name ?? id;
    const power = generals.reduce((sum, g) => sum + generalPower(g), 0);
    const playerStrength = Math.round(power * TROOPS_PER_POWER * (0.8 + random() * 0.4));
    const enemyStrength = Math.round(enemyEffectiveTroops(nation.troops, enemyFactor) * (0.8 + random() * 0.4));
    const win = generals.length > 0 && playerStrength > enemyStrength;
    const { world: next, enemyLosses, goldReward, territoryGained } = applySortieOutcome(world, id, win);
    const lines = [
        `我方 ${generals.map((g) => g.name).join('、') || '無人出戰'}：等效兵力 ${playerStrength}`,
        `${name}：兵力 ${enemyStrength}`,
        win ? `大勝！擊退 ${name}，敵軍折損 ${enemyLosses} 兵，獲得黃金 ${goldReward}`
            : `敗北……${name} 僅折損 ${enemyLosses} 兵`,
    ];
    return { win, world: next, playerStrength, enemyStrength, enemyLosses, goldReward, territoryGained, lines };
}

/**
 * 替尚未有名冊的勢力掛上逐將名冊並算初始軍力（PROG-2-1714）。
 * 已有名冊（讀檔還原）的勢力不覆蓋；名冊裡沒有的勢力維持原狀。
 */
export function attachRivalOfficers(
    world: RivalWorld,
    rosters: Readonly<Record<string, RivalNationRoster>>,
    context: RivalPowerContext,
): RivalWorld {
    return {
        nations: world.nations.map((n) => {
            if (n.officerRoster) return n;
            const roster = rosters[n.id];
            if (!roster) return n;
            return { ...n, officerRoster: roster, officerPower: evaluateRivalRoster(roster, context).militaryIndex };
        }),
    };
}

/**
 * 把玩家已擁有的武將移出他國名冊並卸下其虎符（PROG-2-1849）；沒有人要移除的勢力維持原物件。
 * 軍力在下一次季推進重算。
 */
export function dropOwnedRivalOfficers(world: RivalWorld, ownedIds: ReadonlySet<string>): RivalWorld {
    return {
        nations: world.nations.map((n) => {
            const roster = n.officerRoster;
            if (!roster || !roster.officers.some((o) => ownedIds.has(o.generalId))) return n;
            return {
                ...n,
                officerRoster: {
                    officers: roster.officers.filter((o) => !ownedIds.has(o.generalId)),
                    tallies: roster.tallies.map((t) => (t.equippedGeneralId && ownedIds.has(t.equippedGeneralId) ? { ...t, equippedGeneralId: null } : t)),
                },
            };
        }),
    };
}

/** 讀存檔：缺漏的勢力補初始值，未知勢力丟棄，數值夾在合法範圍 */
function proposalFieldsOf(s: Partial<NationState>): Pick<NationState, 'proposal' | 'proposalBlockedUntil'> {
    const p = s.proposal;
    const proposal: RivalProposal | undefined = p?.kind === 'ALLIANCE'
        ? { kind: 'ALLIANCE' }
        : p?.kind === 'TRADE' && Number.isFinite(p.giveGold) && Number.isFinite(p.askFood)
            ? { kind: 'TRADE', giveGold: p.giveGold, askFood: p.askFood }
            : undefined;
    return {
        ...(proposal ? { proposal } : {}),
        ...(Number.isFinite(s.proposalBlockedUntil) ? { proposalBlockedUntil: s.proposalBlockedUntil } : {}),
    };
}

export function normalizeRivalWorld(raw: unknown): RivalWorld {
    const base = createRivalWorld();
    const list = Array.isArray((raw as { nations?: unknown } | null)?.nations) ? (raw as { nations: unknown[] }).nations : [];
    const saved = new Map<string, Record<string, unknown>>();
    for (const item of list) {
        if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
            saved.set((item as { id: string }).id, item as Record<string, unknown>);
        }
    }
    const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    const count = (v: unknown): number => Math.max(0, Math.floor(num(v, 0)));
    const recruitsOf = (raw: unknown): Record<RecruitQuality, number> => {
        const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        return { S: count(r.S), A: count(r.A), B: count(r.B), C: count(r.C) };
    };
    const rosterOf = (raw: unknown): AiGeneral[] => (Array.isArray(raw) ? raw : [])
        .filter((g): g is AiGeneral => !!g && typeof g.id === 'string' && ['S', 'A', 'B', 'C'].includes(g.quality))
        .map((g) => ({ id: g.id, quality: g.quality, recruitedSeason: count(g.recruitedSeason) }));
    const bondsOf = (raw: unknown): BondPair[] => (Array.isArray(raw) ? raw : [])
        .filter((b): b is BondPair => !!b && typeof b.first === 'string' && typeof b.second === 'string')
        .map((b) => ({ first: b.first, second: b.second, season: count(b.season) }));
    const officerRosterOf = (raw: unknown): RivalNationRoster | null => {
        const r = (raw && typeof raw === 'object' ? raw : null) as { officers?: unknown; tallies?: unknown } | null;
        if (!r || !Array.isArray(r.officers) || !Array.isArray(r.tallies)) return null;
        const officers = (r.officers as RivalOfficer[])
            .filter((o) => !!o && typeof o.generalId === 'string' && !!o.baseStats && typeof o.baseStats === 'object')
            .map((o): RivalOfficer => ({
                generalId: o.generalId,
                age: Math.max(0, num(o.age, 0)),
                vitality: Math.max(0, num(o.vitality, 0)),
                baseStats: {
                    str: num(o.baseStats.str, 0), int: num(o.baseStats.int, 0), lea: num(o.baseStats.lea, 0),
                    pol: num(o.baseStats.pol, 0), cha: num(o.baseStats.cha, 0),
                },
            }));
        const tallies = (r.tallies as RivalTally[])
            .filter((t) => !!t && typeof t.id === 'string' && ['R', 'SR', 'SSR', 'UR'].includes(t.quality) && typeof t.troopType === 'string')
            .map((t): RivalTally => ({
                id: t.id,
                quality: t.quality,
                troopType: t.troopType,
                star: Math.max(1, count(t.star)),
                starExp: count(t.starExp),
                equippedGeneralId: typeof t.equippedGeneralId === 'string' ? t.equippedGeneralId : null,
            }));
        return { officers, tallies };
    };
    const resourcesOf = (raw: unknown): NationResources => {
        const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const whole = (v: unknown, fallback: number): number => Math.max(0, Math.round(num(v, fallback)));
        return {
            food: clampResource('food', whole(r.food, AI_STARTING_RESOURCES.food)),
            gold: clampResource('gold', whole(r.gold, AI_STARTING_RESOURCES.gold)),
            fame: clampResource('fame', whole(r.fame, AI_STARTING_RESOURCES.fame)),
            intel: Math.min(INTEL_CAP, whole(r.intel, AI_STARTING_RESOURCES.intel)),
        };
    };
    return {
        nations: base.nations.map((n) => {
            const s = saved.get(n.id);
            if (!s) return n;
            const officerRoster = officerRosterOf(s.officerRoster);
            return {
                id: n.id,
                troops: Math.max(0, Math.round(num(s.troops, n.troops))),
                territories: Math.max(0, Math.round(num(s.territories, n.territories))),
                relation: clampRelation(num(s.relation, n.relation)),
                allied: s.allied === true,
                atWar: s.atWar === true,
                resources: resourcesOf(s.resources),
                governedSeasons: count(s.governedSeasons),
                recruits: recruitsOf(s.recruits),
                roster: rosterOf(s.roster),
                bonds: bondsOf(s.bonds),
                ...(s.fallen === true ? { fallen: true } : {}),
                ...proposalFieldsOf(s),
                ...(typeof s.rejoinBlockedUntil === 'number' && Number.isInteger(s.rejoinBlockedUntil) && s.rejoinBlockedUntil >= 0 ? { rejoinBlockedUntil: s.rejoinBlockedUntil } : {}),
                ...(officerRoster
                    ? { officerRoster, ...(typeof s.officerPower === 'number' && Number.isFinite(s.officerPower) ? { officerPower: Math.max(0, s.officerPower) } : {}) }
                    : {}),
                ...(typeof s.tradeSeason === 'number' && Number.isFinite(s.tradeSeason)
                    ? { tradeSeason: Math.floor(s.tradeSeason), tradeCount: Math.max(0, Math.floor(num(s.tradeCount, 0))) }
                    : {}),
                ...(typeof s.tradeRefreshSeason === 'number' && Number.isFinite(s.tradeRefreshSeason)
                    ? { tradeRefreshSeason: Math.floor(s.tradeRefreshSeason) }
                    : {}),
                ...(typeof s.campaignSeason === 'number' && Number.isFinite(s.campaignSeason)
                    ? { campaignSeason: Math.floor(s.campaignSeason), campaignCount: Math.max(0, Math.floor(num(s.campaignCount, 0))) }
                    : {}),
                ...(typeof s.giftLetterSeason === 'number' && Number.isFinite(s.giftLetterSeason)
                    ? { giftLetterSeason: Math.floor(s.giftLetterSeason), giftLetterCount: Math.max(0, Math.floor(num(s.giftLetterCount, 0))) }
                    : {}),
            };
        }),
    };
}
