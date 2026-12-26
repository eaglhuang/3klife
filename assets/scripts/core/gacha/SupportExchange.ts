/**
 * SupportExchange — 教官兌換（1228-a，總PM 12/26 定案）：上線教官池 POOL_SUPPORT 每累計 200 抽，可任選一張 SSR 教官卡。
 *
 * 純資料層（不依賴 cc）。兌換資格就是 reward.pity 的累計計數（rewardMeta.pity，不加存檔欄位）；
 * 發卡走 reward.claim 的兌換套件（reward-config.json，一張卡一套），同一張重複時由 supportCard 效果處理（傳承 +1／學分）。
 *
 * 不重複發、不吃資格：先發卡、後扣資格；兩步的冪等鍵都綁「第幾次兌換」。中途斷掉時資格還在，
 * 下一次同一個鍵：選同一張＝重放（不再發），只補扣；選別張＝鍵衝突，一樣只補扣上次那次並告知。
 */
import { instructorArtGeneralIdOf, type InstructorCardArtEntry } from '../systems/InstructorCardArt';
import type { RewardMeta } from '../../shared/reward/RewardRules';
import type { IApiClient } from '../../shared/api/IApiClient';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { RewardGrantResult } from '../../shared/api/ApiCommands';
import type { SupportCardV1 } from '../../shared/support/SupportCardConfig';
import { planSupportDuplicate, type SupportDuplicatePlan, type SupportRulesV1 } from '../../shared/support/SupportRules';
import { supportOutcomeLabel } from './SupportCardGachaView';

export const SUPPORT_EXCHANGE_POOL = 'POOL_SUPPORT';
export const SUPPORT_EXCHANGE_REF = 'support-exchange';
export const supportExchangeBundleId = (cardId: string): string => `BUNDLE_SUPPORT_EXCHANGE_${cardId.replace(/^SUP_/, '')}`;

export interface SupportExchangeText { key: string; zhTW: string; args?: string[] }

export interface SupportExchangeProgress {
    /** 還沒拿去換的累計抽數（右上「已累計 N 抽」、確認窗的 N） */
    available: number;
    every: number;
    /** 下一次兌換還要再抽幾次；0＝可以換 */
    need: number;
}

export interface SupportExchangeState {
    progress: SupportExchangeProgress;
    spent: number;
    cards: ReadonlyArray<{ card: SupportCardV1; held: boolean; limitBreak: number; portraitId: string | null }>;
}

export function supportExchangeProgress(count: number, spent: number, every: number): SupportExchangeProgress {
    return { available: Math.max(0, count - spent * every), every, need: Math.max(0, (spent + 1) * every - count) };
}

/** 可換的卡：卡表裡的最高稀有度（SSR） */
export function supportExchangeCards(cards: readonly SupportCardV1[]): SupportCardV1[] {
    return cards.filter((c) => c.rarity === 'SSR');
}

export async function loadSupportExchange(
    api: IApiClient, cards: readonly SupportCardV1[], artEntries: readonly InstructorCardArtEntry[] = [],
): Promise<SupportExchangeState | null> {
    const pity = await api.query<{ tallies?: Array<{ count: number; spent: number; creditEvery: number }> }>('reward.pity', { poolId: SUPPORT_EXCHANGE_POOL });
    if (isApiFail(pity)) return null;
    const tally = pity.result.tallies?.[0];
    if (!tally) return null;
    const out: Array<SupportExchangeState['cards'][number]> = [];
    for (const card of supportExchangeCards(cards)) {
        const count = await api.query<{ count: number }>('item.count', { itemId: card.itemId });
        if (isApiFail(count)) return null;
        const held = count.result.count > 0;
        let limitBreak = 0;
        if (held) {
            const instance = await api.query<{ limitBreak: number }>('item.instance', { itemId: card.itemId });
            if (isApiFail(instance)) return null;
            limitBreak = instance.result.limitBreak;
        }
        // 沒有投影本尊的卡（名士）看載圖對照表有沒有指定圖
        const art = instructorArtGeneralIdOf(card.cardId, artEntries);
        out.push({ card, held, limitBreak, portraitId: card.projectionOf ?? (art === card.cardId ? null : art) });
    }
    return { progress: supportExchangeProgress(tally.count, tally.spent, tally.creditEvery), spent: tally.spent, cards: out };
}

export interface SupportExchangeCardModel {
    cardId: string;
    name: SupportExchangeText;
    /** 教官圖：有投影本尊的用本尊頭像；null＝目前沒有圖，畫名字首字 */
    portraitId: string | null;
    rarity: string;
    cost: SupportExchangeText;
    button: SupportExchangeText;
    enabled: boolean;
    /** 按下回報的動作名稱 */
    action: string;
}

export interface SupportExchangeModel {
    title: SupportExchangeText;
    total: SupportExchangeText;
    cards: SupportExchangeCardModel[];
}

const nameOf = (card: SupportCardV1): SupportExchangeText => ({ key: card.nameKey, zhTW: card.name });

