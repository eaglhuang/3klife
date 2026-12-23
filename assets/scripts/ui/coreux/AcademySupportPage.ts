// @spec-source → 學府支援卡編組（設計 academy-ux v4 07）；派工 12/17 17:00 傳承組
/**
 * AcademySupportPage — 支援卡編組頁的接線函式（開關預設關）。
 *
 * 點候選卡放入／取消（整張可點，滿 5 位時提示先點掉哪一位），換頁，按「確定編組」才把自有 5 格的卡片代號交回 host。
 * 存檔由宿主（AcademyFlowController.recordOwnSupportDeck）負責，本檔不直接寫存檔。
 * 開關 ACADEMY_SUPPORT_COREUX_ON 為 false 時回 null，舊編組頁照走。接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 */
import type { Node } from 'cc';
import { academySupportScreen, type AcademyGradScreen, type AcademySupportCard } from './AcademyGradLayout';
import { supportPageView, toggleSupportPick, type SupportPageInput } from './AcademySupportPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_SUPPORT_COREUX_ON = false;

export interface AcademySupportPageHost {
    /** 從現有流程取可選卡與目前自有 5 格（沒有可選卡時仍可開，顯示「沒有可選的支援卡」） */
    load(): { cards: readonly AcademySupportCard[]; picked: readonly string[] };
    /** 按「確定編組」：交回自有 5 格的卡片代號（已依席次排好，不含空格） */
    onConfirm(picked: string[]): void;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

export function openAcademySupportPage(parent: Node, host: AcademySupportPageHost, enabled: boolean = ACADEMY_SUPPORT_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const base = host.load();
    let picked: string[] = [...base.picked];
    let candPage = 0;
    let hint: string | undefined;
    const nameOf = (id: string): string => base.cards.find((c) => c.id === id)?.name ?? id;
    const inputNow = (): SupportPageInput => ({ cards: base.cards, picked, candPage, hint });
    const screen = ({ width, height, insets }: UxPageSize): AcademyGradScreen =>
        academySupportScreen(width, height, supportPageView(inputNow()), insets);
    const page: UxPage = new UxPage(parent, 'AcademySupportPage', screen, (action) => {
        if (action === 'back') {
            // 手機版右上返回：不存檔、不交回編組，直接關頁
            page.hide();
            page.node.destroy();
            host.onClosed?.();
            return;
        }
        if (action === 'confirm') {
            page.hide();
            page.node.destroy();
            host.onConfirm([...picked]);
            host.onClosed?.();
            return;
        }
        if (action.startsWith('pick:')) {
            const idx = Number(action.slice(5));
            const card = base.cards[idx];
            if (!card) return;
            const res = toggleSupportPick(picked, card.id, nameOf);
            picked = res.picked;
            hint = res.hint;
            page.render();
            return;
        }
        if (action.startsWith('page:')) {
            candPage = Math.max(0, candPage + Number(action.slice(5)));
            page.render();
        }
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
