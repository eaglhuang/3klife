/**
 * LobbyGlobalEventBridge.test.ts — 大廳接上 ShowToast 與返回鍵（PROG-2-11249）
 *
 * 稽核：ShowToast 戰場外沒人聽（武將頁提示丟失）；UiBackRequested 零引用。
 * 這裡驗：大廳會把 ShowToast 轉成提示條；返回鍵事件會交給處理端關最上層。
 */
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { bindLobbyShowToast, bindUiBackRequested, requestUiBack, LOBBY_TOAST_EVENT } from '../assets/scripts/ui/core/LobbyGlobalEventBridge';
import { TestSuite, assert } from './TestRunner';

export function createLobbyGlobalEventBridgeSuite(): TestSuite {
    const suite = new TestSuite('LobbyGlobalEventBridge (大廳 ShowToast 與返回鍵 PROG-2-11249)');

    suite.test('ShowToast 在大廳會轉成提示條（SHOW_TOAST）並保留秒數', () => {
        const bus = new EventSystem();
        const shown: Array<{ message: string; duration?: number }> = [];
        bus.on(LOBBY_TOAST_EVENT, (p: { message: string; duration?: number }) => shown.push(p));
        const off = bindLobbyShowToast(bus);
        bus.emit(EVENT_NAMES.ShowToast, { text: '武將頁人格提示', duration: 3 });
        off();
        assert.equals(1, shown.length);
        assert.equals('武將頁人格提示', shown[0].message);
        assert.equals(3, shown[0].duration);
    });

    suite.test('ShowToast 空白字串不顯示；解除綁定後不再顯示', () => {
        const bus = new EventSystem();
        const shown: string[] = [];
        bus.on(LOBBY_TOAST_EVENT, (p: { message: string }) => shown.push(p.message));
        const off = bindLobbyShowToast(bus);
        bus.emit(EVENT_NAMES.ShowToast, { text: '   ' });
        bus.emit(EVENT_NAMES.ShowToast, { text: '有內容' });
        off();
        bus.emit(EVENT_NAMES.ShowToast, { text: '解綁後' });
        assert.equals(1, shown.length);
        assert.equals('有內容', shown[0]);
    });

    suite.test('UiBackRequested 會呼叫處理端關閉最上層面板', () => {
        const bus = new EventSystem();
        let openPanels = ['shop', 'codex'];
        let closeCalls = 0;
        const off = bindUiBackRequested(bus, () => {
            closeCalls++;
            if (openPanels.length === 0) return false;
            openPanels = openPanels.slice(0, -1);
            return true;
        });
        requestUiBack(bus);
        off();
        assert.equals(1, closeCalls);
        assert.equals(1, openPanels.length);
        assert.equals('shop', openPanels[0]);
    });

    suite.test('沒有面板開著時返回鍵不做事；解除綁定後不再處理', () => {
        const bus = new EventSystem();
        let closeCalls = 0;
        const off = bindUiBackRequested(bus, () => { closeCalls++; return false; });
        requestUiBack(bus);
        off();
        requestUiBack(bus);
        assert.equals(1, closeCalls);
    });

    return suite;
}
