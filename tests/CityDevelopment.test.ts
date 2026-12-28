/**
 * CityDevelopment — 城市規模與城市經驗（純函式＋存讀檔欄位 cityDev）。
 * 只有 ?cityTribute=1 寫入存檔；旗標關閉時快照不含 cityDev（位元組相同的部分由「不寫欄位」保證）。
 */
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { cityTributeCatalog, cityTributeFlagged } from '../assets/scripts/core/systems/CityTribute';
import { clearScouts } from '../assets/scripts/core/systems/CityExtraSave';
import type { CityExtra } from '../assets/scripts/core/storage/SaveExtraFields';
import {
    applyCityUpgrade, buildCityExpView, checkCityUpgrade, CITY_DEV_MAX_CHARS, decodeCityDev, decodeCityDevFull, defaultCityDevEntry, emptyCityDevCounters, encodeCityDev, encodeCityDevFull,
    enemyAutoUpgrade, legacyCityDevEntry, legacyScaleOfPopulation, localsSeasonGrowth, recordActivity, scaleOfTier, seasonCapOfActivity, CITY_DEV_REASON, CITY_DEV_TUNING, lifeCityActivityOf,
    type CityDevCounters, type CityDevEntry, type CityDevState, type CityItemValuesIn, npcLocalsMultiplierOf,
} from '../assets/scripts/core/systems/CityDevelopment';
import seasonPayroll from '../assets/resources/data/season-payroll.provisional.json';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { officialPostsOfScale } from '../assets/scripts/core/systems/OfficerPostSuggest';
import { runSparFlow, SparFlowRunner, type SparFlowDeps, type SparFlowView } from '../assets/scripts/core/life/duel/DuelSparFlow';
import { resetSparSettlements } from '../assets/scripts/core/life/duel/DuelSpar';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import type { CityActorKind } from '../assets/scripts/core/systems/CityContract';
import { listIntelTiers } from '../assets/scripts/core/systems/IntelService';
import { purchaseCityScout, type CityScoutPort } from '../assets/scripts/ui/city-tribute/CityTributeTableModel';
import cityExpData from '../assets/resources/data/city-exp.provisional.json';
import familyJson from '../assets/resources/data/family-config.json';
import { assert, TestSuite } from './TestRunner';

/** 模擬 UI port 的扣款：與情報購買同一條 wallet.spend（silver）路，這裡直接扣家族銀兩帳本並記下金額 */
function scoutPort(s: GameSession, calls: number[]): CityScoutPort {
    return {
        screen: s.cityScreen,
        pay: async (amount: number) => { calls.push(amount); return s.silverLedger.spendSilver(amount); },
    };
}

function tierCost(level: number): number {
    return listIntelTiers()[level - 1].cost;
}

function withFlagSync(on: boolean, run: () => void): void {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    try { run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

const ITEMS_GOOD: CityItemValuesIn = { commerce: 70, tool: 70, soil: 85, fishing: 70, education: 70, security: 70, construction: 70, catering: 70, population: 50, herding: 20 };
const ITEMS_WEAK: CityItemValuesIn = { commerce: 20, tool: 20, soil: 20, fishing: 20, education: 20, security: 20, construction: 20, catering: 20, population: 20, herding: 20 };
const FALLBACK_RUINED: CityDevEntry = { scale: 'ruined', exp: 0, largeType: null };
const emptyState = (): CityDevState => ({});

const ACT = (cityId: string, activityId: string, season: number, byPlayer = true, personId = 'player', actor: 'general' | 'citizen' | 'merchant' | 'locals' = 'general') =>
    ({ cityId, actor, activityId, personId, byPlayer, season });

async function wiredSessionWith(ids: string[]): Promise<GameSession> {
    FriendshipService.resetInstance();
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore(ids.map((id) => gen(id))));
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await session.setLeadGeneral(ids[0]);
    return session;
}

function gen(id: string): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, generalRank: 3, battleRecord: { wins: 0, losses: 0, draws: 0, merit: 0, kills: 0 } } as unknown as GeneralConfig;
}

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); }
}

function sortedJson(o: Readonly<Record<string, number>>): string {
    return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([gen('a')]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(new LegacyService(adapter));
    session.setAutoSave(false);
    return session;
}

/** 大量城：每城大城、經驗接近真實（1000～1500） */
function bigState(n: number): CityDevState {
    const out: Record<string, CityDevEntry> = {};
    const types = ['commerce', 'industry', 'farm', 'fishery', 'culture', 'garrison'] as const;
    for (let i = 0; i < n; i++) {
        out[`city${i}_x`] = { scale: i % 5 === 0 ? 'capital' : 'large', exp: 1000 + ((i * 137) % 500), largeType: types[i % 6] };
    }
    return out;
}

/** 全部有上限的活動（資料檔順序）與各自的 actor */
const ACTS = CITY_DEV_TUNING.activities.filter((a) => a.cap > 0);
function actorOfAct(id: string): CityActorKind {
    return CITY_DEV_TUNING.activities.find((a) => a.id === id)?.actor ?? 'general';
}
const FALLBACK_LARGE: CityDevEntry = { scale: 'large', exp: 0, largeType: 'commerce' };

/** 季內記一批：cities 城、每城 perCity 個活動；persons 決定每活動幾人做（locals 只有一人） */
function runSeason(n: number, cityIds: readonly string[], acts: readonly string[], persons: readonly string[], base?: { state: CityDevState; counters: CityDevCounters }): { state: CityDevState; counters: CityDevCounters } {
    let st = base?.state ?? bigState(n);
    let c = base?.counters ?? emptyCityDevCounters();
    for (const cityId of cityIds) {
        for (const a of acts) {
            const actor = actorOfAct(a);
            const ps = actor === 'locals' ? ['locals'] : persons;
            for (const p of ps) {
                const r = recordActivity(st, c, { cityId, actor, activityId: a, personId: p, byPlayer: p === 'player', season: 12 }, FALLBACK_LARGE);
                st = r.state; c = r.counters;
            }
        }
    }
    return { state: st, counters: c };
}
const cityIdsOf = (n: number): string[] => Array.from({ length: n }, (_, i) => `city${i}_x`);
const ALL_ACT_IDS = ACTS.map((a) => a.id);
const NON_LOCAL_IDS = ACTS.filter((a) => a.actor !== 'locals').map((a) => a.id);
const LOCAL_IDS = ACTS.filter((a) => a.actor === 'locals').map((a) => a.id);
/** 玩家根據地（測試用城 id）；計數器只寫這座城 */
const HOME_ID = 'city0_x';
const homeKeysOf = (used: Readonly<Record<string, number>>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const k of Object.keys(used)) if (k.startsWith(`${HOME_ID}|`)) out[k] = used[k];
    return out;
};
/** 正常季：根據地三人做非當地活動（每人一次）；其他城當地三項（locals）累積 */
function normalHome(n: number): { state: CityDevState; counters: CityDevCounters } {
    const base = runSeason(n, cityIdsOf(n), LOCAL_IDS, ['locals']);
    return runSeason(n, [HOME_ID], NON_LOCAL_IDS, ['gen_1', 'gen_22', 'player'], base);
}
/** 極端季：根據地所有活動×三人×滿次數（repeatMul 長度）；其他城當地累積 */
function extremeHome(n: number): { state: CityDevState; counters: CityDevCounters } {
    const base = runSeason(n, cityIdsOf(n), LOCAL_IDS, ['locals']);
    let st = base.state;
    let c = base.counters;
    for (const a of ACTS) {
        const ps = a.actor === 'locals' ? ['locals'] : ['gen_1', 'gen_22', 'player'];
        const reps = a.actor === 'locals' ? 1 : a.repeatMul.length;
        for (const p of ps) {
            for (let i = 0; i < reps; i++) {
                const r = recordActivity(st, c, { cityId: HOME_ID, actor: a.actor, activityId: a.id, personId: p, byPlayer: p === 'player', season: 12 }, FALLBACK_LARGE);
                st = r.state; c = r.counters;
            }
        }
    }
    return { state: st, counters: c };
}

