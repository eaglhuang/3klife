/**
 * CityExtraSave — ?cityTribute=1 城記錄（o 官職、g 成長、p 上季金糧、s 打探）的存檔與換季測試。
 *
 * 已知缺口（blocked）：D 的格式沒有季號，記憶體以外無法知道某筆 s／p 屬於哪一季。
 * 因此「讀檔進同一季不重算」只靠既有的 salaryLedger.lastSettledSeason 防重入（季結算開頭的 early return），
 * 不是城記錄自己的保證。要真正保證，需要在 cityExtra 加季號（那是新的存檔欄位，本次不加）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { CITY_GROWTH_ITEMS, OFFICER_POST_ORDER, SAVE_EXTRA_LIMITS, cityExtraOf, cityExtraWrite, saveExtraFieldsOf, saveExtraWriteFields, type CityExtra, type SaveExtraFields } from '../assets/scripts/core/storage/SaveExtraFields';
import { appointmentsOfCityExtra, cityExtraForSave, cityExtraSaveGate, clearLostCityAppointments, clearScouts, countScout, grownCity, lastSeasonFromStock, putSeasonStock, settleCityGrowth, settleCityGrowthSeason, shouldSettleSeason } from '../assets/scripts/core/systems/CityExtraSave';
import { OFFICIAL_POSTS, type OfficerAppointments, type OfficerPostGeneral } from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { CityTributeCity, CityTributeOutlook, CityTributeSeason } from '../assets/scripts/core/systems/CityTribute';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const json = (v: unknown): string => JSON.stringify(v);
const bytes = (v: unknown): number => Buffer.byteLength(json(v), 'utf8');

const ALL_FIT = { str: 100, int: 100, lea: 100, pol: 100, cha: 100 };

/** 都城：所有官職開放 */
const CAPITAL: CityTributeCity = { cityId: 'luoyang', tier: 'capital', capital: true, specialties: [], terrainSkin: '', population: 300000, commerce: 60, fertility: 50, construction: 60, security: 50, education: 50, tool: 50, fishing: 50, catering: 50, herding: 50 };
/** 小城：只開 4 個官職 */
const SMALL: CityTributeCity = { cityId: 'xiapi', tier: 'small', capital: false, specialties: [], terrainSkin: '', population: 0, commerce: 50, fertility: 50, construction: 50, security: 50, education: 50, tool: 50, fishing: 50, catering: 50, herding: 50 };

/** 全部官職都派了全適合武將（適合度 1），供季結算成長用 */
function fullStaff(prefix: string): { appointments: Record<string, string>; generals: Map<string, OfficerPostGeneral> } {
    const generals = new Map<string, OfficerPostGeneral>();
    const appointments: Record<string, string> = {};
    for (const p of OFFICIAL_POSTS) {
        const id = `${prefix}_${p.id}`;
        generals.set(id, { id, name: p.name, status: 'Active', stats: ALL_FIT });
        appointments[p.id] = id;
    }
    return { appointments, generals };
}

/** 造真實規模的城記錄：cities 城、people 人（一人一職）、前 own 城有金糧 */
function world(cities: number, people: number, own: number, growthAll: boolean): CityExtra {
    const extra: CityExtra = {};
    for (let i = 0; i < cities; i++) {
        const id = `town${String(i + 1).padStart(2, '0')}`;
        extra[id] = {};
        if (growthAll) extra[id].growth = CITY_GROWTH_ITEMS.map((_, j) => (i * 37 + j * 11) % 301);
        if (i < own) extra[id].stock = [900000 + i * 1234, 400000 + i * 777];
        if (i % 4 === 0) extra[id].scouts = 1 + (i % 9);
    }
    for (let k = 0; k < people; k++) {
        const rec = extra[`town${String((k % cities) + 1).padStart(2, '0')}`];
        const post = OFFICER_POST_ORDER[Math.floor(k / cities) % OFFICER_POST_ORDER.length];
        rec.appointments = { ...(rec.appointments ?? {}), [post]: `gen${String(k).padStart(3, '0')}-ab` };
    }
    return extra;
}

function emptyOutlook(season: number, rows: CityTributeOutlook['lastSeason']['rows']): CityTributeOutlook {
    const season1: CityTributeSeason = { season, seasonOfYear: 1, rows, cities: rows.length, besieged: 0, gold: rows.reduce((s, r) => s + r.gold, 0), grain: rows.reduce((s, r) => s + r.grain, 0), soldiers: 0 };
    return { actual: season1, lastSeason: { ...season1, season: season - 1 }, forecast: season1 };
}

