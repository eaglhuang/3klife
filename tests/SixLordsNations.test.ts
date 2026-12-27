/**
 * SixLordsNations.test.ts — 六位諸侯升格為正式勢力（董卓、孫堅、劉表、公孫瓚、陶謙、孔融，PROG-2-11335）
 * 驗收：NATION_DEFS 含六國、勢力圖根據地與州色齊全、個性在 nations（extraLords 不再含他們）、
 * 名冊齊全、舊存檔缺新國時補初值、天下大勢導演可選到他們。
 */
import { assert, TestSuite } from './TestRunner';
import { NATION_DEFS, createRivalWorld, normalizeRivalWorld, nationDef } from '../assets/scripts/core/systems/RivalNations';
import { directWorldStage, loadWorldStageData } from '../assets/scripts/core/systems/WorldStageDirector';

const SIX = ['dongzhuo', 'sunjian', 'liubiao', 'gongsunzan', 'taoqian', 'kongrong'];
const OLD_EIGHT = ['wei', 'shu', 'wu', 'lvbu', 'yuan', 'liuzhang', 'mateng', 'nanman'];

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

export function createSixLordsNationsSuite(): TestSuite {
    const suite = new TestSuite('SixLordsNations');
    const events = loadJson<{ nationSeats: Record<string, string>; worldMapColors: Record<string, string> }>('assets/resources/data/hall-map/hall-map-events.json');
    const provinces = loadJson<{ provinces: { id: string }[] }>('assets/resources/data/hall-map/han13-provinces.json').provinces;
    const personality = loadJson<{ nations: Record<string, unknown>; extraLords: Record<string, unknown>; nationProfileToArchetype: { nationProfile: string; nationIds: string[] }[] }>('assets/resources/data/world-stage/lord-personality.json');

    suite.test('NATION_DEFS 含舊八國與新六國，id 不重複', () => {
        const ids = NATION_DEFS.map((d) => d.id);
        assert.equals(new Set(ids).size, ids.length);
        for (const id of [...OLD_EIGHT, ...SIX]) assert.isTrue(ids.indexOf(id) >= 0, `缺 ${id}`);
        assert.equals(14, ids.length);
    });

    suite.test('六國君主、領地、兵力、邦交初值都有填，舊八國內容不變', () => {
        const wei = nationDef('wei')!;
        assert.equals(5, wei.territories);
        assert.equals(-30, wei.relation);
        for (const id of SIX) {
            const def = nationDef(id)!;
            assert.isTrue(def.territories >= 1 && def.troops > 0, `${id} 領地兵力`);
            assert.isTrue(def.relation >= -100 && def.relation <= 100, `${id} 邦交`);
        }
        assert.equals('dong-zhuo', nationDef('dongzhuo')!.leaderId);
        assert.isTrue(nationDef('dongzhuo')!.relation < 0, '董卓對玩家偏敵對');
    });

    suite.test('勢力圖：六國都有根據地（有效州）與州色；根據地盡量不與舊八國相同，重疊者為陶謙（徐州）與劉表（荊州，與玩家預設根據地同州）', () => {
        const provinceIds = new Set(provinces.map((p) => p.id));
        for (const id of SIX) {
            assert.isTrue(provinceIds.has(events.nationSeats[id]), `${id} 根據地不是有效州`);
            assert.isTrue(/^#[0-9A-Fa-f]{6}$/.test(events.worldMapColors[id] ?? ''), `${id} 缺州色`);
        }
        const oldSeats = new Set(OLD_EIGHT.map((id) => events.nationSeats[id]));
        const overlap = SIX.filter((id) => oldSeats.has(events.nationSeats[id]));
        assert.equals('taoqian', overlap.join(','), '與舊八國根據地重疊的新國');
    });

    suite.test('個性資料：六位在 nations，不再留在 extraLords；profile 對應 archetype 表一致', () => {
        for (const id of SIX) {
            assert.isTrue(!!personality.nations[id], `${id} 應在 nations`);
        }
        const extraKeys = Object.keys(personality.extraLords);
        for (const old of ['dong-zhuo', 'sun-jian', 'liu-biao', 'gongsun-zan', 'tao-qian', 'kong-rong']) {
            assert.isTrue(extraKeys.indexOf(old) < 0, `${old} 不該留在 extraLords`);
        }
        for (const def of NATION_DEFS) {
            const row = personality.nationProfileToArchetype.find((r) => r.nationProfile === def.profile)!;
            assert.isTrue(!!row && row.nationIds.indexOf(def.id) >= 0, `${def.id} 沒列在 ${def.profile} 的對照表`);
        }
    });

    suite.test('新遊戲的勢力世界含六國初值', () => {
        const world = createRivalWorld();
        assert.equals(14, world.nations.length);
        const liu = world.nations.find((n) => n.id === 'liubiao')!;
        assert.equals(nationDef('liubiao')!.relation, liu.relation);
        assert.equals(nationDef('liubiao')!.troops, liu.troops);
        assert.isFalse(liu.allied);
    });

    suite.test('舊存檔（只有舊八國）讀回時自動補上六國初值，舊八國的存檔值保留', () => {
        const old = createRivalWorld();
        const eightOnly = {
            nations: old.nations.filter((n) => OLD_EIGHT.indexOf(n.id) >= 0).map((n) => (n.id === 'wei' ? { ...n, relation: 55, troops: 1234 } : n)),
        };
        const loaded = normalizeRivalWorld(JSON.parse(JSON.stringify(eightOnly)));
        assert.equals(14, loaded.nations.length);
        const wei = loaded.nations.find((n) => n.id === 'wei')!;
        assert.equals(55, wei.relation);
        assert.equals(1234, wei.troops);
        for (const id of SIX) {
            const n = loaded.nations.find((x) => x.id === id)!;
            assert.equals(nationDef(id)!.relation, n.relation, `${id} 邦交補初值`);
            assert.equals(nationDef(id)!.troops, n.troops, `${id} 兵力補初值`);
        }
    });

    suite.test('存檔往返：新國被改過的邦交與兵力存讀後不變', () => {
        const base = createRivalWorld();
        const changed = { nations: base.nations.map((n) => (n.id === 'sunjian' ? { ...n, relation: 42, troops: 999, allied: true } : n)) };
        const loaded = normalizeRivalWorld(JSON.parse(JSON.stringify(changed)));
        const sun = loaded.nations.find((n) => n.id === 'sunjian')!;
        assert.equals(42, sun.relation);
        assert.equals(999, sun.troops);
        assert.isTrue(sun.allied);
    });

    suite.test('天下大勢導演能選到新六國當發動方（多季累計）', () => {
        const data = loadWorldStageData();
        const nationNames = Object.fromEntries(NATION_DEFS.map((d) => [d.id, d.name]));
        const seen = new Set<string>();
        const nations = createRivalWorld().nations;
        let save: ReturnType<typeof directWorldStage>['save'] | undefined;
        for (let season = 0; season < 40; season++) {
            const out = directWorldStage({ season, nations, nationNames, data, save, seed: 7 });
            save = out.save;
            for (const e of out.events) seen.add(e.nationId);
        }
        for (const id of SIX) assert.isTrue(seen.has(id), `${id} 40 季內沒被選到`);
    });

    return suite;
}
