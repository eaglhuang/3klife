// @spec-source → 結緣新畫面（PROG-2-12476）
/** BondingPairModel — 結緣頁要畫什麼。純 TS；數值與規則都在 BondingSetupController，這裡只整理怎麼擺。 */

/** 開關：預設關，仍走原本的結緣小窗 */
export const BONDING_PAIR_SWITCH = { enabled: false };

/** 主畫面＋三個分頁；再按同一個分頁鈕回主畫面 */
export type BondingPairTab = 'main' | 'detail' | 'ancestors' | 'potential';

/** 看潛力的開關在控制器裡是 toggle，進出分頁都要叫一次 */
export const POTENTIAL_TOGGLE = 'btnPotential';

/** 祖先格：每邊 2＋4＋8＝14 格，順序與 PEDIGREE_SLOTS 相同 */
export const ANCESTOR_LAYERS = [2, 4, 8] as const;
export const ANCESTOR_SEATS = ANCESTOR_LAYERS.reduce((a, b) => a + b, 0);

/** 畫面狀態：在哪個分頁、細看第幾頁（pages 由排版回寫）、是否在確認視窗 */
export interface BondingPairState {
    tab: BondingPairTab;
    page: number;
    pages: number;
    confirm: boolean;
}

export const freshBondingPairState = (): BondingPairState => ({ tab: 'main', page: 0, pages: 1, confirm: false });

/** 按同一個分頁鈕＝回主畫面；點別的分頁＝換過去 */
export function tabAfter(current: BondingPairTab, pressed: Exclude<BondingPairTab, 'main'>): BondingPairTab {
    return current === pressed ? 'main' : pressed;
}

/** 進出看潛力時要叫控制器切換一次 */
export function togglesPotential(from: BondingPairTab, to: BondingPairTab): boolean {
    return (from === 'potential') !== (to === 'potential');
}

/** 按鈕是否可按：控制器沒有給的按鈕一律可按，交給宿主擋 */
export function buttonOn(enabled: Readonly<Record<string, boolean>>, id: string): boolean {
    return enabled[id] !== false;
}

export interface BondingPairSection {
    title: string;
    lines: readonly string[];
}

/** 細看分頁的段落；沒有內容的段落整段不列 */
export function detailSections(sections: readonly BondingPairSection[]): BondingPairSection[] {
    return sections
        .map((s) => ({ title: s.title, lines: s.lines.filter((l) => l.trim().length > 0) }))
        .filter((s) => s.lines.length > 0);
}

/**
 * 依可用高度把段落分頁（貪心）。heights[i] 是第 i 段的高度，段落不拆開；
 * 單段比整頁還高時，自成一頁，交給畫面縮字。
 */
export function paginateSections(heights: readonly number[], pageHeight: number): number[][] {
    const pages: number[][] = [];
    let cur: number[] = [];
    let used = 0;
    heights.forEach((h, i) => {
        if (cur.length > 0 && used + h > pageHeight) {
            pages.push(cur);
            cur = [];
            used = 0;
        }
        cur.push(i);
        used += h;
    });
    if (cur.length > 0) pages.push(cur);
    return pages;
}

/** 下一頁／上一頁頭尾相接 */
export function stepPage(index: number, step: number, count: number): number {
    return count <= 0 ? 0 : (index + step + count) % count;
}
