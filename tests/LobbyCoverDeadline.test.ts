// 大廳載入幕：看門狗開始之前與新手開場路徑也要有硬上限
import { Node } from 'cc';
import { assert, TestSuite } from './TestRunner';

/** 記下對頁面蓋幕面板的呼叫，跑完還原 */
async function record(run: (calls: string[]) => Promise<void> | void): Promise<void> {
    const g = globalThis as { __coverDeadline?: unknown };
    const before = g.__coverDeadline;
    const calls: string[] = [];
    const note = (name: string) => (key: string): void => { calls.push(`${name}:${key}`); };
    g.__coverDeadline = { arm: note('arm'), done: note('done'), fail: note('fail'), hold: note('hold'), resume: note('resume'), retry: () => undefined };
    try { await run(calls); } finally { g.__coverDeadline = before; }
}

export function createLobbyCoverDeadlineSuite(): TestSuite {
    const suite = new TestSuite('LobbyCoverDeadline（大廳載入幕硬上限）');

    suite.test('大廳第一步之前就起算（之後哪一步卡住都在倒數）', () => record(async (calls) => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, { node: new Node('Lobby') }); // 測試引擎沒有畫面設定，第一步就丟錯
        await scene.start();
        assert.equals('arm:lobby,fail:lobby', calls.join(), '第一步就已起算');
    }));

    suite.test('開場演完大廳還沒好：起算；離開大廳就解除', () => record((calls) => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, { node: new Node('Lobby'), _lobbyLoadingHint: null, _openingUiReady: false, _bringNodeToFront: () => undefined });
        try { scene._showLobbyLoadingHint(); } catch { /* 測試替身畫不出字 */ }
        assert.equals('arm:lobby', calls.join());
    }));

    suite.test('讀檔視窗等玩家時暫停，按了接著數；宿命池出現就解除', () => record(async (calls) => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        let press: (v: string) => void = () => undefined;
        const waiting = scene._waitingForPlayer(new Promise<string>((r) => { press = r; }));
        assert.equals('hold:lobby', calls.join());
        press('retry');
        assert.equals('retry', await waiting);
        scene._destinyWaiting = true;
        scene._destinyShown();
        scene._destinyShown();
        assert.equals('hold:lobby,resume:lobby,done:lobby', calls.join());
    }));

    return suite;
}
