// @spec-source → 道場總覽（總 PM 12/17 16:00 改版）
/**
 * DojoOverviewPage — 道場總覽：一列一個道場，點了交給呼叫端開該道場；沒有道場就導去學府。
 * 接點（尚未接上，等大廳負責人）：LobbyScene 的「道場總覽」入口改呼叫 openDojoOverview，取代舊的世家總覽畫面。
 * Unity 對照：一個全螢幕 Panel，開一次建一次。
 */
import type { Node } from 'cc';
import { dojoOverviewScreen, dojoPages } from './DojoOverviewLayout';
import { dojoOverviewView, type DojoOverviewSource } from './DojoOverviewModel';
import { dojoOverviewText } from './DojoOverviewText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface DojoOverviewHost {
    source: DojoOverviewSource;
    /** 點某個道場：先關總覽再呼叫 */
    openDojo: (familyKey: string) => void;
    /** 沒有道場時的「去學府」：先關總覽再呼叫 */
    openAcademy: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

export function openDojoOverview(parent: Node, host: DojoOverviewHost): void {
    const t = dojoOverviewText(host.lookup);
    const view = dojoOverviewView(host.source, t);
    let at = 0;
    const page = new UxPage(parent, 'DojoOverviewPage', ({ width, height, insets, portrait }) => {
        at = Math.min(at, dojoPages(view.rows.length, portrait) - 1);
        return dojoOverviewScreen(width, height, view, at, t, insets);
    }, (action) => {
        if (action.startsWith('page:')) {
            at = Math.max(0, at + Number(action.slice(5)));
            page.render();
            return;
        }
        page.hide();
        page.node.destroy();
        if (action === 'academy') host.openAcademy();
        else if (action.startsWith('open:')) host.openDojo(action.slice(5));
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
}
