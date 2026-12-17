// @spec-source → 外交新畫面（PROG-2-12424）；治理模式他國AI系統.md §E-5、E-12，doc_spec_1596 §5.12
/**
 * DiplomacyModel — 送禮、求盟、回覆使者（純 TS）。能不能做、做了會怎樣全部問既有規則，這裡只把結果整理成畫面要的資料。
 *
 * Unity 對照：外交畫面的 UseCase 層，宿主注入存檔、錢包與亂數。
 */
import { allianceTreatyTuning, checkProposeAlliance, playerAllyCount, proposeAlliance, type TreatyContext } from '../../core/systems/diplomacy/AllianceTreaty';
import { applyRelationEvent } from '../../core/systems/RivalAiDiplomacy';
import {
    fromTreatyWorld, GIFT_GOLD_COST, GIFT_RELATION_GAIN, nationDef, sendGift, toTreatyWorld, type NationState, type RivalWorld,
} from '../../core/systems/RivalNations';
import { pendingRivalProposal, type PendingProposal } from '../../core/systems/RivalProposals';
import { TRADE_ROUTES, tradeCost, TRADES_PER_SEASON, tradesUsed } from '../../core/systems/RivalTrade';
import { formatAllianceFormed } from '../../core/systems/RivalRulerLines';

export interface DiplomacyDeps {
    world: () => RivalWorld;
    setWorld: (world: RivalWorld) => Promise<void>;
    /** 送禮實際扣款的那個錢包 */
    gold: () => number;
    spendGold: (amount: number) => boolean;
    food: () => number;
    random: () => number;
    /** 目前季序（totalSeasonsElapsed） */
    season: () => number;
    /** 玩家國力，影響對方答不答應 */
    playerPower: () => number;
    /** 結盟成功後推入季事件 */
    recordAlliance?: (nationId: string, message: string) => void;
    /** 回覆他國提議並存檔（GameSession.respondRivalProposal） */
    respondProposal: (nationId: string, accept: boolean) => Promise<{ readonly ok: boolean }>;
    /** 主動通商並存檔（GameSession.tradeWithRival） */
    trade?: (nationId: string, routeId: string, amount: number) => Promise<{ readonly ok: boolean }>;
}

export type RivalBlockKind = 'war' | 'fallen' | 'hate' | 'gold' | 'max' | 'allied' | 'refuses' | 'relation' | 'full' | 'wait' | 'squad' | 'limit';
/** 不能做的原因；n 是句子裡的數字 */
export interface RivalBlock { kind: RivalBlockKind; n?: number }

export const rivalNation = (world: RivalWorld, id: string): NationState | undefined => world.nations.find((n) => n.id === id);

export function giftBlock(nation: NationState, gold: number): RivalBlock | null {
    if (nation.fallen) return { kind: 'fallen' };
    if (nation.atWar) return { kind: 'war' };
    if (nation.relation >= 100) return { kind: 'max' };
    // 錢給足了還是不收，就是對方拒收
    if (!sendGift({ nations: [nation] }, nation.id, GIFT_GOLD_COST).ok) return { kind: 'hate' };
    return gold < GIFT_GOLD_COST ? { kind: 'gold', n: GIFT_GOLD_COST - gold } : null;
}

/** 通商固定用黃金換糧草，一次換這麼多；與使者來換的份量相當 */
export const FOOD_TRADE_ROUTE = 'goldToFood';
export const FOOD_TRADE_AMOUNT = 600;
export const foodTradeCost = (nation: NationState): number => tradeCost(TRADE_ROUTES[FOOD_TRADE_ROUTE], FOOD_TRADE_AMOUNT, nation.allied);

/** 不能通商的原因；'limit' 的 n 是一季能換幾次 */
export function tradeBlock(nation: NationState, gold: number, season: number): RivalBlock | null {
    const { minRelation } = TRADE_ROUTES[FOOD_TRADE_ROUTE];
    if (nation.fallen) return { kind: 'fallen' };
    if (nation.atWar) return { kind: 'war' };
    if (nation.relation < minRelation) return { kind: 'relation', n: minRelation };
    if (tradesUsed(nation, season) >= TRADES_PER_SEASON) return { kind: 'limit', n: TRADES_PER_SEASON };
    const cost = foodTradeCost(nation);
    return gold < cost ? { kind: 'gold', n: cost - gold } : null;
}

export const relationAfterGift = (nation: NationState): number => Math.min(100, nation.relation + GIFT_RELATION_GAIN);

