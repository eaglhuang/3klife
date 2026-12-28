/**
 * LifeGiftWindow — 白瓷送禮小窗（收禮人、作品卡、返回左下、送出右下）。任何畫面用 openLifeGiftWindow 開。
 *
 * parent 要是撐滿畫面的節點（UITransform 有全螢幕尺寸、錨點置中），窗子用 Widget 貼齊它。
 * 扣作品與加好感走 GameSession.giftLifeWork（傳家寶不列、不能送）；這裡不加存檔欄位。
 */
import { confirmSeasonGift } from './LifeGiftSeasonConfirm';
import { Node } from 'cc';
import { PREVIEW } from 'cc/env';
import { giftHintEnabled, giftHintText } from '../../coreux/GiftHint';
import { services } from '../../../core/managers/ServiceLoader';
import { workDisplayName } from '../../../core/life/LifeWorks';
import { streetGiftScreen, type StreetGiftView } from '../../coreux/StreetTalkLayout';
import { UxPage } from '../../coreux/UxPage';
import { onceGiftSender, type LifeGiftResult } from '../LifeGiftSettle';
import { pickGiftPracticeSkill } from '../StreetGiftPractice';
import { talkPlateOf } from '../../coreux/StreetTalkLayout';
import type { UxFrame } from '../../coreux/UxDraw';
import type { UxItem } from '../../coreux/UxDraw';
import { MaterialPlate } from '../../components/MaterialPlate';
import { LifeSkillPracticePanel } from './LifeSkillPracticePanel';
import { PROTAGONIST_PRACTICE_ID } from '../../../core/life/LifeSkills';
import { GIFT_UNFIT_HER_KEY, GIFT_UNFIT_HER_TEXT, GIFT_UNFIT_HIM_KEY, GIFT_UNFIT_HIM_TEXT, HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT } from '../../../core/systems/AdultGate';
import { findSkillPlay } from '../../../core/life/skillplay/SkillPlayRegistry';
import generalsJson from '../../../../resources/data/generals.json';
import lifeSkillWorksJson from '../../../../resources/data/life-skill-works.json';

export const LIFE_GIFT_WINDOW_NAME = 'LifeGiftWindow';

/** 含酒作品因年齡送不得時的說明；其他情況回 null */
export function wineGiftRefusalText(generalId: string, workUid: string): string | null {
    const why = services().session.wineGiftRefusal(generalId, workUid);
    if (!why) return null;
    if (why === 'household') return services().i18n.tr(HOUSEHOLD_WINE_KEY, HOUSEHOLD_WINE_TEXT);
    const her = services().session.isFemaleGeneral(generalId);
    return services().i18n.tr(her ? GIFT_UNFIT_HER_KEY : GIFT_UNFIT_HIM_KEY, her ? GIFT_UNFIT_HER_TEXT : GIFT_UNFIT_HIM_TEXT);
}

export interface LifeGiftWindowOptions {
    /** 收禮武將的真實 id（roster 的 id） */
    generalId: string;
    /** 送出後的結算結果（窗子已經關了） */
    onResult: (result: LifeGiftResult) => void;
    /** 按了送出、結算之前（窗子已經關了） */
    onSent?: () => void;
    /** 玩家按返回（窗子已經關了）；呼叫端自己呼叫 close() 不會觸發 */
    onBack?: () => void;
    /** 「去做一件」；沒給就不放這顆鈕 */
    onMake?: () => void;
    /** 翻譯；沒給用 i18n 服務 */
    t?: (key: string, ...args: string[]) => string;
}

export interface LifeGiftWindow {
    readonly node: Node;
    close(): void;
}

