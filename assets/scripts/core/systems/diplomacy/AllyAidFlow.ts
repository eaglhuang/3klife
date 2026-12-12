/**
 * AllyAidFlow — 盟軍援兵的出發、戰後結算、休養與忙碌判定（純邏輯，不依賴 cc，不接畫面）
 *
 * 規格：doc_spec_1596 §5.4（援軍兵種）、§5.5（冷卻從戰鬥開始起算）、§5.7（盟友忙碌判定）、
 *       §6（戰後邦交 Δ）、§14.2（盟軍武將被擊敗＝受傷休養）。
 * 決策本身（機率、挑人、硬性拒絕）在 ../AllyAidDecision.ts，本檔只呼叫、不修改它。
 * 數值全部來自 ally-aid-flow-tuning.json（呼叫端傳入），本檔不寫死數字。
 *
 * 暫定／待 PM 裁定：
 * - 邦交增減目前用 clampRelation 夾取，而不是 applyRelationEvent：RivalAiDiplomacy 的 RELATION_EVENT_DELTA
 *   表沒有 +3／−2／−5／−10 這些項，要擴充需改 RivalAiDiplomacy.ts（不在本卡範圍）。
 * - 盟軍出兵扣兵數 aidTroopsCommit 規格未定，暫定 1000。
 * - 休養以武將為單位，與冷卻合併存在 generalCooldowns（lastAidSeason 往後推），不另加欄位。
 * - 記仇（§6）的起算季由 AllyAidDecision.applyLossGrudge 寫入，本檔只回報 grudgeTriggered。
 */
import {
    AidGeneralCooldowns,
    AidNationInput,
    AidAcceptBonuses,
    AidOfficer,
    AidReasonKey,
    AllyAidResponse,
    AllyAidSave,
    AllyAidHistoryEntry,
    AllyAidTuning,
    aidGeneralCooldownLeft,
    computeLossRelationDelta,
    listAidCandidates,
    rollAidAccept,
    rollAidResponse,
} from '../AllyAidDecision';
import { mainTroopTypeOf } from '../TigerTally';
import { clampRelation } from '../RivalAiDiplomacy';
import tuningJson from '../../../../resources/data/world-stage/ally-aid-flow-tuning.json';

/** 數值表（ally-aid-flow-tuning.json 的形狀）。 */
export interface AllyAidFlowTuning {
    readonly version: number;
    readonly winRelation: number;
    readonly meritRelation: number;
    readonly retreatRelation: number;
    readonly playerRetreatRelation: number;
    readonly dragRelation: number;
    /** 援軍撤退時，冷卻起算點往後推的季數（一般 4 季 + 1 = 5 季）。 */
    readonly retreatExtraSeasons: number;
    /** 盟軍武將被擊敗後的休養季數（§14.2，與冷卻取較長者）。 */
    readonly allyInjuryRestSeasons: number;
    /** 出兵時盟友扣掉的兵力（暫定）。 */
    readonly aidTroopsCommit: number;
    /**
     * 忙碌於戰事的盟友，最終答應機率乘上此係數（12/11 裁決：不再直接擋掉，改成降低機率）。
     * 0 等同舊的「直接不能派」；1 為不降低。
     */
    readonly busyAcceptCoefficient: number;
}

export function loadAllyAidFlowTuning(): AllyAidFlowTuning {
    return tuningJson as AllyAidFlowTuning;
}

// ---------------------------------------------------------------------------
// 忙碌判定（§5.7）
// ---------------------------------------------------------------------------

/** §5.7 判定所需的事實，由呼叫端從世界狀態組出。欄位缺漏視為不忙。 */
export interface AllyWarFacts {
    /** 條件 1：有他國對該盟友的進行中宣戰（war_declare_*），或該盟友本季有出兵紀錄。 */
    readonly ongoingWarOrSortie?: boolean;
    /** 條件 2：盟友 atWar 旗標（對玩家宣戰）。 */
    readonly atWarFlag?: boolean;
}

