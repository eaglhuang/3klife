// @spec-source → 第一年學府入口寫「明年春天開放」
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { isAcademyClosedThisYear } from '../assets/scripts/ui/core/FirstYearAcademyGate';
import { buildNurtureHubView, type NurtureHubInput } from '../assets/scripts/ui/core/NurtureHubModel';
import { getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';

const input: NurtureHubInput = { unveilCount: 0, academyTurn: null, shrineReady: false, lockTitle: () => '' } as NurtureHubInput;
const academy = (extra: Partial<NurtureHubInput>) => buildNurtureHubView({ ...input, ...extra }, 0).sections.find((s) => s.id === 'academy')!;

export function createFirstYearAcademyClosedSuite(): TestSuite {
    const suite = new TestSuite('FirstYearAcademyClosed（第一年學府明年春天開放）');

    suite.test('只有新流程存檔的第一年不收人', () => {
        const year = getYear1GoalTable().year;
        assert.isTrue(isAcademyClosedThisYear({ currentYear: year, isReworkSave: () => true }));
        assert.isTrue(!isAcademyClosedThisYear({ currentYear: year + 1, isReworkSave: () => true }));
        assert.isTrue(!isAcademyClosedThisYear({ currentYear: year, isReworkSave: () => false }));
    });

    suite.test('培育院學府卡上鎖並寫明何時開；平常不受影響', () => {
        const closed = academy({ academyNextYear: true });
        assert.equals('明年春天開放', closed.gate?.kind === 'locked' ? (closed.gate.condition as { zhTW: string }).zhTW : '');
        assert.isTrue(!academy({}).gate);
    });

    suite.test('直接開學府與有入學令的捷徑都擋住', () => {
        const scene = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, 'if (isAcademyClosedThisYear(services().session)) {');
        assert.contains(scene, "!isAcademyClosedThisYear(session) && categoryShortcut('nurture'");
    });

    return suite;
}
