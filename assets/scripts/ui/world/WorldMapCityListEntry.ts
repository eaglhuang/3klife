/**
 * WorldMapCityListEntry — 點州牌後開「州→城池名單」頁的入口（開關預設開，12/20 PM 裁決）。
 * 開關關著回傳 null，呼叫端照舊（不開名單、不改舊有點選行為）。
 * 開著時用 UxPage 承接：可點城池（關掉名單後交回呼叫端開城池卡）、可換頁、返回關閉。
 */
import type { Node } from 'cc';
import { cityListScreen, type CityListEntry, type CityListStrip } from '../coreux/CityListLayout';
import { UxPage } from '../coreux/UxPage';

/** 開關預設值：開（12/20 PM 裁決，早上公開版起點州可進城池名單）。 */
export const WORLD_MAP_CITY_LIST_DEFAULT = true;

/** 橫屏雙欄開關預設值：關（開了才分兩欄，直屏永遠單欄）。 */
export const WORLD_MAP_CITY_LIST_TWO_COL_DEFAULT = false;

export function cityListEntryOn(enabled?: boolean): boolean {
    return enabled ?? WORLD_MAP_CITY_LIST_DEFAULT;
}

export interface CityListEntryHost {
    title: string;
    cities: readonly CityListEntry[];
    back: string;
    empty: string;
    /** 開關；不給就用 WORLD_MAP_CITY_LIST_DEFAULT */
    enabled?: boolean;
    /** 州別導覽列（底部前一州／後一州）；不給就不顯示 */
    strip?: CityListStrip;
    /** 橫屏雙欄；不給就用 WORLD_MAP_CITY_LIST_TWO_COL_DEFAULT */
    twoColumn?: boolean;
    /** 換州：不關名單，回傳新州的名單與導覽；回 null 維持原畫面 */
    switchProvince?: (provId: string) => { title: string; cities: readonly CityListEntry[]; strip: CityListStrip } | null;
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
    // 目前顯示的州（換州時替換，名單頁本身不關）
    let cur = { title: host.title, cities: host.cities, strip: host.strip };
    const close = (ux: UxPage): void => {
        ux.hide();
        ux.node.destroy();
        host.onClosed?.();
    };
    const ux: UxPage = new UxPage(parent, 'CityListPage', ({ width, height, insets }) => {
        const s = cityListScreen(width, height, { title: cur.title, cities: cur.cities, page, back: host.back, empty: host.empty, strip: cur.strip, twoColumn: host.twoColumn ?? WORLD_MAP_CITY_LIST_TWO_COL_DEFAULT }, insets);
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
        if (action.startsWith('prov:')) {
            const next = host.switchProvince?.(action.slice('prov:'.length)) ?? null;
            if (next) { cur = next; page = 0; }
            ux.render();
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