/** §5.7：任一條件成立即忙；資料不足（facts 缺漏）視為不忙。 */
export function isAllyBusyAtWar(facts: AllyWarFacts | undefined): boolean {
    if (!facts) return false;
    return facts.ongoingWarOrSortie === true || facts.atWarFlag === true;
}

export type AllyDispatchBlock = 'resting' | 'no_general';

/**
 * 電腦諸侯能否派援的整體判定（不擲骰）。
 * - 忙於戰事不在此擋（12/11 裁決），改由 rollAllyAidResponse 乘上 busyAcceptCoefficient。
 * - 名冊中有未占用武將但都在冷卻／休養 → resting。
 * - 名冊沒有可派者 → no_general。
 * 回傳 null 表示可以進入 rollAidResponse。
 */
export function allyDispatchBlock(params: {
    nation: AidNationInput;
    cooldowns: AidGeneralCooldowns;
    season: number;
    aidTuning: AllyAidTuning;
}): AllyDispatchBlock | null {
    const { nation, cooldowns, season, aidTuning } = params;
    if (listAidCandidates(nation, cooldowns, season, aidTuning).length > 0) return null;
    const coolingDown = nation.officers.some(
        (o: AidOfficer) => !o.blocked && aidGeneralCooldownLeft(cooldowns, o.generalId, season, aidTuning.cooldownSeasons) > 0,
    );
    return coolingDown ? 'resting' : 'no_general';
}

/** 還要幾季才能再派這位武將（含休養，因休養已併入 lastAidSeason）。 */
export function allyGeneralSeasonsLeft(
    cooldowns: AidGeneralCooldowns,
    generalId: string,
    season: number,
    aidTuning: AllyAidTuning,
): number {
    return aidGeneralCooldownLeft(cooldowns, generalId, season, aidTuning.cooldownSeasons);
}

/** §5.5：名冊全部在冷卻時，顯示「還要 N 季」，N 取最早解除者。可派者存在時回 0。 */
export function allyRosterSeasonsLeft(
    nation: AidNationInput,
    cooldowns: AidGeneralCooldowns,
    season: number,
    aidTuning: AllyAidTuning,
): number {
    const open = nation.officers.filter((o) => !o.blocked);
    if (open.length === 0) return 0;
    const lefts = open.map((o) => allyGeneralSeasonsLeft(cooldowns, o.generalId, season, aidTuning));
    if (lefts.some((n) => n === 0)) return 0;
    return Math.min(...lefts);
}

// ---------------------------------------------------------------------------
// 出發（§5.5、§5.4）
// ---------------------------------------------------------------------------

/** 出發時的鎖定紀錄（武將在本場不可被別的請援挑走，直到結算）。 */
export interface AidLock {
    readonly battleId: string;
    readonly nationId: string;
    readonly generalId: string;
    readonly season: number;
    readonly troopsCommitted: number;
}

export type CommitAidResult =
    | { ok: true; allyAid: AllyAidSave; nationTroops: number; lock: AidLock }
    | { ok: false; reason: 'cooldown' | 'troops_thin' };

/**
 * 戰鬥正式開始時呼叫：寫入武將冷卻（lastAidSeason = season，count +1）、鎖住武將、扣盟友兵力。
 * 冷卻從戰鬥開始起算（§5.5）；戰前取消不呼叫本函式，因此不吃冷卻。
 * 不修改傳入值。
 */
