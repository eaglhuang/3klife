import { assert, TestSuite } from './TestRunner';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';

export function createLobbyOriginOpeningSuite(): TestSuite {
    const suite = new TestSuite('LobbyOriginOpening（開場接選地區＋選出身 PROG-2-12450）');

    suite.test('第一幕結束先選地區出身，選完才進名將登場；已選過出身的舊存檔直接進', () => {
        const src = readLobbySceneSources();
        const a = src.indexOf('private _finishIntro(): void {');
        assert.isTrue(a > 0);
        const body = src.slice(a, src.indexOf('private _refreshIntro', a));
        assert.contains(body, 'needsOriginPick(services().session.playerOriginId)');
        assert.contains(body, 'openOriginRegionPick(');
        // 選完回呼才推進開場；沒選過時不會先推進
        assert.isTrue(body.indexOf('openOriginRegionPick(') < body.indexOf('this._advanceOpening({ type: OPENING_INTRO_DONE })'));
        // 舊存檔路徑：函式內另有一處直接推進（回呼一處、舊檔一處）
        assert.equals(2, body.split('this._advanceOpening({ type: OPENING_INTRO_DONE })').length - 1);
    });

    return suite;
}
