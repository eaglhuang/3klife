/**
 * AllyAidDecision.ts — 外交盟軍援兵決策（純邏輯，不依賴 cc，不接畫面）
 *
 * 規格：doc_spec_1596 §5.1（答應機率）、§5.2（硬性拒絕）、§5.3（挑人）、
 *       §5.5（冷卻與一次一位）、§5.6（種子擲骰）、§5.8（存檔欄位）、§4.3（多邀請只留第一個答應者）。
 * 數值全部由呼叫端傳入 `AllyAidTuning`（資料來源 ally-aid-tuning.json），本檔不寫死任何數字。
 * 本檔只做決策與資料正規化；兩難事件、君主親征、送禮加成、請玩家出兵留給後續卡。
 */
import { makeRng } from '../life/LifeSeedRng';
import type { AllyGiftTermReader } from './diplomacy/AllyGiftBoost';

/** 硬性拒絕與機率拒絕的理由代碼（對應規格 §8 台詞類別）。 */
export type AidReasonKey =
    | 'low_trust'
    | 'no_general'
    | 'troops_thin'
    | 'busy_at_war'
    | 'recent_loss'
    | 'pestered'
    | 'cautious'
    | 'just_not_now';

/** 盟友名冊中的一位武將。blocked 由呼叫端判定（占用、俘虜、重傷）。 */
export interface AidOfficer {
    generalId: string;
    /** 總戰力，用於挑人排名。 */
    power: number;
    blocked: boolean;
}

/** 盟友側的決策輸入。 */
export interface AidNationInput {
    nationId: string;
    /** 邦交 -100～100；< 0 視為盟約名存實亡。 */
    relation: number;
    /** 盟友對本場敵方的邦交；沒有資料時省略（視為 0）。 */
    relationToEnemy?: number;
    personality: { aggression: number; honor: number; caution: number };
    troops: number;
    /** §5.7 判定後的結果：盟友自己正在打仗。 */
    busyAtWar: boolean;
    /** 盟友近 recentLossSeasons 季內吃過敗仗。 */
    recentLoss: boolean;
    /** 本季玩家已向此盟友發出的邀請次數（不含本次）。 */
    pestersThisSeason: number;
    /** 名冊，順序即名冊順序（同分時的取捨依據）。 */
    officers: readonly AidOfficer[];
}

/** 存檔內的武將冷卻紀錄（§5.8 generalCooldowns）。 */
export interface AidGeneralCooldown {
    nationId: string;
    lastAidSeason: number;
    count: number;
}
export type AidGeneralCooldowns = Record<string, AidGeneralCooldown>;

/** 數值表（ally-aid-tuning.json 的形狀）。 */
export interface AllyAidTuning {
    allianceMinRelation: number;
    relationPivot: number;
    baseChance: number;
    relationWeight: number;
    honorWeight: number;
    honorPivot: number;
    aggressionWeight: number;
    aggressionPivot: number;
    cautionWeight: number;
    cautionPivot: number;
    enemyHateWeight: number;
    busyPenalty: number;
    troopsPenaltyMax: number;
    troopsPenaltyFloor: number;
    minTroopsToSend: number;
    recentLossPenalty: number;
    recentLossSeasons: number;
    pesterFreeAsks: number;
    pesterPenaltyPerAsk: number;
    pMin: number;
    pMax: number;
    reasonCautionThreshold: number;
    pick: {
        base: number;
        generosityRange: number;
        relationWeight: number;
        honorWeight: number;
        honorSpan: number;
        cautionWeight: number;
        cautionSpan: number;
        min: number;
        max: number;
    };
    cooldownSeasons: number;
    royalCooldownSeasons: number;
    replyDelayBaseSec: number;
    replyDelayCautionSec: number;
    historyLimit: number;
    grudge: AidGrudgeTuning;
}

/** §6 打輸記仇數值。 */
export interface AidGrudgeTuning {
    lossBase: number;
    faceWeight: number;
    vanityWeight: number;
    loyalWeight: number;
    severityBase: number;
    severityWeight: number;
    retreatAdd: number;
    maxLoss: number;
    /** Δ ≤ triggerDelta 時記仇（triggerDelta 為負數）。 */
    triggerDelta: number;
    seasons: number;
    /** 記仇期間答應率扣除量（正數，實際從機率減去）。 */
    acceptPenalty: number;
}

