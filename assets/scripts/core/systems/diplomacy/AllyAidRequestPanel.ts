/**
 * AllyAidRequestPanel — 盟軍求援面板的純邏輯（不依賴 cc，不接畫面）
 *
 * 規格：外交盟軍援兵請援與諸侯派兵決策規格書（doc_spec_1596）§4.3（只留第一個答應者）、
 *       §5.1（答應機率）、§5.5（冷卻一年＝四季、一次一位）、§7.1（狀態標籤，已作廢的底部列不實作）、
 *       §14.6-D（邀請入口在出征編制視窗右上，本面板即該入口的內容）。
 * 全部決策沿用既有 AllyAidDecision／AllyAidFlow，本檔只負責把它們整理成面板要顯示的列與送出結果。
 * 數值來自呼叫端傳入的 AllyAidTuning／AllyAidFlowTuning，本檔不寫死任何數字。
 */
import {
    aidAcceptChance,
    evaluateHardReject,
    listAidCandidates,
    resolveAidInvites,
    type AidAcceptBonuses,
    type AidGeneralCooldowns,
    type AidInviteOutcome,
    type AidNationInput,
    type AidReasonKey,
    type AllyAidTuning,
} from '../AllyAidDecision';
import {
    allyDispatchBlock,
    allyRosterSeasonsLeft,
    isAllyBusyAtWar,
    rollAllyAidResponse,
    type AllyAidFlowTuning,
    type AllyAidResponseWithTroop,
    type AllyDispatchBlock,
    type AllyTallyInfo,
    type AllyWarFacts,
} from './AllyAidFlow';

/** 一位可求援的盟友（由呼叫端從世界狀態組出）。 */
export interface AllyAidRequestAlly {
    readonly nationId: string;
    readonly name: string;
    readonly nation: AidNationInput;
    readonly facts?: AllyWarFacts;
}

/** 列上的狀態：可求援／冷卻中（名冊全部在冷卻或休養）／不可用（其他原因）。 */
export type AllyAidRowStatus = 'ready' | 'cooling' | 'unavailable';

/** 不可用的原因代碼。 */
export type AllyAidBlockKey = AllyDispatchBlock | 'low_trust' | 'troops_thin';

export interface AllyAidRequestRow {
    readonly nationId: string;
    readonly name: string;
    readonly status: AllyAidRowStatus;
    /** 可求援時的答應機率（0～100 整數，四捨五入）；不可求援時為 null。 */
    readonly chancePct: number | null;
    /** 不可用時的原因；其他狀態省略。 */
    readonly blockKey?: AllyAidBlockKey;
    /** 名冊全部冷卻時，還要幾季才能再派（0 表示現在可派）。 */
    readonly seasonsLeft: number;
}

export interface AllyAidRequestContext {
    readonly season: number;
    readonly cooldowns: AidGeneralCooldowns;
    readonly aidTuning: AllyAidTuning;
    readonly flowTuning: AllyAidFlowTuning;
    /** 每位盟友的答應率加減（送禮、兩難、記仇）；沒有的盟友視為 0。 */
    readonly bonusesOf?: (nationId: string) => AidAcceptBonuses | undefined;
}

