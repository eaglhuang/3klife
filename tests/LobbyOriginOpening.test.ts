import { assert, TestSuite } from './TestRunner';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';

export function createLobbyOriginOpeningSuite(): TestSuite {
    const suite = new TestSuite('LobbyOriginOpening（開場順序 PROG-2-12450）');
    const src = readLobbySceneSources();
    const phase = (): string => {
        const a = src.indexOf('private _enterOpeningPhase(');
        return src.slice(a, src.indexOf("} else if (phaseId === 'destiny')", a));
    };

    suite.test('順序：開場信 → 選地區出身 → 名將登場；已有出身的舊存檔跳過選擇', () => {
        const body = phase();
        assert.isTrue(body.indexOf('openLetterThen(pick)') > 0);
        const o = body.indexOf('openOriginRegionPick(');
        assert.isTrue(o > 0 && body.indexOf('show();', o) > o, '選完回呼才進名將登場');
        assert.contains(body, 'if (!needsOriginPick(services().session.playerOriginId)) { show(); return; }');
        // 第一幕結束不再自己開選擇
        const f = src.indexOf('private _finishIntro(): void {');
        assert.isTrue(!src.slice(f, src.indexOf('private _refreshIntro', f)).includes('openOriginRegionPick'));
    });

    suite.test('重新整理：存檔幕是 showcase，沒選完出身回到選擇那一步，不重看信', () => {
        const r = src.indexOf('private _resumeOpening(): void {');
        const body = src.slice(r, src.indexOf('private _enterOpeningPhase', r));
        assert.contains(body, "case 'showcase':");
        assert.contains(body, "this._enterOpeningPhase(phaseId, true)");
        assert.contains(phase(), 'if (resumed && needsOriginPick(services().session.playerOriginId)) pick();');
    });

    return suite;
}
