/**
 * PlateSafeLayout — 重排版面時不讓裝飾底板占位。
 * 引擎的 Layout 把每個啟用中的子節點都當一格；底板（MaterialPlate／MaterialBoard／*_PlateRow／Dividers／*_baseSkin）
 * 被算進去，後面的字就整段往右推（橫拿大廳「推進一季」、名牌、資源列）。
 */
import type { Layout, Node } from 'cc';

const DECOR = /^(MaterialPlate|MaterialBoard|Dividers)$|_PlateRow$|_baseSkin$/;

/** 裝飾底板（不該占版面的格子） */
export const isPlateDecor = (name: string): boolean => DECOR.test(name);

/** 排一次版面；有底板時排的當下先藏起來，排完還原並讓版面停用（不然引擎下一幀又把底板算進去） */
export function relayoutIgnoringPlates(layout: Layout | null | undefined, force?: boolean): void {
    if (!layout) return;
    const decor: Node[] = ((layout as Layout & { node?: Node }).node?.children ?? []).filter((child: Node) => isPlateDecor(child.name));
    if (!decor.length) {
        layout.updateLayout(force);
        return;
    }
    const shown = decor.filter((child) => child.active);
    for (const child of shown) child.active = false;
    // 停用的版面收不到髒標記：不強制的話轉向或改尺寸後再排等於沒做
    layout.updateLayout(true);
    layout.enabled = false;
    for (const child of shown) child.active = true;
}
