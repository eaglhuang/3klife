/**
 * LineageCompareEntry — 武將資訊血統分頁右下角的「和爸媽比一比」鈕。
 * 名冊裡找不到任何一位父母就不出現；換分頁或換人時由宿主重新呼叫。
 */
import type { Node } from 'cc';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiHostInsets, uiHostSize, uiPx } from '../kit/UiKitNodes';
import { openLineageCompare, type LineageFamily } from './LineageComparePopup';
import type { GeneralConfig } from '../../core/models/GeneralUnit';

const BUTTONS = new WeakMap<Node, UiButtonHandle>();

/** 由名冊找出父母；一位都找不到回 null */
export function lineageFamilyOf(child: GeneralConfig, roster: readonly GeneralConfig[]): LineageFamily | null {
    const ids = child as { fatherId?: string; motherId?: string };
    const find = (id?: string): GeneralConfig | undefined => (id ? roster.find((g) => g.id === id) : undefined);
    const father = find(ids.fatherId);
    const mother = find(ids.motherId);
    return father || mother ? { child, father, mother } : null;
}

export function syncLineageCompareEntry(host: Node, onBloodlineTab: boolean, child: GeneralConfig | null | undefined, roster: () => readonly GeneralConfig[]): void {
    BUTTONS.get(host)?.destroy();
    BUTTONS.delete(host);
    const family = onBloodlineTab && child ? lineageFamilyOf(child, roster()) : null;
    if (!family) return;
    const button = mountUiButton(host, { id: 'lineage.entry', role: 'secondary', text: { key: 'ui.lineage_compare.entry', zhTW: '和爸媽比一比' } },
        (event) => { if (event.type === 'press') openLineageCompare(host, family); });
    const size = uiHostSize(host);
    const insets = uiHostInsets(host);
    const w = uiPx(168);
    const h = uiPx(48);
    button.place(size.width / 2 - insets.right - w / 2 - uiPx(12), -size.height / 2 + insets.bottom + h / 2 + uiPx(12), w, h);
    button.node.setSiblingIndex(host.children.length - 1);
    BUTTONS.set(host, button);
}
