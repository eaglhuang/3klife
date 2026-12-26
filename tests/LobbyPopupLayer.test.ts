/**
 * LobbyPopupLayer.test.ts — 大廳彈窗層序：彈窗永遠在殿內之上（PROG-2-11137）
 */
import { assert, TestSuite } from './TestRunner';
import { effectiveLayerChildren, isDecisionPopupOpen, isPopupCovered, planPopupsAboveHall, type LobbyLayerChild } from '../assets/scripts/ui/scenes/LobbyPopupLayer';

const on = (name: string): LobbyLayerChild => ({ name, active: true });
const off = (name: string): LobbyLayerChild => ({ name, active: false });

const same = (actual: string[], expected: string[]): void => assert.equals(JSON.stringify(expected), JSON.stringify(actual));

export function createLobbyPopupLayerSuite(): TestSuite {
    const suite = new TestSuite('LobbyPopupLayer');

    suite.test('戰後回大廳：季報、日報在殿內之下 → 整批抬上來並維持相對順序', () => {
        const children = [on('Background'), on('Year1GoalsHost'), on('SeasonChronicleHost'), on('DailyReportHost'), on('LobbyHallHost')];
        same(planPopupsAboveHall(children), ['Year1GoalsHost', 'SeasonChronicleHost', 'DailyReportHost']);
    });

    suite.test('彈窗已在殿內之上：不動', () => {
        const children = [on('Background'), on('LobbyHallHost'), on('SeasonChronicleHost'), on('DailyReportHost')];
        same(planPopupsAboveHall(children), []);
    });

    suite.test('沒開的彈窗不抬；只有沒開的在殿內之下也不動', () => {
        const children = [on('Background'), off('SeasonChronicleHost'), off('DailyReportHost'), on('LobbyHallHost')];
        same(planPopupsAboveHall(children), []);
    });

    suite.test('殿內還沒掛：不動（由掛載完成後再抬）', () => {
        same(planPopupsAboveHall([on('Background'), on('DailyReportHost')]), []);
    });

    suite.test('非彈窗節點（城池、選將）不被抬', () => {
        const children = [on('CityHubHost'), on('OpeningOfferHost'), on('LobbyHallHost'), on('DeckSelectHost')];
        same(planPopupsAboveHall(children), ['OpeningOfferHost']);
    });

    suite.test('部分在上部分在下：整批依目前相對順序抬，彼此順序不亂', () => {
        const children = [on('RedFaceShowcaseHost'), on('LobbyHallHost'), on('DailyReportHost'), on('SeasonChronicleHost')];
        same(planPopupsAboveHall(children), ['RedFaceShowcaseHost', 'DailyReportHost', 'SeasonChronicleHost']);
    });

    suite.test('沒有大廳殿內，但城池底層宿主蓋住日報 → 仍抬起（不只看殿內）', () => {
        same(planPopupsAboveHall([on('Background'), on('DailyReportHost'), on('CityHubHost')]), ['DailyReportHost']);
    });

    suite.test('提示條（ToastContainer）在彈窗之上不算蓋住，彈窗不動', () => {
        same(planPopupsAboveHall([on('Background'), on('DailyReportHost'), on('ToastContainer')]), []);
    });

    suite.test('底層宿主被掛在彈窗之上後，多個彈窗整批抬起、彼此順序不變', () => {
        const children = [on('Background'), on('DailyReportHost'), on('SeasonChronicleHost'), on('LeadSelectHost')];
        same(planPopupsAboveHall(children), ['DailyReportHost', 'SeasonChronicleHost']);
    });

    suite.test('抬起後再算一次：已在最上層，不再重複抬', () => {
        const after = [on('Background'), on('LeadSelectHost'), on('DailyReportHost'), on('SeasonChronicleHost'), on('ToastContainer')];
        same(planPopupsAboveHall(after), []);
    });

    suite.test('俘虜窗在名單內：殿內掛在它之後會蓋住它 → 整批抬起（第 9 版：窗被大廳蓋住）', () => {
        const children = [on('Background'), on('PrisonerPopupHost'), on('LobbyHallHost')];
        same(planPopupsAboveHall(children), ['PrisonerPopupHost']);
        same(planPopupsAboveHall([on('Background'), on('DaughterRouteHost'), on('MarriageProposalHost'), on('PrisonerPopupHost'), on('CityHubHost')]), ['DaughterRouteHost', 'MarriageProposalHost', 'PrisonerPopupHost']);
    });

    suite.test('頓悟小卡在俘虜窗／換季事件窗之上 → 不抬（第一下點擊不能落到底下的窗）', () => {
        same(planPopupsAboveHall([on('LobbyHallHost'), on('PrisonerPopupHost'), on('EpiphanyCardPage')]), []);
        same(planPopupsAboveHall([on('LobbyHallHost'), on('SeasonEventHost'), on('EpiphanyCardPage'), on('ToastContainer')]), []);
        assert.isTrue(isPopupCovered([on('PrisonerPopupHost'), on('EpiphanyCardPage')], 'PrisonerPopupHost'), '小卡底下的窗仍算被蓋住');
    });

    suite.test('底層蓋上小卡與俘虜窗 → 整批抬起，小卡仍在最上', () => {
        same(planPopupsAboveHall([on('PrisonerPopupHost'), on('EpiphanyCardPage'), on('LobbyHallHost')]), ['PrisonerPopupHost', 'EpiphanyCardPage']);
    });

    suite.test('確認窗開著：目標牌與俘虜窗不可浮到暗幕上', () => {
        same(planPopupsAboveHall([on('LobbyHallHost'), on('Year1GoalsHost'), on('PrisonerPopupHost'), on('ConfirmModal:academy.frozen')]), []);
        assert.isTrue(isPopupCovered([on('PrisonerPopupHost'), on('ConfirmModal:x')], 'PrisonerPopupHost'));
    });

    suite.test('底層蓋上確認窗與彈窗 → 整批抬起，相對順序不變', () => {
        same(planPopupsAboveHall([on('Year1GoalsHost'), on('ConfirmModal:academy.frozen'), on('LobbyHallHost')]), ['Year1GoalsHost', 'ConfirmModal:academy.frozen']);
    });

    suite.test('今日三件事小卡不拉到確認窗上', () => {
        const { keepTodayThreeOnTop } = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        const raised = (names: string[]): number => {
            let n = 0;
            keepTodayThreeOnTop({
                todayThreeCard: { isValid: true, node: { active: true } },
                node: { children: names.map((name) => ({ name, activeInHierarchy: true })) },
                bringNodeToFront: () => { n++; },
            });
            return n;
        };
        assert.equals('0,1', `${raised(['LobbyHallHost', 'ConfirmModal:x'])},${raised(['LobbyHallHost'])}`);
    });

    suite.test('isPopupCovered：被殿內壓住或沒開 → true（按鈕不能處理點擊）；在最上層或只有提示條在上 → false', () => {
        assert.isTrue(isPopupCovered([on('PrisonerPopupHost'), on('LobbyHallHost')], 'PrisonerPopupHost'));
        assert.isTrue(isPopupCovered([off('PrisonerPopupHost'), on('LobbyHallHost')], 'PrisonerPopupHost'), '沒開不能處理');
        assert.isTrue(isPopupCovered([on('LobbyHallHost')], 'PrisonerPopupHost'), '不存在不能處理');
        assert.isFalse(isPopupCovered([on('LobbyHallHost'), on('PrisonerPopupHost')], 'PrisonerPopupHost'));
        assert.isFalse(isPopupCovered([on('LobbyHallHost'), on('PrisonerPopupHost'), on('ToastContainer')], 'PrisonerPopupHost'));
        assert.isTrue(isPopupCovered([on('PrisonerPopupHost'), off('LobbyHallHost'), on('DailyReportHost')], 'PrisonerPopupHost'), '別的彈窗在上面也算蓋住');
    });

    suite.test('重現第 12 版卡死：諸侯來訪宿主常駐啟用且抬到俘虜頁之上，即使面板已收起，舊判斷仍說俘虜頁被蓋（PROG-2-12475）', () => {
        const raw = [on('LobbyHallHost'), on('PrisonerPopupHost'), on('LordInteractionHost')];
        assert.isTrue(isPopupCovered(raw, 'PrisonerPopupHost'), '原始節點狀態：會被判成蓋住');
    });

    suite.test('常駐宿主面板收起：不算擋住俘虜頁，俘虜頁可點；也不再把它抬起', () => {
        const raw = [on('LobbyHallHost'), on('PrisonerPopupHost'), on('LordInteractionHost')];
        const shown = effectiveLayerChildren(raw, () => false);
        assert.isFalse(isPopupCovered(shown, 'PrisonerPopupHost'));
        same(planPopupsAboveHall(shown), []);
    });

    suite.test('常駐宿主面板真的開著：仍算擋住俘虜頁（同一時間只開一個窗）', () => {
        const raw = [on('LobbyHallHost'), on('PrisonerPopupHost'), on('LordInteractionHost')];
        assert.isTrue(isPopupCovered(effectiveLayerChildren(raw, (name) => name === 'LordInteractionHost'), 'PrisonerPopupHost'));
    });

    suite.test('effectiveLayerChildren：只改常駐宿主，其他節點原樣', () => {
        const mapped = effectiveLayerChildren([off('DailyReportHost'), on('SeasonChronicleHost')], () => false);
        assert.equals(JSON.stringify([off('DailyReportHost'), on('SeasonChronicleHost')]), JSON.stringify(mapped));
    });

    suite.test('isDecisionPopupOpen：俘虜、紅顏路線、提親任一開著 → 日報不自己跳出來；都沒開或只是關著 → 可以開', () => {
        assert.isTrue(isDecisionPopupOpen([on('LobbyHallHost'), on('PrisonerPopupHost')]));
        assert.isTrue(isDecisionPopupOpen([on('DaughterRouteHost')]));
        assert.isTrue(isDecisionPopupOpen([on('MarriageProposalHost'), on('DailyDispatchPage')]));
        assert.isFalse(isDecisionPopupOpen([off('PrisonerPopupHost'), on('LobbyHallHost')]), '俘虜窗收著不算');
        assert.isFalse(isDecisionPopupOpen([on('LobbyHallHost'), on('DailyDispatchPage')]));
    });

    return suite;
}
