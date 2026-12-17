// @spec-source → 年終典禮三頁（PROG-2-12406）
/**
 * YearEndPages — 年終典禮揭曉名次後的三頁：今年回顧、怪怪獎（附感謝詞）、抽籤（內容交稿前不出現）。只看不領，隨時可以跳過。
 * 播一次就丟：關掉時連節點一起銷毀，大圖一併還回。
 * Unity 對照：一個三步驟的 Wizard Panel。
 */
import type { Node } from 'cc';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';
import { CeremonyDrawPage } from './CeremonyDrawPage';
import { CEREMONY_DRAW_ART_READY, CEREMONY_DRAW_MAX, CEREMONY_DRAW_SWITCH } from './CeremonyDrawWire';
import type { UxLookup } from './UxText';
import { awardsScreen, lotScreen, reviewScreen } from './YearEndLayout';
import { yearEndLot, yearEndLotLookup, yearEndView, type YearEndSource } from './YearEndModel';
import { yearEndText } from './YearEndText';

export interface YearEndPagesHost {
    source: YearEndSource;
    /** 0～1，決定抽到哪支籤 */
    roll: number;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

export function openYearEndPages(parent: Node, host: YearEndPagesHost): void {
    const t = yearEndText(host.lookup);
    const view = yearEndView(host.source, t);
    const lot = yearEndLot(host.roll, yearEndLotLookup(host.lookup));
    const steps: Array<(size: UxPageSize) => { frame: UxFrame; items: UxItem[] }> = [
        ({ width, height, insets }) => reviewScreen(width, height, view, !!lot, t, insets),
    ];
    if (view.awards.length > 0) steps.push(({ width, height, insets }) => awardsScreen(width, height, view, !!lot, t, insets));
    // 新版抽籤頁（開關打開才走）：最後一步改由 CeremonyDrawPage 接手，一年一支，抽完按「收下」
    const newDraw = CEREMONY_DRAW_SWITCH.enabled && !!lot;
    if (lot && !newDraw) steps.push(({ width, height, insets }) => lotScreen(width, height, lot, t, insets));
    let at = 0;
    const page = new UxPage(parent, 'YearEndPages', (size) => steps[at](size), (action) => {
        if (action === 'next' && at < steps.length - 1) {
            at++;
            page.render();
            return;
        }
        page.hide();
        page.node.destroy();
        if (action === 'next' && newDraw && lot) {
            const close = (): void => { draw.close(); draw.node.destroy(); };
            const draw = new CeremonyDrawPage(parent, {
                onDraw: () => lot, canDraw: () => true, maxDraws: () => CEREMONY_DRAW_MAX, onKeep: close, onBack: close, art: () => CEREMONY_DRAW_ART_READY,
            }, host.lookup);
            draw.open();
            host.bringToFront?.(draw.node);
        }
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
}
