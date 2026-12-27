/**
 * PlateSafeLayout — 重排版面時不讓裝飾底板占位。
 * 引擎的 Layout 把每個啟用中的子節點都當一格；底板（MaterialPlate／MaterialBoard／*_PlateRow／Dividers／*_baseSkin）
 * 被算進去，後面的字就整段往右推（橫拿大廳「推進一季」、名牌、資源列）。
 */
import type { Layout, Node } from 'cc';
import { LogCategory, UCUFLogger } from '../../core/utils/UCUFLogger';

const DECOR = /^(MaterialPlate|MaterialBoard|Dividers)$|_PlateRow$|_baseSkin$/;

/** 裝飾底板（不該占版面的格子） */
export const isPlateDecor = (name: string): boolean => DECOR.test(name);

/** 引擎 Layout 收集子節點用的內部成員（公開版 3.8 實查有；引擎改名就走退回做法） */
interface LayoutInternals {
    _checkUsefulObj?: () => void;
    _usefulLayoutObj?: { node: Node }[];
    _childrenDirty?: boolean;
    _layoutDirty?: boolean;
    __plateGuarded?: boolean;
}

let warned = false;

/**
 * 讓版面自己不把底板算一格：包住它收集子節點的方法，收完濾掉底板。包過之後直接 updateLayout、
 * 重新啟用、引擎自動排都一樣。回傳 false 代表引擎沒有這個方法，呼叫端要改用停用版面的做法。
 */
export function guardPlateLayout(layout: Layout | null | undefined): boolean {
    if (!layout) return false;
    const inner = layout as unknown as LayoutInternals;
    if (inner.__plateGuarded) return true;
    const collect = inner._checkUsefulObj;
    if (typeof collect !== 'function') {
        if (!warned) {
            warned = true;
            UCUFLogger.warn(LogCategory.UI, '[PlateSafeLayout] Layout 沒有 _checkUsefulObj，改用停用版面的做法');
        }
        return false;
    }
    inner._checkUsefulObj = function (this: LayoutInternals): void {
        collect.call(this);
        const list = this._usefulLayoutObj;
        if (!list) return;
        const items = list.filter((t) => !isPlateDecor(t.node.name));
        list.length = 0;
        list.push(...items);
    };
    inner.__plateGuarded = true;
    inner._childrenDirty = true;
    // 停用中的版面（大廳凍結的自製分配）不弄髒，免得下一次一般呼叫蓋掉它
    if (layout.enabled) inner._layoutDirty = true;
    return true;
}

/** 排一次版面。包不了引擎方法時：有底板就排的當下先藏起來，排完還原並讓版面停用 */
export function relayoutIgnoringPlates(layout: Layout | null | undefined, force?: boolean): void {
    if (!layout) return;
    // 凍結容器（space-between 等由版面建構器自己分配，尺寸變了它會重分）：一交給引擎排就全部靠左擠
    const frozen = (layout as Layout & { node?: { __ucufLayoutFrozen?: boolean } }).node?.__ucufLayoutFrozen === true;
    if (frozen && !force) return;
    const decor: Node[] = ((layout as Layout & { node?: Node }).node?.children ?? []).filter((child: Node) => isPlateDecor(child.name));
    const guarded = guardPlateLayout(layout);
    if (!decor.length) {
        layout.updateLayout(force);
        return;
    }
    if (guarded) {
        // 停用中的版面收不到髒標記，要強制排
        layout.updateLayout(true);
        return;
    }
    const shown = decor.filter((child) => child.active);
    for (const child of shown) child.active = false;
    // 停用的版面收不到髒標記：不強制的話轉向或改尺寸後再排等於沒做
    layout.updateLayout(true);
    layout.enabled = false;
    for (const child of shown) child.active = true;
}
