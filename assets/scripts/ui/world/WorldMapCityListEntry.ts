/**
 * WorldMapCityListEntry — 點州牌後開「州→城池名單」頁的入口（開關預設關）。
 * 開關關著回傳 null，呼叫端照舊（不開名單、不改舊有點選行為）。
 * 開著時用 UxPage 承接：可點城池（關掉名單後交回呼叫端開城池卡）、可換頁、返回關閉。
 */
import type { Node } from 'cc';
import { cityListScreen, type CityListEntry } from '../coreux/CityListLayout';
import { UxPage } from '../coreux/UxPage';

/** 開關預設值：關。之後由版本旗標或設定決定。 */
export const WORLD_MAP_CITY_LIST_DEFAULT = false;

export function cityListEntryOn(enabled?: boolean): boolean {
    return enabled ?? WORLD_MAP_CITY_LIST_DEFAULT;
}

export interface CityListEntryHost {
    title: string;
    sub: string;
    cities: readonly CityListEntry[];
    back: string;
    empty: string;
    /** 開關；不給就用 WORLD_MAP_CITY_LIST_DEFAULT */
    enabled?: boolean;
    /** 點城：先關名單，再呼叫此函式（由呼叫端開城池卡） */
    onPick: (cityId: string) => void;
    /** 名單收起後一定呼叫（返回或點城都會） */
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

/** 開州→城池名單；回傳 null 表示沒開（開關關），呼叫端照舊。 */
export function openCityListPage(parent: Node, host: CityListEntryHost): UxPage | null {
    if (!cityListEntryOn(host.enabled)) return null;
    let page = 0;
    let lastPages = 1;
    const close = (ux: UxPage): void => {
        ux.hide();
        ux.node.destroy();
        host.onClosed?.();
    };
    const ux: UxPage = new UxPage(parent, 'CityListPage', ({ width, height, insets }) => {
        const s = cityListScreen(width, height, { title: host.title, sub: host.sub, cities: host.cities, page, back: host.back, empty: host.empty }, insets);
        lastPages = s.pages;
        page = Math.min(page, lastPages - 1);
        return { frame: s.frame, items: s.items };
    }, (action) => {
        if (action === 'back') { close(ux); return; }
        if (action.startsWith('city:')) {
            const id = action.slice('city:'.length);
            close(ux);
            host.onPick(id);
            return;
        }
        if (action === 'page:-1' && page > 0) page -= 1;
        if (action === 'page:1' && page < lastPages - 1) page += 1;
        ux.render();
    });
    ux.show();
    host.bringToFront?.(ux.node);
    ux.render();
    return ux;
}

