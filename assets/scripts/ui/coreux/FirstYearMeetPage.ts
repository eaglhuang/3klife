/**
 * FirstYearMeetPage — 六少年相遇對話（沿用店內劇情版面：背景、半身大頭、名牌、一顆回話鈕）。
 * 沒有大街全身圖的人也出得來（大頭用半身像或立繪）。
 */
import { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadRecruitLine } from '../../core/dialogue/RecruitLineSpeech';
import { meetLookupFrom, youthMeetLineText } from '../../core/dialogue/FirstYearMeetLines';
import { FriendshipService } from '../../core/services/FriendshipService';
import { STREET_MEET_FRIENDSHIP, claimYouthMeet, pendingStreetYouths, youthsDueBeforeSummer } from '../../core/systems/FirstYearMeet';
import { lobbyPopupBudget } from '../../core/systems/LobbyAutoPopupBudget';
import { figureStoryScreen } from './FigureStoryLayout';
import { youthMeetScreen } from './YouthMeetLayout';
import { UxPage } from './UxPage';

const PAGE_NAME = 'FirstYearMeet';

function tr(key: string, fallback: string, ...args: Array<string | number>): string {
    const text = services().i18n.t(key, ...args);
    return text && text !== key ? text : fallback;
}

/** 放一位的相遇對話；玩家按掉才 resolve */
async function playMeet(parent: Node, generalId: string, title: string): Promise<void> {
    const s = services();
    const pick = await loadRecruitLine(s.dialogue.recruitLineSource(() => s.i18n.currentLocale), generalId, 'first_meet_protagonist');
    if (!parent.isValid || parent.getChildByName(PAGE_NAME)) return;
    const claimed = await claimYouthMeet(s.session, (id, delta) => { FriendshipService.getInstance().add(id, delta, 'first-year-street'); }, generalId);
    if (!claimed || !parent.isValid) return;
    const name = s.session.roster.find((g) => g.id === generalId)?.name ?? generalId;
    await new Promise<void>((resolve) => {
        const page = new UxPage(parent, PAGE_NAME, ({ width, height, insets, portrait }) => figureStoryScreen(width, height, {
            bg: portrait ? 'life/scenes/mkt_street_p' : 'life/scenes/mkt_street',
            shopName: title,
            people: [{ id: generalId, headId: generalId, name }],
            speakerId: generalId,
            line: youthMeetLineText(generalId, meetLookupFrom((k) => s.i18n.t(k))) ?? pick?.text ?? tr('story.first_year_meet.fallback', '初次見面，請多指教。'),
            actions: [tr('story.first_year_meet.ok_v2', '走，一起逛逛')],
            leaveLabel: tr('life.shop_roster.leave', '離開'),
            note: tr('story.first_year_meet.note', '交情 +10', STREET_MEET_FRIENDSHIP),
        }, insets), (action) => {
            if (action.startsWith('who:')) return;
            page.hide();
            page.node.destroy();
            resolve();
        });
        page.show();
        page.render();
    });
}

/** 進大街時：有下一位還沒認識的少年就跳相遇對話（一次一位） */
export async function playStreetYouthMeet(street: Node): Promise<void> {
    const next = pendingStreetYouths(services().session)[0];
    if (next) await playMeet(street, next, tr('story.first_year_meet.title_v2', '一起上街去'));
}

/** 推進春季前：還沒認識的少年併成一頁，一次收下；每人仍各記一次、各加交情 */
/** 回 false＝畫面開到一半被收掉，呼叫端不要接著換季 */
export async function playYouthMeetsBeforeSummer(parent: Node): Promise<boolean> {
    const due = youthsDueBeforeSummer(services().session);
    if (due.length === 0 || parent.getChildByName(PAGE_NAME)) return true;
    const s = services();
    const people = due.map((id) => ({ id, name: s.session.roster.find((g) => g.id === id)?.name ?? id }));
    lobbyPopupBudget.force('youthMeets');
    const accepted = await new Promise<boolean>((resolve) => {
        const page = new UxPage(parent, PAGE_NAME, ({ width, height, insets }) => youthMeetScreen(width, height, {
            title: tr('story.first_year_meet.spring_title', '春末相遇'),
            people,
            note: tr('story.first_year_meet.group_note', '每人交情 +10', STREET_MEET_FRIENDSHIP),
            okLabel: tr('story.first_year_meet.group_ok_v2', '走，一起逛逛'),
        }, insets), () => {
            page.hide();
            page.node.destroy();
            resolve(true);
        });
        page.node.once(Node.EventType.NODE_DESTROYED, () => resolve(false));
        page.show();
        page.render();
    });
    if (!accepted) return false;
    for (const { id } of people) {
        await claimYouthMeet(s.session, (who, delta) => { FriendshipService.getInstance().add(who, delta, 'first-year-street'); }, id);
    }
    return true;
}
