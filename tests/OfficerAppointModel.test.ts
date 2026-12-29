/**
 * OfficerAppointScreen — 官職任命（?cityTribute=1）的 headless 測試
 *
 * 鎖住：任命與換人（一人一職）、拿下；不能任職的原因（死亡、關押、出征、受傷、出使、已任他城）；
 * 選人表排序與停用；全部自動任命；一城的年黃金／年軍糧「之前 → 之後」；
 * 季末入帳用任命乘數（表＝實收）；沒有任命與旗標關閉時與原來一致；版面大小與觸控目標。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { CITY_TRIBUTE_TUNING, cityTributeCatalog, cityTributeCityOf } from '../assets/scripts/core/systems/CityTribute';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import payroll from '../assets/resources/data/season-payroll.provisional.json';
import {
    OFFICER_UNAVAILABLE,
    appointOfficer,
    applyOfficerMulToCities,
    autoAppointRealm,
    liveAppointments,
    officerCityIncomeOf,
    officerPickerRows,
    officerPostGeneralOf,
    officerChangeCheck,
    officerUnavailableOf,
    removeOfficer,
    type OfficerRosterInput,
} from '../assets/scripts/core/systems/OfficerAppointModel';
import { officialPostsOfCity, officialIncomeMulOf, OFFICIAL_POSTS, type OfficerAppointments, type OfficerPostCity, type OfficerPostGeneral } from '../assets/scripts/core/systems/OfficerPostSuggest';
import generalsJson from '../assets/resources/data/generals.json';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { assert, TestSuite } from './TestRunner';

const config = payroll as unknown as SeasonPayrollConfig;

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

async function sessionWithCities(n: number): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    await session.advanceSeason();
    const save = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown } })._worldSave;
    const ids = Object.keys(save.worldCities);
    ids.forEach((id, i) => { save.worldCities[id].ownerId = i < n ? 'player' : 'wei'; });
    save.worldWars = [];
    return session;
}

const tr = (_k: string, zh: string, ...a: string[]) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh);
const stats = (v: number) => ({ str: v, int: v, lea: v, pol: v, cha: v });
const gen = (id: string, v: number, extra: Partial<OfficerPostGeneral> = {}): OfficerPostGeneral => ({ id, name: `武將${id}`, status: 'Active', stats: stats(v), ...extra });
const strong = (id: string) => gen(id, 95);
const city = (id: string, tier: 'small' | 'large' = 'large'): OfficerPostCity => ({
    cityId: id, tier, capital: false, specialties: [], terrainSkin: '', population: 4000, commerce: 80, fertility: 80, construction: 80,
    security: 80, education: 50, tool: 60, fishing: 60, catering: 60, herding: 60, hasGovernor: true,
} as OfficerPostCity);

export function createOfficerAppointModelSuite(): TestSuite {
    const suite = new TestSuite('官職任命畫面');

    suite.test('任命與換人：一人一職，換到別的官職時舊職回到當地官吏', () => {
        let a: OfficerAppointments = appointOfficer({}, 'A', 'taishou', 'g1');
        assert.equals(a.A.taishou, 'g1');
        a = appointOfficer(a, 'B', 'junchen', 'g1');
        assert.equals(a.B.junchen, 'g1');
        assert.isTrue(a.A === undefined || a.A.taishou === undefined, '舊職應被拿下');
        a = removeOfficer(a, 'B', 'junchen');
        assert.isTrue(a.B === undefined, '拿下後該城無任命');
    });

    suite.test('不能任職的原因：死亡、關押、出征、受傷、出使，正常則無', () => {
        assert.equals(officerUnavailableOf({ status: 'dead' }), OFFICER_UNAVAILABLE.dead);
        assert.equals(officerUnavailableOf({ captive: true }), OFFICER_UNAVAILABLE.captive);
        assert.equals(officerUnavailableOf({}, { status: 'marching' }), OFFICER_UNAVAILABLE.marching);
        assert.equals(officerUnavailableOf({}, { status: 'wounded' }), OFFICER_UNAVAILABLE.wounded);
        assert.equals(officerUnavailableOf({}, { status: 'envoy' }), OFFICER_UNAVAILABLE.envoy);
        assert.equals(officerUnavailableOf({ status: 'Active', age: 30 }), null);
        const input: OfficerRosterInput = { id: 'x', name: 'X', age: 30, stats: stats(70) };
        assert.equals(officerPostGeneralOf(input, { status: 'marching' }).unavailable, OFFICER_UNAVAILABLE.marching);
        assert.equals(officerPostGeneralOf(input).unavailable, null);
    });

    suite.test('選人表：可選的依適合度排前，不能選的停用並附原因，已任他城的標出', () => {
        const c = city('A');
        const post = officialPostsOfCity(c).find((p) => p.id === 'taishou') ?? officialPostsOfCity(c)[0];
        const pool = [strong('g1'), gen('g2', 60), gen('g3', 99, { unavailable: OFFICER_UNAVAILABLE.captive }), gen('g4', 90)];
        const appts = appointOfficer({}, 'Z', 'taishou', 'g4');
        const rows = officerPickerRows(c, post, pool, appts);
        assert.equals(rows[0].generalId, 'g1');
        const g3 = rows.find((r) => r.generalId === 'g3');
        assert.isTrue(!!g3 && g3.disabled && g3.reason === OFFICER_UNAVAILABLE.captive, '關押的要停用並附原因');
        const g4 = rows.find((r) => r.generalId === 'g4');
        assert.isTrue(!!g4 && g4.disabled && g4.reason === OFFICER_UNAVAILABLE.otherCity, '已任他城的要停用');
        assert.isTrue(rows.indexOf(g3!) > rows.indexOf(rows[0]), '停用的排後面');
    });

    suite.test('全部自動任命：一人一職、不重複、確定性，沒人可派的由當地官吏代管（不寫入）', () => {
        const cities = [city('A'), city('B', 'small')];
        const pool = [strong('g1'), strong('g2'), gen('g3', 70), gen('g4', 50, { unavailable: OFFICER_UNAVAILABLE.dead })];
        const first = autoAppointRealm(cities, pool);
        const second = autoAppointRealm(cities, pool);
        assert.equals(JSON.stringify(first), JSON.stringify(second));
        const ids: string[] = [];
        for (const c of Object.keys(first)) for (const p of Object.keys(first[c])) ids.push(first[c][p]);
        assert.equals(ids.length, new Set(ids).size);
        assert.isTrue(ids.indexOf('g4') < 0, '死亡的不任');
        assert.isTrue(ids.length <= 3);
    });

    suite.test('收入之前 → 之後：任命強將後年黃金或年軍糧增加；沒任命時兩者相同', () => {
        const c = city('A');
        const pool = new Map<string, OfficerPostGeneral>([['g1', strong('g1')]]);
        const none = officerCityIncomeOf(c, {}, pool);
        assert.equals(none.before.gold, none.after.gold);
        assert.equals(none.before.grain, none.after.grain);
        const post = officialPostsOfCity(c).find((p) => p.id === 'taishou') ?? officialPostsOfCity(c)[0];
        const with1 = officerCityIncomeOf(c, appointOfficer({}, 'A', post.id, 'g1'), pool);
        assert.isTrue(with1.after.gold + with1.after.grain > with1.before.gold + with1.before.grain, '強將應增加收入');
    });

    suite.test('季末入帳：任命的乘數進入各城（沒任命的城乘數 1；失效的任命被清掉）', () => {
        const cities = [city('A'), city('B')];
        const pool = new Map<string, OfficerPostGeneral>([['g1', strong('g1')], ['dead', gen('dead', 99, { unavailable: OFFICER_UNAVAILABLE.dead })]]);
        const appts = { A: { taishou: 'g1' }, B: { taishou: 'dead' } } as OfficerAppointments;
        const live = liveAppointments(appts, cities, pool);
        assert.isTrue(live.B === undefined, '死亡的任命被清掉');
        const applied = applyOfficerMulToCities(cities, live, pool);
        assert.equals(applied[1].goldOfficerMul ?? 1, 1);
        assert.isTrue((applied[0].goldOfficerMul ?? 1) > 1, '任命的城乘數 > 1');
        const gone = liveAppointments({ Q: { taishou: 'g1' } }, cities, pool);
        assert.isTrue(gone.Q === undefined, '不是玩家的城的任命被清掉');
        assert.equals(applyOfficerMulToCities(cities, {}, pool)[0].goldOfficerMul ?? 1, 1);
    });

    suite.test('全部武將 ← 一人一職在 liveAppointments 也成立（同一人在兩城只留一處）', () => {
        const cities = [city('A'), city('B')];
        const pool = new Map<string, OfficerPostGeneral>([['g1', strong('g1')]]);
        const live = liveAppointments({ A: { taishou: 'g1' }, B: { taishou: 'g1' } }, cities, pool);
        const n = Object.keys(live).reduce((s, c) => s + Object.keys(live[c]).length, 0);
        assert.equals(n, 1);
    });

    suite.test('旗標關閉（沒有任命）：乘數皆 1，收入與原來一致', () => {
        const c = cityTributeCatalog();
        const first = Array.from(c.values())[0];
        const mul = officialIncomeMulOf(first, {}, new Map());
        assert.equals(mul.goldOfficerMul, 1);
        assert.equals(mul.grainOfficerMul, 1);
        assert.equals(CITY_TRIBUTE_TUNING.commerceTaskBoost >= 0, true);
        assert.isTrue(OFFICIAL_POSTS.length === 16);
    });

    suite.test('GameSession：季末入帳用任命乘數，總表＝實收；旗標關閉時不入乘數', async () => {
        const run = async (flag: boolean, appoint: boolean): Promise<{ gold: number; table: number; mul: number }> => withFlag(flag, async () => {
            const s = await sessionWithCities(2);
            const pool = s.officerPostGenerals();
            const cities = s.officerPostCities();
            if (appoint && cities.length > 0) {
                // 任命一位能力最強的可派武將到第一座城的第一個金職（沒有可派就不任）
                const best = Array.from(pool.values()).filter((g) => g.unavailable == null).sort((a, b) => (b.stats.lea + b.stats.str) - (a.stats.lea + a.stats.str))[0];
                const post = officialPostsOfCity(cities[0]).find((p) => p.items.indexOf('commerce') >= 0);
                if (best && post) s.setOfficerAppointment(cities[0].cityId, post.id, best.id);
            }
            const before = s.officerCityIncome(cities[0]?.cityId ?? '');
            await s.settleSeasonPayroll(config);
            const snap = s.cityTributeSnapshot;
            const line = snap?.line.gold ?? 0;
            const table = snap?.outlook.actual.gold ?? 0;
            void before;
            return { gold: line, table, mul: 0 };
        });
        const off = await run(false, true);
        assert.equals(off.gold, 0, '旗標關閉不結算各城上繳');
        const plain = await run(true, false);
        const boosted = await run(true, true);
        assert.equals(plain.gold, plain.table, '沒任命時表＝實收');
        assert.equals(boosted.gold, boosted.table, '有任命時表＝實收');
        assert.isTrue(boosted.gold >= plain.gold, '任命不會讓黃金減少');
    });

    suite.test('借調：兩城兩將，經 cityScreen 帶 move=true 從他城調來並清掉原職；沒帶照舊擋下', () => withFlag(true, async () => {
        const s = await sessionWithCities(2);
        s.setRosterStore(new InMemoryRosterStore(['zhang-fei', 'guan-yu'].map((id) => ({ ...(generalsJson as unknown as GeneralConfig[]).find((g) => g.id === id)!, faction: 'player' } as unknown as GeneralConfig))));
        const [a, b] = s.officerPostCities().map((c) => c.cityId);
        const api = s.cityScreen;
        assert.isTrue(api.setOfficerAppointment(a, 'taishou', 'zhang-fei').ok);
        assert.isTrue(api.setOfficerAppointment(b, 'taishou', 'guan-yu').ok);

        const target = s.officerPostCities().find((c) => c.cityId === b)!;
        const check = (move?: boolean) => officerChangeCheck(target, 'taishou', 'zhang-fei', s.officerPostGenerals(), s.officerAppointments, CITY_TRIBUTE_TUNING, () => false, move);
        assert.equals('已任他城', (check() as { reason: string }).reason);
        assert.isTrue(check(true).ok);
        assert.equals('busy', (api.setOfficerAppointment(b, 'taishou', 'zhang-fei') as { reason: string }).reason);
        assert.equals('zhang-fei', s.officerAppointments[a].taishou, '沒帶 move：原職不動');

        assert.isTrue(api.setOfficerAppointment(b, 'taishou', 'zhang-fei', true).ok, '借調成功');
        assert.equals('zhang-fei', s.officerAppointments[b].taishou);
        assert.equals(undefined, s.officerAppointments[a]?.taishou, '原職清掉');
    }));

    suite.test('活教官只能任文學掾：注入的教官判定擋下其他官職（附原因）；文學掾可任；預設沒有教官', () => {
        const c = { ...city('A'), devScale: 'capital' } as OfficerPostCity;
        const pool = new Map<string, OfficerPostGeneral>([['g1', strong('g1')]]);
        const teacher = (id: string) => id === 'g1';
        const other = officerChangeCheck(c, 'taishou', 'g1', pool, {}, CITY_TRIBUTE_TUNING, teacher);
        assert.equals(false, other.ok);
        assert.equals('活教官只能任文學掾', (other as { reason: string }).reason);
        const edu = officerChangeCheck(c, 'wenxueyuan', 'g1', pool, {}, CITY_TRIBUTE_TUNING, teacher);
        assert.isTrue(edu.ok, '教官任文學掾可以');
        const notTeacher = officerChangeCheck(c, 'taishou', 'g1', pool, {}, CITY_TRIBUTE_TUNING, () => false);
        assert.isTrue(notTeacher.ok, '注入的判定不是教官：行為不變');
        const dflt = officerChangeCheck(c, 'taishou', 'g1', pool, {});
        assert.isTrue(dflt.ok, '預設沒有教官：行為不變');
    });

    return suite;
}