export function supportExchangeModel(state: SupportExchangeState): SupportExchangeModel {
    const { available, every, need } = state.progress;
    return {
        title: { key: 'ui.support_exchange.title', zhTW: '教官兌換' },
        total: { key: 'ui.support_exchange.total', zhTW: '已累計 {0} 抽', args: [String(available)] },
        cards: state.cards.map(({ card, portraitId }) => ({
            cardId: card.cardId,
            name: nameOf(card),
            portraitId,
            rarity: card.rarity,
            cost: { key: 'ui.support_exchange.cost', zhTW: '{0} 抽', args: [String(every)] },
            button: need > 0
                ? { key: 'ui.support_exchange.need', zhTW: '再抽 {0} 次', args: [String(need)] }
                : { key: 'ui.support_exchange.redeem', zhTW: '兌換' },
            enabled: need === 0,
            action: `exchange:${card.cardId}`,
        })),
    };
}

export function supportExchangeOutcome(rules: SupportRulesV1, state: SupportExchangeState, cardId: string): SupportDuplicatePlan | null {
    const found = state.cards.find((c) => c.card.cardId === cardId);
    return found ? planSupportDuplicate(rules, found.card.rarity, found.held, found.limitBreak) : null;
}

export interface SupportExchangeConfirm {
    title: SupportExchangeText;
    /** 已有同一張時的結果寫在前面 */
    lines: SupportExchangeText[];
    confirm: SupportExchangeText;
    cancel: SupportExchangeText;
}

export function supportExchangeConfirm(rules: SupportRulesV1, state: SupportExchangeState, cardId: string): SupportExchangeConfirm | null {
    const found = state.cards.find((c) => c.card.cardId === cardId);
    const plan = supportExchangeOutcome(rules, state, cardId);
    if (!found || !plan || state.progress.need > 0) return null;
    const lines: SupportExchangeText[] = [];
    if (plan.action === 'limitBreak') lines.push({ key: 'ui.support_exchange.dup_break', zhTW: '已有這張：傳承 +1（變成傳承 {0}）', args: [String(plan.limitBreak)] });
    if (plan.action === 'credit') lines.push({ key: 'ui.support_exchange.dup_credit', zhTW: '已有這張且傳承已滿：改得學分 +{0}', args: [String(plan.qty)] });
    const { available, every } = state.progress;
    lines.push({ key: 'ui.support_exchange.cost_change', zhTW: '累計抽數 {0} → {1}', args: [String(available), String(available - every)] });
    return {
        title: nameOf(found.card),
        lines,
        confirm: { key: 'ui.support_exchange.yes', zhTW: '✓ 兌換' },
        cancel: { key: 'ui.support_exchange.no', zhTW: '✕ 取消' },
    };
}

export type SupportExchangeResult =
    | { ok: true; /** 傳承 +1／學分 +N；新卡為 null */ note: string | null }
    | { ok: false; reason: 'no-credit' | 'settled-previous' | 'failed' };

/** 兌換扣抵累計的欄位（rewardMeta.pity 內；與 gacha-reward-pools.json 的 spentKey 一致） */
export const SUPPORT_EXCHANGE_SPENT_KEY = 'gacha.support.exchanged';

/**
 * 讀檔時補扣「卡已發、資格還沒扣」的那一筆。
 * 必須在讀檔當下做：發放紀錄只留最近若干筆，之後別的領獎多了就查不到，同一資格會再發一張。
 * 沒有未完成的就回傳原物件。
 */
export function settlePendingSupportExchange(meta: RewardMeta): RewardMeta {
    const spent = meta.pity[SUPPORT_EXCHANGE_SPENT_KEY] ?? 0;
    const pending = `${SUPPORT_EXCHANGE_REF}:${spent + 1}`;
    if (!meta.grants.some((g) => g.key === pending)) return meta;
    return { ...meta, pity: { ...meta.pity, [SUPPORT_EXCHANGE_SPENT_KEY]: spent + 1 } };
}

/** 兌換一次。呼叫端要自己擋連點（同一時間只跑一個）。 */
export async function exchangeSupportCard(api: IApiClient, cardId: string): Promise<SupportExchangeResult> {
    const pity = await api.query<{ tallies?: Array<{ credits: number; spent: number }> }>('reward.pity', { poolId: SUPPORT_EXCHANGE_POOL });
    if (isApiFail(pity)) return { ok: false, reason: 'failed' };
    const tally = pity.result.tallies?.[0];
    if (!tally || tally.credits < 1) return { ok: false, reason: 'no-credit' };
    const nth = tally.spent + 1;
    const claim = await api.cmd<RewardGrantResult>('reward.claim', {
        bundleId: supportExchangeBundleId(cardId), grantKey: `${SUPPORT_EXCHANGE_REF}:${nth}`, source: { kind: 'shop', ref: SUPPORT_EXCHANGE_REF },
    });
    const taken = isApiFail(claim) && claim.reason === 'GRANT_KEY_CONFLICT';
    if (isApiFail(claim) && !taken) return { ok: false, reason: 'failed' };
    const spent = await api.cmd('reward.pity.redeem', { poolId: SUPPORT_EXCHANGE_POOL, grantKey: `redeem:${SUPPORT_EXCHANGE_REF}:${nth}` });
    if (isApiFail(spent)) return { ok: false, reason: 'failed' };
    // replayed＝上次發過卡、這次只是補扣，不可當成又拿到一張
    if (isApiFail(claim) || claim.result.replayed) return { ok: false, reason: 'settled-previous' };
    return { ok: true, note: supportOutcomeLabel(claim.result.plan.reduce<string[]>((all, line) => all.concat(line.trace), [])) };
}