export function allianceBlock(world: RivalWorld, id: string, season: number): RivalBlock | null {
    const tuning = allianceTreatyTuning();
    const check = checkProposeAlliance(toTreatyWorld(world), id, { season, playerPower: 0 });
    if (check.ok !== false) return null;
    const nation = rivalNation(world, id);
    switch (check.reason) {
        case 'ALREADY_ALLIED': return { kind: 'allied' };
        case 'REFUSES_ALLIANCE': return { kind: 'refuses' };
        case 'AT_WAR': return { kind: 'war' };
        case 'RELATION_TOO_LOW': return { kind: 'relation', n: tuning.allianceMinRelation };
        case 'ALLIANCE_FULL': return { kind: 'full', n: tuning.maxAllies };
        case 'PROPOSAL_BLOCKED': return { kind: 'wait', n: (nation?.proposalBlockedUntil ?? season) - season };
        case 'REJOIN_BLOCKED': return { kind: 'wait', n: (nation?.rejoinBlockedUntil ?? season) - season };
        default: return { kind: 'fallen' };
    }
}

export type DiplomacyPick = 'gift' | 'alliance';

/** 畫面上亮起來的那一張：先尊重玩家選的；不能選就換能做的，兩樣都不行回 null */
export function activePick(wanted: DiplomacyPick | null, gift: RivalBlock | null, alliance: RivalBlock | null): DiplomacyPick | null {
    const open: DiplomacyPick[] = [];
    if (!alliance) open.push('alliance');
    if (!gift) open.push('gift');
    return wanted && open.includes(wanted) ? wanted : open[0] ?? null;
}

/** 送一次禮；沒送成回 null */
export async function giveGift(deps: DiplomacyDeps, id: string): Promise<number | null> {
    const nation = rivalNation(deps.world(), id);
    if (!nation || giftBlock(nation, deps.gold())) return null;
    const result = sendGift(deps.world(), id, deps.gold());
    if (!result.ok || !deps.spendGold(result.goldSpent)) return null;
    await deps.setWorld(result.world);
    return rivalNation(result.world, id)!.relation;
}

export interface AllianceFormed { nationId: string; before: number; after: number; allies: number }

/** 求盟：答應回結盟資料、沒答應回 'refused'、條件不符回 null */
export async function askAlliance(deps: DiplomacyDeps, id: string): Promise<AllianceFormed | 'refused' | null> {
    const world = deps.world();
    const context: TreatyContext = { season: deps.season(), playerPower: deps.playerPower() };
    const result = proposeAlliance(toTreatyWorld(world), id, context, deps.random);
    if (!result.ok) return null;
    const next = fromTreatyWorld(world, result.world);
    if (result.accepted) deps.recordAlliance?.(id, formatAllianceFormed(id, nationDef(id)?.name ?? id));
    await deps.setWorld(next);
    return result.accepted ? formed(world, next, id) : 'refused';
}

function formed(before: RivalWorld, after: RivalWorld, id: string): AllianceFormed {
    return { nationId: id, before: rivalNation(before, id)!.relation, after: rivalNation(after, id)!.relation, allies: playerAllyCount(toTreatyWorld(after)) };
}

export interface EnvoyView {
    nationId: string;
    trade: { giveGold: number; askFood: number; shortFood: number } | null;
    /** 現在的交情、答應後、拒絕後 */
    relation: number; accepted: number; refused: number;
    allies: number;
}

/** 正在等回覆的使者；沒有人來回 null */
export function envoyView(world: RivalWorld, food: number): EnvoyView | null {
    const pending: PendingProposal | null = pendingRivalProposal(world);
    if (!pending) return null;
    const { relation } = rivalNation(world, pending.nationId)!;
    const { proposal } = pending;
    const trade = proposal.kind === 'TRADE' ? { giveGold: proposal.giveGold, askFood: proposal.askFood, shortFood: Math.max(0, proposal.askFood - food) } : null;
    return {
        nationId: pending.nationId, trade, relation,
        accepted: applyRelationEvent(relation, trade ? 'TRADE' : 'ALLIANCE'),
        refused: trade ? applyRelationEvent(relation, 'REFUSE_TRADE') : relation,
        allies: playerAllyCount(toTreatyWorld(world)),
    };
}

/** 回覆使者；答應結盟時回結盟資料 */
export async function answerEnvoy(deps: DiplomacyDeps, envoy: EnvoyView, accept: boolean): Promise<{ ok: boolean; formed: AllianceFormed | null }> {
    const before = deps.world();
    const { ok } = await deps.respondProposal(envoy.nationId, accept);
    if (!ok || !accept || envoy.trade) return { ok, formed: null };
    return { ok, formed: formed(before, deps.world(), envoy.nationId) };
}