/** 盟友 nationId → 記仇起算季序（同一盟友取最近一次）。 */
export type AidGrudgeMap = Record<string, number>;

/** 呼叫端可注入的答應率加減。 */
export interface AidAcceptBonuses {
    /** 兩難事件 help_player 的義氣加成（AllyDilemma.aidAcceptBonus；非 help_player 時為 0）。 */
    extraAcceptBonus?: number;
    /** 送禮加成（AllyGiftBoost.giftTermFor）。 */
    gifts?: AllyGiftTermReader;
    /** 記仇扣除（§6）。 */
    grudges?: AidGrudgeMap;
}

/** 一次回覆的結果（規格 §11 介面契約 rollAidResponse）。 */
export interface AllyAidResponse {
    accept: boolean;
    /** 拒絕時的理由；答應時省略。 */
    reasonKey?: AidReasonKey;
    /** 答應時派出的武將。 */
    generalId?: string;
    /** 答應機率（已夾到 pMin～pMax；硬性拒絕時為 0）。 */
    chance: number;
    /** 回覆延遲秒數，只用於演出順序。 */
    delaySec: number;
}

/** 多邀請結算後每位盟友的狀態（§4.3）。 */
export interface AidInviteOutcome {
    nationId: string;
    state: 'accepted' | 'refused' | 'superseded';
    reasonKey?: AidReasonKey;
    generalId?: string;
    delaySec: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 武將還要幾季才能再派；0 表示可派。規則：現在季序 ≥ lastAidSeason + cooldownSeasons。 */
export function aidGeneralCooldownLeft(
    cooldowns: AidGeneralCooldowns,
    generalId: string,
    season: number,
    cooldownSeasons: number,
): number {
    const rec = cooldowns[generalId];
    if (!rec) return 0;
    return Math.max(0, rec.lastAidSeason + cooldownSeasons - season);
}

/** 可派候選：名冊中未被占用、未冷卻的武將（保留名冊順序）。 */
export function listAidCandidates(
    nation: AidNationInput,
    cooldowns: AidGeneralCooldowns,
    season: number,
    tuning: AllyAidTuning,
): AidOfficer[] {
    return nation.officers.filter(
        (o) => !o.blocked && aidGeneralCooldownLeft(cooldowns, o.generalId, season, tuning.cooldownSeasons) === 0,
    );
}

/** §5.2 硬性拒絕（不擲骰）。通過回傳 null。順序：低信任 → 無人可派 → 兵力不足。 */
export function evaluateHardReject(
    nation: AidNationInput,
    candidates: readonly AidOfficer[],
    tuning: AllyAidTuning,
): AidReasonKey | null {
    if (nation.relation < 0) return 'low_trust';
    if (candidates.length === 0) return 'no_general';
    if (nation.troops < tuning.minTroopsToSend) return 'troops_thin';
    return null;
}

/** §5.1 答應機率：先決定 hard reject 之後才呼叫。結果夾在 pMin～pMax。 */
export function aidAcceptChance(
    nation: AidNationInput,
    tuning: AllyAidTuning,
    bonuses: { extraAcceptBonus?: number; giftTerm?: number; grudgePenalty?: number } = {},
): number {
    const p = nation.personality;
    const relationTerm = ((nation.relation - tuning.relationPivot) / 100) * tuning.relationWeight;
    const honorTerm = ((p.honor - tuning.honorPivot) / 100) * tuning.honorWeight;
    const aggressionTerm = ((p.aggression - tuning.aggressionPivot) / 100) * tuning.aggressionWeight;
    const cautionTerm = -((p.caution - tuning.cautionPivot) / 100) * tuning.cautionWeight;
    const enemyHateTerm =
        clamp(-(nation.relationToEnemy ?? 0) / 100, 0, 1) * tuning.enemyHateWeight;
    const busyTerm = nation.busyAtWar ? tuning.busyPenalty : 0;
    const troopsTerm =
        tuning.troopsPenaltyMax *
        Math.max(0, (tuning.troopsPenaltyFloor - nation.troops) / tuning.troopsPenaltyFloor);
    const recentLossTerm = nation.recentLoss ? tuning.recentLossPenalty : 0;
    const pesterTerm =
        tuning.pesterPenaltyPerAsk * Math.max(0, nation.pestersThisSeason - tuning.pesterFreeAsks);

    const raw =
        tuning.baseChance +
        relationTerm +
        honorTerm +
        aggressionTerm +
        cautionTerm +
        enemyHateTerm +
        (bonuses.extraAcceptBonus ?? 0) +
        (bonuses.giftTerm ?? 0) -
        busyTerm -
        troopsTerm -
        recentLossTerm -
        pesterTerm -
        (bonuses.grudgePenalty ?? 0);
    return clamp(raw, tuning.pMin, tuning.pMax);
}

/** §6 打輸時盟友的 Δ（負數，已夾 0～maxLoss）。merit 為輸了但援軍立功，Δ 減半四捨五入。 */
export function computeLossRelationDelta(
    input: { charm: number; ambition: number; honor: number; severity: number; retreated?: boolean; merit?: boolean },
    tuning: AllyAidTuning,
): number {
    const g = tuning.grudge;
    const face = Math.max(0, (input.charm - 50) / 50);
    const vanity = Math.max(0, (input.ambition - 50) / 50);
    const loyal = Math.max(0, (input.honor - 50) / 50);
    const m = clamp(input.severity, 0, 1);
    const retreatAdd = input.retreated ? g.retreatAdd : 0;
    let magnitude = clamp(
        Math.round((g.lossBase + g.faceWeight * face + g.vanityWeight * vanity - g.loyalWeight * loyal) * (g.severityBase + g.severityWeight * m) + retreatAdd),
        0,
        g.maxLoss,
    );
    if (input.merit) magnitude = Math.round(magnitude / 2);
    return -magnitude;
}

/** 寫入記仇：Δ ≤ triggerDelta 時記下起算季。回傳新 map，不改傳入值。 */
export function applyLossGrudge(
    grudges: AidGrudgeMap,
    nationId: string,
    delta: number,
    season: number,
    tuning: AllyAidTuning,
): AidGrudgeMap {
    if (delta > tuning.grudge.triggerDelta) return { ...grudges };
    return { ...grudges, [nationId]: season };
}

/** 記仇扣除量：起算後 seasons 季內為 acceptPenalty，其餘為 0。 */
export function grudgePenaltyFor(grudges: AidGrudgeMap, nationId: string, season: number, tuning: AllyAidTuning): number {
    const start = grudges[nationId];
    if (start === undefined) return 0;
    return season >= start && season < start + tuning.grudge.seasons ? tuning.grudge.acceptPenalty : 0;
}

/** 兩難事件加成：只有 proceedToAidRoll（help_player）才給，其餘為 0。 */
export function aidBonusFromDilemma(dilemma: { proceedToAidRoll: boolean; aidAcceptBonus: number }): number {
    return dilemma.proceedToAidRoll ? dilemma.aidAcceptBonus : 0;
}

/**
 * §5.3 挑人：依「慷慨度」算目標百分位 s，候選依戰力排名取百分位最接近 s 者。
 * 同距離取名冊順序在前者。候選為空回 null。
 */
export function pickAidOfficer(
    nation: AidNationInput,
    candidates: readonly AidOfficer[],
    tuning: AllyAidTuning,
): AidOfficer | null {
    if (candidates.length === 0) return null;
    const pk = tuning.pick;
    const p = nation.personality;
    const generosity = clamp((nation.relation - tuning.relationPivot) / pk.generosityRange, 0, 1);
    const target = clamp(
        pk.base +
            pk.relationWeight * generosity +
            (pk.honorWeight * (p.honor - tuning.honorPivot)) / pk.honorSpan -
            (pk.cautionWeight * (p.caution - tuning.cautionPivot)) / pk.cautionSpan,
        pk.min,
        pk.max,
    );

    // 依戰力由弱到強排名（同戰力取名冊順序），百分位 = 名次 / (n-1)
    const ranked = candidates
        .map((officer, rosterIdx) => ({ officer, rosterIdx }))
        .sort((a, b) => a.officer.power - b.officer.power || a.rosterIdx - b.rosterIdx);
    const n = ranked.length;
    const percentileById = new Map<string, number>();
    ranked.forEach((entry, rank) => {
        percentileById.set(entry.officer.generalId, n === 1 ? 0 : rank / (n - 1));
    });

    let best: AidOfficer | null = null;
    let bestDist = Infinity;
    for (const officer of candidates) {
        const dist = Math.abs((percentileById.get(officer.generalId) ?? 0) - target);
        if (dist < bestDist) {
            bestDist = dist;
            best = officer;
        }
    }
    return best;
}

/** 種子擲骰（§5.6）：seed = battleId + nationId，不消耗局內亂數流。 */
export function rollAidAccept(battleId: string, nationId: string, chance: number): boolean {
    const rng = makeRng(`ally-aid|${battleId}|${nationId}`);
    return rng() < chance;
}

/** 拒絕理由（擲骰沒過時）：依最主要的原因挑一個。 */
function pickRefuseReason(nation: AidNationInput, tuning: AllyAidTuning): AidReasonKey {
    if (nation.busyAtWar) return 'busy_at_war';
    if (nation.recentLoss) return 'recent_loss';
    if (nation.pestersThisSeason > tuning.pesterFreeAsks) return 'pestered';
    if (nation.personality.caution >= tuning.reasonCautionThreshold) return 'cautious';
    return 'just_not_now';
}

/**
 * 單一盟友的回覆：硬性拒絕 → 機率 → 種子擲骰 → 挑人。
 * 回覆延遲只影響演出順序，不影響機率。
 */
export function rollAidResponse(params: {
    battleId: string;
    nation: AidNationInput;
    cooldowns: AidGeneralCooldowns;
    season: number;
    tuning: AllyAidTuning;
    bonuses?: AidAcceptBonuses;
    /**
     * 君主親征 hook（另一卡實作）：回傳非 null 的武將 id 時取代一般挑人結果。
     * 本檔不實作親征條件與機率。
     */
    pickOverride?: (nation: AidNationInput, candidates: readonly AidOfficer[]) => string | null;
}): AllyAidResponse {
    const { battleId, nation, cooldowns, season, tuning, bonuses = {}, pickOverride } = params;
    const delaySec = Number(
        (tuning.replyDelayBaseSec + (tuning.replyDelayCautionSec * nation.personality.caution) / 100).toFixed(1),
    );
    const candidates = listAidCandidates(nation, cooldowns, season, tuning);

    const hard = evaluateHardReject(nation, candidates, tuning);
    if (hard) return { accept: false, reasonKey: hard, chance: 0, delaySec };

    const chance = aidAcceptChance(nation, tuning, {
        extraAcceptBonus: bonuses.extraAcceptBonus,
        giftTerm: bonuses.gifts ? bonuses.gifts.giftTermFor(nation.nationId, season) : 0,
        grudgePenalty: bonuses.grudges ? grudgePenaltyFor(bonuses.grudges, nation.nationId, season, tuning) : 0,
    });
    if (!rollAidAccept(battleId, nation.nationId, chance)) {
        return { accept: false, reasonKey: pickRefuseReason(nation, tuning), chance, delaySec };
    }
    const overrideId = pickOverride ? pickOverride(nation, candidates) : null;
    const officer = pickAidOfficer(nation, candidates, tuning);
    return { accept: true, generalId: overrideId ?? officer?.generalId, chance, delaySec };
}

/**
 * 多邀請結算（§4.3）：依回覆延遲由小到大（同延遲看 nationId），第一個答應者到場，
 * 之後尚未處理的邀請全部作廢（不扣邦交、不算拒絕）。
 * alreadyAccepted 為真（本場已有援軍）時，所有新回覆都作廢。
 */
export function resolveAidInvites(
    replies: readonly { nationId: string; response: AllyAidResponse }[],
    alreadyAccepted: boolean = false,
): AidInviteOutcome[] {
    const sorted = [...replies].sort(
        (a, b) => a.response.delaySec - b.response.delaySec || (a.nationId < b.nationId ? -1 : a.nationId > b.nationId ? 1 : 0),
    );
    let winnerFound = alreadyAccepted;
    return sorted.map(({ nationId, response }) => {
        const base = { nationId, delaySec: response.delaySec };
        if (winnerFound) return { ...base, state: 'superseded' as const };
        if (response.accept) {
            winnerFound = true;
            return { ...base, state: 'accepted' as const, generalId: response.generalId };
        }
        return { ...base, state: 'refused' as const, reasonKey: response.reasonKey };
    });
}

/** 存檔欄位（§5.8）。 */
export interface AllyAidHistoryEntry {
    battleId: string;
    nationId: string;
    generalId: string;
    season: number;
    outcome: 'win' | 'lose' | 'retreated' | 'cancelled';
}
export interface AllyAidSave {
    version: 1;
    generalCooldowns: AidGeneralCooldowns;
    nationAskCount: Record<string, { season: number; asks: number; refusals: number }>;
    incomingAsks: Record<string, { lastAskSeason: number; pending?: { season: number; enemyId: string }; declines: number }>;
    history: AllyAidHistoryEntry[];
}

export function createDefaultAllyAidSave(): AllyAidSave {
    return { version: 1, generalCooldowns: {}, nationAskCount: {}, incomingAsks: {}, history: [] };
}

/** 全空（等同預設）就不必寫進存檔。 */
export function isAllyAidSaveEmpty(save: AllyAidSave): boolean {
    return Object.keys(save.generalCooldowns).length === 0
        && Object.keys(save.nationAskCount).length === 0
        && Object.keys(save.incomingAsks).length === 0
        && save.history.length === 0;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * 舊檔缺 allyAid 或型別錯誤時補預設，並回傳警告文字（比照 #3660 讀檔防呆）。
 * 壞掉的單筆紀錄會被丟棄，其餘保留。
 */
export function normalizeAllyAidSave(
    raw: unknown,
    historyLimit: number,
): { save: AllyAidSave; warnings: string[] } {
    const save = createDefaultAllyAidSave();
    const warnings: string[] = [];
    if (raw === undefined || raw === null) return { save, warnings };
    if (!isObj(raw)) {
        warnings.push('allyAid 不是物件，已補預設');
        return { save, warnings };
    }

    if (isObj(raw.generalCooldowns)) {
        for (const [gid, rec] of Object.entries(raw.generalCooldowns)) {
            if (isObj(rec) && typeof rec.nationId === 'string' && isNum(rec.lastAidSeason) && isNum(rec.count)) {
                save.generalCooldowns[gid] = { nationId: rec.nationId, lastAidSeason: rec.lastAidSeason, count: rec.count };
            } else {
                warnings.push(`allyAid.generalCooldowns.${gid} 格式錯誤，已丟棄`);
            }
        }
    } else if (raw.generalCooldowns !== undefined) {
        warnings.push('allyAid.generalCooldowns 型別錯誤，已補空');
    }

    if (isObj(raw.nationAskCount)) {
        for (const [nid, rec] of Object.entries(raw.nationAskCount)) {
            if (isObj(rec) && isNum(rec.season) && isNum(rec.asks) && isNum(rec.refusals)) {
                save.nationAskCount[nid] = { season: rec.season, asks: rec.asks, refusals: rec.refusals };
            } else {
                warnings.push(`allyAid.nationAskCount.${nid} 格式錯誤，已丟棄`);
            }
        }
    } else if (raw.nationAskCount !== undefined) {
        warnings.push('allyAid.nationAskCount 型別錯誤，已補空');
    }

    if (isObj(raw.incomingAsks)) {
        for (const [nid, rec] of Object.entries(raw.incomingAsks)) {
            if (isObj(rec) && isNum(rec.lastAskSeason) && isNum(rec.declines)) {
                const pendingRaw = rec.pending;
                const pendingOk =
                    isObj(pendingRaw) && isNum(pendingRaw.season) && typeof pendingRaw.enemyId === 'string';
                if (pendingRaw !== undefined && !pendingOk) warnings.push(`allyAid.incomingAsks.${nid}.pending 格式錯誤，已丟棄`);
                save.incomingAsks[nid] = {
                    lastAskSeason: rec.lastAskSeason,
                    declines: rec.declines,
                    ...(pendingOk ? { pending: { season: pendingRaw.season as number, enemyId: pendingRaw.enemyId as string } } : {}),
                };
            } else {
                warnings.push(`allyAid.incomingAsks.${nid} 格式錯誤，已丟棄`);
            }
        }
    } else if (raw.incomingAsks !== undefined) {
        warnings.push('allyAid.incomingAsks 型別錯誤，已補空');
    }

    if (Array.isArray(raw.history)) {
        const ok = raw.history.filter(
            (h): h is AllyAidHistoryEntry =>
                isObj(h) &&
                typeof h.battleId === 'string' &&
                typeof h.nationId === 'string' &&
                typeof h.generalId === 'string' &&
                isNum(h.season) &&
                ['win', 'lose', 'retreated', 'cancelled'].includes(h.outcome as string),
        );
        if (ok.length !== raw.history.length) warnings.push('allyAid.history 有格式錯誤的紀錄，已丟棄');
        save.history = ok.slice(-historyLimit);
    } else if (raw.history !== undefined) {
        warnings.push('allyAid.history 型別錯誤，已補空');
    }

    return { save, warnings };
}
