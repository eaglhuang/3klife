/**
 * LobbyGeneralDetailReturnRoute.test.ts — 名冊 → 詳情 → 返回，要回名冊（d-fix-1225）。
 *
 * 鎖住：從名冊進詳情頁，按返回重開名冊並回到原捲動位置；從其他入口進來的只收掉詳情頁。
 * 直拿與橫拿的返回鍵都走 panel.requestClose() → onRequestClose，所以在這裡驗。
 */
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { UIID } from '../assets/scripts/core/config/UIConfig';
// require：靜態 import 會把整個大廳場景拉進用 cc.mock 的型別檢查
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
import { TestSuite, assert } from './TestRunner';

async function openDetail(listOpen: boolean): Promise<{ log: string[]; back: () => Promise<void> }> {
    const log: string[] = [];
    let open = listOpen;
    const fakeUi = {
        isOpen: (id: UIID) => id === UIID.GeneralList && open,
        closeCurrentUI: async () => { open = false; log.push('closeList'); return true; },
        open: async (id: UIID) => { open = id === UIID.GeneralList; log.push(`open:${id}`); return true; },
    };
    const panel: Record<string, any> = { hide: () => { log.push('hideDetail'); }, onRequestClose: null };
    const scene = Object.create(LobbyScene.prototype) as Record<string, any>;
    scene._detailPanel = panel;
    scene._listPanel = {
        hide: () => undefined,
        scrollRow: () => 7.5,
        scrollToRow: (row: number) => { log.push(`scroll:${row}`); },
    };
    scene._characterDs3Host = null;
    scene._showCharacterFormalGeneral = async () => undefined;

    const loader = services() as unknown as { ui: unknown };
    const realUi = loader.ui;
    const withUi = async (run: () => unknown): Promise<void> => {
        loader.ui = fakeUi;
        try {
            await run();
            await new Promise((resolve) => setTimeout(resolve, 0));
        } finally {
            loader.ui = realUi;
        }
    };
    await withUi(() => scene._openCharacterFormalPanel({ id: 'zhang-fei' }));
    log.length = 0;
    return { log, back: () => withUi(() => panel.onRequestClose()) };
}

export function createLobbyGeneralDetailReturnRouteSuite(): TestSuite {
    const suite = new TestSuite('LobbyGeneralDetailReturnRoute（詳情返回路線 d-fix-1225）');

    suite.test('名冊進詳情 → 返回：收詳情、重開名冊、回到原捲動位置', async () => {
        const { log, back } = await openDetail(true);
        await back();
        assert.equals(`hideDetail,open:${UIID.GeneralList},scroll:7.5`, log.join(','));
    });

    suite.test('其他入口進詳情 → 返回：只收詳情，不開名冊', async () => {
        const { log, back } = await openDetail(false);
        await back();
        assert.equals('hideDetail', log.join(','));
    });

    return suite;
}
