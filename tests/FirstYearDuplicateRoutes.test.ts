/**
 * FirstYearDuplicateRoutes.test.ts — 第一年重複武將自動升星（PROG-2-12391）
 */
import { autoDuplicateLines, autoDuplicateRoutes, type DuplicateStarProgress } from '../assets/scripts/core/systems/FirstYearDuplicateRoutes';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { assert, TestSuite } from './TestRunner';

const missing = (key: string): string => key;
const at = (stars: number, cards: number, need: number): DuplicateStarProgress => ({ stars, cards, need });
const routesOf = (ids: string[], progress: DuplicateStarProgress | null): string =>
    autoDuplicateRoutes(ids.map((id) => ({ id })), () => progress).map((choice) => choice.route).join(',');

export function createFirstYearDuplicateRoutesSuite(): TestSuite {
    const suite = new TestSuite('FirstYearDuplicateRoutes');

    suite.test('還能升星就升星；已滿 ★5 走復生', () => {
        assert.equals('starUp', routesOf(['yan-liang'], at(1, 0, 1)));
        assert.equals('starUp', routesOf(['yan-liang'], at(3, 0, 3)));
        assert.equals('rebirth', routesOf(['yan-liang'], null));
    });

    suite.test('同一位一次抽到多張：逐張計算，滿星後的才走復生', () => {
        // ★4 已有 3 張、需 5 張：第 2 張升到 ★5，第 3 張起沒有作用
        assert.equals('starUp,starUp,rebirth', routesOf(['a', 'a', 'a'], at(4, 3, 5)));
        // ★1：1 張升 ★2，再 2 張升 ★3
        assert.equals('starUp,starUp,starUp', routesOf(['a', 'a', 'a'], at(1, 0, 1)));
    });

    suite.test('一位一行字：升星、累積、滿星復生', () => {
        const line = (routes: Array<'starUp' | 'rebirth'>, before: number | null, after: DuplicateStarProgress | null): string =>
            autoDuplicateLines(routes.map((route) => ({ id: 'a', route })), () => '顏良', () => before, () => after, missing).join('|');
        assert.equals('顏良重複 → 已自動升到 ★2', line(['starUp'], 1, at(2, 0, 2)));
        assert.equals('顏良重複 → 同名卡 1／2，集滿升星', line(['starUp'], 2, at(2, 1, 2)));
        assert.equals('顏良重複 → 已自動升到 ★3', line(['starUp', 'starUp', 'starUp'], 1, at(3, 0, 3)));
        assert.equals('顏良重複 → 已自動升到 ★5|顏良重複 → 已滿 ★5，改走復生', line(['starUp', 'rebirth'], 4, null));
        assert.equals('顏良重複 → 已滿 ★5，改走復生', line(['rebirth'], null, null));
    });

    suite.test('有譯文就用譯文', () => {
        const lines = autoDuplicateLines([{ id: 'a', route: 'starUp' }], () => 'Yan Liang', () => 1, () => at(2, 0, 2), (key, ...args) => `${key}:${args.join('/')}`);
        assert.equals('ui.gacha.dup.auto_star_up:Yan Liang/2', lines.join('|'));
    });

    suite.test('大廳接線：第一年自動選、第二年起才問', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(lobby.includes('starUpAutoOpens(session.currentYear) ? null : autoDuplicateRoutes('));
        assert.isTrue(lobby.includes('auto ?? await this.askDuplicatePullRoutes('));
    });

    return suite;
}