export function commitAidStart(
    allyAid: AllyAidSave,
    battleId: string,
    nationId: string,
    generalId: string,
    season: number,
    opts: { nationTroops: number; aidTuning: AllyAidTuning; flowTuning: AllyAidFlowTuning },
): CommitAidResult {
    const { nationTroops, aidTuning, flowTuning } = opts;
    if (aidGeneralCooldownLeft(allyAid.generalCooldowns, generalId, season, aidTuning.cooldownSeasons) > 0) {
        return { ok: false, reason: 'cooldown' };
    }
    if (nationTroops < aidTuning.minTroopsToSend) return { ok: false, reason: 'troops_thin' };

    const prev = allyAid.generalCooldowns[generalId];
    const troopsCommitted = Math.min(flowTuning.aidTroopsCommit, nationTroops);
    return {
        ok: true,
        allyAid: {
            ...allyAid,
            generalCooldowns: {
                ...allyAid.generalCooldowns,
                [generalId]: { nationId, lastAidSeason: season, count: (prev?.count ?? 0) + 1 },
            },
        },
        nationTroops: nationTroops - troopsCommitted,
        lock: { battleId, nationId, generalId, season, troopsCommitted },
    };
}

// ---------------------------------------------------------------------------
// 盟友回覆（§5.4 回傳值補 tallyId、troopType）
// ---------------------------------------------------------------------------

/** 盟友武將的虎符資訊（由呼叫端查世界資料；沒有虎符回 undefined）。 */
export interface AllyTallyInfo {
    readonly tallyId: string;
    readonly troopType?: string;
}

export type AllyAidResponseWithTroop = AllyAidResponse & {
    /** 答應時帶的虎符 id；沒有虎符或拒絕時省略。 */
    tallyId?: string;
    /** 答應時的兵種：有虎符取虎符兵種，否則取 troopAptitude 最高的兵種；拒絕時省略。 */
    troopType?: string;
};

/**
 * §5.4 的回覆入口：先做忙碌／休養判定（allyDispatchBlock），再交給 rollAidResponse，
 * 最後補上 tallyId 與 troopType。不修改 AllyAidDecision.ts。
 */
export function rollAllyAidResponse(params: {
    battleId: string;
    nation: AidNationInput;
    cooldowns: AidGeneralCooldowns;
    season: number;
    aidTuning: AllyAidTuning;
    flowTuning: AllyAidFlowTuning;
    facts?: AllyWarFacts;
    bonuses?: AidAcceptBonuses;
    pickOverride?: (nation: AidNationInput, candidates: readonly AidOfficer[]) => string | null;
    tallyOf?: (generalId: string) => AllyTallyInfo | undefined;
    troopAptitudeOf?: (generalId: string) => Readonly<Record<string, string>> | undefined;
}): AllyAidResponseWithTroop {
    const { battleId, nation, cooldowns, season, aidTuning, flowTuning, facts, bonuses, pickOverride, tallyOf, troopAptitudeOf } = params;
    const delaySec = Number(
        (aidTuning.replyDelayBaseSec + (aidTuning.replyDelayCautionSec * nation.personality.caution) / 100).toFixed(1),
    );

    const block = allyDispatchBlock({ nation, cooldowns, season, aidTuning });
    if (block) {
        const reasonKey: AidReasonKey = block === 'no_general' ? 'no_general' : 'just_not_now';
        return { accept: false, reasonKey, chance: 0, delaySec };
    }

    // 12/11 裁決（二次）：忙碌時不再扣 §5.1 的 busyPenalty，只乘 busyAcceptCoefficient（0.4）。
    // 因此基礎機率一律以 busyAtWar: false 計算，忙碌效果統一由下方係數處理。
    const busy = isAllyBusyAtWar(facts);
    const base = rollAidResponse({
        battleId,
        nation: { ...nation, busyAtWar: false },
        cooldowns,
        season,
        tuning: aidTuning,
        bonuses,
        pickOverride,
    });
    let response: AllyAidResponse = base;
    if (busy && base.chance > 0) {
        // 沿用同一個種子重擲；rng < chance 單調，係數 ≤ 1 時不會因此變容易答應。
        const chance = base.chance * flowTuning.busyAcceptCoefficient;
        const accepted = base.accept && rollAidAccept(battleId, nation.nationId, chance);
        response = accepted ? { ...base, chance } : { accept: false, reasonKey: 'busy_at_war', chance, delaySec };
    }
    if (!response.accept || response.generalId === undefined) return response;

    const tally = tallyOf?.(response.generalId);
    const troopType = tally?.troopType ?? mainTroopTypeOf(troopAptitudeOf?.(response.generalId));
    return {
        ...response,
        ...(tally ? { tallyId: tally.tallyId } : {}),
        ...(troopType ? { troopType } : {}),
    };
}

