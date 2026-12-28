/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * FirstYearLoopSmallFixes — 走查斷點小修：
 * 出巡、培育兩個空頁的第一年說明；歲末盤點等時刻卡開著時，日報排在後面。
 */
import { LobbyWindowQueue } from '../assets/scripts/core/systems/LobbyWindowQueue';
import { NurtureFlowController } from '../assets/scripts/ui/core/NurtureFlowController';
import { OutingFlow } from '../assets/scripts/ui/outing/OutingFlow';
import { assert, TestSuite } from './TestRunner';

/** 只跑日報開窗這條路：真的 _openDailyReportIfPending／_openWindowIds／LobbyWindowQueue，其餘欄位給空的 */
function lobbyWithDaily(): { scene: any; opened: string[] } {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const scene: any = Object.create(LobbyScene.prototype);
    const opened: string[] = [];
    Object.assign(scene, {
        node: { isValid: true, children: [], scene: null },
        _dailyReport: {},
        _isNewPlayer: false,
        _isOpeningInProgress: () => false,
        _eventModals: { isIdle: () => true },
        _seasonWrap: { isOpen: false },
        _overlayChildren: () => [],
        _coreUxWire: () => ({ openDaily: () => { opened.push('daily'); return true; } }),
    });
    scene._windows = new LobbyWindowQueue(() => scene._openWindowIds());
    return { scene, opened };
}

export function createFirstYearLoopSmallFixesSuite(): TestSuite {
    const suite = new TestSuite('FirstYearLoopSmallFixes');

    suite.test('歲末盤點卡開著：日報不開；卡收掉後補開一次', () => {
        const { scene, opened } = lobbyWithDaily();
        const card = { name: 'UiPopup:confirm:firstYearMoment:yearEnd', active: true };
        scene.node.children = [card];
        scene._openDailyReportIfPending();
        scene._windows.flush();
        assert.equals(0, opened.length, '卡開著時日報要排隊');
        assert.isTrue(scene._windows.isWaiting('daily'));
        scene.node.children = [];
        scene._windows.flush();
        scene._windows.flush();
        assert.equals('daily', opened.join(','));
    });

    suite.test('沒有時刻卡：日報照舊直接開', () => {
        const { scene, opened } = lobbyWithDaily();
        scene._openDailyReportIfPending();
        assert.equals('daily', opened.join(','));
    });

    suite.test('出巡空板：只有少年時說何時能出巡，否則照舊', () => {
        const body = (waiting: boolean): string => {
            let text = '';
            const flow: any = Object.create(OutingFlow.prototype);
            Object.assign(flow, {
                _roster: [], _hasOwnGenerals: true, _syncAmbient: () => undefined,
                _panel: { show: (_title: string, shown: string) => { text = shown; } },
            });
            flow.setWaitingForAdults(waiting);
            flow._showBoard();
            return text;
        };
        assert.isTrue(body(true).includes('秋天'), body(true));
        assert.equals('現在沒有能派的武將', body(false));
    });

    suite.test('培育空頁：有第一年說明就用它，沒有照舊', () => {
        const hint = (emptyHint?: () => string | null): string => new NurtureFlowController({
            roster: { getAll: () => [] },
            nurture: { getSession: () => undefined },
            emptyHint,
        } as any).getView().texts.flowEmptyHint;
        assert.equals('第一年說明', hint(() => '第一年說明'));
        assert.isTrue(hint(() => null).startsWith('目前沒有需要處理的子嗣'));
        assert.isTrue(hint().startsWith('目前沒有需要處理的子嗣'));
    });

    return suite;
}
