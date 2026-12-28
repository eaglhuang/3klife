// @spec-source → D 的第一年 16 步表：春-4、秋-2、冬-1
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { lobbyPopupBudget } from '../../../core/systems/LobbyAutoPopupBudget';
import { uiConfirm } from '../../kit/UiPopup';
import {
    claimFirstYearMoment, dueFirstYearMoments, FIRST_YEAR_MOMENTS, isFirstYearYearEndCardDue,
    type FirstYearFacts, type FirstYearMomentId,
} from '../../core/FirstYearMoments';

/** 時刻卡節點名前綴（UiPopup:＋下面 uiConfirm 的 key） */
export const FIRST_YEAR_MOMENT_POPUP_PREFIX = 'UiPopup:confirm:firstYearMoment:';

/** 不是改造流程存檔回 null：其他欄位一律不讀 */
function facts(): FirstYearFacts | null {
    const { session } = services();
    if (session.isReworkSave?.() !== true) return null;
    return {
        rework: true,
        year: session.gameTime.currentYear,
        season: session.gameTime.currentSeason,
        completedGoals: session.year1Goals.completed,
    };
}

async function play(parent: Node, id: FirstYearMomentId): Promise<void> {
    const { session, api } = services();
    // 春、黃巾卡沒名額就先不領，下次進大廳再來；歲末卡錯過就沒了
    if (id !== 'yearEnd' && !lobbyPopupBudget.hasRoom(id)) return;
    const first = await claimFirstYearMoment({
        api,
        creditFame: (amount) => session.creditFame(amount),
        excludeFromYearSilverIncome: (amount) => session.excludeFromYearSilverIncome(amount),
        save: async () => { if (session.hasSaveService) await session.save(); },
        holdActionSaves: () => session.holdActionSaves(),
    }, id);
    if (!first || !parent.isValid) return;
    lobbyPopupBudget.force(id);
    const moment = FIRST_YEAR_MOMENTS[id];
    await uiConfirm(parent, {
        key: `firstYearMoment:${id}`,
        title: { key: moment.title[0], zhTW: moment.title[1] },
        body: { key: moment.body[0], zhTW: moment.body[1] },
        confirm: { key: 'year1.moment.ok', zhTW: '收下' },
    });
}

let playing = false;

/** 回大廳時補演春天稱號與守城獎勵；演出中不重入 */
export async function playDueFirstYearMoments(parent: Node): Promise<void> {
    if (playing) return;
    playing = true;
    try {
        const now = facts();
        for (const id of now ? dueFirstYearMoments(now) : []) await play(parent, id);
    } finally {
        playing = false;
    }
}

/** 不用演就不要 await：換季與快轉的時序維持原樣 */
export function firstYearYearEndCardDue(): boolean {
    const now = facts();
    return !!now && isFirstYearYearEndCardDue(now);
}

/** 第一年冬天按推進一季：先看歲末盤點卡，收下後才換季 */
export async function playFirstYearYearEndCard(parent: Node): Promise<void> {
    const now = facts();
    if (now && isFirstYearYearEndCardDue(now)) await play(parent, 'yearEnd');
}
