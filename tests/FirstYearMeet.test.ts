import { TestSuite, assert } from './TestRunner';
import { STREET_MEET_PREFIX, YouthMeetSession, claimYouthMeet, pendingStreetYouths, youthsDueBeforeSummer } from '../assets/scripts/core/systems/FirstYearMeet';
import { firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets', p), 'utf8');

function fake(civilian = true, season = 1) {
    const met: string[] = [];
    const added: Array<[string, number]> = [];
    const session: YouthMeetSession = {
        isCivilianYear: () => civilian,
        gameTime: { currentSeason: season },
        roster: firstYearFlowConfig().youthIds.map((id) => ({ id })),
        get firstMeetGeneralIds() { return met; },
        markGeneralFirstMet: async (id: string) => { if (met.indexOf(id) >= 0) return false; met.push(id); return true; },
    };
    const add = (id: string, delta: number): void => { added.push([id, delta]); };
    return { session, met, added, add };
}

export function createFirstYearMeetSuite(): TestSuite {
    const suite = new TestSuite('FirstYearMeet');
    const youths = firstYearFlowConfig().youthIds;

    suite.test('每次一位、照順序、交情 +10、每人一次，記 street:<id>', async () => {
        const f = fake();
        for (let i = 0; i < youths.length; i++) {
            const next = pendingStreetYouths(f.session)[0];
            assert.equals(next, youths[i]);
            assert.isTrue(await claimYouthMeet(f.session, f.add, next));
            assert.isTrue(!(await claimYouthMeet(f.session, f.add, next)));
        }
        assert.equals(pendingStreetYouths(f.session).length, 0);
        assert.equals(f.added.length, 6);
        assert.isTrue(f.added.every(([, d]) => d === 10));
        assert.isTrue(youths.every((id) => f.met.indexOf(id) >= 0 && f.met.indexOf(STREET_MEET_PREFIX + id) >= 0));
    });

    suite.test('只記過一般初見不算街上認識', () => {
        const f = fake();
        f.met.push(youths[0]);
        assert.equals(pendingStreetYouths(f.session)[0], youths[0]);
    });

    suite.test('非新流程第一年沒有相遇；春季推進前補完，其他季不補', async () => {
        assert.equals(pendingStreetYouths(fake(false).session).length, 0);
        const spring = fake();
        await claimYouthMeet(spring.session, spring.add, youths[0]);
        assert.equals(youthsDueBeforeSummer(spring.session).length, 5);
        assert.equals(youthsDueBeforeSummer(fake(true, 2).session).length, 0);
        assert.equals(pendingStreetYouths(fake(true, 2).session).length, 6);
    });

    suite.test('接線：進大街放一位、推進季度前補完、一般初見第一年跳過六少年', () => {
        assert.isTrue(read('scripts/ui/life/cocos/LifeStreetEntry.ts').includes('void playStreetYouthMeet(layer);'));
        const lobby = read('scripts/ui/scenes/LobbyScene.ts');
        const at = lobby.indexOf('await playYouthMeetsBeforeSummer(this.node);');
        assert.isTrue(at > 0 && at < lobby.indexOf('await this._advanceSeasonWithSalaries();', at));
        const fast = lobby.indexOf('this._fastForwarding = true;');
        const meet = lobby.indexOf('await playYouthMeetsBeforeSummer(this.node);', fast);
        assert.isTrue(fast > 0 && meet > fast && meet < lobby.indexOf('await this._advanceSeasonWithSalaries();', fast));
        assert.isTrue(read('scripts/core/managers/GameSession.ts').includes('[...this._firstMeetGeneralIds, ...firstYearFlowConfig().youthIds]'));
    });

    return suite;
}