// ---------------------------------------------------------------------------
// 戰後結算（§6、§14.2）
// ---------------------------------------------------------------------------

/** 盟友援軍本場的狀態。 */
export type AidAllyStatus = 'intact' | 'retreated' | 'defeated';

export interface AidSettleOutcome {
    readonly battleId: string;
    readonly nationId: string;
    readonly generalId: string;
    readonly season: number;
    /** 本場勝負；cancelled 代表戰鬥未正式開始（不寫冷卻、不動邦交）。 */
    readonly result: 'win' | 'lose' | 'cancelled';
    /** 援軍實際到場（第 2 回合自動上場）。 */
    readonly deployed: boolean;
    readonly allyStatus: AidAllyStatus;
    /** 援軍立功（擊退數達門檻或參與擊破敵將，由戰場提供事實）。 */
    readonly merit: boolean;
    /** 玩家在援軍到場後立刻整隊撤退。 */
    readonly playerRetreated: boolean;
    /** 本場敵方若是諸侯，援軍參戰會把盟友拖下水（§6 被拖累）。 */
    readonly enemyNationId?: string;
    /** 輸得多慘，0～1（§6 的 m）。 */
    readonly severity: number;
    /** 該盟友援軍武將的個性（§6 的 charm／ambition／honor）。 */
    readonly persona: { readonly charm: number; readonly ambition: number; readonly honor: number };
}

/** 邦交相關的世界狀態（玩家對盟友、敵方對盟友）。 */
export interface AidWorldRelations {
    /** 盟友對玩家的邦交。 */
    readonly playerRelation: number;
    /** 敵方對盟友的邦交；未提供視為 0。 */
    readonly enemyRelationToAlly?: number;
}

export interface AidRelationDelta {
    readonly key: string;
    readonly target: 'player' | 'enemyToAlly';
    readonly delta: number;
}

export interface AidSettleResult {
    readonly world: AidWorldRelations;
    readonly allyAid: AllyAidSave;
    readonly relationDeltas: readonly AidRelationDelta[];
    /** 日報與世界事件的 key（台詞由呼叫端查 i18n）。 */
    readonly newsKeys: readonly string[];
    /** §6 記仇：本場打輸的 Δ 達 triggerDelta，呼叫端應以 applyLossGrudge 寫入記仇表。 */
    readonly grudgeTriggered: boolean;
}

/**
 * 戰後結算（§6、§14.2）：
 * - 勝利（援軍到場）+winRelation；立功再 +meritRelation（只在勝利時計）。
 * - 打輸（援軍到場）：computeLossRelationDelta（援軍撤退另加 retreatAdd，立功減半）。
 * - 援軍被打到撤退 retreatRelation，冷卻起算點往後推 retreatExtraSeasons（共 5 季）。
 * - 盟軍武將被擊敗：休養 allyInjuryRestSeasons（2 季）為準，取代一年冷卻（答應援助後的一年冷卻本身不變）。
 * - 玩家中途撤退 playerRetreatRelation。
 * - 援軍參戰且敵方為諸侯：敵方對盟友 dragRelation，並發 ally_dragged。
 * - 邦交一律用 clampRelation 夾取。取消不動任何數值，只記一筆 history。
 * 不修改傳入值。
 */
