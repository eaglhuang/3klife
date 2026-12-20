// @spec-source → 學府入學選人與傳承者選擇（派工 12/17 15:40 傳承組裁決）
/**
 * AcademyEnrollPage — 入學選人＋傳承者頁的接線函式（開關預設關）。
 *
 * 兩段：入學選人（enroll）→ 傳承者（lineage）。進頁時預選雙親；點傳承候選可加、可取消，最多 2 位。
 * 開關 ACADEMY_ENROLL_COREUX_ON 為 false 時 openAcademyEnrollPage 直接回 null，舊入學頁照走。
 * 資料由呼叫端從現有存檔組好（見 AcademyEnrollPageModel），本檔只管畫面與按鈕。
 * 大廳接點由 a0ad 統一插入（見 N\大廳接點-1217.md），不在這裡碰 LobbyScene。
 *
 * Unity 對照：一個全螢幕 Panel，開一次建一次，關閉時整個節點銷毀。
 */
import type { Node } from 'cc';
import { academyEnrollScreen, academyLineageScreen, type AcademyEnrollScreen } from './AcademyEnrollLayout';
import {
    defaultLineageChosenIds,
    enrollPageView,
    lineagePageView,

    toggleLineageChoice,
    type EnrollPageInput,
} from './AcademyEnrollPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關，舊入學頁照走；由 a0ad 在接點確認後才改 true（或改為讀設定） */
export const ACADEMY_ENROLL_COREUX_ON = false;

export interface AcademyEnrollPageHost {
    /** 從現有存檔組好的輸入（孩子清單、雙親、祖父母、已選、可否入學） */
    load(): EnrollPageInput;
    /** 按「入學」：childId 為焦點孩子，lineageIds 為已選傳承者（1～2 位） */
    onEnroll(childId: string, lineageIds: readonly string[]): void;
    /** 頁面關閉後呼叫（不論是否入學），讓排隊彈窗補開 */
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

type Stage = 'enroll' | 'lineage';

/** 開關關著或沒有孩子可入學時回 null，不畫頁 */
export function openAcademyEnrollPage(parent: Node, host: AcademyEnrollPageHost, enabled: boolean = ACADEMY_ENROLL_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const base = host.load();
    if (base.children.length === 0) return null;
    const preset = base.chosenIds.length > 0 ? [...base.chosenIds] : defaultLineageChosenIds(base.parents);
    let stage: Stage = 'enroll';
    let chosen: string[] = preset;
    const inputNow = (): EnrollPageInput => ({ ...base, chosenIds: chosen });
    const screen = ({ width, height, insets }: UxPageSize): AcademyEnrollScreen => {
        const input = inputNow();
        return stage === 'enroll'
            ? academyEnrollScreen(width, height, enrollPageView(input), insets)
            : academyLineageScreen(width, height, lineagePageView(input), insets);
    };
    const page: UxPage = new UxPage(parent, 'AcademyEnrollPage', screen, (action) => {
        if (stage === 'enroll') {
            if (action === 'lineage') {
                stage = 'lineage';
                page.render();
                return;
            }
            if (action === 'enroll') {
                const view = enrollPageView(inputNow());
                const focus = view.candidates.find((c) => c.focus);
                if (!view.enrollEnabled || !focus?.id) return;
                close();
                host.onEnroll(focus.id, chosen);
                return;
            }
            if (action === 'back') close();
            return;
        }
        // 傳承者段
        if (action.startsWith('pick:')) {
            const view = lineagePageView(inputNow());
            const idx = Number(action.slice(5));
            const cand = view.candidates[idx];
            if (cand?.id) chosen = toggleLineageChoice(chosen, cand.id);
            page.render();
            return;
        }
        if (action === 'reset') {
            chosen = defaultLineageChosenIds(base.parents);
            page.render();
            return;
        }
        if (action === 'confirm') {
            if (!lineagePageView(inputNow()).confirmEnabled) return;
            stage = 'enroll';
            page.render();
        }
    });
    function close(): void {
        page.hide();
        page.node.destroy();
        host.onClosed?.();
    }
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
