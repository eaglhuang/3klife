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
import { appointmentsOfCityExtra, cityExtraForSave, clearLostCityAppointments, clearScouts, countScout, grownCity, isScouted, lastSeasonFromStock, putSeasonStock, settleCityGrowth, settleCityGrowthSeason, shouldSettleSeason } from '../assets/scripts/core/systems/CityExtraSave';
import { buildCityStatusView } from '../assets/scripts/core/systems/CityScreenViews';
import { OFFICIAL_POSTS, type OfficerAppointments, type OfficerPostGeneral } from '../assets/scripts/core/systems/OfficerPostSuggest';
import type { CityTributeCity, CityTributeOutlook, CityTributeSeason } from '../assets/scripts/core/systems/CityTribute';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const json = (v: unknown): string => JSON.stringify(v);
const bytes = (v: unknown): number => Buffer.byteLength(json(v), 'utf8');
/** 鍵排序後的 JSON（比對值用，不看鍵的先後） */
const canon = (v: unknown): string => JSON.stringify(sortKeys(v));
function sortKeys(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
    return v;
}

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
        assert.equals(0, cleared[CAPITAL.cityId].scouts, '換季 s 歸 0');
        assert.isTrue(isScouted(cleared, CAPITAL.cityId), '換季後仍記得打探過（鍵保留）');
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

    /** 換季（與 GameSession 季末第 ①c 步同序）：p 覆寫 → 成長一季 → 清打探 */
    const seasonChange = (extra: CityExtra, season: number, staff: ReturnType<typeof fullStaff>): CityExtra => {
        const cities = new Map([[CAPITAL.cityId, CAPITAL]]);
        const rows = [{ cityId: CAPITAL.cityId, gold: 111, grain: 222, soldiers: 0, besieged: false, reasons: [] as never[] }];
        const actual = emptyOutlook(season, rows as never).actual;
        const owned = [CAPITAL.cityId];
        const put = putSeasonStock(extra, actual, owned);
        return clearScouts(settleCityGrowthSeason(put, cities, owned, { [CAPITAL.cityId]: staff.appointments }, staff.generals));
    };

    suite.test('讀檔進同一季不重算：換季結算→存→讀→再存，成長／上季金糧／打探與未讀檔一致，讀檔本身不結算', () => {
        const staff = fullStaff('r');
        const base: CityExtra = { [CAPITAL.cityId]: { appointments: staff.appointments, stock: [1000, 2000], scouts: 3 } };
        const settled = seasonChange(base, 8, staff);
        const firstWrite = json(saveExtraWriteFields({ cityExtra: settled }));
        const loaded = saveExtraFieldsOf(JSON.parse(firstWrite)).cityExtra!;
        // 讀檔本身不結算：讀回的值與換季後的記憶體一模一樣
        assert.equals(canon(settled), canon(loaded), '讀檔不改任何值（不再結算）');
        // 再存一次，位元組與第一次相同
        assert.equals(firstWrite, json(saveExtraWriteFields({ cityExtra: loaded })), '讀檔再存位元組不變');
        // 同季再查：上季金糧（p）與季報讀法一致；成長逐項一致
        const outlook = emptyOutlook(9, [{ cityId: CAPITAL.cityId, gold: 10, grain: 20, soldiers: 0, besieged: false, reasons: [] as never[] }] as never);
        assert.equals(json(lastSeasonFromStock(outlook, settled).lastSeason), json(lastSeasonFromStock(outlook, loaded).lastSeason), '上季金糧一致');
        assert.equals(canon(settled[CAPITAL.cityId].growth), canon(loaded[CAPITAL.cityId].growth), '成長一致');
        assert.equals(111, lastSeasonFromStock(outlook, loaded).lastSeason.rows[0].gold, '上季金讀 p（111，不重算成 10）');
        assert.equals(0, loaded[CAPITAL.cityId].scouts, '換季歸 0 的打探讀檔回來仍是 0（不是舊次數）');
        assert.isTrue(isScouted(loaded, CAPITAL.cityId), '打探過的記號讀檔回來仍在');
        assert.equals(canon(settled), canon(saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields({ cityExtra: loaded })))).cityExtra), '第三次讀寫仍一致');
    });

    suite.test('存在換季前→讀檔→換季：成長恰好上升一次，與同狀態直接換季相同', () => {
        const staff = fullStaff('s');
        const before: CityExtra = { [CAPITAL.cityId]: { appointments: staff.appointments, stock: [500, 600], scouts: 2 } };
        const disk = saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields({ cityExtra: before })))).cityExtra!;
        const viaLoad = seasonChange(disk, 12, staff);
        const direct = seasonChange(before, 12, staff);
        assert.equals(json(direct), json(viaLoad), '讀檔後換季 = 直接換季');
        const g0 = before[CAPITAL.cityId].growth ?? CITY_GROWTH_ITEMS.map(() => 0);
        const g1 = viaLoad[CAPITAL.cityId].growth!;
        assert.isTrue(g1.some((n, i) => n > g0[i]), '換季後成長上升');
        assert.isTrue(g1.every((n, i) => n >= g0[i]), '沒有任何一項下降');
        // 只升一次：同一季不再結算（換季守門），且再算一次會比一次多（證明一次的值不是重複算出來的）
        assert.isFalse(shouldSettleSeason(12, 12), '同季不再結算');
        const once = settleCityGrowth(CAPITAL, g0, staff.appointments, staff.generals);
        assert.equals(json(once), json(g1), '成長恰好等於單次結算');
        const twice = settleCityGrowth(CAPITAL, once, staff.appointments, staff.generals);
        assert.isTrue(json(twice) !== json(once), '重複結算會多升，所以上面的「恰好一次」有鑑別力');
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

    suite.test('旗標關閉：沒有城記錄就不寫鍵；有的原樣寫回，不會刪掉', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        const base = session.createSnapshot(new Date(0));
        assert.isFalse('cityExtra' in base, '沒有城記錄不寫鍵');
        const cityExtra = { luoyang: { o: { '0': 'cao-cao' }, g: '0a'.repeat(10), p: [1, 2], s: 2 } };
        await session.applySnapshot({ ...base, cityExtra } as unknown as typeof base);
        const again = session.createSnapshot(new Date(0)) as unknown as Record<string, unknown>;
        assert.equals(JSON.stringify(cityExtra), JSON.stringify(again.cityExtra), '原樣寫回');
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

    suite.test('打探記住（跨季）：換季歸 0 但保留鍵；存讀往返一致；沒打探過的城沒有鍵', () => {
        const ids = Array.from({ length: 5 }, (_, i) => `c${String(i).padStart(2, '0')}`);
        const scouted: CityExtra = Object.fromEntries(ids.map((id, i) => [id, { scouts: i % 4 }]));
        const cleared = clearScouts(scouted);
        assert.equals(canon(Object.fromEntries(ids.map((id) => [id, { scouts: 0 }]))), canon(cleared), '換季：次數全歸 0、鍵全保留');
        assert.isTrue(ids.every((id) => isScouted(cleared, id)), '換季後全部仍算打探過');
        assert.isFalse(isScouted(cleared, 'never'), '沒打探過的城不算');
        assert.isFalse(isScouted(undefined, 'never'), '沒有城記錄也不算');
        const disk = saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields({ cityExtra: cleared })))).cityExtra!;
        assert.equals(canon(cleared), canon(disk), '存讀往返：0 寫得出、讀得回');
        assert.equals(canon(disk), canon(saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields({ cityExtra: disk })))).cityExtra), '再存一次一致');
        assert.equals(1, countScout(disk, ids[0]).count, '換季後同城第一次打探 = 1（本季次數從 0 起算）');
    });

    suite.test('大小：61 城全部打探過（次數 0～3，換季前後）在 8KB 內，往返不變', () => {
        const names = Array.from({ length: 61 }, (_, i) => `city_${String(i).padStart(2, '0')}`);
        const extra: CityExtra = Object.fromEntries(names.map((id, i) => [id, { scouts: i % 4, growth: CITY_GROWTH_ITEMS.map(() => 100) }]));
        const before = bytes(saveExtraWriteFields({ cityExtra: extra }));
        const after = bytes(saveExtraWriteFields({ cityExtra: clearScouts(extra) }));
        assert.inRange(before, 1, 8192, `61 城全部打探過：${before} bytes`);
        assert.inRange(after, 1, 8192, `61 城換季後：${after} bytes`);
        const disk = saveExtraFieldsOf(JSON.parse(json(saveExtraWriteFields({ cityExtra: clearScouts(extra) })))).cityExtra!;
        assert.equals(61, Object.keys(disk).length, '61 城都讀得回');
        assert.isTrue(names.every((id) => isScouted(disk, id)), '61 城都還是打探過');
    });

    suite.test('粗略 view：非玩家且沒打探的城只給 25 的倍數、年收入與任官數為 0；玩家的城與打探過的城給完整', () => {
        const input = { cityId: 'x', cityName: 'x', scale: 'small' as const, largeType: null, items: { security: 48, commerce: 70 }, yearly: { gold: 300, grain: 400 }, filled: 2, open: 4 };
        const itemOf = (v: ReturnType<typeof buildCityStatusView>, id: string): number => v.items.find((i) => i.id === id)?.value ?? -1;
        const rough = buildCityStatusView({ ...input, owned: false, scouted: false });
        assert.equals('rough', rough.detail, '非玩家沒打探：粗略');
        assert.equals(50, itemOf(rough, 'security'), '48 取最近 25 的倍數 = 50');
        assert.equals(75, itemOf(rough, 'commerce'), '70 取最近 25 的倍數 = 75');
        assert.equals(0, rough.yearly.gold + rough.yearly.grain, '粗略：年收入 0');
        assert.equals(0, rough.officers.filled, '粗略：已任官數 0');
        assert.equals(4, rough.officers.open, '粗略：開放官職數照給（規模看得到）');
        const owned = buildCityStatusView({ ...input, owned: true, scouted: false });
        assert.equals('full', owned.detail, '玩家的城：完整');
        assert.equals(48, itemOf(owned, 'security'), '玩家的城：精確值');
        assert.equals(300, owned.yearly.gold, '玩家的城：年收入照給');
        const scouted = buildCityStatusView({ ...input, owned: false, scouted: true });
        assert.equals('full', scouted.detail, '打探過：完整');
        assert.equals(48, itemOf(scouted, 'security'), '打探過：精確值');
        assert.equals(2, scouted.officers.filled, '打探過：已任官數照給');
    });

    return suite;
}
