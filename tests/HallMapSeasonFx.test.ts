/**
 * HallMapSeasonFx.test.ts — 季度演出：事件總線每一種 kind 都有字章與效果
 */
import { assert, TestSuite } from './TestRunner';
import { WORLD_EVENT_KINDS } from '../assets/scripts/core/systems/RivalWorldEvents';
import { isWorldStageFx } from '../assets/scripts/core/systems/WorldStageKindStyle';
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

    suite.test('事件總線的每一種 kind（含天下大勢 12 種）都在 hall-map-events.json 有字章，且效果合法', () => {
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

    suite.test('行動方勢力的顏色帶成事件 fxColor（取自 worldMapColors）', () => {
        const catalog = loadCatalog();
        const events = mapSeasonEventsToHallMap([{ nationId: 'wu', kind: 'war' }], catalog, NAMES);
        assert.equals(catalog.worldMapColors!.wu, events[0].fxColor!);
    });

    suite.test('兩地端點：他國主動時從他國根據地指向玩家根據地；玩家主動時反過來', () => {
        const catalog = loadCatalog();
        const cat = { ...catalog, nationSeats: { wei: 'yan' }, playerSeat: 'jing' };
        const ai = mapSeasonEventsToHallMap([{ nationId: 'wei', kind: 'attack', source: 'ai' }], cat, NAMES)[0];
        assert.equals('yan', ai.fromProvinceId!);
        assert.equals('jing', ai.toProvinceId!);
        const pl = mapSeasonEventsToHallMap([{ nationId: 'wei', kind: 'campaign', source: 'player' }], cat, NAMES)[0];
        assert.equals('jing', pl.fromProvinceId!);
        assert.equals('yan', pl.toProvinceId!);
    });

    suite.test('沒設 playerSeat 時不給玩家那一端（事件照常產生）', () => {
        const catalog = loadCatalog();
        const cat = { ...catalog, nationSeats: { wei: 'yan' }, playerSeat: undefined };
        const ev = mapSeasonEventsToHallMap([{ nationId: 'wei', kind: 'attack', source: 'ai' }], cat, NAMES);
        assert.lengthEquals(1, ev);
        assert.equals(undefined, ev[0].toProvinceId);
    });

    suite.test('hall-map-events.json 不再寫死 playerSeat（改由 session 依出身帶入）', () => {
        const catalog = loadCatalog();
        assert.equals(undefined, catalog.playerSeat);
    });

    suite.test('六國新勢力在勢力圖演出有有效根據地與州色，事件能落到州', () => {
        const catalog = loadCatalog();
        const fs = require('fs') as typeof import('fs');
        const path = require('path') as typeof import('path');
        const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/hall-map/han13-provinces.json'), 'utf8')) as { provinces: { id: string }[] };
        for (const id of ['dongzhuo', 'sunjian', 'liubiao', 'gongsunzan', 'taoqian', 'kongrong']) {
            assert.isTrue(file.provinces.some((p) => p.id === catalog.nationSeats[id]), `${id} 根據地不是有效州`);
            assert.isTrue(/^#[0-9A-Fa-f]{6}$/.test(catalog.worldMapColors?.[id] ?? ''), `${id} 缺州色`);
            const ev = mapSeasonEventsToHallMap([{ nationId: id, kind: 'attack', source: 'ai' }], catalog, NAMES);
            assert.lengthEquals(1, ev);
            assert.equals(catalog.worldMapColors![id], ev[0].fxColor!);
        }
    });

    suite.test('session 依出身帶 playerSeat：玩家事件落在該州；預設荊州', () => {
        const catalog = loadCatalog();
        const withSeat = { ...catalog, playerSeat: 'jing' };
        const ev = mapSeasonEventsToHallMap([{ nationId: 'player', kind: 'attack', source: 'player' }], withSeat, NAMES);
        assert.lengthEquals(1, ev);
        assert.equals('jing', ev[0].provinceId);
    });

    suite.test('每一種 kind 經 mapper 都對應到自己的字章與效果，不掉到預設（天下大勢 12 種）', () => {
        const catalog = loadCatalog();
        const cat = { ...catalog, nationSeats: { wei: 'yan' } };
        const glyphs = new Set<string>();
        for (const kind of WORLD_EVENT_KINDS) {
            const [ev] = mapSeasonEventsToHallMap([{ nationId: 'wei', kind }], cat, NAMES);
            assert.isTrue(!!ev, `kind 沒有產生地圖事件: ${kind}`);
            assert.equals(catalog.eventKinds[kind].glyph, ev.glyph);
            assert.equals(catalog.eventKinds[kind].fx, ev.fx!, `kind 效果掉到預設: ${kind}`);
            assert.isTrue(isWorldStageFx(ev.fx), `效果不合法: ${kind}`);
            glyphs.add(ev.glyph);
        }
        assert.equals(WORLD_EVENT_KINDS.length, glyphs.size, '字章重複，有 kind 沒有獨立字章');
    });

    suite.test('天下大勢事件帶 regionId 與 targetNationId：州取 regionId，兩地線指向對象勢力（玩家用 playerSeat）', () => {
        const catalog = loadCatalog();
        const cat = { ...catalog, nationSeats: { wei: 'yan', wu: 'yang' }, playerSeat: 'jing' };
        const [toWu] = mapSeasonEventsToHallMap([{ nationId: 'wei', kind: 'summit', regionId: 'ji', targetNationId: 'wu' }], cat, NAMES);
        assert.equals('ji', toWu.provinceId);
        assert.equals('yan', toWu.fromProvinceId!);
        assert.equals('yang', toWu.toProvinceId!);
        const [toPlayer] = mapSeasonEventsToHallMap([{ nationId: 'nanman', kind: 'barbarian', targetNationId: 'player' }], { ...cat, nationSeats: { nanman: 'jiao' } }, NAMES);
        assert.equals('jing', toPlayer.toProvinceId!);
    });

    return suite;
}
