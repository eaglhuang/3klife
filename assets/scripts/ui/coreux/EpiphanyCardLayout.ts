// @spec-source → 放走俘虜頓悟改成先問再扣（PROG-2-12450）
/** EpiphanyCardLayout — 頓悟小卡的畫面清單（純 TS）：壓暗背景＋小視窗，「先不要」與「學」兩鈕。 */
import type { EpiphanyCardT } from './EpiphanyCardText';
import { uxConfirm } from './UxConfirm';
import { uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface EpiphanyCardView {
    cost: number;
    gold: number;
    /** 從哪條路來：'win'＝打贏（沒抓人的替代獎勵）；不寫＝放走俘虜 */
    from?: 'win';
}

export function epiphanyCardScreen(width: number, height: number, view: EpiphanyCardView, t: EpiphanyCardT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const frame = uxFrame(width, height, insets);
    const items: UxItem[] = [];
    uxConfirm(frame, items, {
        title: t('ui.epiphany.title', String(view.cost)),
        lines: [t(view.from === 'win' ? 'ui.epiphany.line1_win' : 'ui.epiphany.line1'), t('ui.epiphany.line2', String(view.gold))],
        no: t('ui.epiphany.no'),
        yes: t('ui.epiphany.yes'),
    });
    return { frame, items };
}
