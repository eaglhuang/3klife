/**
 * FullBleedInsets — 橫拿背景鋪滿（網頁 html.full-bleed）時，手刻畫面要讓出的左右安全區。
 * 開關沒開一律回 0：畫面與原本完全相同。版面函式頁（UxPage）本來就讀安全區，不用這個。
 * Unity 對照：Screen.safeArea 的左右邊距，背景鋪滿、只有按鈕與字往內收。
 */
import { sys, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';

export function isFullBleed(): boolean {
    const root = typeof document === 'undefined' ? null : document.documentElement;
    return !!root?.classList?.contains('full-bleed');
}

/** 左右各要讓出的寬（設計單位）；取兩邊較大者，置中的版面才不會偏 */
export function fullBleedSide(): number {
    if (!isFullBleed()) return 0;
    const { left, right } = computeSafeInsets(view.getVisibleSize(), sys.getSafeAreaRect?.() ?? null);
    return Math.max(left, right);
}

/** 同上，換成 CSS px（大廳的邊距是用 CSS px 訂的） */
export function fullBleedSideCss(): number {
    const side = fullBleedSide();
    if (side <= 0) return 0;
    const unitsPerPx = view.getVisibleSize().height / view.getFrameSize().height;
    return unitsPerPx > 0 && Number.isFinite(unitsPerPx) ? side / unitsPerPx : 0;
}