/** 面板每一列的顯示資料：先判斷是否忙碌／冷卻，再判斷硬性拒絕，最後算答應機率。 */
export function buildAllyAidRequestRows(
    allies: readonly AllyAidRequestAlly[],
    ctx: AllyAidRequestContext,
): AllyAidRequestRow[] {
    return allies.map((ally) => {
        const { nation, facts } = ally;
        const block = allyDispatchBlock({
            nation,
            cooldowns: ctx.cooldowns,
            season: ctx.season,
            aidTuning: ctx.aidTuning,
        });
        if (block === 'resting') {
            return {
                nationId: ally.nationId,
                name: ally.name,
                status: 'cooling',
                chancePct: null,
                blockKey: 'resting',
                seasonsLeft: allyRosterSeasonsLeft(nation, ctx.cooldowns, ctx.season, ctx.aidTuning),
            };
        }
        if (block) {
            return { nationId: ally.nationId, name: ally.name, status: 'unavailable', chancePct: null, blockKey: block, seasonsLeft: 0 };
        }

        const candidates = listAidCandidates(nation, ctx.cooldowns, ctx.season, ctx.aidTuning);
        const hard = evaluateHardReject(nation, candidates, ctx.aidTuning);
        if (hard === 'low_trust' || hard === 'troops_thin') {
            return { nationId: ally.nationId, name: ally.name, status: 'unavailable', chancePct: null, blockKey: hard, seasonsLeft: 0 };
        }
        if (hard === 'no_general') {
            return { nationId: ally.nationId, name: ally.name, status: 'unavailable', chancePct: null, blockKey: 'no_general', seasonsLeft: 0 };
        }

        // 12/11 裁決：忙碌不擋派援，機率乘上 busyAcceptCoefficient（與 rollAllyAidResponse 一致）。
        const busy = isAllyBusyAtWar(facts);
        const base = aidAcceptChance({ ...nation, busyAtWar: busy }, ctx.aidTuning, ctx.bonusesOf?.(ally.nationId) ?? {});
        const chance = busy ? base * ctx.flowTuning.busyAcceptCoefficient : base;
        return {
            nationId: ally.nationId,
            name: ally.name,
            status: 'ready',
            chancePct: Math.round(chance * 100),
            seasonsLeft: 0,
        };
    });
}

export interface AllyAidSendParams {
    readonly battleId: string;
    /** 本次勾選送出的盟友（多選即多邀請，§4.3）。 */
    readonly allies: readonly AllyAidRequestAlly[];
    readonly ctx: AllyAidRequestContext;
    readonly tallyOf?: (generalId: string) => AllyTallyInfo | undefined;
    readonly troopAptitudeOf?: (generalId: string) => Readonly<Record<string, string>> | undefined;
}

export interface AllyAidSendOutcome {
    /** 每位被邀請盟友的結算狀態（accepted／refused／superseded），依回覆延遲排序。 */
    readonly invites: readonly AidInviteOutcome[];
    /** 第一個答應者的完整回覆（沒有答應者時為 null）。 */
    readonly winner: { readonly nationId: string; readonly response: AllyAidResponseWithTroop } | null;
}

/**
 * 送出求援：對每位勾選的盟友各擲一次回覆（rollAllyAidResponse），再交給 resolveAidInvites 決定誰先來。
 * 只回傳結果，不寫冷卻、不扣兵力；那些在戰鬥真正開始時由 commitAidStart 寫入。
 */
export function sendAllyAidRequest(params: AllyAidSendParams): AllyAidSendOutcome {
    const { battleId, allies, ctx, tallyOf, troopAptitudeOf } = params;
    const replies = allies.map((ally) => ({
        nationId: ally.nationId,
        response: rollAllyAidResponse({
            battleId,
            nation: ally.nation,
            cooldowns: ctx.cooldowns,
            season: ctx.season,
            aidTuning: ctx.aidTuning,
            flowTuning: ctx.flowTuning,
            facts: ally.facts,
            bonuses: ctx.bonusesOf?.(ally.nationId),
            tallyOf,
            troopAptitudeOf,
        }),
    }));
    const invites = resolveAidInvites(replies);
    const winnerInvite = invites.find((i) => i.state === 'accepted');
    const winner = winnerInvite ? replies.find((r) => r.nationId === winnerInvite.nationId) ?? null : null;
    return { invites, winner };
}

/** 面板顯示用的理由代碼轉文案鍵（worldstage.allyaid.panel.reason.<代碼>）。 */
export function allyAidReasonTextKey(reason: AidReasonKey | AllyAidBlockKey): string {
    return `worldstage.allyaid.panel.reason.${reason}`;
}
