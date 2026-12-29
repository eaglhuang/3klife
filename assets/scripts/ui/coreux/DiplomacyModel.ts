// @spec-source → 外交新畫面（PROG-2-12424）；治理模式他國AI系統.md §E-5、E-12，doc_spec_1596 §5.12
/**
 * DiplomacyModel — 送禮、求盟、回覆使者（純 TS）。能不能做、做了會怎樣全部問既有規則，這裡只把結果整理成畫面要的資料。
 *
 * Unity 對照：外交畫面的 UseCase 層，宿主注入存檔、錢包與亂數。
 */
import { allianceTreatyTuning, checkProposeAlliance, playerAllyCount, proposeAlliance, type TreatyContext } from '../../core/systems/diplomacy/AllianceTreaty';
import { applyRelationEvent } from '../../core/systems/RivalAiDiplomacy';
import {
    fromTreatyWorld, GIFT_GOLD_COST, GIFT_LETTER_RELATION_BONUS, GIFT_LETTERS_PER_SEASON, GIFT_RELATION_GAIN, giftLettersUsed, nationDef, sendGift, toTreatyWorld, type NationState, type RivalWorld,
} from '../../core/systems/RivalNations';
import { pendingRivalProposal, type PendingProposal } from '../../core/systems/RivalProposals';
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
    /** 正在攻打玩家城的諸侯；沒給就當沒有圍城 */
    sieges?: () => readonly Besieger[];
    /** 城名（圍城提示用） */
    cityName?: (cityId: string) => string;
    /** 拜帖錦囊（?diploLetter=1 才給）；沒給就照舊直接送禮 */
    letter?: {
        count: () => number;
        /** 錦囊、黃金、邦交同一筆存檔；進行中的重複呼叫不算 */
        send: (nationId: string) => Promise<boolean>;
    };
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

/** 第二年起開外交頁時提一句：現在就能求盟的國家裡邦交最高的那一個；沒有回 null */
export function allyHintNation(world: RivalWorld, season: number): string | null {
    if (season < 4) return null;
    const open = world.nations.filter((n) => !allianceBlock(world, n.id, season));
    return open.sort((a, b) => b.relation - a.relation)[0]?.id ?? null;
}

export type DiplomacyPick = 'gift' | 'alliance';

/** 畫面上亮起來的那一張：先尊重玩家選的；不能選就換能做的，兩樣都不行回 null */
export function activePick(wanted: DiplomacyPick | null, gift: RivalBlock | null, alliance: RivalBlock | null): DiplomacyPick | null {
    const open: DiplomacyPick[] = [];
    if (!alliance) open.push('alliance');
    if (!gift) open.push('gift');
    return wanted && open.includes(wanted) ? wanted : open[0] ?? null;
}

export interface LetterOffer {
    count: number;
    cost: number;
    /** 只送禮、附拜帖實際會加的交情（到 100 為止） */
    gain: number;
    gainWithLetter: number;
    /** 附不了拜帖的原因 */
    block: RivalBlock | null;
}

/** 送禮前要不要問附拜帖：開關沒開、沒有錦囊或本來就不能送禮時回 null */
export function letterOffer(deps: DiplomacyDeps, id: string): LetterOffer | null {
    const nation = rivalNation(deps.world(), id);
    const count = deps.letter?.count() ?? 0;
    if (!nation || count <= 0) return null;
    const blocked = giftBlock(nation, deps.gold());
    if (blocked && blocked.kind !== 'gold') return null;
    const used = giftLettersUsed(nation, deps.season()) >= GIFT_LETTERS_PER_SEASON;
    return {
        count, cost: GIFT_GOLD_COST,
        gain: relationAfterGift(nation) - nation.relation,
        gainWithLetter: Math.min(100, nation.relation + GIFT_RELATION_GAIN + GIFT_LETTER_RELATION_BONUS) - nation.relation,
        block: blocked ?? (used ? { kind: 'limit', n: GIFT_LETTERS_PER_SEASON } : null),
    };
}

/** 附拜帖送禮；沒送成回 null，成功回送完的交情 */
export async function giveGiftWithLetter(deps: DiplomacyDeps, id: string): Promise<number | null> {
    const offer = letterOffer(deps, id);
    if (!offer || offer.block || !(await deps.letter!.send(id))) return null;
    return rivalNation(deps.world(), id)!.relation;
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

export interface AllianceFormed {
    nationId: string; before: number; after: number; allies: number;
    /** 因為這次結盟而解圍的城名；沒有就不給 */
    lifted?: readonly string[];
}

export interface Besieger { readonly cityId: string; readonly nationId: string }

/** 勢力 id → 它正在圍的城名；沒有圍城回 undefined */
export function besiegedByNation(deps: DiplomacyDeps): Record<string, string[]> | undefined {
    const out: Record<string, string[]> = {};
    for (const { cityId, nationId } of deps.sieges?.() ?? []) {
        const name = deps.cityName?.(cityId) ?? cityId;
        const list = (out[nationId] ??= []);
        if (!list.includes(name)) list.push(name);
    }
    return Object.keys(out).length ? out : undefined;
}

/** 那一家原本在圍、現在誰都沒在圍的城（還有別家在圍的不算解除） */
function liftedBy(deps: DiplomacyDeps, before: readonly Besieger[], nationId: string): { lifted?: readonly string[] } {
    const left = new Set((deps.sieges?.() ?? []).map((s) => s.cityId));
    const ids = Array.from(new Set(before.filter((s) => s.nationId === nationId && !left.has(s.cityId)).map((s) => s.cityId)));
    return ids.length ? { lifted: ids.map((id) => deps.cityName?.(id) ?? id) } : {};
}

/** 求盟：答應回結盟資料、沒答應回 'refused'、條件不符回 null */
export async function askAlliance(deps: DiplomacyDeps, id: string): Promise<AllianceFormed | 'refused' | null> {
    const world = deps.world();
    const context: TreatyContext = { season: deps.season(), playerPower: deps.playerPower() };
    const result = proposeAlliance(toTreatyWorld(world), id, context, deps.random);
    if (!result.ok) return null;
    const next = fromTreatyWorld(world, result.world);
    const sieges = deps.sieges?.() ?? [];
    if (result.accepted) deps.recordAlliance?.(id, formatAllianceFormed(id, nationDef(id)?.name ?? id));
    await deps.setWorld(next);
    return result.accepted ? { ...formed(world, next, id), ...liftedBy(deps, sieges, id) } : 'refused';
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
    const sieges = deps.sieges?.() ?? [];
    const { ok } = await deps.respondProposal(envoy.nationId, accept);
    if (!ok || !accept || envoy.trade) return { ok, formed: null };
    return { ok, formed: { ...formed(before, deps.world(), envoy.nationId), ...liftedBy(deps, sieges, envoy.nationId) } };
}
