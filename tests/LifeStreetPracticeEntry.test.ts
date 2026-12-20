import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const SPOTS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-practice-hotspots.json'), 'utf8')).hotspots as
    { id: string; sceneId: string; x: number; y: number; w: number; h: number }[];

export function createLifeStreetPracticeEntrySuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPracticeEntry');

    suite.test('大街不擺練習方塊後，原本三個練習改在雜貨鋪點得到、互不重疊', () => {
        assert.equals(SPOTS.filter((s) => s.sceneId === 'mkt_street').length, 0);
        const grocery = SPOTS.filter((s) => s.sceneId === 'mkt_grocery');
        for (const id of ['skill_tofu', 'skill_trading', 'skill_snacks', 'skill_street_stall']) assert.isTrue(grocery.some((s) => s.id === id), id);
        for (const a of grocery) {
            for (const b of grocery) {
                if (a !== b) assert.isTrue(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} 疊到 ${b.id}`);
            }
        }
    });

    return suite;
}
