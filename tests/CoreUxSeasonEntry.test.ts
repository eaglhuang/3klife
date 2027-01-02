import { assert, TestSuite } from './TestRunner';
import { SEASON_REPORT_NEW_DEFAULT, seasonReportEntryState } from '../assets/scripts/ui/coreux/SeasonReportEntry';
import type { ChronicleSource } from '../assets/scripts/ui/coreux/ChronicleModel';
import { WORLD_TRENDS, type SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';

const season = (): SeasonChronicleState => ({ season: 6, trend: WORLD_TRENDS.wei, gossip: [], encounterId: null, encounterChoice: null, read: true });
const source = (pages: SeasonChronicleState[]): ChronicleSource => ({
    nameOf: () => undefined, idOfName: () => undefined, pages, streetWaiting: false, seasonLabel: () => '第 2 年 春 季',
} as unknown as ChronicleSource);

export function createCoreUxSeasonEntrySuite(): TestSuite {
    const suite = new TestSuite('CoreUxSeasonEntry（季末新戰報入口，開關預設關）');

    suite.test('開關預設關：沒設定時不會開新戰報', () => {
        assert.equals(false, SEASON_REPORT_NEW_DEFAULT);
        assert.equals('off', seasonReportEntryState(SEASON_REPORT_NEW_DEFAULT, source([season()])));
    });

    suite.test('開關開、有季報才開；沒有季報或頁數不對就不開空頁', () => {
        assert.equals('open', seasonReportEntryState(true, source([season()])));
        assert.equals('none', seasonReportEntryState(true, source([])));
        assert.equals('none', seasonReportEntryState(true, source([{ ...season(), season: -1 }])));
    });

    return suite;
}