export function settleAid(
    allyAid: AllyAidSave,
    world: AidWorldRelations,
    outcome: AidSettleOutcome,
    opts: { aidTuning: AllyAidTuning; flowTuning: AllyAidFlowTuning },
): AidSettleResult {
    const { aidTuning, flowTuning } = opts;
    const historyEntry: AllyAidHistoryEntry = {
        battleId: outcome.battleId,
        nationId: outcome.nationId,
        generalId: outcome.generalId,
        season: outcome.season,
        outcome:
            outcome.result === 'cancelled'
                ? 'cancelled'
                : outcome.playerRetreated
                  ? 'retreated'
                  : outcome.result,
    };
    const history = [...allyAid.history, historyEntry].slice(-aidTuning.historyLimit);

    if (outcome.result === 'cancelled') {
        return {
            world: { ...world },
            allyAid: { ...allyAid, history },
            relationDeltas: [],
            newsKeys: [],
            grudgeTriggered: false,
        };
    }

    const deltas: AidRelationDelta[] = [];
    const newsKeys: string[] = [];
    let lossDelta = 0;

    if (outcome.deployed) {
        newsKeys.push('ally.news.aid_arrived');
        if (outcome.result === 'win') {
            deltas.push({ key: 'win', target: 'player', delta: flowTuning.winRelation });
            if (outcome.merit) deltas.push({ key: 'merit', target: 'player', delta: flowTuning.meritRelation });
        } else {
            lossDelta = computeLossRelationDelta(
                {
                    charm: outcome.persona.charm,
                    ambition: outcome.persona.ambition,
                    honor: outcome.persona.honor,
                    severity: outcome.severity,
                    retreated: outcome.allyStatus === 'retreated',
                    merit: outcome.merit,
                },
                aidTuning,
            );
            if (lossDelta !== 0) deltas.push({ key: 'loss', target: 'player', delta: lossDelta });
        }
        if (outcome.allyStatus === 'retreated') {
            deltas.push({ key: 'ally_retreat', target: 'player', delta: flowTuning.retreatRelation });
            newsKeys.push('ally.news.ally_retreated');
        }
        if (outcome.allyStatus === 'defeated') newsKeys.push('ally.news.ally_defeated_rest');
        if (outcome.playerRetreated) {
            deltas.push({ key: 'player_retreat', target: 'player', delta: flowTuning.playerRetreatRelation });
        }
        if (outcome.enemyNationId) {
            deltas.push({ key: 'dragged', target: 'enemyToAlly', delta: flowTuning.dragRelation });
            newsKeys.push('ally_dragged');
        }
    }

    // 冷卻與休養：只改 lastAidSeason（起算點），冷卻長度沿用 cooldownSeasons。
    let cooldownStart: number | undefined;
    if (outcome.allyStatus === 'retreated') cooldownStart = outcome.season + flowTuning.retreatExtraSeasons;
    if (outcome.allyStatus === 'defeated') {
        // 總 PM 12/12：被擊敗的休養期以 allyInjuryRestSeasons（2 季）為準，不受答應援助後的一年冷卻拖長；
        // 起算點反推成「戰鬥季 + 休養 − 冷卻」，這樣 aidGeneralCooldownLeft 在休養期滿剛好歸零。
        cooldownStart = outcome.season + flowTuning.allyInjuryRestSeasons - aidTuning.cooldownSeasons;
    }
    const prev = allyAid.generalCooldowns[outcome.generalId];
    const generalCooldowns =
        cooldownStart !== undefined && prev
            ? {
                  ...allyAid.generalCooldowns,
                  [outcome.generalId]: {
                      ...prev,
                      lastAidSeason: outcome.allyStatus === 'defeated' ? cooldownStart : Math.max(prev.lastAidSeason, cooldownStart),
                  },
              }
            : allyAid.generalCooldowns;

    let playerRel = world.playerRelation;
    let enemyRel = world.enemyRelationToAlly ?? 0;
    for (const d of deltas) {
        if (d.target === 'player') playerRel = clampRelation(playerRel + d.delta);
        else enemyRel = clampRelation(enemyRel + d.delta);
    }

    return {
        world: { playerRelation: playerRel, enemyRelationToAlly: enemyRel },
        allyAid: { ...allyAid, generalCooldowns, history },
        relationDeltas: deltas,
        newsKeys,
        grudgeTriggered: outcome.result === 'lose' && outcome.deployed && lossDelta <= aidTuning.grudge.triggerDelta,
    };
}
