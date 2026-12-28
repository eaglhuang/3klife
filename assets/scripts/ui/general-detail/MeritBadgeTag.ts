/**
 * MeritBadgeTag — 武將名字旁的戰功小牌：顯示加成最高的稱號，點一下看全部稱號與帶兵加成。
 */
import type { Node } from 'cc';
import { localizedMilestoneName } from '../../core/systems/BattleRecordStats';
import { meritBadgeIds, meritCommandBonus } from '../../core/systems/MeritBadge';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { showUiToast } from '../kit/UiStatus';
import type { UiButtonView, UiToastView } from '../kit/UiKitTypes';

export interface MeritBadgeTexts { view: UiButtonView; toast: UiToastView }

/** 沒有可掛的稱號（或開關關閉）回 null */
export function meritBadgeTexts(general: object, lookup: (key: string) => string, enabled?: boolean): MeritBadgeTexts | null {
    const names = meritBadgeIds(general, enabled).map((id) => localizedMilestoneName(id, lookup));
    if (names.length === 0) return null;
    const pct = String(meritCommandBonus(general, enabled).commandCapacityPct);
    return {
        view: {
            id: 'general.meritBadge',
            role: 'tertiary',
            text: names.length > 1
                ? { key: 'ui.merit_badge.more', zhTW: '{0} 等{1}項', args: [names[0], String(names.length)] }
                : { literal: names[0] },
        },
        toast: {
            key: 'general.meritBadge',
            text: { key: 'ui.merit_badge.detail', zhTW: '{0}｜戰功帶兵加成 +{1}%', args: [names.join('、'), pct] },
            keepIfCovered: true,
        },
    };
}

/** 一顆可重複使用的小牌；show 給 null 就藏起來 */
export class MeritBadgeTag {
    private _button: UiButtonHandle | null = null;
    private _toast: UiToastView | null = null;

    /** rect 以父節點中心為原點 */
    show(parent: Node, texts: MeritBadgeTexts | null, rect: { x: number; y: number; w: number; h: number }): void {
        if (!texts) { this.hide(); return; }
        this._toast = texts.toast;
        this._button ??= mountUiButton(parent, texts.view, () => { if (this._toast) showUiToast(this._toast); });
        this._button.node.active = true;
        this._button.node.setSiblingIndex(parent.children.length - 1);
        this._button.update(texts.view);
        this._button.place(rect.x, rect.y, rect.w, rect.h);
    }

    hide(): void {
        if (this._button) this._button.node.active = false;
    }
}
