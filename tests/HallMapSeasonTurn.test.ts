/**
 * HallMapSeasonTurn.test.ts — 他國季事件轉成大廳勢力圖聚焦序列（UI-2-0151）
 */
import { assert, TestSuite } from './TestRunner';
import { nationDef } from '../assets/scripts/core/systems/RivalNations';
import type { HallMapEventCatalog } from '../assets/scripts/core/systems/HallMapEventMapper';
import type { HallMapLayout } from '../assets/scripts/core/systems/HallMapFocusPlanner';
import { buildHallMapTurnSteps, hallMapEventsOf, hasHallMapFocus, type HallMapProvinceSource } from '../assets/scripts/core/systems/HallMapSeasonTurn';
import { battleWorldEvents, createWorldEventQueue, drainWorldEvents, enqueueWorldEvents } from '../assets/scripts/core/systems/RivalWorldEvents';
import { cityEventIdsOf } from '../assets/scripts/core/world/CityEventMarks';
import type { AutoBattleResult } from '../assets/scripts/core/systems/RivalNations';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

const CONFIG = {
    layout: loadJson<HallMapLayout>('assets/resources/data/hall-map/hall-map-layout.json'),
    catalog: loadJson<HallMapEventCatalog>('assets/resources/data/hall-map/hall-map-events.json'),
    provinces: loadJson<{ provinces: HallMapProvinceSource[] }>('assets/resources/data/hall-map/han13-provinces.json').provinces,
    nationName: (id: string) => nationDef(id)?.name,
};

export function createHallMapSeasonTurnSuite(): TestSuite {
    const suite = new TestSuite('HallMapSeasonTurn');

    suite.test('魏國來犯：聚焦魏國根據地，標籤帶勢力名，最後回到 mini', () => {
        const steps = buildHallMapTurnSteps([{ nationId: 'wei', kind: 'attack' }], CONFIG);
        assert.isTrue(hasHallMapFocus(steps));
        const focus = steps.find((s) => s.mode === 'focus');
        assert.equals(focus!.focus!.provinceId, CONFIG.catalog.nationSeats.wei);
        assert.contains(focus!.event!.label, nationDef('wei')!.name);
        assert.equals(steps[steps.length - 1].mode, 'mini');
    });

    suite.test('沒有可播事件時只有 mini，不需要播', () => {
        const steps = buildHallMapTurnSteps([{ nationId: 'nobody', kind: 'attack' }], CONFIG);
        assert.isFalse(hasHallMapFocus(steps));
        assert.isFalse(hasHallMapFocus(buildHallMapTurnSteps([], CONFIG)));
    });

    // PROG-2-12560：真實戰鬥事件 → 季事件總線 → 大地圖城旁標記（不注入）
    const PLAYER_CATALOG = { ...CONFIG.catalog, playerSeat: 'player-seat-province' };
    const capitalOf = (p: string): string | null => `CAP_${p}`;
    const battle = (win: boolean): AutoBattleResult => ({ win, territoryGained: false } as unknown as AutoBattleResult);
    const cityMarksOf = (inputs: ReturnType<typeof battleWorldEvents>, cfg = CONFIG): string[] => {
        const queued = enqueueWorldEvents(createWorldEventQueue(), inputs);
        const drained = drainWorldEvents(queued).events;
        return cityEventIdsOf(hallMapEventsOf(drained, { ...cfg, catalog: PLAYER_CATALOG }), capitalOf);
    };

    suite.test('AI 來犯帶城 id：來犯城與我方被攻城都標城，不退回首府', () => {
        const inputs = battleWorldEvents({ season: 1, source: 'ai', nationId: 'wei', nationName: '魏', battle: battle(false), targetTerritories: 0, cities: { fromCityId: 'wei-city-7', toCityId: 'player-city-3' } });
        const ids = cityMarksOf(inputs);
        assert.isTrue(ids.includes('wei-city-7'));
        assert.isTrue(ids.includes('player-city-3'));
        assert.isFalse(ids.includes(`CAP_${CONFIG.catalog.nationSeats.wei}`));
    });

    suite.test('AI 來犯沒帶城 id：退回勢力首府與我方首府（舊行為不變）', () => {
        const inputs = battleWorldEvents({ season: 1, source: 'ai', nationId: 'wei', nationName: '魏', battle: battle(true), targetTerritories: 0 });
        const ids = cityMarksOf(inputs);
        assert.isTrue(ids.includes(`CAP_${CONFIG.catalog.nationSeats.wei}`));
        assert.isTrue(ids.includes('CAP_player-seat-province'));
    });

    suite.test('城 id 不改事件形狀：沒給 cities 時輸入與舊版相同（無城欄位）', () => {
        const inputs = battleWorldEvents({ season: 1, source: 'ai', nationId: 'wei', nationName: '魏', battle: battle(true), targetTerritories: 0 });
        assert.isTrue(inputs.every((e) => e.fromCityId === undefined && e.toCityId === undefined));
    });

    return suite;
}
