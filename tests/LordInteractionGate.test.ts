/**
 * LordInteractionGate.test.ts — 諸侯來訪面板與季節事件／內政結果彈窗排隊（PROG-2-11641）。
 * 守住：彈窗開著時面板不顯示也不擋點擊、彈窗關掉後重新顯示、面板版面放得下。
 */
import { assert, TestSuite } from './TestRunner';
import { isLobbyFirstYearTutorial } from '../assets/scripts/ui/core/LobbyPopupGuards';
import { hasBlockingPopup, LORD_PANEL_YIELD_TO_POPUPS, LordInteractionGate } from '../assets/scripts/ui/core/LordInteractionGate';
import { balancedLines, onboardingLines } from '../assets/scripts/ui/core/OnboardingCardLogic';
import { lordFloats, lordPanelLayout } from '../assets/scripts/ui/core/LordInteractionLayout';
import { uiSafeInsets, type UiBox } from '../assets/scripts/ui/kit/UiKitLogic';

export function createLordInteractionGateSuite(): TestSuite {
    const suite = new TestSuite('LordInteractionGate (來訪面板讓位)');

    suite.test('讓位名單包含季節事件與內政結果彈窗', () => {
        assert.isTrue(LORD_PANEL_YIELD_TO_POPUPS.includes('SeasonEventHost'));
        assert.isTrue(LORD_PANEL_YIELD_TO_POPUPS.includes('DomesticOutcomeView'));
    });

    suite.test('讓位名單也包含季末小報、季報紀事、季報與任務回報疊（PROG-2-11844）', () => {
        for (const name of ['SeasonNewsPopup', 'SeasonChronicleHost', 'SeasonReportComposite', 'MissionResultScreen']) {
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

    for (const [name, w, h] of [['直拿', 375, 812], ['橫拿', 812, 375], ['小手機', 320, 568]] as const) {
        suite.test(`${name}：面板在安全區內、文字互不相疊、選項好按`, () => {
            const css = 375 / 1080;
            const host = { width: w / css, height: h / css };
            const insets = uiSafeInsets(host, { left: 0, right: 0, top: 0, bottom: 0 }, css);
            const words = {
                opening: '「我與貴方素無仇怨，奈何麾下將士求戰心切。三日之內不見誠意，休怪大軍壓境！」',
                body: '曹操集結大軍於邊境，要求我方交出糧草，否則開戰',
                options: ['獻上糧草求和', '請盟友出面調停', '備戰迎敵'].map((label, i) => ({ id: String(i), label })),
            };
            const box = lordPanelLayout(host, insets, css, words);
            const low = (b: UiBox): number => b.y - b.h / 2;
            const high = (b: UiBox): number => b.y + b.h / 2;
            assert.isTrue(high(box.panel) <= host.height / 2 - insets.top && low(box.panel) >= -host.height / 2 + insets.bottom, '安全區');
            assert.isTrue(low(box.title) >= high(box.name) && low(box.name) >= high(box.body) - 0.5 && low(box.body) >= high(box.speech), '由上而下');
            assert.isTrue(low(box.speech) >= Math.max(...box.buttons.map(high)) - 0.5, '台詞不壓到選項');
            assert.isTrue(box.face.x + box.face.w / 2 < box.name.x - box.name.w / 2, '頭像不壓到字');
            assert.isTrue(box.buttons.every((b) => b.h * css >= 43.9 && b.w * css >= 100), '選項大小');
            assert.isTrue(box.speech.h * css >= 44, '台詞至少兩行');
            const floats = lordFloats(host, insets, css, box, 2);
            for (const tag of floats.tags) {
                assert.isTrue(floats.row ? high(tag) <= low(box.speech) + 0.5 : low(tag) >= high(box.panel), '數值小牌不蓋到君主名與台詞');
                assert.isTrue(high(tag) <= host.height / 2 - insets.top && tag.w * css >= 130, '數值小牌在畫面內、放得下字');
            }
            assert.equals(w < h && h > 700, !floats.row);
        });
    }

    suite.test('台詞斷行：最後一行不會只剩一兩個字，開頭括號不留在行尾', () => {
        const lines = balancedLines('「主公！俺老張等這封信等得嗓子都乾了！」', 17.5 * 16, 16).split('\n');
        assert.equals(2, lines.length);
        assert.isTrue(lines[1].length >= 7, lines.join('/'));
        for (const line of onboardingLines('將換上：火牛陣、【這是一個名字很長的戰法名稱】取代【激勵】', 8.2 * 16, 16).split('\n')) {
            assert.isFalse(/[「（【]$/.test(line), line);
        }
    });

    return suite;
}
