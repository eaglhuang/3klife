/**
 * LifeGiftWindow — 白瓷送禮小窗（收禮人、作品卡、返回左下、送出右下）。任何畫面用 openLifeGiftWindow 開。
 *
 * parent 要是撐滿畫面的節點（UITransform 有全螢幕尺寸、錨點置中），窗子用 Widget 貼齊它。
 * 扣作品與加好感走 GameSession.giftLifeWork（傳家寶不列、不能送）；這裡不加存檔欄位。
 */
import { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { workDisplayName } from '../../../core/life/LifeWorks';
import { streetGiftScreen, type StreetGiftView } from '../../coreux/StreetTalkLayout';
import { UxPage } from '../../coreux/UxPage';
import { onceGiftSender, type LifeGiftResult } from '../LifeGiftSettle';
import { dressTalkButtons } from './LifeStreetStory';

export const LIFE_GIFT_WINDOW_NAME = 'LifeGiftWindow';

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
        name: services().session.roster.find((g) => g.id === o.generalId)?.name ?? '',
        headId: o.generalId,
        works: services().session.lifeWorks.allWorks().filter((w) => !w.heirloom).map((w) => ({ uid: w.uid, label: workDisplayName(w) })),
        selected,
        page: index,
        reason: needShown ? tr('life.talk.gift_need', '先選一件作品') : undefined,
        listLabel: tr('life.talk.gift_list', '手上的作品'),
        emptyLabel: tr('life.talk.gift_none', '還沒有作品'),
        makeLabel: tr('life.talk.gift_make', '去做一件'),
        sendLabel: tr('life.talk.gift_send', '送出'),
        backLabel: tr('life.talk.back', '返回'),
    });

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
        reaction: async (id, tag, level) => {
            const source = services().dialogue.giftReactionSource(() => services().i18n.currentLocale);
            await source.ensureTag(tag);
            return source.pick(id, tag, level)?.text ?? null;
        },
        t,
    }, o.generalId, () => { close(); o.onSent?.(); }, o.onResult);

    const page = new UxPage(parent, LIFE_GIFT_WINDOW_NAME, ({ width, height, insets }) => {
        const screen = streetGiftScreen(width, height, view(), insets);
        if (!o.onMake) screen.items = screen.items.filter((i) => i.k !== 'button' || i.action !== 'make');
        return screen;
    }, (action) => {
        if (action === 'back') { close(); o.onBack?.(); return; }
        if (action === 'make') { o.onMake?.(); return; }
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
