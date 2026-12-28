/** 天下季報入口：旗標預設關、挑選結果轉成閱讀頁列。 */
import { assert, TestSuite } from '../TestRunner';
import { pickSeasonReport } from '../../assets/scripts/core/world/WorldReportSeason';
import { worldSeasonReportOn } from '../../assets/scripts/core/world/WorldReportFlags';
import { setPreviewUrlSwitches } from '../../assets/scripts/core/systems/PreviewUrl';
import { seasonReportReading } from '../../assets/scripts/ui/world/WorldSeasonReportReading';
import type { LordWorldEvent } from '../../assets/scripts/shared/lords/WorldRules';

const names = { lordName: (id: string): string => id, cityName: (id: string): string => id };
const zh = (_key: string, fallback: string): string => fallback;

export function createWorldSeasonReportEntrySuite(): TestSuite {
    const suite = new TestSuite('WorldSeasonReportEntry');

    suite.test('旗標：預設關；只有預覽模式的 ?worldSeasonReport=1 才開', () => {
        const g = globalThis as unknown as { location?: { search: string } };
        const before = g.location;
        try {
            g.location = { search: '?worldSeasonReport=1' };
            setPreviewUrlSwitches(false);
            assert.isFalse(worldSeasonReportOn());
            setPreviewUrlSwitches(true);
            assert.isTrue(worldSeasonReportOn());
            g.location = { search: '' };
            assert.isFalse(worldSeasonReportOn());
        } finally {
            setPreviewUrlSwitches(false);
            g.location = before;
        }
    });

    suite.test('挑中的頭條排在「本季大事」，其餘排在「其他戰事」', () => {
        const events: LordWorldEvent[] = [
            { season: 3, kind: 'warEnded', lordId: '甲', targetLordId: '乙', cityId: '城一', warId: 'w1', outcome: 'repelled' },
            { season: 3, kind: 'cityCaptured', lordId: '丙', targetLordId: '丁', cityId: '城二', warId: 'w2' },
        ];
        const data = seasonReportReading(pickSeasonReport(events, 3, names), zh, '返回');
        assert.equals('本季大事|丙攻下了丁的城二|其他戰事|甲攻打乙的城一，被擋了回去', data.columns[0].rows.map((r) => r.text).join('|'));
        assert.equals(0, data.buttons.length);
    });

    suite.test('本季沒有戰事：不放欄，只寫空白句', () => {
        const data = seasonReportReading(pickSeasonReport([], 3, names), zh, '返回');
        assert.equals(0, data.columns.length);
        assert.equals('本季沒有戰事', data.empty);
    });

    return suite;
}
