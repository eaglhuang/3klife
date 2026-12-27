/**
 * HallMapPlayerSeat.test.ts — 玩家勢力圖根據地依開局出身決定（PROG-2-11335，使用者 2026-12-09 裁定）
 * 驗收：未選出身預設荊州；各出身對到有效州；玩家根據地在州歸屬與事件落點都生效；存讀往返。
 */
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { assert, TestSuite } from './TestRunner';
import { PLAYER_ORIGIN_SEATS, normalizePlayerOriginSeatTable, playerSeatForOrigin } from '../assets/scripts/core/systems/HallMapPlayerSeat';
import { allocateHallMapOwnership, PLAYER_OWNER_ID, type HallMapGeometry } from '../assets/scripts/core/systems/HallMapOwnership';
import { mapSeasonEventsToHallMap, type HallMapEventCatalog } from '../assets/scripts/core/systems/HallMapEventMapper';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

export function createHallMapPlayerSeatSuite(): TestSuite {
    const suite = new TestSuite('HallMapPlayerSeat');
    const provinceFile = loadJson<{ provinces: { id: string; centroid?: number[] }[] }>('assets/resources/data/hall-map/han13-provinces.json');
    const catalog = loadJson<HallMapEventCatalog>('assets/resources/data/hall-map/hall-map-events.json');
    const provinceIds = new Set(provinceFile.provinces.map((p) => p.id));
    const geometry: HallMapGeometry = {
        provinces: provinceFile.provinces.filter((p) => Array.isArray(p.centroid)).map((p) => ({ id: p.id, centroid: p.centroid! })),
        seats: catalog.nationSeats,
    };
    const holders = [...NATION_DEFS.map((d) => ({ id: d.id, territories: d.territories })), { id: PLAYER_OWNER_ID, territories: 3 }];

    suite.test('沒選出身預設荊州；表內出身查得到；表外出身退回預設', () => {
        assert.equals('jing', PLAYER_ORIGIN_SEATS.defaultSeat);
        assert.equals('jing', playerSeatForOrigin(null));
        assert.equals('jing', playerSeatForOrigin(undefined));
        assert.equals('jing', playerSeatForOrigin('no-such-origin'));
        assert.equals(PLAYER_ORIGIN_SEATS.origins.merchant, playerSeatForOrigin('merchant'));
        assert.isTrue(PLAYER_ORIGIN_SEATS.origins.merchant !== 'jing', '商人不在荊州，才看得出依出身決定');
    });

    suite.test('對照表：預設與 12 種出身的州都是有效州', () => {
        assert.isTrue(provinceIds.has(PLAYER_ORIGIN_SEATS.defaultSeat));
        assert.equals(12, Object.keys(PLAYER_ORIGIN_SEATS.origins).length);
        for (const [origin, seat] of Object.entries(PLAYER_ORIGIN_SEATS.origins)) assert.isTrue(provinceIds.has(seat), `${origin} → ${seat}`);
    });

    suite.test('州表與對照不同步時退回預設；壞資料不丟錯', () => {
        assert.equals('jing', playerSeatForOrigin('merchant', { defaultSeat: 'jing', origins: { merchant: 'nowhere' } }, provinceIds));
        const t = normalizePlayerOriginSeatTable({ origins: { a: 1, b: 'yi' } });
        assert.equals('jing', t.defaultSeat);
        assert.equals('yi', t.origins.b);
        assert.isTrue(t.origins.a === undefined);
        assert.equals('jing', normalizePlayerOriginSeatTable(null).defaultSeat);
    });

    suite.test('州歸屬：玩家依出身取得自己的根據地州，與勢力同州時玩家優先', () => {
        for (const origin of ['merchant', 'gentry', 'healer', null] as Array<string | null>) {
            const seat = playerSeatForOrigin(origin);
            const owners = allocateHallMapOwnership(holders, { ...geometry, seats: { ...geometry.seats, [PLAYER_OWNER_ID]: seat } });
            assert.equals(PLAYER_OWNER_ID, owners[seat], `${origin ?? '未選'} 的根據地 ${seat} 歸玩家`);
            assert.equals(provinceFile.provinces.length, Object.keys(owners).length, '州數守恆');
        }
    });

    suite.test('玩家事件落在玩家根據地；沒給 playerSeat 就略過', () => {
        const names = { nationName: () => '玩家', provinceName: (id: string) => id };
        const withSeat = mapSeasonEventsToHallMap([{ nationId: PLAYER_OWNER_ID, kind: 'attack' }], { ...catalog, playerSeat: 'yang' }, names);
        assert.lengthEquals(1, withSeat);
        assert.equals('yang', withSeat[0].provinceId);
        assert.lengthEquals(0, mapSeasonEventsToHallMap([{ nationId: PLAYER_OWNER_ID, kind: 'attack' }], catalog, names));
    });

    suite.test('GameSession：出身存讀往返，未選為預設荊州，hallMapOwners 跟著出身', async () => {
        // 關著才成立：開著時荊州城主由天下表決定，不是玩家預設占位
        setWorldTableOnForTest(false);
        try {
        const make = (): GameSession => {
            services().initialize();
            const s = new GameSession(5);
            s.setRosterStore(new InMemoryRosterStore([]));
            s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
            s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
            s.setAutoSave(false);
            s.startNewGame(5);
            s.setHallMapGeometry(geometry);
            return s;
        };
        const s = make();
        assert.equals(null, s.playerOriginId);
        assert.equals('jing', s.playerHallMapSeat);
        assert.equals(PLAYER_OWNER_ID, s.hallMapOwners.jing, '未選出身：玩家占荊州');
        s.setPlayerOriginId('merchant');
        assert.equals(PLAYER_ORIGIN_SEATS.origins.merchant, s.playerHallMapSeat);
        assert.equals(PLAYER_OWNER_ID, s.hallMapOwners[PLAYER_ORIGIN_SEATS.origins.merchant]);
        const snap = JSON.parse(JSON.stringify(s.createSnapshot()));
        assert.equals('merchant', snap.playerOriginId);
        const t = make();
        await t.applySnapshot(snap);
        assert.equals('merchant', t.playerOriginId);
        // 舊存檔沒有這個欄位：讀回為未選
        delete snap.playerOriginId;
        await t.applySnapshot(snap);
        assert.equals(null, t.playerOriginId);
        assert.equals('jing', t.playerHallMapSeat);
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}
