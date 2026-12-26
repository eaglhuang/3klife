import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { cityOutsiderIds, type RivalRosterTable } from '../assets/scripts/core/life/LifeCityPresence';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { pickStreetVisitorIds, POOL_PICK_PER_SEASON } from '../assets/scripts/ui/life/StreetVisitorPool';

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8')) as T;
const table = read<{ nations: RivalRosterTable }>('rival-rosters.json').nations;
const pool = read<{ ids: string[] }>('life-street-visitor-pool.json').ids;

export function createLifeCityPresenceSuite(): TestSuite {
    const suite = new TestSuite('LifeCityPresence（別國的人不在城裡）');
    const world = createRivalWorld();

    suite.test('新局：曹操、諸葛亮、孫權與麾下都在城外；名冊沒掛上時退回資料表', () => {
        const out = cityOutsiderIds(world, table, []);
        for (const id of ['cao-cao', 'zhuge-liang', 'sun-quan', 'xiahou-dun', 'lu-bu']) assert.equals(true, out.has(id), id);
        assert.equals(false, out.has('cai-yan'));
    });

    suite.test('滅亡勢力的人算在野；大牢俘虜不上街', () => {
        const fallen: RivalWorld = { nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, fallen: true } : n)) };
        const out = cityOutsiderIds(fallen, table, ['cai-yan']);
        assert.equals(false, out.has('cao-cao'));
        assert.equals(true, out.has('cai-yan'));
        assert.equals(true, out.has('zhuge-liang'));
    });

    suite.test('每一季扣掉城外的人，訪客仍抽得滿 24 位（街不會空）', () => {
        const out = cityOutsiderIds(world, table, []);
        for (let season = 0; season < 12; season++) {
            const pick = pickStreetVisitorIds(pool, Array.from(out), season);
            assert.equals(POOL_PICK_PER_SEASON, pick.length);
            assert.equals(0, pick.filter((id) => out.has(id)).length);
        }
    });

    suite.test('非洛陽開局（商人，揚州）：真的 GameSession，江東君臣一樣不在城裡', () => {
        const session = new GameSession();
        session.setPlayerOriginId('merchant');
        const out = cityOutsiderIds(session.rivals, table, session.heldPrisonerIds());
        for (const id of ['sun-quan', 'zhou-yu', 'cao-cao', 'liu-bei', 'zhuge-liang']) assert.equals(true, out.has(id), id);
    });

    return suite;
}
