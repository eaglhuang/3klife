/**
 * FirstYearMeetPage — 六少年相遇對話（沿用店內劇情版面：背景、半身大頭、名牌、一顆回話鈕）。
 * 沒有大街全身圖的人也出得來（大頭用半身像或立繪）。
 */
import { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadRecruitLine } from '../../core/dialogue/RecruitLineSpeech';
import { FriendshipService } from '../../core/services/FriendshipService';
import { STREET_MEET_FRIENDSHIP, claimYouthMeet, pendingStreetYouths, youthsDueBeforeSummer } from '../../core/systems/FirstYearMeet';
import { figureStoryScreen } from './FigureStoryLayout';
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
            line: pick?.text ?? tr('story.first_year_meet.fallback', '初次見面，請多指教。'),
            actions: [tr('story.first_year_meet.ok', '很高興認識你')],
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
    if (next) await playMeet(street, next, tr('story.first_year_meet.title', '大街相遇'));
}

/** 推進春季前：還沒認識的少年一位接一位補完 */
export async function playYouthMeetsBeforeSummer(parent: Node): Promise<void> {
    for (const id of youthsDueBeforeSummer(services().session)) {
        await playMeet(parent, id, tr('story.first_year_meet.spring_title', '春末相遇'));
    }
}
