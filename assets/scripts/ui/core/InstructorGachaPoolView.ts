// @spec-source → docs/academy-instructor-card-spec.md §7；PROG-2-12643
/**
 * InstructorGachaPoolView — 教官池開啟新抽卡路徑時，卡池頁原有欄位改填新規則的數字（純邏輯，不依賴 cc）。
 * 卡池頁的保底、價格、機率原本讀舊教官池；新路徑若不覆寫，畫面會寫 90 抽、實際卻是 50 抽。
 */
import { planPullCost, type InstructorGachaRules, type InstructorPityState } from '../../core/gacha/InstructorGachaRules';
import { screenText, type ScreenTextOf } from '../../core/gacha/InstructorGachaScreen';
import { GACHA_NODES, GACHA_RATE_NODES, GACHA_RATE_ROWS } from './GachaScreenNodes';
import type { GachaApiView } from './GachaApiTexts';

export interface InstructorPoolViewState {
    rules: InstructorGachaRules;
    pity: InstructorPityState;
    balances: { tickets: number; jade: number };
}

/** 這次抽會扣什麼：「教官券 ×4　靈玉 ×900」（與確認視窗同一個報價函式、同一組文字） */
export function instructorCostLine(count: number, state: InstructorPoolViewState, textOf?: ScreenTextOf): string {
    const plan = planPullCost(count, state.balances.tickets, state.balances.jade, state.rules);
    const parts: string[] = [];
    if (plan.ticketPulls > 0) parts.push(screenText(textOf, 'instructor.gacha.confirm.ticket', String(ticketsOf(plan.ticketPulls, state))));
    if (plan.jadeNeed > 0) parts.push(screenText(textOf, 'instructor.gacha.confirm.jade', String(plan.jadeNeed)));
    return parts.join('　');
}

/** 抽卡鈕上的窄價格框（前面有靈玉圖示）：「900＋券4」；只用券時「券10」。靈玉不夠也照寫需要多少 */
export function instructorCostShort(count: number, state: InstructorPoolViewState, textOf?: ScreenTextOf): string {
    const plan = planPullCost(count, state.balances.tickets, state.balances.jade, state.rules);
    const parts: string[] = [];
    if (plan.jadeNeed > 0) parts.push(String(plan.jadeNeed));
    if (plan.ticketPulls > 0) parts.push(screenText(textOf, 'instructor.gacha.cost.short', String(ticketsOf(plan.ticketPulls, state))));
    return parts.join('＋');
}

function ticketsOf(pulls: number, state: InstructorPoolViewState): number {
    return pulls * Math.max(1, state.rules.cost.ticketPerPull);
}

/** 蓋掉舊池的保底、價格、機率與「本期 UP」（第一版沒有 UP） */
export function instructorPoolView(
    base: GachaApiView,
    pool: { guarantee: string; eventChip: string },
    state: InstructorPoolViewState,
    guaranteeLine: (current: number, max: number) => string,
    series: string,
    textOf?: ScreenTextOf,
): GachaApiView {
    const max = state.rules.pity.hardPity;
    const current = Math.min(max, state.pity.pullsSinceTop);
    const texts: Record<string, string> = {
        ...base.texts,
        [GACHA_NODES.rpPoolSub]: screenText(textOf, 'instructor.gacha.test.banner'),
        [GACHA_NODES.pityRemain]: String(max - current),
        [GACHA_NODES.pityFillLabel]: `${current} / ${max}`,
        [GACHA_NODES.pullSingleCost]: instructorCostShort(state.rules.pullCount.single, state, textOf),
        [GACHA_NODES.pullTenCost]: instructorCostShort(state.rules.pullCount.ten, state, textOf),
        [GACHA_NODES.balance]: screenText(textOf, 'instructor.gacha.confirm.ticket', String(state.balances.tickets)),
        [pool.eventChip]: series,
        [pool.guarantee]: guaranteeLine(current, max),
    };
    const actives: Record<string, boolean> = { ...base.actives, [GACHA_NODES.pullTenOriginalCost]: false };
    const rates = (['SSR', 'SR', 'R'] as const).map((r) => [r, state.rules.rates[r]] as const);
    for (let i = 0; i < GACHA_RATE_ROWS; i++) {
        const nodes = GACHA_RATE_NODES(i);
        const rate = rates[i];
        actives[nodes.item] = !!rate;
        if (!rate) continue;
        texts[nodes.rarity] = rate[0];
        texts[nodes.pct] = `${Number((rate[1] * 100).toFixed(2))}%`;
    }
    return { ...base, texts, actives, pityRatio: max > 0 ? current / max : 0 };
}