export function openLifeGiftWindow(parent: Node, o: LifeGiftWindowOptions): LifeGiftWindow {
    const t = o.t ?? ((key: string, ...args: string[]): string => services().i18n.t(key, ...args));
    const tr = (key: string, fallback: string): string => {
        const text = t(key);
        return text && text !== key ? text : fallback;
    };
    let selected: string | null = null;
    let index = 0;
    let needShown = false;
    const view = (): StreetGiftView => ({
        toLabel: tr('life.talk.gift_to', '送禮給'),
        name: generalName(o.generalId),
        headId: o.generalId,
        works: services().session.lifeWorks.allWorks().filter((w) => !w.heirloom).map((w) => ({ uid: w.uid, label: workDisplayName(w) })),
        selected,
        page: index,
        hint: hint(),
        reason: needShown ? tr('life.talk.gift_need', '先選一件作品') : undefined,
        listLabel: tr('life.talk.gift_list', '手上的作品'),
        emptyLabel: tr('life.talk.gift_none_hint', '手上還沒有作品，先去做一件再來送。'),
        makeLabel: tr('life.talk.gift_make', '去做一件'),
        sendLabel: tr('life.talk.gift_send', '送出'),
        backLabel: tr('life.talk.back', '返回'),
    });

    /** 預覽版 ?giftHint=1：依目前好感揭露喜好 */
    function hint(): string | undefined {
        if (!giftHintEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search)) return undefined;
        return giftHintText(o.generalId, services().session.femaleSystemState.giftAffection[o.generalId] ?? 0, t) ?? undefined;
    }

    /** 名字：先看存檔的武將，沒有就用武將總表（同生活頁的取名） */
    function generalName(id: string): string {
        const hit = services().session.roster.find((g) => g.id === id)?.name;
        if (hit) return hit;
        return (generalsJson as unknown as { id: string; name?: string }[]).find((g) => g.id === id)?.name ?? '';
    }

    /** 沒給 onMake 時的內建「去做一件」：挑對方喜歡的技能開練習，窗子先藏起來，練完回到送禮窗 */
    const practiceFallback = (): void => {
        const playable = Object.keys(lifeSkillWorksJson.skills).filter((id) => !!findSkillPlay(id));
        const skillId = pickGiftPracticeSkill(o.generalId, playable) ?? playable[0] ?? null;
        if (!skillId || !page.node.isValid) return;
        page.hide();
        LifeSkillPracticePanel.open(parent, t, () => {
            if (!page.node.isValid) return;
            page.show();
            page.render();
        }, { generalId: PROTAGONIST_PRACTICE_ID, game: 'timing', skillId, storage: null });
    };

    let unsubLocale: (() => void) | null = null;
    const close = (): void => {
        unsubLocale?.();
        unsubLocale = null;
        if (!page.node.isValid) return;
        page.hide();
        page.node.removeFromParent();
        page.node.destroy();
    };
    const send = onceGiftSender({
        gift: (id, uid) => services().session.giftLifeWork(id, uid),
        confirm: (id, uid) => confirmSeasonGift(parent, id, uid),
        refusal: wineGiftRefusalText,
        reaction: async (id, tag, level) => {
            const source = services().dialogue.giftReactionSource(() => services().i18n.currentLocale);
            await source.ensureTag(tag);
            return source.pick(id, tag, level)?.text ?? null;
        },
        t,
    }, o.generalId, () => { close(); o.onSent?.(); }, o.onResult);

    const page = new UxPage(parent, LIFE_GIFT_WINDOW_NAME, ({ width, height, insets }) => {
        return streetGiftScreen(width, height, view(), insets);
    }, (action) => {
        if (action === 'back') { close(); o.onBack?.(); return; }
        if (action === 'make') { if (o.onMake) o.onMake(); else practiceFallback(); return; }
        if (action === 'send') { if (selected) void send(selected); return; }
        if (action === 'need') needShown = true;
        else if (action.startsWith('pick:')) { selected = action.slice(5); needShown = false; }
        else if (action.startsWith('page:')) index = Math.max(0, index + Number(action.slice(5)));
        page.render();
    });
    page.afterRender = dressTalkButtons;
    page.show();
    page.render();
    unsubLocale = services().i18n.onLocaleChanged(() => { if (page.node.isValid) page.render(); });
    return { node: page.node, close };
}

/** UxPainter 畫完後把按鈕換成既有白瓷／藍釉（節點順序＝清單順序） */
function dressTalkButtons(painter: Node, _frame: UxFrame, items: readonly UxItem[]): void {
    items.forEach((item, i) => {
        const node = painter.children[i];
        if (item.k !== 'button' || !node) return;
        const plate = talkPlateOf(item.name);
        MaterialPlate.attach(node, { material: 'porcelain', ...plate });
    });
}