export function createCityDevelopmentSuite(): TestSuite {
    const suite = new TestSuite('CityDevelopment (城市規模與經驗)');

    suite.test('編碼往返：規模、經驗、大城類型都保留；順序依 id 排序', () => {
        const state: CityDevState = {
            zeta: { scale: 'large', exp: 812, largeType: 'farm' },
            alpha: { scale: 'middle', exp: 40, largeType: null },
            beta: { scale: 'capital', exp: 1500, largeType: 'garrison' },
        };
        const raw = encodeCityDev(state);
        assert.equals('alpha,m,40,-;beta,c,1500,g;zeta,l,812,f', raw);
        assert.equals(JSON.stringify(state.alpha), JSON.stringify(decodeCityDev(raw).alpha));
        assert.equals('garrison', decodeCityDev(raw).beta.largeType as string);
        assert.equals(3, Object.keys(decodeCityDev(raw)).length);
        assert.equals('', encodeCityDev({}));
    });

    suite.test('壞資料：非字串、超長、欄位錯、大城沒類型、重複 id 都被丟掉，不丟整份', () => {
        assert.equals(0, Object.keys(decodeCityDev(undefined)).length);
        assert.equals(0, Object.keys(decodeCityDev(42)).length);
        assert.equals(0, Object.keys(decodeCityDev('x'.repeat(9000))).length);
        assert.equals(0, Object.keys(decodeCityDev('')).length);
        const raw = 'ok,l,100,c;bad id,l,1,c;two,q,1,c;three,m,-5,-;four,l,12,-;five,s,1,x;ok,s,3,-;six,m,999999,-;seven,s,7,-;eight,m,1234567,-';
        const got = decodeCityDev(raw);
        assert.equals('large', got.ok.scale);
        assert.equals(undefined, got.two);
        assert.equals(undefined, got.three);
        assert.equals(undefined, got.four);
        assert.equals(undefined, got.five);
        assert.equals('large', got.ok.scale, 'duplicate id keeps first');
        assert.equals(999999, got.six.exp);
        assert.equals(undefined, got.eight);
        assert.equals(7, got.seven.exp);
    });

    suite.test('歷史預設：首城殘破；其他城依 tier 1 小、2 中、3～4 大、5 都', () => {
        assert.equals('ruined', defaultCityDevEntry({ cityId: 'x', tier: 'small', capital: false, specialties: [], terrainSkin: '', population: 0, commerce: 0, fertility: 0, construction: 0, security: 0, education: 0, tool: 0, fishing: 0, catering: 0, herding: 0 }, ITEMS_GOOD, true).scale);
        assert.equals('small', scaleOfTier(1));
        assert.equals('middle', scaleOfTier(2));
        assert.equals('large', scaleOfTier(3));
        assert.equals('large', scaleOfTier(4));
        assert.equals('capital', scaleOfTier(5));
        assert.equals('small', scaleOfTier(0));
    });

    suite.test('舊存檔：治所規模依人口推定一次；缺 cityDev 的讀檔走這條，壞字串當預設', () => {
        assert.equals('ruined', legacyScaleOfPopulation(30000));
        assert.equals('small', legacyScaleOfPopulation(80000));
        assert.equals('middle', legacyScaleOfPopulation(120000));
        assert.equals('large', legacyScaleOfPopulation(180000));
        assert.equals('capital', legacyScaleOfPopulation(260000));
        const legacy = legacyCityDevEntry(80000, ITEMS_GOOD);
        assert.equals('small', legacy.scale);
        assert.equals(null, legacy.largeType);
        assert.equals('farm', legacyCityDevEntry(180000, ITEMS_GOOD).largeType as string, '主產業最高者：土地 85');
    });

    suite.test('首城殘破：前幾次活動（同季）就能達到小城，經驗 30', () => {
        let state: CityDevState = {};
        let counters = emptyCityDevCounters();
        const seq: { act: string; actor: 'general' | 'merchant' }[] = [
            { act: 'smithing', actor: 'general' }, { act: 'hunting', actor: 'general' }, { act: 'music_tea', actor: 'general' },
            { act: 'fishing', actor: 'general' }, { act: 'trading', actor: 'merchant' },
        ];
        let total = 0;
        for (const { act, actor } of seq) {
            const r = recordActivity(state, counters, ACT('home', act, 0, true, 'player', actor), FALLBACK_RUINED);
            state = r.state; counters = r.counters; total += r.gained;
        }
        assert.isTrue(total >= 30, `first-year exp ${total}`);
        const up = applyCityUpgrade(state, 'home', FALLBACK_RUINED, ITEMS_WEAK);
        assert.isTrue(up.result.ok);
        assert.equals('small', (up.state.home).scale);
        assert.equals(total - 30, (up.state.home).exp);
    });

    suite.test('活動計分：同人同活動同季遞減（8、4、2、0）；換季重置；本季上限 24；非玩家用 exp', () => {
        let state: CityDevState = {};
        let counters = emptyCityDevCounters();
        const gains: number[] = [];
        for (let i = 0; i < 4; i++) {
            const r = recordActivity(state, counters, ACT('c1', 'dom_farming', 3), FALLBACK_RUINED);
            gains.push(r.gained); state = r.state; counters = r.counters;
        }
        assert.equals('8,4,2,0', gains.join(','));
        const other = recordActivity(state, counters, ACT('c1', 'dom_farming', 3, true, 'gen2'), FALLBACK_RUINED);
        assert.equals(8, other.gained, '另一個人不遞減');
        const next = recordActivity(other.state, other.counters, ACT('c1', 'dom_farming', 4), FALLBACK_RUINED);
        assert.equals(8, next.gained, '換季重置');
        const npc = recordActivity({}, emptyCityDevCounters(), ACT('c2', 'dom_farming', 3, false, 'npc'), FALLBACK_RUINED);
        assert.equals(4, npc.gained, '非玩家用基礎經驗');
        const wrongActor = recordActivity({}, emptyCityDevCounters(), ACT('c2', 'dom_farming', 3, true, 'p', 'merchant'), FALLBACK_RUINED);
        assert.equals(0, wrongActor.gained);
        const unknown = recordActivity({}, emptyCityDevCounters(), ACT('c2', 'nope', 3), FALLBACK_RUINED);
        assert.equals(0, unknown.gained);
        // 本季上限：三個人各做一次農耕（8+8+8=24），第四人再做才被上限擋
        let s2: CityDevState = {};
        let c2 = emptyCityDevCounters();
        let capped = 0;
        for (const p of ['a', 'b', 'c', 'd']) {
            const r = recordActivity(s2, c2, ACT('cap', 'dom_farming', 9, true, p), FALLBACK_RUINED);
            capped += r.gained; s2 = r.state; c2 = r.counters;
        }
        assert.equals(24, capped);
    });

    suite.test('升級只在按下時發生；經驗不足、缺類型、產業不足都不動；都城不再升、不降級', () => {
        const small: CityDevState = { c: { scale: 'small', exp: 269, largeType: null } };
        assert.equals(false, applyCityUpgrade(small, 'c', FALLBACK_RUINED, ITEMS_GOOD).result.ok);
        const mid: CityDevState = { c: { scale: 'middle', exp: 700, largeType: null } };
        assert.equals(CITY_DEV_REASON.largeType, (applyCityUpgrade(mid, 'c', FALLBACK_RUINED, ITEMS_GOOD).result as { reason: string }).reason);
        assert.equals(CITY_DEV_REASON.item, (applyCityUpgrade(mid, 'c', FALLBACK_RUINED, ITEMS_WEAK, 'farm').result as { reason: string }).reason, '不可選的類型被拒絕並附原因');
        const notMet = applyCityUpgrade({ c: { scale: 'middle', exp: 100, largeType: null } }, 'c', FALLBACK_RUINED, ITEMS_GOOD, 'commerce');
        assert.equals(CITY_DEV_REASON.exp, (notMet.result as { reason: string }).reason, '經驗不足先擋');
        const ok = applyCityUpgrade(mid, 'c', FALLBACK_RUINED, ITEMS_GOOD, 'commerce');
        assert.isTrue(ok.result.ok);
        assert.equals('large', (ok.state.c).scale);
        assert.equals('commerce', (ok.state.c).largeType as string);
        assert.equals(0, (ok.state.c).exp, '中→大扣掉門檻 700，剩下的留著');
        const large: CityDevState = { c: { scale: 'large', exp: 1400, largeType: 'culture' } };
        assert.equals(CITY_DEV_REASON.item, (applyCityUpgrade(large, 'c', FALLBACK_RUINED, { ...ITEMS_GOOD, education: 79 }).result as { reason: string }).reason);
        const cap = applyCityUpgrade(large, 'c', FALLBACK_RUINED, { ...ITEMS_GOOD, education: 80, commerce: 60 });
        assert.isTrue(cap.result.ok);
        assert.equals('capital', (cap.state.c).scale);
        const again = applyCityUpgrade(cap.state, 'c', FALLBACK_RUINED, ITEMS_GOOD, 'farm');
        assert.equals(false, again.result.ok);
        assert.equals('capital', (again.state.c).scale);
        assert.equals(false, checkCityUpgrade({ scale: 'capital', exp: 9999, largeType: 'farm' }, ITEMS_GOOD).ok);
    });

    suite.test('敵方自動升級：取達標且主產業最高的類型；沒有達標就不升', () => {
        const mid: CityDevState = { e: { scale: 'middle', exp: 800, largeType: null } };
        const r = enemyAutoUpgrade(mid, 'e', FALLBACK_RUINED, ITEMS_GOOD);
        assert.isTrue(r.result.ok);
        assert.equals('farm', (r.state.e).largeType as string, '土地 85 最高');
        const none = enemyAutoUpgrade(mid, 'e', FALLBACK_RUINED, ITEMS_WEAK);
        assert.equals(false, none.result.ok);
        assert.equals(mid, none.state);
    });

    suite.test('沒有玩家的城：當地季末累積經驗；同季重複呼叫有上限', () => {
        let state: CityDevState = {};
        let counters = emptyCityDevCounters();
        const fallback: CityDevEntry = { scale: 'small', exp: 0, largeType: null };
        let total = 0;
        for (let s = 0; s < 3; s++) {
            const r = localsSeasonGrowth(state, counters, 'far', s, fallback);
            total += r.gained; state = r.state; counters = r.counters;
        }
        assert.equals(4 + 4 + 4, total, '每季 locals_tax2+locals_pop2 ×3 季');
        const again = localsSeasonGrowth(state, counters, 'far', 2, fallback);
        assert.equals(0, again.gained, '同季再跑：各項已用一次（遞減為 0）');
    });

    suite.test('NPC 城當地累積縮放：開關關閉＝原本行為（每季 4、與未傳倍率完全相同）', () => {
        const fallback: CityDevEntry = { scale: 'small', exp: 0, largeType: null };
        const items: CityItemValuesIn = { soil: 80, commerce: 20 };
        const off = npcLocalsMultiplierOf('famous', items, false);
        assert.equals(1, off, '開關關閉倍率恆為 1');
        const plain = localsSeasonGrowth(emptyState(), emptyCityDevCounters(), 'far', 0, fallback);
        const withOff = localsSeasonGrowth(emptyState(), emptyCityDevCounters(), 'far', 0, fallback, off);
        assert.equals(4, plain.gained, '每季 locals_tax2+locals_pop2 = 4');
        assert.equals(plain.gained, withOff.gained, '關閉時 gained 相同');
        assert.equals(JSON.stringify(plain), JSON.stringify(withOff), '關閉時 state／counters 位元組相同');
        assert.equals(false, cityExpData.npcLocalsScaleEnabled, '資料預設關閉');
    });

    suite.test('NPC 城當地累積縮放：開啟時名城（famous）每季多於小城（small）；同城 3 季累積', () => {
        const fallback: CityDevEntry = { scale: 'small', exp: 0, largeType: null };
        const items: CityItemValuesIn = { soil: 10, commerce: 50 };
        const famous = npcLocalsMultiplierOf('famous', items, true);
        const small = npcLocalsMultiplierOf('small', items, true);
        assert.equals(12, famous, 'famous 12（商業最高，產業乘 1）');
        assert.equals(3, small, 'small 3');
        const gainOf = (mul: number): number => {
            let state: CityDevState = {};
            let counters = emptyCityDevCounters();
            let total = 0;
            for (let s = 0; s < 3; s++) {
                const r = localsSeasonGrowth(state, counters, 'far', s, fallback, mul);
                total += r.gained; state = r.state; counters = r.counters;
            }
            return total;
        };
        assert.equals(48 * 3, gainOf(famous), 'famous：4×12＝48／季');
        assert.equals(12 * 3, gainOf(small), 'small：4×3＝12／季');
        assert.isTrue(gainOf(famous) > gainOf(small), '名城每季多於小城');
    });

    suite.test('NPC 城當地累積縮放：產業倍率套在土地（soil）最高的城；未知等階用 mid；開啟但數值全 0 不變', () => {
        const soilTop: CityItemValuesIn = { soil: 80, commerce: 20 };
        const commerceTop: CityItemValuesIn = { soil: 20, commerce: 80 };
        const mid = npcLocalsMultiplierOf('mid', commerceTop, true);
        assert.equals(5, mid, 'mid 5、商業最高不乘產業');
        assert.equals(5 * 1.2, npcLocalsMultiplierOf('mid', soilTop, true), 'soil 最高乘 1.2');
        assert.equals(5, npcLocalsMultiplierOf('zzz', commerceTop, true), '未知等階用 mid');
        assert.equals(5 * 1.2, npcLocalsMultiplierOf('unknown', soilTop, true), '未知等階 + soil 最高');
        assert.equals(5 * 1.2, npcLocalsMultiplierOf('pass', {}, true), '全部同值（0）時取列出順序最前的 soil');
    });

    suite.test('CityExpView：中城列出六類型（由玩家選）；每類附條件現值與目標；未選或條件未達時 canUpgrade 為 false；都城沒有下一階', () => {
        const mid = buildCityExpView('c', '測試城', { scale: 'middle', exp: 700, largeType: null }, ITEMS_GOOD, []);
        assert.equals('middle', mid.currentTier.id);
        assert.equals('large', mid.nextTier?.id ?? '');
        assert.equals(6, mid.largeTypeOptions.length);
        assert.equals(false, mid.canUpgrade, '沒選類型不能升');
        assert.equals(true, mid.largeTypeOptions.every((o) => o.selectable));
        assert.equals(2, mid.largeTypeOptions[0].conditions.length);
        assert.equals('exp', mid.largeTypeOptions[0].conditions[0].item);
        assert.equals(700, mid.largeTypeOptions[0].conditions[0].have);
        const weak = buildCityExpView('c', '測試城', { scale: 'middle', exp: 700, largeType: null }, ITEMS_WEAK, []);
        assert.equals(false, weak.canUpgrade);
        assert.equals(true, weak.largeTypeOptions.every((o) => !o.selectable), '產業不足的類型不可選');
        const farmWeak = weak.largeTypeOptions.find((o) => o.id === 'farm');
        assert.equals(false, farmWeak?.conditions.find((c) => c.item === 'soil')?.met);
        assert.equals(true, weak.largeTypeOptions.every((o) => o.conditions.every((c) => typeof c.have === 'number' && typeof c.need === 'number')));
        const pickedWeak = buildCityExpView('c', '測試城', { scale: 'middle', exp: 700, largeType: null }, ITEMS_WEAK, [], 'farm');
        assert.equals(false, pickedWeak.canUpgrade, '選了不可選的類型也不能升');
        const low = buildCityExpView('c', '測試城', { scale: 'small', exp: 10, largeType: null }, ITEMS_GOOD, []);
        assert.equals(false, low.canUpgrade);
        assert.equals(270, low.exp.need);
        const capital = buildCityExpView('c', '都', { scale: 'capital', exp: 0, largeType: 'farm' }, ITEMS_GOOD, []);
        assert.equals(null, capital.nextTier);
        assert.equals(false, capital.canUpgrade);
        const picked = buildCityExpView('c', '測試城', { scale: 'middle', exp: 700, largeType: null }, ITEMS_GOOD, [], 'farm');
        assert.isTrue(picked.canUpgrade);
        assert.isTrue(picked.gains.some((g) => g.id === 'specialty' && g.to.indexOf('時蔬糧包') >= 0));
    });

    suite.test('存讀檔：旗標開時寫 cityDev、讀回一致；舊檔沒有欄位依人口推定；壞字串當預設；旗標關時快照沒有 cityDev', async () => {
        const adapter = new MemoryStorageAdapter();
        await withFlag(true, async () => {
            assert.isTrue(cityTributeFlagged());
            const s1 = makeSession(adapter);
            (s1 as unknown as { _cityDev: CityDevState })._cityDev = { home: { scale: 'middle', exp: 123, largeType: null } };
            const snap = s1.createSnapshot(new Date(0));
            assert.equals('home,m,123,-', snap.cityDev ?? '');
            const s2 = makeSession(new MemoryStorageAdapter());
            await s2.applySnapshot(snap);
            assert.equals('middle', ((s2 as unknown as { _cityDev: CityDevState })._cityDev.home).scale);
            assert.equals(123, ((s2 as unknown as { _cityDev: CityDevState })._cityDev.home).exp);
            const bad = { ...snap, cityDev: '###' };
            const s3 = makeSession(new MemoryStorageAdapter());
            await s3.applySnapshot(bad as typeof snap);
            assert.equals(0, Object.keys((s3 as unknown as { _cityDev: CityDevState })._cityDev).length);
            const noField = { ...snap };
            delete (noField as { cityDev?: string }).cityDev;
            const s4 = makeSession(new MemoryStorageAdapter());
            await s4.applySnapshot(noField as typeof snap);
            const legacyState = (s4 as unknown as { _cityDev: CityDevState })._cityDev;
            assert.equals(1, Object.keys(legacyState).length, '舊檔：治所一筆');
            const only = Object.keys(legacyState)[0];
            assert.equals(legacyScaleOfPopulation(snap.cityEconomy?.population ?? 0), legacyState[only].scale);
        });
        await withFlag(false, () => {
            const s5 = makeSession(new MemoryStorageAdapter());
            const snap = s5.createSnapshot(new Date(0));
            assert.equals(false, Object.prototype.hasOwnProperty.call(snap, 'cityDev'));
            assert.equals(false, JSON.stringify(snap).indexOf('cityDev') >= 0);
        });
    });

    suite.test('存檔長度：34 城與 61 城、大城經驗 1000～1500（印出實際位元組）', () => {
        const s34 = encodeCityDev(bigState(34));
        const s61 = encodeCityDev(bigState(61));
        console.log(`  cityDev bytes: 34 cities = ${s34.length} chars (${new TextEncoder().encode(s34).length} utf8), 61 cities = ${s61.length} chars (${new TextEncoder().encode(s61).length} utf8)`);
        assert.isTrue(s34.length < 1024);
        assert.isTrue(s61.length < CITY_DEV_MAX_CHARS);
        assert.equals(34, Object.keys(decodeCityDev(s34)).length);
        assert.equals(61, Object.keys(decodeCityDev(s61)).length);
    });

    suite.test('同季計數器進存檔字串：舊格式仍可解碼（計數器空）；新格式的城資料與舊解碼一致', () => {
        const state: CityDevState = { alpha: { scale: 'middle', exp: 40, largeType: null } };
        const old = encodeCityDev(state);
        assert.equals(old, encodeCityDevFull(state, emptyCityDevCounters(), 'alpha'), '沒有計數器時位元組不變');
        const d0 = decodeCityDevFull(old);
        assert.equals(40, d0.state.alpha.exp);
        assert.equals(0, Object.keys(d0.counters.used).length);
        let counters = emptyCityDevCounters();
        let st: CityDevState = state;
        for (const p of ['gen 2/%;,=', 'player']) {
            const r = recordActivity(st, counters, ACT('alpha', 'dom_farming', 7, true, p), FALLBACK_RUINED);
            st = r.state; counters = r.counters;
        }
        const raw = encodeCityDevFull(st, counters, 'alpha');
        assert.isTrue(raw.indexOf('@7') >= 0, '計數器段以 @季 開頭');
        assert.equals(JSON.stringify(decodeCityDev(raw)), JSON.stringify(decodeCityDev(encodeCityDev(st))), '舊解碼只看城資料');
        const back = decodeCityDevFull(raw);
        assert.equals(7, back.counters.season);
        assert.equals(sortedJson(counters.used), sortedJson(back.counters.used), '計數器往返一致（含特殊字元的人名）');
    });

    suite.test('同季計數器跨讀檔保留：同季再做仍遞減、上限不重置；換季後丟掉', () => {
        const base = recordActivity({}, emptyCityDevCounters(), ACT('c1', 'dom_farming', 5), FALLBACK_RUINED);
        const raw = encodeCityDevFull(base.state, base.counters, 'c1');
        const back = decodeCityDevFull(raw);
        const again = recordActivity(back.state, back.counters, ACT('c1', 'dom_farming', 5), FALLBACK_RUINED);
        assert.equals(4, again.gained, '第二次同人同季減半（8→4），不因讀檔重給');
        const nextSeason = recordActivity(back.state, back.counters, ACT('c1', 'dom_farming', 6), FALLBACK_RUINED);
        assert.equals(8, nextSeason.gained, '換季丟掉計數器');
        const capBase = ['a', 'b', 'c'].reduce((acc, p) => {
            const r = recordActivity(acc.state, acc.counters, ACT('cap', 'dom_farming', 9, true, p), FALLBACK_RUINED);
            return { state: r.state, counters: r.counters };
        }, { state: {} as CityDevState, counters: emptyCityDevCounters() });
        const capRaw = decodeCityDevFull(encodeCityDevFull(capBase.state, capBase.counters, 'cap'));
        const fourth = recordActivity(capRaw.state, capRaw.counters, ACT('cap', 'dom_farming', 9, true, 'd'), FALLBACK_RUINED);
        assert.equals(0, fourth.gained, '本季上限 24 跨讀檔仍算：前三人已 24，第四人得 0');
    });

    suite.test('開→存→關→存→開：旗標關閉時原樣寫回 cityDev，進度不丟；新局清空', async () => {
        const adapter = new MemoryStorageAdapter();
        let raw = '';
        await withFlag(true, async () => {
            const s1 = makeSession(adapter);
            (s1 as unknown as { commitCityDev: (a: CityDevState, b: CityDevCounters, c: null) => void }).commitCityDev({ home: { scale: 'small', exp: 77, largeType: null } }, emptyCityDevCounters(), null);
            raw = s1.createSnapshot(new Date(0)).cityDev ?? '';
            assert.equals('home,s,77,-', raw);
        });
        let offRaw: string | undefined;
        await withFlag(false, async () => {
            const s2 = makeSession(new MemoryStorageAdapter());
            await s2.applySnapshot({ ...s2.createSnapshot(new Date(0)), cityDev: raw } as ReturnType<GameSession['createSnapshot']>);
            offRaw = s2.createSnapshot(new Date(0)).cityDev;
        });
        assert.equals(raw, offRaw ?? '', '旗標關存檔：cityDev 原樣寫回');
        await withFlag(true, async () => {
            const s3 = makeSession(new MemoryStorageAdapter());
            await s3.applySnapshot({ ...s3.createSnapshot(new Date(0)), cityDev: offRaw } as ReturnType<GameSession['createSnapshot']>);
            assert.equals(77, ((s3 as unknown as { _cityDev: CityDevState })._cityDev.home).exp, '再開旗標進度還在');
        });
        await withFlag(false, async () => {
            const s4 = makeSession(new MemoryStorageAdapter());
            const snap = s4.createSnapshot(new Date(0));
            assert.equals(false, Object.prototype.hasOwnProperty.call(snap, 'cityDev'), '沒存過 cityDev 的存檔：不寫欄位');
            const noField = { ...snap };
            delete (noField as { cityDev?: string }).cityDev;
            await s4.applySnapshot(noField as typeof snap);
            assert.equals(false, Object.prototype.hasOwnProperty.call(s4.createSnapshot(new Date(0)), 'cityDev'), '舊檔載入後旗標關：仍不寫欄位');
        });
        await withFlag(true, async () => {
            const s5 = makeSession(new MemoryStorageAdapter());
            await s5.applySnapshot({ ...s5.createSnapshot(new Date(0)), cityDev: raw } as ReturnType<GameSession['createSnapshot']>);
            s5.startNewGame(1);
            assert.equals(0, Object.keys((s5 as unknown as { _cityDev: CityDevState })._cityDev).length, '新局清空城資料');
            assert.equals(undefined, (s5 as unknown as { _cityDevRaw: string | null })._cityDevRaw ?? undefined, '新局清空寫回字串');
            assert.equals(false, Object.prototype.hasOwnProperty.call(s5.createSnapshot(new Date(0)), 'cityDev') === true && s5.createSnapshot(new Date(0)).cityDev !== '');
        });
    });

    suite.test('存檔長度（含計數器，只寫根據地）：34 城與 61 城；正常季、極端季（根據地所有活動×三人×滿次數）；極端季根據地計數器全部保留', () => {
        const bytes = (x: string) => new TextEncoder().encode(x).length;
        const rows: string[] = [];
        for (const n of [34, 61]) {
            for (const [label, run] of [['normal', normalHome], ['extreme', extremeHome]] as const) {
                const r = run(n);
                const full = encodeCityDevFull(r.state, r.counters, HOME_ID);
                const back = decodeCityDevFull(full);
                const homeOnly = homeKeysOf(r.counters.used);
                rows.push(`${n} cities ${label}: city-only ${encodeCityDev(r.state).length} / with home counters ${full.length} chars (${bytes(full)} utf8), home counter keys ${Object.keys(homeOnly).length}`);
                assert.isTrue(full.length <= CITY_DEV_MAX_CHARS, `${n} 城 ${label} 超過上限`);
                assert.equals(n, Object.keys(back.state).length, `${n} 城 ${label} 城資料保留`);
                assert.equals(JSON.stringify(decodeCityDev(encodeCityDev(r.state))), JSON.stringify(back.state), `${n} 城 ${label} 城資料與只寫城段一致`);
                assert.equals(sortedJson(homeOnly), sortedJson(back.counters.used), `${n} 城 ${label} 根據地計數器讀回完全一致（不丟）`);
            }
        }
        console.log('  cityDev bytes (cap 8192; home counters only):\n    ' + rows.join('\n    '));
    });

    suite.test('超過上限：根據地計數器多到超過 8192 時只丟後面的群；61 城每城的規模、經驗、大城類型全保留', () => {
        // 100 人各做一輪非當地活動：根據地計數器會超過上限
        const persons = Array.from({ length: 100 }, (_, i) => `p${String(i).padStart(3, '0')}`);
        const r = runSeason(61, [HOME_ID], NON_LOCAL_IDS, persons, runSeason(61, cityIdsOf(61), LOCAL_IDS, ['locals']));
        const raw = encodeCityDevFull(r.state, r.counters, HOME_ID);
        assert.isTrue(raw.length <= CITY_DEV_MAX_CHARS, '不超過 8192');
        const back = decodeCityDevFull(raw);
        for (const id of Object.keys(r.state)) {
            const want = r.state[id];
            const got = back.state[id];
            assert.isTrue(got !== undefined, `城 ${id} 保留`);
            assert.equals(want.scale, got.scale, `${id} 規模`);
            assert.equals(want.exp, got.exp, `${id} 經驗`);
            assert.equals(want.largeType, got.largeType, `${id} 大城類型`);
        }
        const homeOnly = homeKeysOf(r.counters.used);
        assert.isTrue(Object.keys(back.counters.used).length < Object.keys(homeOnly).length, '確實超過上限而丟了計數器（否則這條要改）');
        for (const k of Object.keys(back.counters.used)) {
            assert.equals(homeOnly[k], back.counters.used[k], `計數器 ${k} 值不變（只丟、不改）`);
        }
    });

    suite.test('占比：內政＋人口＋稅（dom_*、pop_growth、locals_pop、locals_tax）不超過城每季經驗上限總和的 30%', () => {
        const total = CITY_DEV_TUNING.activities.reduce((sum, a) => sum + a.cap, 0);
        const share = CITY_DEV_TUNING.activities
            .filter((a) => a.id.startsWith('dom_') || a.id === 'pop_growth' || a.id === 'locals_pop' || a.id === 'locals_tax')
            .reduce((sum, a) => sum + a.cap, 0);
        console.log(`  per-season cap total ${total}; domestic+population+tax ${share} (${((share / total) * 100).toFixed(1)}%)`);
        assert.isTrue(share * 100 <= total * 30, `占比 ${share}/${total} 超過 30%`);
    });

    suite.test('單項季上限：不超過全城每季上限總和的 itemSeasonCapShare（值讀自資料檔）；所有活動一律同規則；實際打滿也不超過', () => {
        const file = cityExpData as unknown as { itemSeasonCapShare: number };
        assert.equals(file.itemSeasonCapShare, CITY_DEV_TUNING.itemSeasonCapShare, '值讀自資料檔');
        assert.isTrue(file.itemSeasonCapShare > 0 && file.itemSeasonCapShare <= 1, '比例在 (0,1]');
        const acts = CITY_DEV_TUNING.activities;
        const total = acts.reduce((sum, a) => sum + a.cap, 0);
        const limit = Math.floor(total * file.itemSeasonCapShare + 1e-9);
        const maxCap = Math.max(...acts.map((a) => a.cap));
        console.log(`  item season cap: share ${file.itemSeasonCapShare} x total ${total} = ${limit}; largest activity cap ${maxCap} (binding: ${maxCap > limit ? 'yes' : 'no'})`);
        for (const a of acts) {
            assert.isTrue(seasonCapOfActivity(a) <= limit, `${a.id} 有效上限超過 ${limit}`);
            assert.isTrue(seasonCapOfActivity(a) <= a.cap, `${a.id} 有效上限不高於自己的 cap`);
            // 實際打滿：12 人＋玩家，各做滿次數；單項一季得到的經驗不超過 limit
            let st: CityDevState = {};
            let c = emptyCityDevCounters();
            let got = 0;
            const ps = a.actor === 'locals' ? ['locals'] : ['player', ...Array.from({ length: 12 }, (_, i) => `q${i}`)];
            for (const p of ps) {
                for (let rep = 0; rep < 3; rep++) {
                    const r = recordActivity(st, c, { cityId: HOME_ID, actor: a.actor, activityId: a.id, personId: p, byPlayer: p === 'player', season: 12 }, FALLBACK_LARGE);
                    st = r.state; c = r.counters;
                    got += r.gained;
                }
            }
            assert.isTrue(got <= limit, `${a.id} 一季得 ${got} 超過 ${limit}`);
            assert.isTrue(got <= a.cap, `${a.id} 一季得 ${got} 超過自己的 cap ${a.cap}`);
        }
        const toy = [{ ...acts[0], id: 'big', cap: 60 }, { ...acts[0], id: 'x', cap: 20 }, { ...acts[0], id: 'y', cap: 20 }];
        assert.equals(20, seasonCapOfActivity(toy[0], toy, 0.2), '總和 100 × 0.2 = 20，大項壓到 20');
        assert.equals(20, seasonCapOfActivity(toy[1], toy, 0.2), '小項不變');
        assert.equals(60, seasonCapOfActivity(toy[0], toy, 1), '比例 1 不收緊');
    });

    suite.test('活動編號：每項有固定整數 code、互不相同、已知項目的編號釘死；刪一項的副本讀寫，其餘計數器意義不變', () => {
        const acts = CITY_DEV_TUNING.activities;
        const codes = acts.map((a) => a.code);
        assert.isTrue(codes.every((c) => Number.isInteger(c) && c > 0), '編號是正整數');
        assert.equals(codes.length, new Set(codes).size, '編號不重複');
        const codeOf = (id: string) => acts.find((a) => a.id === id)?.code;
        assert.equals(23, codeOf('trading'), '買賣編號釘死');
        assert.equals(24, codeOf('banquet'), '宴飲編號釘死');
        assert.equals(32, codeOf('locals_pop'), '最後一項編號釘死');
        // 整個表的計數器：兩城、每城每項兩人
        const full = acts.filter((a) => a.cap > 0).map((a) => a.id);
        let st: CityDevState = {};
        let c = emptyCityDevCounters();
        for (const cityId of ['city0_x', 'city1_x']) {
            for (const a of full) {
                const actor = actorOfAct(a);
                for (const p of actor === 'locals' ? ['locals'] : ['gen_1', 'player']) {
                    const r = recordActivity(st, c, { cityId, actor, activityId: a, personId: p, byPlayer: p === 'player', season: 12 }, FALLBACK_LARGE);
                    st = r.state; c = r.counters;
                }
            }
        }
        // 副本：拿掉 banquet（它之前的編號不動、之後的也不動）
        const copy = { ...CITY_DEV_TUNING, activities: acts.filter((a) => a.id !== 'banquet') };
        const raw = encodeCityDevFull(st, c, HOME_ID, copy.activities);
        const back = decodeCityDevFull(raw).counters;
        const want = Object.keys(c.used).filter((k) => k.startsWith(`${HOME_ID}|`) && !k.includes('|banquet')).sort();
        const got = Object.keys(back.used).sort();
        assert.equals(JSON.stringify(want.map((k) => [k, c.used[k]])), JSON.stringify(got.map((k) => [k, back.used[k]])), '拿掉一項後，其餘計數器寫入與讀回一致');
        assert.isTrue(got.every((k) => !k.includes('|banquet')), '被拿掉的項目不會被讀成別的活動');
        // 同一份字串用完整表讀，也只是少了 banquet
        const fullBack = decodeCityDevFull(encodeCityDevFull(st, c, HOME_ID)).counters;
        assert.equals(Object.keys(c.used).filter((k) => k.startsWith(`${HOME_ID}|`)).length, Object.keys(fullBack.used).length, '完整表往返：根據地計數器數量不變');
    });

    suite.test('計數器存檔：城 id 每城只寫一次（正常季）；群以活動編號指稱', () => {
        // 正常季（同上一則測試的定義）：每城當地三項；兩城有玩家三人做非當地活動
        const r = normalHome(34);
        const full = encodeCityDevFull(r.state, r.counters, HOME_ID);
        assert.isTrue(full.length < 4000, '正常季不靠丟群');
        assert.equals(1, full.split('~').length - 1, '計數器段只有根據地一個城段');
        assert.equals(1, full.split(`~${HOME_ID}`).length - 1, 'city0_x 只出現一次');
        assert.equals(-1, full.indexOf('~city1_x'), '其他城不寫計數器');
        assert.equals(34, Object.keys(decodeCityDev(full)).length, '城資料完整');
    });

    suite.test('買賣占比（實測）：典型玩家與 NPC 多的城，一季買賣經驗占全季經驗的比例；單城買賣上限占全季上限總和', () => {
        const acts = CITY_DEV_TUNING.activities;
        const totalCap = acts.reduce((sum, a) => sum + a.cap, 0);
        const tradingCap = acts.find((a) => a.id === 'trading')!.cap;
        const run = (seq: readonly [string, string][]) => {
            let st: CityDevState = {};
            let c = emptyCityDevCounters();
            const gained: Record<string, number> = {};
            for (const [id, p] of seq) {
                const actor = actorOfAct(id);
                const r = recordActivity(st, c, { cityId: 'home', actor, activityId: id, personId: p, byPlayer: p === 'player', season: 12 }, FALLBACK_LARGE);
                st = r.state; c = r.counters;
                gained[id] = (gained[id] ?? 0) + r.gained;
            }
            const total = Object.values(gained).reduce((x, y) => x + y, 0);
            return { trading: gained.trading ?? 0, total };
        };
        // 典型玩家：一季內打鐵、打獵、茶、釣魚、打工各一次，買賣三次（同人遞減）
        const player = run([['smithing', 'player'], ['hunting', 'player'], ['music_tea', 'player'], ['fishing', 'player'], ['work', 'player'], ['trading', 'player'], ['trading', 'player'], ['trading', 'player']]);
        // NPC 多：六位商人各買賣一次，另有六位武將各打一次鐵
        const npcSeq: [string, string][] = [];
        for (let i = 0; i < 6; i++) npcSeq.push(['trading', `m${i}`], ['smithing', `g${i}`]);
        const npc = run(npcSeq);
        const pShare = player.trading / player.total;
        const nShare = npc.trading / npc.total;
        console.log(`  trading share: typical player ${player.trading}/${player.total} = ${(pShare * 100).toFixed(1)}%; NPC-heavy city ${npc.trading}/${npc.total} = ${(nShare * 100).toFixed(1)}%; trading cap ${tradingCap} / all-activity cap ${totalCap} = ${((tradingCap / totalCap) * 100).toFixed(1)}%`);
        assert.isTrue(tradingCap * 100 <= 30 * totalCap, '買賣單項上限不超過全季上限總和的 30%（未超過，不加季上限）');
    });

    suite.test('宴飲記一次（旗標開，真的完成）；失敗（沒酒、未成年）與旗標關閉都不記', async () => {
        FriendshipService.resetInstance();
        // 只數「城×活動」的上限計數（兩段的鍵），不數個人鍵
        const counted = (s: GameSession) => Object.keys((s as unknown as { _cityDevCounters: CityDevCounters })._cityDevCounters.used).filter((k) => k.endsWith('|banquet') && k.split('|').length === 2).length;
        await withFlag(true, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            await s.addItem('ITEM_WINE_GREEN_PLUM', 2);
            assert.equals(0, counted(s), '尚未宴飲');
            assert.isTrue((await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')).ok, '完成宴飲');
            assert.equals(1, counted(s), '完成的宴飲記一次');
            assert.equals(false, (await s.holdWineBanquet('NOPE', 'lead', 'b')).ok, '沒有這種酒');
            assert.equals(1, counted(s), '失敗的宴飲不記');
        });
        await withFlag(false, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            await s.addItem('ITEM_WINE_GREEN_PLUM', 1);
            assert.isTrue((await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')).ok);
            assert.equals(0, counted(s), '旗標關閉不記');
        });
    });

    suite.test('切磋記一次：只有完成的切磋（有結果）；拒絕、被擋、取消、重複結算都不記；旗標關閉不記', async () => {
        const fakeView = (mode: 'serious' | null): SparFlowView => ({
            pickMode: async () => mode,
            pickOwn: async () => 'guanyu',
            playStage: (_o, _p, done) => done(),
            showText: async () => undefined,
        });
        const deps = (view: SparFlowView, runner: SparFlowRunner, calls: string[]): SparFlowDeps => ({
            view, runner,
            own: [{ name: '關羽', general: { id: 'guanyu', force: 97, intellect: 75 } }],
            opp: { name: '呂布', general: { id: 'lvbu', force: 99, intellect: 20 } },
            quota: { consume: () => 'free' as const },
            quarter: 3, atArena: false, affinityOf: () => 100, seedFor: () => 4242,
            t: (key: string) => key,
            onCompleted: (ownId) => { calls.push(ownId); },
        });
        resetSparSettlements();
        const calls: string[] = [];
        const first = await runSparFlow(deps(fakeView('serious'), new SparFlowRunner(), calls));
        assert.isTrue(first !== null && first.started && first.result !== null, '完成');
        assert.equals('guanyu', calls.join(','), '完成的切磋記一次（己方武將）');
        await runSparFlow(deps(fakeView('serious'), new SparFlowRunner(), calls));
        assert.equals(1, calls.length, '同一 seed 的重複結算被擋，不再記');
        await runSparFlow(deps(fakeView(null), new SparFlowRunner(), calls));
        assert.equals(1, calls.length, '取消不記');
        resetSparSettlements();
        const flagOff = await withFlag(false, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            s.recordCityActivity(null, 'general', 'sparring', 'lead', true);
            return Object.keys((s as unknown as { _cityDevCounters: CityDevCounters })._cityDevCounters.used).length;
        });
        assert.equals(0, flagOff, '旗標關閉：切磋不記');
    });

    suite.test('生活圈活動：開場三種（打鐵、茶、打獵）都有紀錄點且可得經驗；無紀錄點的四種不接線；技能 id 對照與落點', () => {
        const find = (id: string) => CITY_DEV_TUNING.activities.find((a) => a.id === id);
        for (const id of ['smithing', 'music_tea', 'hunting']) {
            const a = find(id);
            assert.isTrue(a !== undefined && a.recordPoint !== null && a.exp > 0 && a.playerExp > 0, `${id} 可得經驗`);
        }
        for (const id of ['mishap_duel']) {
            assert.isTrue(find(id) !== undefined && find(id)?.recordPoint === null, `${id} 在資料中且沒有紀錄點（不接線）`);
        }
        assert.isTrue(find('academy') !== undefined && find('academy')?.recordPoint !== null && find('academy')?.recordPoint !== undefined, 'academy 學府結業已接線');
        assert.equals('smithing', lifeCityActivityOf('smithing').activityId);
        assert.equals('life_skill', lifeCityActivityOf('no_such_skill').activityId, '不認得的技能落到 life_skill');
        assert.equals('cooking_brew', lifeCityActivityOf('cooking', 'cooking_brew').activityId, '明講的活動優先');
        assert.equals('merchant', lifeCityActivityOf('x', 'trading').actor);
    });

    suite.test('學堂結業記一次（旗標開，修業真的結業）；沒有進行中的修業不記；旗標關閉不記、快照沒有 cityDev', async () => {
        FriendshipService.resetInstance();
        const counted = (s: GameSession) => Object.keys((s as unknown as { _cityDevCounters: CityDevCounters })._cityDevCounters.used).filter((k) => k.endsWith('|academy') && k.split('|').length === 2).length;
        const graduatedRecord = () => ({
            committed: { graduated: true, childId: 'lead', stats: { str: 210, lea: 180, int: 150, pol: 120, cha: 140 }, learnedTactics: [], learnedTraits: [] },
            before: null, action: null, frozenGameTime: { totalSeasonsElapsed: 12 }, onboardingDone: [], borrowLedger: {},
        });
        await withFlag(true, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            assert.isTrue((await s.graduateFromAcademy('lead', graduatedRecord().committed as never)) !== null, '沒有修業紀錄也能結業（名冊照寫）');
            assert.equals(0, counted(s), '沒有進行中的修業：不記（沒有完成）');
            (s as unknown as { _academyRecord: unknown })._academyRecord = graduatedRecord();
            assert.isTrue((await s.graduateFromAcademy('lead', graduatedRecord().committed as never)) !== null, '完成結業');
            assert.equals(1, counted(s), '結業的學堂記一次');
            assert.equals(false, (s as unknown as { isAcademyActive: boolean }).isAcademyActive, '結業後紀錄已清');
            await s.graduateFromAcademy('lead', graduatedRecord().committed as never);
            assert.equals(1, counted(s), '紀錄已清，再結業不記');
        });
        await withFlag(false, async () => {
            const s = await wiredSessionWith(['lead', 'b']);
            (s as unknown as { _academyRecord: unknown })._academyRecord = graduatedRecord();
            assert.isTrue((await s.graduateFromAcademy('lead', graduatedRecord().committed as never)) !== null, '旗標關閉：結業照常');
            assert.equals(0, counted(s), '旗標關閉不記');
            assert.equals(false, Object.prototype.hasOwnProperty.call(s.createSnapshot(new Date(0)), 'cityDev'), '旗標關：快照沒有 cityDev 欄位');
        });
    });

    suite.test('首城殘破、首年典型行動四季內達到小城（玩家按下升級）；官職開放數依規模，旗標關閉不變', async () => {
        await withFlag(true, async () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(11);
            const api = s as unknown as { recordCityActivity: (c: string | null, a: 'general' | 'merchant', act: string, p: string, pl: boolean) => void; _clock: { state: { totalSeasonsElapsed: number }; advanceSeason: () => unknown; restore: (st: { totalSeasonsElapsed: number }) => void }; _cityDev: CityDevState };
            const acts: [('general' | 'merchant'), string][] = [['general', 'smithing'], ['general', 'hunting'], ['general', 'music_tea'], ['general', 'fishing'], ['merchant', 'trading']];
            let seasons = 0;
            api._clock.restore({ ...api._clock.state, totalSeasonsElapsed: 0 });
            for (let q = 0; q < 4; q++) {
                if (q > 0) api._clock.advanceSeason();
                for (const [actor, act] of acts) api.recordCityActivity(null, actor, act, 'player', true);
                seasons++;
            }
            assert.equals(3, api._clock.state.totalSeasonsElapsed, '四個季次確實推進');
            const home = Object.keys(api._cityDev)[0] ?? '';
            const entry = api._cityDev[home];
            assert.isTrue(seasons === 4 && entry !== undefined, '四季後有城資料');
            const up = s.applyCityUpgrade(home);
            assert.isTrue(up.ok, `四季內升到小城（經驗 ${entry?.exp}）`);
            assert.equals('small', (up as { scale: string }).scale);
            const posts = s.officerPostCities().map((c) => c.devScale);
            assert.equals('small', posts[0] ?? '', '官職城帶規模');
            assert.equals(4, officialPostsOfScale('small').length);
            assert.equals(1, officialPostsOfScale('ruined').length);
            assert.equals('taishou', officialPostsOfScale('ruined')[0].id);
            assert.equals(7, officialPostsOfScale('middle').length);
            assert.equals(10, officialPostsOfScale('large').length);
            assert.equals(16, officialPostsOfScale('capital').length);
            const rejectOther = s.applyCityUpgrade('not_my_city');
            assert.isFalse(rejectOther.ok, '不是玩家的城拒絕');
        });
        await withFlag(false, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(11);
            assert.equals(false, s.officerPostCities().some((c) => c.devScale !== undefined), '旗標關閉：官職城不帶規模');
            assert.isFalse(s.applyCityUpgrade('x').ok, '旗標關閉：不升級');
        });
    });

    suite.test('季末：沒有玩家的城當地累積經驗（旗標開）；玩家的城只拿固定那一份', () => {
        const s = makeSession(new MemoryStorageAdapter());
        withFlagSync(true, () => {
            s.startNewGame(3);
            (s as unknown as { cityDevSeasonEnd: (n: number) => void }).cityDevSeasonEnd(4);
            const cd = (s as unknown as { _cityDev: CityDevState })._cityDev;
            const ids = Object.keys(cd);
            assert.isTrue(ids.length > 1, '非玩家城有資料');
            assert.isTrue(ids.some((id) => cd[id].exp > 0), '當地累積：至少一城經驗 > 0');
            const mine = (s as unknown as { _playerCityList: () => string[] })._playerCityList();
            assert.isTrue(mine.length > 0, '有玩家的城');
            for (const id of mine) assert.equals(CITY_DEV_TUNING.playerSeasonExp ?? 0, cd[id].exp, '玩家的城不被季末當地累積');
        });
    });

    suite.test('打探（scoutCity，走 UI port 扣款）：不能打探自己的城；level 1 扣 25 銀（情報檔位表）；銀不足不記；每城每季 3 次；換季歸 0 但記得打探過；旗標關閉拒絕', async () => {
        await withFlag(true, async () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.configureFamily(familyJson);
            s.startNewGame(5);
            const L = s.silverLedger;
            const calls: number[] = [];
            const port = scoutPort(s, calls);
            const setSilver = (n: number): void => { const cur = L.silverBalance(); if (cur > 0) L.spendSilver(cur); if (n > 0) L.creditSilver(n); };
            assert.equals(25, listIntelTiers()[0].cost, '檔位 1（rumor）價 25');
            const mine = s.officerPostCities()[0]?.cityId ?? '';
            setSilver(300);
            assert.equals('city.scout.own', (await purchaseCityScout(port, mine) as { reasonKey: string }).reasonKey, '自己的城：拒絕（reason 鍵）');
            assert.equals(0, calls.length, '自己的城不走扣款');
            assert.equals(300, L.silverBalance(), '自己的城不扣錢');
            const owned = (s as unknown as { _playerCityList: () => string[] })._playerCityList();
            const other = Array.from(cityTributeCatalog(s.cityTributeHome()).keys()).find((id) => !owned.includes(id)) ?? '';
            assert.isTrue(other !== '', '有別家的城');
            assert.equals('rough', s.cityScreen.cityStatusView(other)?.detail ?? '', '沒打探過：粗略');
            setSilver(10);
            const before = L.silverBalance();
            assert.equals('no_silver', (await purchaseCityScout(port, other) as { reasonKey: string }).reasonKey, '銀不足（1 檔 25）：拒絕，reason 同情報購買');
            assert.equals(0, s.cityScoutCount(other), '銀不足不記次數');
            assert.equals(before, L.silverBalance(), '銀不足不扣錢');
            assert.equals('rough', s.cityScreen.cityStatusView(other)?.detail ?? '', '拒絕後仍是粗略');
            setSilver(300);
            const r1 = await purchaseCityScout(port, other) as { ok: boolean; count: number; level: number };
            assert.isTrue(r1.ok && r1.count === 1 && r1.level === 1, '第一次成功（1 檔）');
            assert.equals(300 - tierCost(1), L.silverBalance(), '1 檔扣 25 銀');
            assert.equals('full', s.cityScreen.cityStatusView(other)?.detail ?? '', '打探後看到詳細');
            const r2 = await purchaseCityScout(port, other) as { ok: boolean; count: number };
            assert.isTrue(r2.ok && r2.count === 2, '第二次');
            const r3 = await purchaseCityScout(port, other) as { ok: boolean; count: number };
            assert.isTrue(r3.ok && r3.count === 3, '第三次');
            assert.equals(300 - 3 * tierCost(1), L.silverBalance(), '三次共扣 75 銀');
            const callsBefore = calls.length;
            assert.equals('city.scout.limit', (await purchaseCityScout(port, other) as { reasonKey: string }).reasonKey, '本季第四次：已達上限');
            assert.equals(callsBefore, calls.length, '第四次不走扣款');
            assert.equals(300 - 3 * tierCost(1), L.silverBalance(), '第四次不扣錢');
            const sess = s as unknown as { _saveExtra: { cityExtra?: CityExtra } };
            sess._saveExtra = { ...sess._saveExtra, cityExtra: clearScouts(sess._saveExtra.cityExtra ?? {}) };
            assert.equals(0, s.cityScoutCount(other), '換季：本季次數歸 0');
            assert.equals('full', s.cityScreen.cityStatusView(other)?.detail ?? '', '換季後仍記得打探過（詳細）');
            assert.equals(1, (await purchaseCityScout(port, other) as { count: number }).count, '換季後再打探從 1 起算');
        });
        await withFlag(false, async () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            assert.equals('city.scout.off', (await purchaseCityScout(scoutPort(s, []), 'x') as { reasonKey: string }).reasonKey, '旗標關：拒絕');
            assert.equals('city.scout.off', (s.cityScreen.scoutCity('x') as { reasonKey: string }).reasonKey, '旗標關：scoutCity 也拒絕');
        });
    });

    suite.test('檔位 4 以上回 city.scout.level，不扣不記（檔位 2、3 見 CityScoutTier.test）；level 1 扣 25 後城內容與打探前相同（只有 detail 由粗略變詳細）', async () => {
        await withFlag(true, async () => {
            for (const level of [4]) {
                const s = makeSession(new MemoryStorageAdapter());
                s.configureFamily(familyJson);
                s.startNewGame(5);
                const owned = (s as unknown as { _playerCityList: () => string[] })._playerCityList();
                const other = Array.from(cityTributeCatalog(s.cityTributeHome()).keys()).find((id) => !owned.includes(id)) ?? '';
                const L = s.silverLedger;
                const cur = L.silverBalance();
                if (cur > 0) L.spendSilver(cur);
                L.creditSilver(300);
                const calls: number[] = [];
                assert.equals('city.scout.level', (await purchaseCityScout(scoutPort(s, calls), other, level) as { reasonKey: string }).reasonKey, `檔位 ${level}：city.scout.level（UI）`);
                assert.equals('city.scout.level', (s.cityScreen.scoutCity(other, level) as { reasonKey: string }).reasonKey, `檔位 ${level}：city.scout.level（scoutCity）`);
                assert.equals(0, calls.length, `檔位 ${level}：不走扣款`);
                assert.equals(300, L.silverBalance(), `檔位 ${level}：不扣錢`);
                assert.equals(0, s.cityScoutCount(other), `檔位 ${level}：不記次數`);
            }
            const s = makeSession(new MemoryStorageAdapter());
            s.configureFamily(familyJson);
            s.startNewGame(5);
            const owned = (s as unknown as { _playerCityList: () => string[] })._playerCityList();
            const other = Array.from(cityTributeCatalog(s.cityTributeHome()).keys()).find((id) => !owned.includes(id)) ?? '';
            const L = s.silverLedger;
            const cur0 = L.silverBalance();
            if (cur0 > 0) L.spendSilver(cur0);
            L.creditSilver(300);
            const calls: number[] = [];
            const r = await purchaseCityScout(scoutPort(s, calls), other, 1) as { ok: boolean; level: number };
            assert.isTrue(r.ok && r.level === 1, '檔位 1 成功');
            assert.equals(tierCost(1), calls[0], '檔位 1 經 UI port 扣 25');
            assert.equals(300 - tierCost(1), L.silverBalance(), '檔位 1 扣 25 銀');
            const viaPort = JSON.stringify(s.cityScreen.cityStatusView(other));
            const plain = makeSession(new MemoryStorageAdapter());
            plain.configureFamily(familyJson);
            plain.startNewGame(5);
            assert.isTrue(plain.recordCityScout(other, 1).ok, '對照組：只記次數（不扣錢）');
            assert.equals(viaPort, JSON.stringify(plain.cityScreen.cityStatusView(other)), '城內容與只記次數的對照組相同（扣款不改城的內容）');
            assert.equals('full', s.cityScreen.cityStatusView(other)?.detail ?? '', '打探後 detail 為詳細');
        });
    });

    suite.test('CityScreenApi（GameSession.cityScreen）：城況、官職、任命、自動任命、城市經驗、升級；旗標關閉全部為 null／拒絕', async () => {
        await withFlag(true, async () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            const home = s.officerPostCities()[0]?.cityId ?? '';
            assert.isTrue(home !== '', '有玩家的城');
            const status = api.cityStatusView(home);
            assert.isTrue(status !== null && status.owned, '城況：玩家的城');
            assert.equals('ruined', status?.scale.id ?? '');
            assert.equals(10, status?.items.length ?? 0);
            const posts = api.officerPostsView(home);
            assert.equals(1, posts?.posts.length ?? 0, '殘破城只開太守');
            assert.equals('taishou', posts?.posts[0]?.postId ?? '');
            const gid = Array.from(s.officerPostGenerals().keys())[0] ?? '';
            const cands = api.officerCandidates(home, 'taishou');
            assert.isTrue(cands.length > 0, '有候選人');
            const set = api.setOfficerAppointment(home, 'taishou', gid);
            assert.isTrue(set.ok, '任命太守成功');
            assert.equals(gid, api.officerPostsView(home)?.posts[0]?.holder?.generalId ?? '', '畫面看得到現任');
            assert.isTrue(api.setOfficerAppointment(home, 'taishou', null).ok, '拿下成功');
            const other = Array.from(s.officerPostGenerals().keys())[1] ?? '';
            if (other !== '') {
                assert.isTrue(api.setOfficerAppointment(home, 'taishou', gid).ok, '重新任命');
                const junior = api.setOfficerAppointment(home, 'junchen', gid);
                assert.equals('busy', (junior as { reason: string }).reason, '已任太守：不移動則 busy');
                assert.equals(home, (junior as { city?: string }).city ?? '', 'busy 附城');
                assert.equals('taishou', (junior as { post?: string }).post ?? '', 'busy 附官職');
                assert.isTrue(api.setOfficerAppointment(home, 'junchen', gid, true).ok, 'move=true 換職成功');
                assert.equals(null, api.officerPostsView(home)?.posts.find((p) => p.postId === 'taishou')?.holder ?? null, '舊職拿下');
            }
            assert.isTrue(api.autoAppointOfficersRealm() >= 0, '全境自動任命回傳換格數');
            assert.isTrue(api.cityExpView(home) !== null, '城市經驗頁');
            assert.isFalse(api.applyCityUpgrade('not_my_city').ok, '升級：不是玩家的城拒絕');
            assert.equals(null, api.cityStatusView('no_such_city'), '不存在的城回 null');
        });
        await withFlag(false, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(5);
            const api = s.cityScreen;
            assert.equals(null, api.cityStatusView('x'), '旗標關：城況 null');
            assert.equals(null, api.officerPostsView('x'), '旗標關：官職 null');
            assert.equals(null, api.cityExpView('x'), '旗標關：經驗 null');
            assert.equals(0, api.officerCandidates('x', 'taishou').length, '旗標關：無候選');
        });
    });

    suite.test('接線：生活技能練習（旗標開）記入玩家根據地的城市經驗；旗標關：經驗不變、快照沒有 cityDev 欄位', async () => {
        const cityOf = (s: GameSession) => (s as unknown as { _cityDev: CityDevState })._cityDev;
        const play = (s: GameSession) => s.applyLifeSkillPractice('gen_life_x', 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 5 });
        await withFlag(true, async () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(9);
            assert.equals(0, Object.keys(cityOf(s)).length, '新局沒有城資料');
            assert.isTrue(play(s).ok, '練習成功');
            const ids = Object.keys(cityOf(s));
            assert.equals(1, ids.length, '玩家根據地記一筆');
            assert.isTrue(cityOf(s)[ids[0]].exp > 0, '城市經驗增加');
            assert.isTrue(s.createSnapshot(new Date(0)).cityDev !== undefined, '旗標開：快照寫 cityDev');
        });
        await withFlag(false, () => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(9);
            assert.isTrue(play(s).ok, '練習成功');
            assert.equals(0, Object.keys(cityOf(s)).length, '旗標關：城資料不動');
            assert.equals(false, Object.prototype.hasOwnProperty.call(s.createSnapshot(new Date(0)), 'cityDev'), '旗標關：快照沒有 cityDev 欄位');
        });
    });

    suite.test('接線：主角親自練習（PROTAGONIST_PRACTICE_ID）按親自做計城市經驗，幫手仍按幫手', async () => {
        const gain = async (id: string) => {
            const s = makeSession(new MemoryStorageAdapter());
            s.startNewGame(9);
            assert.isTrue(s.applyLifeSkillPractice(id, 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 5 }).ok, '練習成功');
            return Object.values((s as unknown as { _cityDev: CityDevState })._cityDev)[0].exp;
        };
        const act = CITY_DEV_TUNING.activities.find((a) => a.id === 'smithing')!;
        await withFlag(true, async () => {
            assert.equals(act.playerExp, await gain('protagonist'), '主角親自');
            assert.equals(act.exp, await gain('gen_life_x'), '幫手');
        });
    });

    suite.test('玩家城過季固定經驗：設 0 不寫入；設 10 換季只給一次、讀檔不重給、剛失去的城不給', async () => {
        const tuning = CITY_DEV_TUNING as unknown as { playerSeasonExp: number };
        assert.equals(10, tuning.playerSeasonExp, '資料預設 10（2026-12-29 裁定）');
        tuning.playerSeasonExp = 0;
        const cd = (s: GameSession) => (s as unknown as { _cityDev: CityDevState })._cityDev;
        const mineOf = (s: GameSession) => (s as unknown as { _playerCityList: () => string[] })._playerCityList();
        const settle = (s: GameSession) => s.settleSeasonPayroll(seasonPayroll as unknown as SeasonPayrollConfig);
        await withFlag(true, async () => {
            const zero = makeSession(new MemoryStorageAdapter());
            zero.startNewGame(3);
            await settle(zero);
            assert.equals(0, mineOf(zero).filter((id) => cd(zero)[id] !== undefined).length, '0：玩家城不寫入');
            tuning.playerSeasonExp = 10;
            try {
                const adapter = new MemoryStorageAdapter();
                const s = makeSession(adapter);
                s.startNewGame(3);
                const home = mineOf(s)[0];
                assert.isTrue((await settle(s)) !== null, '有結算');
                assert.equals(10, cd(s)[home].exp, '換季給 10');
                assert.equals(null, await settle(s), '同季不再結算');
                assert.equals(10, cd(s)[home].exp, '只給一次');
                await s.save();
                const loaded = makeSession(adapter);
                assert.isTrue(await loaded.load(), '讀檔成功');
                assert.equals(null, await settle(loaded), '讀檔後同季不重算');
                assert.equals(10, cd(loaded)[home].exp, '讀檔不重給');
                (s as unknown as { _playerCityList: () => string[] })._playerCityList = () => [];
                (s as unknown as { cityDevSeasonEnd: (n: number) => void }).cityDevSeasonEnd(1);
                const after = cd(s)[home].exp;
                const other = makeSession(new MemoryStorageAdapter());
                other.startNewGame(3);
                (other as unknown as { _playerCityList: () => string[] })._playerCityList = () => [];
                tuning.playerSeasonExp = 0;
                (other as unknown as { _cityDev: CityDevState })._cityDev = { [home]: { scale: 'ruined', exp: 10, largeType: null } };
                (other as unknown as { cityDevSeasonEnd: (n: number) => void }).cityDevSeasonEnd(1);
                assert.equals(cd(other)[home].exp, after, '剛失去的城不給固定經驗（只剩原有的當地累積）');
            } finally { tuning.playerSeasonExp = 10; }
        });
    });

    return suite;
}
