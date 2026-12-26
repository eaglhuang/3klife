/**
 * LifeRingGiftBar — 街上送禮：下方滑出禮物列（最多 8 格），選了圖示飛向對方。
 * 結算與反應沿用 onceGiftSender＋GameSession.giftLifeWork（傳家寶不列）；不改價格、不加存檔欄位。
 */
import { Graphics, Node, Tween, tween, Vec3 } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { workDisplayName } from '../../../core/life/LifeWorks';
import { mountUiButton } from '../../kit/UiButton';
import { uiNode } from '../../kit/UiKitNodes';
import { onceGiftSender, type LifeGiftResult } from '../LifeGiftSettle';
import { giftBarSlots } from '../LifeRingMenuModel';
import { RING_ZH } from './LifeRingData';
import { paintRingIcon } from './LifeRingIcons';

export interface LifeRingGiftBarOptions {
    parent: Node;
    generalId: string;
    /** 畫面大小與 1 CSS px 的設計單位 */
    w: number;
    h: number;
    unit: number;
    /** 禮物飛向的點（parent 座標） */
    target: { x: number; y: number };
    t: (key: string, ...args: string[]) => string;
    onResult: (result: LifeGiftResult) => void;
    onSent: () => void;
    onMake: () => void;
    onBack: () => void;
}

export function openLifeRingGiftBar(o: LifeRingGiftBarOptions): { readonly node: Node; close(): void } {
    const root = uiNode(o.parent, 'LifeRingGiftBar');
    const works = services().session.lifeWorks.allWorks().filter((w) => !w.heirloom);
    const send = onceGiftSender({
        gift: (id, uid) => services().session.giftLifeWork(id, uid),
        reaction: async (id, tag, level) => {
            const source = services().dialogue.giftReactionSource(() => services().i18n.currentLocale);
            await source.ensureTag(tag);
            return source.pick(id, tag, level)?.text ?? null;
        },
        t: o.t,
    }, o.generalId, () => o.onSent(), o.onResult);

    const bar = uiNode(root, 'Bar');
    // 最後一格固定是離開（沒有作品時前面放「去做一件」）
    const count = Math.min(works.length, 8);
    const slots = giftBarSlots(count || 1, o.w, o.h, o.unit);
    let picked = false;
    const fly = (from: Vec3, uid: string): void => {
        if (picked) return;
        picked = true;
        const gift = uiNode(root, 'Flying');
        gift.setPosition(from.x, from.y, 0);
        const g = gift.addComponent(Graphics);
        g.strokeColor.fromHEX('#BE9A5A');
        paintRingIcon(g, 'gift', 18 * o.unit);
        tween(gift).to(0.45, { position: new Vec3(o.target.x, o.target.y, 0) }, { easing: 'sineIn' }).call(() => void send(uid)).start();
    };
    slots.boxes.forEach((box, i) => {
        const work = works[i];
        const btn = mountUiButton(bar, {
            id: `life.ring.slot${i}`, role: 'secondary',
            text: work ? { literal: workDisplayName(work) } : { key: 'life.talk.gift_make', zhTW: '去做一件' },
        }, () => (work ? fly(new Vec3(box.x, box.y, 0), work.uid) : o.onMake()));
        btn.place(box.x, box.y, box.w, box.h);
    });
    const end = mountUiButton(bar, { id: 'life.ring.giftEnd', role: 'tertiary', text: { key: 'life.ring.end', zhTW: RING_ZH['life.ring.end'] } }, () => o.onBack());
    end.place(slots.end.x, slots.end.y, slots.end.w, slots.end.h);

    bar.setPosition(0, -slots.height, 0);
    tween(bar).to(0.2, { position: new Vec3(0, 0, 0) }, { easing: 'sineOut' }).start();
    return {
        node: root,
        close: () => {
            Tween.stopAllByTarget(bar);
            const gift = root.isValid ? root.getChildByName('Flying') : null;
            if (gift) Tween.stopAllByTarget(gift);
            if (root.isValid) root.destroy();
        },
    };
}
