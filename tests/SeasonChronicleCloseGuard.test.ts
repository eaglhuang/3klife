import { assert, TestSuite } from './TestRunner';
import { encounterPending, seasonChronicleView } from '../assets/scripts/ui/core/SeasonChroniclePopupController';
import { CITY_ENCOUNTERS, type SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';

const base = (encounterId: string | null, encounterChoice: 0 | 1 | null): SeasonChronicleState => ({
    season: 6, trend: '魏', gossip: [], encounterId, encounterChoice, read: true,
} as unknown as SeasonChronicleState);

export function createSeasonChronicleCloseGuardSuite(): TestSuite {
    const suite = new TestSuite('SeasonChronicleCloseGuard（奇遇 id 查不到定義時仍可收起）');

    suite.test('沒有奇遇：不擋收起', () => {
        assert.equals(false, encounterPending(base(null, null)));
    });

    suite.test('奇遇 id 查不到定義：不擋收起，收起鈕可按', () => {
        const s = base('no-such-encounter', null);
        assert.equals(false, encounterPending(s));
        const v = seasonChronicleView(s, '第 3 年 春季', null, { page: 0, archived: 0, currentPending: encounterPending(s) });
        assert.equals(true, v.enabled.btnCloseChronicle);
    });

    suite.test('有定義的奇遇還沒抉擇：擋住收起，按鈕鎖住', () => {
        const id = CITY_ENCOUNTERS[0].id;
        const s = base(id, null);
        assert.equals(true, encounterPending(s));
        const v = seasonChronicleView(s, '第 3 年 春季', null, { page: 0, archived: 0, currentPending: encounterPending(s) });
        assert.equals(false, v.enabled.btnCloseChronicle);
    });

    suite.test('有定義的奇遇已抉擇：可收起', () => {
        const s = base(CITY_ENCOUNTERS[0].id, 0);
        assert.equals(false, encounterPending(s));
    });

    return suite;
}
