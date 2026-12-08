/**
 * HallMapSeasonFx.test.ts — 季度演出：事件總線每一種 kind 都有字章與效果；顏色工具
 */
import { assert, TestSuite } from './TestRunner';
import { WORLD_EVENT_KINDS } from '../assets/scripts/core/systems/RivalWorldEvents';
import { isWorldStageFx, worldStageHexRgb } from '../assets/scripts/core/systems/WorldStageKindStyle';
import type { HallMapEventCatalog } from '../assets/scripts/core/systems/HallMapEventMapper';
import { mapSeasonEventsToHallMap } from '../assets/scripts/core/systems/HallMapEventMapper';

function loadCatalog(): HallMapEventCatalog {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/hall-map/hall-map-events.json'), 'utf8')) as HallMapEventCatalog;
}

const NAMES = {
    nationName: (id: string) => id,
    provinceName: (id: string) => id,
};

export function createHallMapSeasonFxSuite(): TestSuite {
    const suite = new TestSuite('HallMapSeasonFx');

    suite.test('事件總線的 10 種 kind 都在 hall-map-events.json 有字章，且效果合法', () => {
        const catalog = loadCatalog();
        for (const kind of WORLD_EVENT_KINDS) {
            const style = catalog.eventKinds[kind] as { glyph?: string; fx?: string } | undefined;
            assert.isTrue(!!style, `缺少 kind: ${kind}`);
            assert.isTrue(!!style!.glyph && style!.glyph!.length === 1, `字章須為單字: ${kind}`);
            assert.isTrue(isWorldStageFx(style!.fx), `效果不合法: ${kind} -> ${style!.fx}`);
        }
    });

    suite.test('季事件經 mapper 轉成地圖事件時帶上 fx（征戰用 clash，結盟用 link）', () => {
        const catalog = loadCatalog();
        const events = mapSeasonEventsToHallMap(
            [{ nationId: 'wei', kind: 'war' }, { nationId: 'shu', kind: 'alliance' }],
            { ...catalog, nationSeats: { wei: 'yan', shu: 'xu' } },
            NAMES,
        );
        assert.equals('clash', events[0].fx!);
        assert.equals('link', events[1].fx!);
    });

    suite.test('沒有 fx 的 kind 仍會產生字章事件（fx 欄位省略）', () => {
        const catalog = loadCatalog();
        const cat = {
            ...catalog,
            nationSeats: { wei: 'yan' },
            eventKinds: { plain: { glyph: '平', label: '{nation}' } },
        };
        const events = mapSeasonEventsToHallMap([{ nationId: 'wei', kind: 'plain' }], cat, NAMES);
        assert.lengthEquals(1, events);
        assert.equals(undefined, events[0].fx);
    });

    suite.test('hex 顏色解析：#RRGGBB 正確，格式錯誤退回白色', () => {
        const c = worldStageHexRgb('#C0392B');
        assert.equals(0xc0, c.r);
        assert.equals(0x39, c.g);
        assert.equals(0x2b, c.b);
        assert.equals(255, worldStageHexRgb('oops').r);
    });

    return suite;
}