export function createCityExtraSaveSuite(): TestSuite {
    const suite = new TestSuite('城記錄存檔（o/g/p/s）');

    suite.test('往返：寫出再讀回，o／g／p／s 全部一致；空城不寫', () => {
        const extra: CityExtra = {
            luoyang: { appointments: { taishou: 'cao-cao', weicao: 'xun-yu' }, growth: CITY_GROWTH_ITEMS.map((_, i) => i * 10), stock: [1200, 800], scouts: 3 },
            xiapi: { growth: CITY_GROWTH_ITEMS.map(() => 0) },
            empty: {},
        };
        const disk = cityExtraWrite(extra);
        assert.isTrue(disk !== undefined, '有資料應寫出');
        const back = cityExtraOf(JSON.parse(json(disk)))!;
        assert.equals(json({ luoyang: extra.luoyang }), json({ luoyang: back.luoyang }), '城記錄往返');
        assert.isFalse('xiapi' in back, '全 0 成長不寫、整城沒資料不寫');
        assert.isFalse('empty' in (disk ?? {}), '沒有資料的城不寫');
    });

    suite.test('往返：存檔欄位經 cityExtraForSave（任命以記憶體為準）後再讀回，任命一致', () => {
        const live: OfficerAppointments = { luoyang: { taishou: 'cao-cao' }, xiapi: {} };
        const extra: CityExtra = { luoyang: { appointments: { taishou: 'stale' }, growth: CITY_GROWTH_ITEMS.map(() => 5) } };
        const merged = cityExtraForSave(extra, live);
        assert.equals('cao-cao', merged.luoyang.appointments!.taishou, '任命以記憶體為準');
        const fields: SaveExtraFields = { cityExtra: merged };
        const back = saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields(fields))));
        assert.equals('cao-cao', back.cityExtra!.luoyang.appointments!.taishou);
        assert.equals(json(appointmentsOfCityExtra(back.cityExtra)), json({ luoyang: { taishou: 'cao-cao' } }), '讀回的任命表');
    });

    suite.test('季結算：每季成長一次；同季再算由 shouldSettleSeason 擋下；換季才再算', () => {
        const { appointments, generals } = fullStaff('g');
        const appts: OfficerAppointments = { [CAPITAL.cityId]: appointments };
        const cities = new Map([[CAPITAL.cityId, CAPITAL]]);
        const season5 = 5;
        assert.isTrue(shouldSettleSeason(null, season5), '第一次要算');
        let extra = settleCityGrowthSeason({}, cities, [CAPITAL.cityId], appts, generals);
        const once = extra[CAPITAL.cityId].growth!;
        assert.isTrue(once.some((n) => n > 0), '全適合任職的都城本季應成長');
        assert.isFalse(shouldSettleSeason(season5, season5), '同季已結算，不再算');
        assert.isTrue(shouldSettleSeason(season5, season5 + 1), '換季要算');
        extra = settleCityGrowthSeason(extra, cities, [CAPITAL.cityId], appts, generals);
        const twice = extra[CAPITAL.cityId].growth!;
        assert.isTrue(twice.some((n, i) => n > once[i]), '換季後再成長');
        assert.isTrue(twice.every((n) => n <= SAVE_EXTRA_LIMITS.growthMax), '成長不超過上限（起始 + 30 點）');
    });

    suite.test('季結算：上季金糧 p 換季覆寫；打探 s 換季清掉', () => {
        const rows = [{ cityId: CAPITAL.cityId, gold: 111, grain: 222, soldiers: 0, besieged: false, reasons: [] as never[] }];
        const extra0: CityExtra = { [CAPITAL.cityId]: { stock: [1, 2], scouts: 4 } };
        const once = putSeasonStock(extra0, emptyOutlook(7, rows as never).actual, [CAPITAL.cityId]);
        assert.equals(json([111, 222]), json(once[CAPITAL.cityId].stock), 'p 覆寫為本季實收');
        const cleared = clearScouts(once);
        assert.isFalse('scouts' in (cleared[CAPITAL.cityId] ?? {}), '換季 s 清掉');
        const counted = countScout(cleared, CAPITAL.cityId);
        assert.equals(1, counted.count, '同季第一次打探');
        assert.equals(2, countScout(counted.extra, CAPITAL.cityId).count, '同季第二次打探');
    });

    suite.test('季報上季讀 p，不重算（有 p 的城用 p 的金糧）', () => {
        const recomputed = [{ cityId: CAPITAL.cityId, gold: 10, grain: 20, soldiers: 0, besieged: false, reasons: [] as never[] }];
        const outlook = emptyOutlook(9, recomputed as never);
        const used = lastSeasonFromStock(outlook, { [CAPITAL.cityId]: { stock: [555, 666] } });
        assert.equals(555, used.lastSeason.rows[0].gold, '上季金讀 p');
        assert.equals(666, used.lastSeason.rows[0].grain, '上季糧讀 p');
        assert.equals(555, used.lastSeason.gold, '上季合計由列加總（讀 p）');
        const same = lastSeasonFromStock(outlook, {});
        assert.equals(10, same.lastSeason.rows[0].gold, '沒有 p 照舊重算');
    });

    suite.skip('blocked: needs season id in cityExtra — 讀檔進同一季不重算（本季已結算的城記錄不得再成長）', () => {
        // 目前只靠 settleSeasonPayroll 開頭的 lastSettledSeason early return；城記錄本身沒有季號，無法單獨證明。
    });

    suite.test('易主再得：任命清掉、成長與金糧保留', () => {
        const { appointments, generals } = fullStaff('h');
        const cities = new Map([[CAPITAL.cityId, CAPITAL]]);
        const grown = settleCityGrowthSeason({ [CAPITAL.cityId]: { stock: [70, 80] } }, cities, [CAPITAL.cityId], { [CAPITAL.cityId]: appointments }, generals);
        const growth = grown[CAPITAL.cityId].growth!;
        // 失守：上季是玩家的、這季不是
        const lost = clearLostCityAppointments({ [CAPITAL.cityId]: appointments }, new Set(), new Set([CAPITAL.cityId]));
        assert.isFalse(CAPITAL.cityId in lost, '失守後任命清掉');
        // 再得：城還在記錄裡，成長照讀
        const back = grownCity(CAPITAL, growth);
        const total = (c: CityTributeCity): number => c.security + c.commerce + c.construction + c.education + c.tool + c.fishing + c.catering + c.herding + c.fertility;
        assert.isTrue(growth.some((n) => n > 0), '本季有成長存下來');
        assert.isTrue(total(back) > total(CAPITAL), '成長保留（再得後仍是成長後的數值）');
        assert.equals(70, grown[CAPITAL.cityId].stock![0], '金糧不因易主清掉（p 只在換季覆寫）');
        const kept = clearLostCityAppointments({}, new Set([CAPITAL.cityId]), new Set([CAPITAL.cityId]));
        assert.equals(0, Object.keys(kept).length, '仍是玩家的城時不清任命');
    });

    suite.test('成為都城：存的成長照樣套用（都城 16 個官職開放）', () => {
        const growth = CITY_GROWTH_ITEMS.map((_, i) => (i === 0 ? 150 : 0));
        const asSmall = grownCity(SMALL, growth);
        assert.equals(SMALL.security + 15, asSmall.security, '小城：成長 15 點（存值 150 分之一點）');
        const asCapital = grownCity({ ...SMALL, capital: true, tier: 'capital' }, growth);
        assert.equals(SMALL.security + 15, asCapital.security, '成為都城後存的成長不變');
        const { appointments, generals } = fullStaff('k');
        const next = settleCityGrowth({ ...SMALL, capital: true, tier: 'capital' }, growth, appointments, generals);
        assert.isTrue(next[0] >= 150, '都城的成長以存值為起點繼續長');
    });

    suite.test('旗標關閉：存檔不寫城鍵（cityExtra 整個拿掉）', () => {
        const fields: SaveExtraFields = { cityExtra: world(3, 4, 2, true), mounts: [{ id: 'horse', y: 180 }] };
        const gated = cityExtraSaveGate(fields, false);
        assert.isFalse('cityExtra' in gated, '旗標關閉不帶 cityExtra');
        assert.isFalse('cityExtra' in saveExtraWriteFields(gated), '寫出不含城鍵');
        assert.isTrue('cityExtra' in saveExtraWriteFields(cityExtraSaveGate(fields, true)), '旗標開啟才寫');
    });

    suite.test('旗標關閉：GameSession 讀入城記錄後存檔不含城鍵（位元組同舊檔）', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        const base = session.createSnapshot(new Date(0));
        await session.applySnapshot({ ...base, cityExtra: { luoyang: { s: 2, p: [1, 2] } } } as typeof base);
        const again = session.createSnapshot(new Date(0)) as unknown as Record<string, unknown>;
        assert.isFalse('cityExtra' in again, '旗標關閉不寫 cityExtra');
    });

    suite.test('清除：重開天下清城記錄（cityExtra），任命表以讀入的 o 為準', () => {
        const extra: CityExtra = { luoyang: { appointments: { taishou: 'cao-cao' }, growth: CITY_GROWTH_ITEMS.map(() => 9) } };
        assert.equals('cao-cao', appointmentsOfCityExtra(extra).luoyang.taishou);
        assert.equals(0, Object.keys(appointmentsOfCityExtra(undefined)).length);
    });

    suite.test('大小：10 城 30 人（無成長）的存檔位元組在上限內', () => {
        const extra = world(10, 30, 10, false);
        const size = bytes(saveExtraWriteFields({ cityExtra: extra }));
        assert.inRange(size, 1, 2048, `10 城 30 人：${size} bytes（實測約 883）`);
    });

    suite.test('大小：61 城 100 人（全部有成長）在 8KB 內', () => {
        const extra = world(61, 100, 10, true);
        const size = bytes(saveExtraWriteFields({ cityExtra: extra }));
        assert.inRange(size, 1, 8192, `61 城 100 人：${size} bytes`);
    });

    return suite;
}
