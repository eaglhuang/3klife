import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { cityOutsiderIds, type CityKinTable, type RivalRosterTable } from '../assets/scripts/core/life/LifeCityPresence';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { pickStreetVisitorIds } from '../assets/scripts/ui/life/StreetVisitorPool';
import { townResidentsAt } from '../assets/scripts/core/life/LifeTownResidents';
import { pickStreetResidents } from '../assets/scripts/ui/life/StreetResidents';
import { residentCrowdCap } from '../assets/scripts/ui/civilian/CivilianStreetLayer';

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8')) as T;
const table = read<{ nations: RivalRosterTable }>('rival-rosters.json').nations;
const pool = read<{ ids: string[] }>('life-street-visitor-pool.json').ids;
const kin = read<{ members: CityKinTable }>('life-city-kin.json').members;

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

    suite.test('親屬依父兄夫家歸勢力；勢力滅亡後放出來', () => {
        const out = cityOutsiderIds(world, table, [], kin);
        for (const id of ['cao-hua', 'sun-lu-ban', 'zhen-ji', 'da-qiao', 'dong-bai', 'hua-man']) assert.equals(true, out.has(id), id);
        assert.equals(true, out.has('cai-yan'), '暫不上街');
        const fallen: RivalWorld = { nations: world.nations.map((n) => (n.id === 'wu' ? { ...n, fallen: true } : n)) };
        assert.equals(false, cityOutsiderIds(fallen, table, [], kin).has('sun-lu-ban'));
        // none＝暫不上街、zhangxiu＝名冊沒有的勢力：一直排除
        for (const id of Object.keys(kin)) assert.isTrue(!!table[kin[id].nation] || ['none', 'zhangxiu'].indexOf(kin[id].nation) >= 0, `${id} 的勢力 ${kin[id].nation} 不在名冊表`);
    });

    suite.test('每一季扣掉城外的人：訪客池不含城外／他國人；本季街坊（各時段去重）＋訪客合計至少 4 位', () => {
        const out = cityOutsiderIds(world, table, [], kin);
        for (let season = 0; season < 12; season++) {
            const pick = pickStreetVisitorIds(pool, Array.from(out), season);
            assert.equals(0, pick.filter((id) => out.has(id)).length, `第 ${season} 季訪客含城外的人`);
            const residents = new Set<string>();
            for (let slot = 1; slot <= 7; slot++) townResidentsAt(slot, season).filter((r) => r.scene === 'mkt_street').forEach((r) => residents.add(r.id));
            assert.isTrue(residents.size + pick.length >= 4, `第 ${season} 季：街坊 ${residents.size}＋訪客 ${pick.length} 不到 4 位`);
        }
    });

    suite.test('訪客池為空時大街照常開、不報錯：訪客 0 位，街坊照常排', () => {
        for (let season = 0; season < 12; season++) {
            assert.equals(0, pickStreetVisitorIds([], [], season).length, `第 ${season} 季`);
            assert.equals(0, pickStreetVisitorIds(pool, pool, season).length, `第 ${season} 季（全部已擁有）`);
            for (let slot = 1; slot <= 7; slot++) {
                assert.isTrue(pickStreetResidents(slot, season, residentCrowdCap(390, 844)).length <= 4, `時段 ${slot}`);
            }
        }
    });

    suite.test('大廳走動：被俘、出使的不出現；全都不在時留主將', () => {
        const session = new GameSession();
        const roster = [
            { id: 'a', name: 'a', age: 20 }, { id: 'b', name: 'b', age: 20, captivity: { nationId: 'wei', sinceSeason: 0 } },
        ];
        (session as unknown as { _roster: { getAll(): unknown[] } })._roster.getAll = () => roster;
        assert.equals('a', session.hallCandidates().map((c) => c.id).join());
        (session as unknown as { _whereaboutsOfMember(): { away: boolean } })._whereaboutsOfMember = () => ({ away: true });
        assert.equals('a', session.hallCandidates().map((c) => c.id).join(), '全都不在：留一位沒被俘的');
    });

    suite.test('非洛陽開局（商人，揚州）：真的 GameSession，江東君臣一樣不在城裡', () => {
        const session = new GameSession();
        session.setPlayerOriginId('merchant');
        const out = cityOutsiderIds(session.rivals, table, session.heldPrisonerIds(), kin);
        for (const id of ['sun-lu-ban', 'sun-quan', 'zhou-yu', 'cao-cao', 'liu-bei', 'zhuge-liang']) assert.equals(true, out.has(id), id);
    });

    return suite;
}
