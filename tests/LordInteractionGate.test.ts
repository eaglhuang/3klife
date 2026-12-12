/**
 * LordInteractionGate.test.ts — 諸侯來訪面板與季節事件／內政結果彈窗排隊（PROG-2-11641）。
 * 守住：彈窗開著時面板不顯示也不擋點擊、彈窗關掉後重新顯示、面板不蓋到首年「前往」與底部「出征」。
 */
import { assert, TestSuite } from './TestRunner';
import { isLobbyFirstYearTutorial } from '../assets/scripts/ui/core/LobbyPopupGuards';
import { hasBlockingPopup, LORD_PANEL_YIELD_TO_POPUPS, LordInteractionGate, panelOverlapsRect } from '../assets/scripts/ui/core/LordInteractionGate';

/** 大廳實測位置（設計解析度 1920x1080，中心為原點）：首年目標「前往」與底部「出征」按鈕。 */
const GO_BUTTON = { x: 298, y: 368, width: 130, height: 44 };
const SORTIE_BUTTON = { x: -420, y: -473, width: 196, height: 76 };
/** 面板尺寸要與 LordInteractionPanel.LORD_PANEL_SIZE 一致（面板檔依賴 cc，這裡不直接載入）。 */
const PANEL = { width: 640, height: 420 };

export function createLordInteractionGateSuite(): TestSuite {
    const suite = new TestSuite('LordInteractionGate (來訪面板讓位)');

    suite.test('讓位名單包含季節事件與內政結果彈窗', () => {
        assert.isTrue(LORD_PANEL_YIELD_TO_POPUPS.includes('SeasonEventHost'));
        assert.isTrue(LORD_PANEL_YIELD_TO_POPUPS.includes('DomesticOutcomeView'));
    });

    suite.test('讓位名單也包含季末小報、季報紀事、季報與任務回報疊（PROG-2-11844）', () => {
        for (const name of ['SeasonNewsPopup', 'SeasonChronicleHost', 'SeasonReportComposite', 'HallMissionReportStack']) {
            assert.isTrue(LORD_PANEL_YIELD_TO_POPUPS.includes(name), name);
            assert.isTrue(hasBlockingPopup([[{ name, active: true }]]), name);
        }
    });

    suite.test('小報開著時來訪面板讓位，小報收起後才顯示', () => {
        let newsOpen = true;
        const log: boolean[] = [];
        const gate = new LordInteractionGate(() => hasBlockingPopup([[{ name: 'SeasonNewsPopup', active: newsOpen }]]), (v) => log.push(v));
        gate.request(true);
        assert.isFalse(gate.visible);
        newsOpen = false;
        gate.tick();
        assert.isTrue(gate.visible);
        assert.equals(1, log.length);
    });

    suite.test('isLobbyFirstYearTutorial：第 1 年算新手首年，第 2 年起不算', () => {
        assert.isTrue(isLobbyFirstYearTutorial({ gameTime: { currentYear: 1 } }));
        assert.isFalse(isLobbyFirstYearTutorial({ gameTime: { currentYear: 2 } }));
    });

    suite.test('hasBlockingPopup：只看啟用中的讓位彈窗，其他節點不算', () => {
        assert.isFalse(hasBlockingPopup([[{ name: 'SeasonEventHost', active: false }, { name: 'LobbyHallHost', active: true }]]));
        assert.isTrue(hasBlockingPopup([[{ name: 'LobbyHallHost', active: true }], [{ name: 'DomesticOutcomeView', active: true }]]));
        assert.isTrue(hasBlockingPopup([[{ name: 'SeasonEventHost', active: true }]]));
        assert.isFalse(hasBlockingPopup([]));
    });

    suite.test('季節事件開著時來訪面板不顯示；選完關掉後下一幀自動出現', () => {
        let seasonOpen = true;
        const applied: boolean[] = [];
        const gate = new LordInteractionGate(() => seasonOpen, (v) => { applied.push(v); });
        gate.request(true);
        assert.isFalse(gate.visible, '季節事件開著時不顯示（也不擋點擊）');
        assert.equals(0, applied.length);
        gate.tick();
        assert.isFalse(gate.visible);
        seasonOpen = false;
        assert.isTrue(gate.tick(), '彈窗關掉後由常駐宿主 tick 重新顯示');
        assert.equals(1, applied.length);
        assert.isTrue(applied[0]);
    });

    suite.test('面板顯示中又跳出內政結果：先讓位，收起後恢復；流程收起後不再出現', () => {
        let domesticOpen = false;
        const applied: boolean[] = [];
        const gate = new LordInteractionGate(() => domesticOpen, (v) => { applied.push(v); });
        gate.request(true);
        assert.isTrue(gate.visible);
        domesticOpen = true;
        gate.tick();
        assert.isFalse(gate.visible, '內政結果開著時讓位');
        domesticOpen = false;
        gate.tick();
        assert.isTrue(gate.visible, '內政結果收起後恢復');
        gate.request(false);
        assert.isFalse(gate.visible);
        gate.tick();
        assert.isFalse(gate.visible, '流程已收起，不會被 tick 叫回來');
        assert.equals('true,false,true,false', applied.join(','));
    });

    suite.test('狀態沒變時不重複套用（每幀 tick 不會反覆開關節點）', () => {
        let calls = 0;
        const gate = new LordInteractionGate(() => false, () => { calls += 1; });
        gate.request(true);
        for (let i = 0; i < 10; i++) gate.tick();
        assert.equals(1, calls);
    });

    suite.test('防呆：面板置中時碰不到首年目標「前往」與底部「出征」', () => {
        assert.isFalse(panelOverlapsRect(PANEL, GO_BUTTON), '前往不被面板蓋住');
        assert.isFalse(panelOverlapsRect(PANEL, SORTIE_BUTTON), '出征不被面板蓋住');
        assert.isTrue(panelOverlapsRect(PANEL, { x: 0, y: -160, width: 560, height: 48 }), '自我檢查：面板內的選項位置判定為重疊');
    });

    return suite;
}
