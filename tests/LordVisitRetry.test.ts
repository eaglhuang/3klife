/**
 * LordVisitRetry.test.ts — 諸侯來訪面板被擋：報告留著，擋的窗關掉後補開得出來
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { LordVisitPending } from '../assets/scripts/ui/core/LordVisitPending';

export function createLordVisitRetrySuite(): TestSuite {
    const suite = new TestSuite('LordVisitRetry (諸侯來訪補開)');

    suite.test('被擋時不丟；解除後再呼叫就顯示一次', async () => {
        let blocked = true;
        let presented = 0;
        const visits: LordVisitPending<string> = new LordVisitPending<string>({
            isFirstYear: () => false,
            isBlocked: () => blocked,
            canPresent: () => true,
            present: (reports) => { presented += reports.length; return reports.length; },
            schedule: () => () => undefined,
        });
        visits.push('r');
        await visits.showPending();
        assert.isTrue(visits.hasPending());
        assert.equals(0, presented);
        blocked = false;
        void visits.showPending();
        assert.equals(1, presented);
        assert.isFalse(visits.hasPending());
    });

    suite.test('大廳換季步驟走可補開的入口，定期重試', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes('Promise<void> => this._showLordVisit();'));
        assert.isTrue(lobby.includes('this._retryLordVisit();'));
    });

    return suite;
}
