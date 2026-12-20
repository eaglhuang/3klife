// @spec-source → 學府突發事件（設計 academy-ux v4 03）；派工 12/17 16:10 傳承組
/**
 * AcademyEventPage — 突發事件頁的接線函式（開關預設關）。
 *
 * 點一下選項就送出（host.pick 收到的是選項 id，由呼叫端轉成 resolveInterrupt／act 的參數）。
 * 開關 ACADEMY_EVENT_COREUX_ON 為 false 時回 null，舊事件頁照走。
 * 接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 */
import type { Node } from 'cc';
import { academyEventScreen, type AcademyEventScreen } from './AcademyEventLayout';
import { eventPageView, type EventPageInput } from './AcademyEventPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_EVENT_COREUX_ON = false;

export interface AcademyEventPageHost {
    /** 從現有學府流程取目前事件（沒有事件時回 null，不開頁） */
    load(): EventPageInput | null;
    /** 點了第 index 個選項；optionId 是事件表裡的選項 id */
    pick(optionId: string): void;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

export function openAcademyEventPage(parent: Node, host: AcademyEventPageHost, enabled: boolean = ACADEMY_EVENT_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const input = host.load();
    if (!input) return null;
    const optionIds = input.vm.event.options.map((o) => o.id);
    const page: UxPage = new UxPage(parent, 'AcademyEventPage', ({ width, height, insets }: UxPageSize): AcademyEventScreen => {
        return academyEventScreen(width, height, eventPageView(input), insets);
    }, (action) => {
        if (!action.startsWith('choice')) return;
        const index = Number(action.slice(6));
        const id = optionIds[index];
        if (id === undefined) return;
        page.hide();
        page.node.destroy();
        host.pick(id);
        host.onClosed?.();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
