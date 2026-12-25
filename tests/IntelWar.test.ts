/**
 * IntelWar.test.ts — 情報戰與計中計核心（雲端 B 線）
 *
 * 涵蓋：設定檔檢查、世界基準、門檻與三種機率、挑計、天氣剋計、完整流程、作廢與士氣代價、
 * 停下來問玩家再續算、同種子重演、不洩漏對方有沒有軍師、傳記紀錄、10 萬場抽樣。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { SIM_CASES, SIM_WORLD, WIN_POINTS_PER_STRENGTH, simTable, simulateIntelWar } from './IntelWarSim';
import { BattleTactic, TerrainType, TroopType, Weather } from '../assets/scripts/shared/CommonEnums';
import { SCENE_GAMBIT_GATES } from '../assets/scripts/core/systems/SceneGambitRules';
import {
    SCHEME_IDS, SCHEME_NAME_KEYS, SCHEME_OUTCOMES, loadIntelWarTuning, validateIntelWarTuning, type IntelWarTuning, type SchemeId, type SchemeOutcome,
} from '../assets/scripts/core/systems/intel/IntelWarConfig';
import {
    counterRate, detectRate, effectiveIntellect, schemeSuccessRate, schemeThreshold, worldIntellectOf,
} from '../assets/scripts/core/systems/intel/IntelWarRates';
import { createIntelWarRoll } from '../assets/scripts/core/systems/intel/IntelWarRng';
import {
    listSchemes, otherSide, pickScheme, planScheme, schemeBlockOf, schemeStrength, terrainCountsOf, type BattlefieldView, type SchemeCandidate,
} from '../assets/scripts/core/systems/intel/SchemePicker';
import {
    AUTO_COMMAND, answerIntelWar, autoResponse, resolveIntelWar, type IntelWarCommand, type IntelWarInput, type IntelWarResolved, type SchemeResult,
} from '../assets/scripts/core/systems/intel/IntelWar';
import { schemeConfidence, strategistWarning, type WarningInput } from '../assets/scripts/core/systems/intel/StrategistWarning';
import { intelWarRecords, mastermindOf, type ChronicleContext } from '../assets/scripts/core/systems/intel/IntelWarChronicle';

const T = loadIntelWarTuning();
const FIRE = BattleTactic.FireAttack;
const FLOOD = BattleTactic.FloodAttack;
const RAID = BattleTactic.NightRaid;
const AMBUSH = BattleTactic.AmbushAttack;
const ROCK = BattleTactic.RockSlide;
const SIEGE = BattleTactic.Siege;
const ROOT = path.join(__dirname, '..');
const INTEL_DIR = path.join(ROOT, 'assets/scripts/core/systems/intel');

function near(expected: number, actual: number, eps = 1e-9): void {
    if (!(Math.abs(expected - actual) <= eps)) throw new Error(`應約為 ${expected}，得到 ${actual}`);
}
function json(v: unknown): string { return JSON.stringify(v); }
function copy(): any { return JSON.parse(json(T)); }
/** 改幾個數字做出另一份設定 */
function tuned(edit: (t: any) => void): IntelWarTuning {
    const t = copy();
    edit(t);
    return validateIntelWarTuning(t);
}
function field(over: Partial<BattlefieldView> = {}): BattlefieldView {
    return {
        weather: Weather.Clear, terrain: { [TerrainType.Plain]: 40 }, attacker: 'ally',
        troops: { ally: { [TroopType.Pikeman]: 2 }, foe: { [TroopType.Pikeman]: 2 } }, ...over,
    };
}
function input(over: Partial<IntelWarInput> = {}): IntelWarInput {
    return {
        seed: 1, world: SIM_WORLD, field: field(), ally: { commanderInt: 85, intel: 60 }, foe: { commanderInt: 85, intel: 60 }, ...over,
    };
}
function cmd(scheme: IntelWarCommand['scheme'], response: IntelWarCommand['response'] = 'auto'): IntelWarCommand { return { scheme, response }; }
function resolved(i: IntelWarInput, ally: IntelWarCommand, foe: IntelWarCommand, t: IntelWarTuning = T): IntelWarResolved {
    const out = resolveIntelWar(i, { ally, foe }, t);
    if (out.status !== 'resolved') throw new Error(`應算完，卻是 ${json(out)}`);
    return out;
}
/** 不經檢查的設定：只給測試走固定分支用，正式設定不接受 0 或 1 */
function unchecked(edit: (t: any) => void): IntelWarTuning {
    const t = copy();
    edit(t);
    return t as IntelWarTuning;
}
/** 指定三個機率（0 或 1），讓流程走向固定的結局 */
function forced(success: number, detect: number, counter: number): IntelWarTuning {
    return unchecked((t) => {
        Object.assign(t.success, { baseRate: success, belowThresholdRate: success, maxRate: success, ratePerPoint: 0 });
        Object.assign(t.detect, { minRate: detect, maxRate: detect });
        Object.assign(t.counter, { minRate: counter, maxRate: counter });
    });
}
function foeFire(t: IntelWarTuning, response: IntelWarCommand['response']): SchemeResult {
    return resolved(input(), cmd('none', response), cmd(FIRE), t).results[0];
}

export function createIntelWarSuite(): TestSuite {
    const suite = new TestSuite('IntelWar (情報戰與計中計)');
    const test = (name: string, fn: () => void): void => { suite.test(name, fn); };

    // ── 設定檔 ──
    test('設定檔通過檢查，六種計都有', () => { assert.equals(6, Object.keys(T.schemes).length); });
    test('每一計的情報門檻與現有場景戰法一致', () => {
        for (const id of SCHEME_IDS) assert.equals(SCENE_GAMBIT_GATES[id]!.intelThreshold, T.schemes[id].intelRequired, id);
    });
    test('每一計都有短名翻譯鍵，且都在申請檔裡', () => {
        const keys = requestKeys();
        for (const id of SCHEME_IDS) assert.isTrue(keys.indexOf(SCHEME_NAME_KEYS[id]) >= 0, id);
    });
    const bad: [string, (t: any) => void][] = [
        ['缺一整段', (t) => { delete t.detect; }],
        ['機率超過 1', (t) => { t.success.maxRate = 1.2; }],
        ['機率是 NaN', (t) => { t.counter.baseRate = NaN; }],
        ['識破下限高於上限', (t) => { t.detect.minRate = 0.9; }],
        ['不到門檻反而更容易成功', (t) => { t.success.belowThresholdRate = 0.6; }],
        ['少一計', (t) => { delete t.schemes['fire-attack']; }],
        ['多一個不認得的計', (t) => { t.schemes['tea-party'] = t.schemes['fire-attack']; }],
        ['天氣代碼打錯', (t) => { t.schemes['fire-attack'].weather.RAIN = 0.5; }],
        ['地形需求打錯', (t) => { t.schemes['flood-attack'].requiredTerrains = ['sea']; }],
        ['失敗卻不作廢', (t) => { t.limits.spentOutcomes = ['landed']; }],
        ['次數上限不是整數', (t) => { t.limits.maxSchemesPerSide = 1.5; }],
        ['提醒的情報分級顛倒', (t) => { t.warning.vagueIntel = 90; }],
    ];
    for (const [name, edit] of bad) test(`設定檔壞掉要丟錯：${name}`, () => { assert.throws(() => tuned(edit)); });
    test('設定檔不是物件要丟錯', () => { assert.throws(() => validateIntelWarTuning(null)); });

    // ── 世界基準與門檻 ──
    test('用真的武將名單算：六成位 73、中位數 70（和規格相同）', () => {
        const generals = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8')) as { int: number }[];
        assert.equals(json({ base: 73, median: 70 }), json(worldIntellectOf(generals.map((g) => g.int), T)));
    });
    test('空名單用備用值', () => { assert.equals(json({ base: 73, median: 70 }), json(worldIntellectOf([], T))); });
    test('偶數人數的中位數取中間兩個平均', () => { assert.equals(55, worldIntellectOf([80, 40, 50, 60], T).median); });
    test('只有一個人也算得出來', () => { assert.equals(json({ base: 66, median: 66 }), json(worldIntellectOf([66], T))); });
    test('不會改動傳進來的名單', () => { const a = [3, 1, 2]; worldIntellectOf(a, T); assert.equals('3,1,2', a.join()); });
    test('名單有壞資料要丟錯', () => { assert.throws(() => worldIntellectOf([70, NaN], T)); });
    test('世界變聰明，門檻跟著變高', () => {
        const low = schemeThreshold(80, worldIntellectOf([50, 60, 70], T), T);
        const high = schemeThreshold(80, worldIntellectOf([70, 80, 90], T), T);
        assert.isTrue(high > low);
    });
    test('門檻：對手智力 75 → 74.5', () => { near(74.5, schemeThreshold(75, SIM_WORLD, T)); });
    test('門檻：對手比中位數笨，門檻會降低', () => { near(70, schemeThreshold(60, SIM_WORLD, T)); });
    test('門檻：這一計的難度會加上去', () => { near(79.5, schemeThreshold(75, SIM_WORLD, T, 5)); });
    test('主將和軍師取較高的那位', () => {
        assert.equals(90, effectiveIntellect({ commanderInt: 60, strategistInt: 90 }));
        assert.equals(80, effectiveIntellect({ commanderInt: 80, strategistInt: 50 }));
    });
    test('沒有軍師就看主將', () => { assert.equals(60, effectiveIntellect({ commanderInt: 60, strategistInt: null })); });
    test('智力是負數或 NaN 要丟錯', () => {
        assert.throws(() => effectiveIntellect({ commanderInt: -1 }));
        assert.throws(() => effectiveIntellect({ commanderInt: 60, strategistInt: NaN }));
    });

    // ── 三種機率，對照規格第五節 ④ 的表 ──
    test('用計成功率：95 對 75 約 81%', () => { near(0.8075, schemeSuccessRate(95, schemeThreshold(75, SIM_WORLD, T), T)); });
    test('用計成功率：85 對 85 約 61%', () => { near(0.6125, schemeSuccessRate(85, schemeThreshold(85, SIM_WORLD, T), T)); });
    test('用計成功率：剛好到門檻是 50%', () => { near(0.5, schemeSuccessRate(73, 73, T)); });
    test('用計成功率：再聰明也不超過 85%', () => { near(0.85, schemeSuccessRate(200, 73, T)); });
    test('用計成功率：不到門檻剩 15%', () => { near(0.15, schemeSuccessRate(75, schemeThreshold(95, SIM_WORLD, T), T)); });
    test('會讓單場推出軍師的 0 與 1，設定檔不接受', () => {
        for (const [part, key, v] of [['success', 'belowThresholdRate', 0], ['success', 'maxRate', 1], ['detect', 'minRate', 0], ['detect', 'maxRate', 1], ['counter', 'minRate', 0], ['counter', 'maxRate', 1]] as const) {
            assert.throws(() => tuned((x) => { x[part][key] = v; }), `${part}.${key}=${v}`);
        }
    });
    const detectCases: [string, number, number, number, number][] = [
        ['95 對 75、情報 60 → 60%', 95, 75, 60, 0.6], ['85 對 85、情報 60 → 40%', 85, 85, 60, 0.4], ['75 對 95、情報 60 → 20%', 75, 95, 60, 0.2],
        ['下限 5%', 10, 100, 0, 0.05], ['上限 80%', 100, 10, 100, 0.8],
    ];
    for (const [name, a, b, intel, want] of detectCases) test(`識破率：${name}`, () => { near(want, detectRate(a, b, intel, T)); });
    test('識破率：情報超過 100 不再加', () => { near(detectRate(80, 80, 100, T), detectRate(80, 80, 999, T)); });
    test('識破率：情報越高越容易識破', () => { assert.isTrue(detectRate(80, 80, 80, T) > detectRate(80, 80, 20, T)); });
    const counterCases: [string, number, number, number][] = [
        ['95 對 75 → 60%', 95, 75, 0.6], ['85 對 85 → 40%', 85, 85, 0.4], ['75 對 95 → 20%', 75, 95, 0.2], ['下限 15%', 10, 100, 0.15], ['上限 70%', 100, 10, 0.7],
    ];
    for (const [name, a, b, want] of counterCases) test(`將計就計成功率：${name}`, () => { near(want, counterRate(a, b, T)); });

    // ── 天氣剋計、地形、兵種 ──
    const at = (id: SchemeId, over: Partial<BattlefieldView>): number => schemeStrength(id, 'ally', field(over), T);
    test('下雨火計變弱', () => { assert.isTrue(at(FIRE, { weather: Weather.Rain }) < at(FIRE, {})); });
    test('大風火計變強', () => { assert.isTrue(at(FIRE, { weather: Weather.Windy }) > at(FIRE, {})); });
    test('下雨水計變強', () => { assert.isTrue(at(FLOOD, { weather: Weather.Rain }) > at(FLOOD, {})); });
    test('森林多，火計變強', () => { assert.isTrue(at(FIRE, { terrain: { [TerrainType.Forest]: 40 } }) > at(FIRE, {})); });
    test('地形照占比算，半森林的效果在中間', () => { near(1.125, at(FIRE, { terrain: { [TerrainType.Forest]: 5, [TerrainType.Plain]: 5 } })); });
    test('自己帶騎兵，夜襲變強；帶盾兵變弱', () => {
        const own = (t: TroopType): number => at(RAID, { troops: { ally: { [t]: 1 }, foe: {} } });
        assert.isTrue(own(TroopType.Cavalry) > own(TroopType.Pikeman) && own(TroopType.Pikeman) > own(TroopType.Shield));
    });
    test('水計對水軍變弱', () => {
        assert.isTrue(at(FLOOD, { troops: { ally: {}, foe: { [TroopType.Navy]: 1 } } }) < at(FLOOD, { troops: { ally: {}, foe: {} } }));
    });
    test('地形兵種加成封頂 1.25 倍，大風仍然再加強', () => {
        const best = { terrain: { [TerrainType.Forest]: 1 }, troops: { ally: { [TroopType.Archer]: 1 }, foe: { [TroopType.Navy]: 1 } } };
        near(1.25, at(FIRE, best)); near(1.25 * 1.3, at(FIRE, { ...best, weather: Weather.Windy }));
    });
    test('地形兵種再差也不低於下限，但天氣可以讓計完全失效', () => {
        const t = tuned((x) => { x.schemes['fire-attack'].weather.RAINY = 0; });
        near(0, schemeStrength(FIRE, 'ally', field({ weather: Weather.Rain }), t));
        const weak = tuned((x) => { x.schemes['fire-attack'].terrain.plain = 0.1; });
        near(0.5, schemeStrength(FIRE, 'ally', field(), weak));
    });
    test('敵我用同一套：兩邊條件互換，效果一樣', () => {
        const f = field({ troops: { ally: { [TroopType.Archer]: 2 }, foe: { [TroopType.Navy]: 1 } } });
        const g = field({ troops: { ally: { [TroopType.Navy]: 1 }, foe: { [TroopType.Archer]: 2 } } });
        for (const id of SCHEME_IDS) near(schemeStrength(id, 'ally', f, T), schemeStrength(id, 'foe', g, T));
    });
    test('兵種欄位的先後順序不影響結果', () => {
        const a = { [TroopType.Archer]: 1, [TroopType.Navy]: 3, [TroopType.Cavalry]: 7 };
        const b = { [TroopType.Cavalry]: 7, [TroopType.Navy]: 3, [TroopType.Archer]: 1 };
        for (const id of SCHEME_IDS) assert.equals(at(id, { troops: { ally: a, foe: a } }), at(id, { troops: { ally: b, foe: b } }));
    });
    test('數量是負數要丟錯', () => { assert.throws(() => at(FIRE, { terrain: { [TerrainType.Plain]: -1 } })); });
    test('關卡地形格轉成格數', () => {
        const got = terrainCountsOf([[TerrainType.Plain, TerrainType.River], [TerrainType.Plain, TerrainType.Plain]]);
        assert.equals(3, got[TerrainType.Plain]); assert.equals(1, got[TerrainType.River]);
    });

    // ── 能不能用、怎麼挑 ──
    const block = (id: string, over: Partial<BattlefieldView> = {}, intel = 100, used = 0, spent: SchemeId[] = []): string | null =>
        schemeBlockOf(id as SchemeId, 'ally', field(over), intel, used, spent, T);
    test('沒有河不能用水計', () => { assert.equals('terrain', block(FLOOD)); assert.equals(null, block(FLOOD, { terrain: { [TerrainType.River]: 1 } })); });
    test('沒有山不能落石', () => { assert.equals('terrain', block(ROCK)); });
    test('守方不能用攻城', () => {
        const over = { terrain: { [TerrainType.Fortress]: 1 } };
        assert.equals(null, block(SIEGE, over)); assert.equals('attacker-only', block(SIEGE, { ...over, attacker: 'foe' }));
    });
    test('情報不到 45 不能伏兵', () => {
        const over = { terrain: { [TerrainType.Forest]: 1 } };
        assert.equals('intel', block(AMBUSH, over, 44)); assert.equals(null, block(AMBUSH, over, 45));
    });
    test('用過的計和次數用完都會擋', () => { assert.equals('spent', block(FIRE, {}, 100, 0, [FIRE])); assert.equals('limit', block(FIRE, {}, 100, 1)); });
    test('不認得的計會擋，包括 toString 這種怪名字', () => {
        assert.equals('unknown-scheme', block('tea-party')); assert.equals('unknown-scheme', block('toString')); assert.equals('unknown-scheme', block('normal'));
    });
    test('平原、情報 0：只剩火計', () => { assert.equals(FIRE, listSchemes('ally', field(), 0, 0, [], T).map((c) => c.scheme).join()); });
    test('沒有計可用就不用', () => { assert.equals(null, pickScheme([], 0.5, T)); });
    test('效果太差就不用計', () => { assert.equals(null, pickScheme([{ scheme: FIRE, strength: 0.4 }], 0.5, T)); });
    test('只從接近最好的計裡挑', () => {
        for (let i = 0; i < 50; i++) assert.equals(FLOOD, pickScheme([{ scheme: FIRE, strength: 0.6 }, { scheme: FLOOD, strength: 1.4 }], i / 50, T));
    });
    test('差不多好的計都有機會被挑到', () => {
        const pool: SchemeCandidate[] = [{ scheme: FIRE, strength: 1 }, { scheme: FLOOD, strength: 1 }];
        assert.equals(FIRE, pickScheme(pool, 0.1, T)); assert.equals(FLOOD, pickScheme(pool, 0.9, T));
    });
    const share = (weather: Weather, want: SchemeId): number => {
        const f = field({ weather, terrain: { [TerrainType.River]: 10, [TerrainType.Plain]: 30 } });
        let n = 0;
        for (let s = 0; s < 1000; s++) if (planScheme('foe', f, 0, 0, [], T, createIntelWarRoll(s)) === want) n++;
        return n / 1000;
    };
    test('雨天敵方改用水計，不用火計', () => { near(1, share(Weather.Rain, FLOOD)); });
    test('大風天敵方偏好火計', () => { assert.isTrue(share(Weather.Windy, FIRE) > share(Weather.Clear, FIRE)); });

    // ── 五種結局 ──
    test('用計失敗：沒人受害，對方士氣小升', () => {
        const r = foeFire(forced(0, 0, 0), 'break');
        assert.equals('failed', r.outcome); assert.equals(null, r.victim); assert.equals(0, r.strength);
        assert.equals(json({ side: 'ally', amount: T.misuse.opponentMoraleDelta }), json(r.moraleGain));
    });
    test('沒識破：中計，吃全部效果', () => {
        const r = foeFire(forced(1, 0, 0), 'break');
        assert.equals('landed', r.outcome); assert.equals('ally', r.victim); near(1, r.strength); assert.equals(null, r.moraleGain);
    });
    test('識破後破解：完全無效', () => {
        const r = foeFire(forced(1, 1, 1), 'break');
        assert.equals('broken', r.outcome); assert.equals(null, r.victim); assert.equals(0, r.strength);
    });
    test('將計就計成功：用計的人自己吃一半', () => {
        const r = foeFire(forced(1, 1, 1), 'turn');
        assert.equals('turned', r.outcome); assert.equals('foe', r.victim); near(0.5, r.strength);
    });
    test('將計就計失手：識破的人吃一半', () => {
        const r = foeFire(forced(1, 1, 0), 'turn');
        assert.equals('turnFailed', r.outcome); assert.equals('ally', r.victim); near(0.5, r.strength);
    });
    test('最多到計中計：被將計就計的一方沒有再回應的機會', () => {
        // 雙方都選將計就計且必成：仍然只有一筆 turned，不會再往下反制
        const out = resolved(input(), cmd('none', 'turn'), cmd(FIRE, 'turn'), forced(1, 1, 1));
        assert.equals('turned', out.results.map((r) => r.outcome).join());
    });
    test('雨天中火計，效果比晴天小', () => {
        const t = forced(1, 0, 0);
        const rainy = resolved(input({ field: field({ weather: Weather.Rain }) }), cmd('none'), cmd(FIRE), t).results[0];
        near(0.5, rainy.strength);
    });
    test('攻方先判定', () => {
        const by = (attacker: 'ally' | 'foe'): string => resolved(input({ field: field({ attacker }) }), cmd(FIRE), cmd(FIRE)).results.map((r) => r.by).join();
        assert.equals('ally,foe', by('ally')); assert.equals('foe,ally', by('foe'));
    });
    test('雙方都不用計就沒有結果', () => { assert.equals(0, resolved(input(), cmd('none'), cmd('none')).results.length); });
    test('自動應對：主將智力高出 10 才將計就計，差 1 點就求穩破解', () => {
        assert.equals('turn', autoResponse(90, 80, T)); assert.equals('break', autoResponse(89, 80, T));
    });

    // ── 作廢與次數 ──
    const two = unchecked((t) => { t.limits.maxSchemesPerSide = 2; Object.assign(t.success, { baseRate: 0, belowThresholdRate: 0, maxRate: 0 }); });
    test('失敗的計整場不能再用，別的計還可以', () => {
        const first = resolved(input(), cmd(FIRE), cmd('none'), two);
        const again = resolveIntelWar(input({ usage: first.usage }), { ally: cmd(FIRE), foe: cmd('none') }, two);
        assert.equals(json({ status: 'rejected', side: 'ally', reason: 'spent' }), json(again));
        assert.equals(RAID, resolved(input({ usage: first.usage }), cmd(RAID), cmd('none'), two).results[0].scheme);
    });
    test('預設一場一計，第二次會被擋', () => {
        const first = resolved(input(), cmd(FIRE), cmd('none'));
        const again = resolveIntelWar(input({ usage: first.usage }), { ally: cmd(RAID), foe: cmd('none') });
        assert.equals(json({ status: 'rejected', side: 'ally', reason: 'limit' }), json(again));
    });
    test('不會改動傳進來的使用紀錄', () => {
        const usage = { ally: { used: 0, spent: [] as SchemeId[] } };
        resolved(input({ usage }), cmd(FIRE), cmd('none'));
        assert.equals(json({ ally: { used: 0, spent: [] } }), json(usage));
    });
    test('同一場第二次用計會重新擲骰，不是照抄第一次', () => {
        const t = tuned((x) => { x.limits.maxSchemesPerSide = 2; });
        let differ = 0;
        for (let seed = 0; seed < 200; seed++) {
            const a = resolved(input({ seed }), cmd(FIRE), cmd('none'), t).results[0].outcome;
            const b = resolved(input({ seed, usage: { ally: { used: 1, spent: [] } } }), cmd(FIRE), cmd('none'), t).results[0].outcome;
            if (a !== b) differ++;
        }
        assert.isTrue(differ > 50, `只有 ${differ} 次不同`);
    });
    test('指令不合法整輪不算，不留半套結果', () => {
        const out = resolveIntelWar(input(), { ally: cmd(FIRE), foe: cmd(FLOOD) });
        assert.equals(json({ status: 'rejected', side: 'foe', reason: 'terrain' }), json(out));
    });
    test('壞指令、壞情報、壞種子都要丟錯', () => {
        assert.throws(() => resolveIntelWar(input(), { ally: cmd('none', 'dance' as 'ask'), foe: cmd('none') }));
        assert.throws(() => resolveIntelWar(input({ foe: { commanderInt: 80, intel: NaN } }), { ally: cmd('none'), foe: cmd('none') }));
        for (const seed of [-1, 1.5, NaN, 4294967296]) assert.throws(() => resolveIntelWar(input({ seed }), { ally: cmd('none'), foe: cmd('none') }));
    });

    // ── 停下來問玩家 ──
    test('識破後會停下來問，答案補上就能續算', () => {
        const t = forced(1, 1, 1);
        assert.equals(json({ status: 'awaiting-response', side: 'ally', scheme: FIRE, locked: 'none', results: [] }), json(resolveIntelWar(input(), { ally: cmd('none', 'ask'), foe: cmd(FIRE) }, t)));
        assert.equals('turned', foeFire(t, 'turn').outcome); assert.equals('broken', foeFire(t, 'break').outcome);
    });
    test('停下來前後，已經判定的結果完全一樣', () => {
        let asked = 0;
        for (let seed = 0; seed < 400; seed++) {
            const i = input({ seed });
            const paused = resolveIntelWar(i, { ally: cmd(FIRE, 'ask'), foe: cmd(FIRE) });
            if (paused.status !== 'awaiting-response') continue;
            asked++;
            for (const answer of ['break', 'turn'] as const) {
                const done = answerIntelWar(i, { ally: cmd(FIRE, 'ask'), foe: cmd(FIRE) }, paused, answer).outcome;
                if (done.status !== 'resolved') throw new Error('應算完');
                assert.equals(json(paused.results), json(done.results.slice(0, paused.results.length)));
            }
        }
        assert.isTrue(asked > 50, `只停了 ${asked} 次`);
    });
    test('沒識破就不會問，免得玩家知道自己中計前有機會', () => {
        assert.equals('resolved', resolveIntelWar(input(), { ally: cmd('none', 'ask'), foe: cmd(FIRE) }, forced(1, 0, 0)).status);
    });

    test('看到結果後換計、改資料或亂答，都不能續算', () => {
        const c = { ally: cmd(FIRE, 'ask'), foe: cmd(FIRE) };
        const seed = Array.from({ length: 400 }, (_, k) => k).find((s) => { const o = resolveIntelWar(input({ seed: s }), c); return o.status === 'awaiting-response' && o.results.length === 1; })!;
        const i = input({ seed });
        const paused = resolveIntelWar(i, c);
        if (paused.status !== 'awaiting-response') throw new Error('應停下來');
        for (const scheme of ['none', RAID] as const) assert.throws(() => answerIntelWar(i, { ...c, ally: cmd(scheme, 'ask') }, paused, 'turn'));
        assert.throws(() => answerIntelWar(input({ seed, ally: { commanderInt: 99, intel: 60 } }), { ...c, ally: cmd(RAID, 'ask') }, paused, 'turn'));
        assert.throws(() => answerIntelWar(i, c, paused, 'ask' as 'turn'));
    });
    test('自動挑的計，續算時鎖住同一計', () => {
        const c = { ally: cmd('auto', 'ask'), foe: AUTO_COMMAND };
        let n = 0;
        for (let seed = 0; seed < 300; seed++) {
            const i = vary(seed);
            const paused = resolveIntelWar(i, c);
            if (paused.status !== 'awaiting-response') continue;
            n++;
            const { outcome } = answerIntelWar(i, c, paused, 'break');
            const mine = (outcome as IntelWarResolved).results.find((r) => r.by === 'ally');
            assert.equals(paused.locked, mine ? mine.scheme : 'none');
        }
        assert.isTrue(n > 20, `只停了 ${n} 次`);
    });
    test('兩邊都是真人：可以輪流停下來各答一次', () => {
        const c = { ally: cmd(FIRE, 'ask'), foe: cmd(FIRE, 'ask') };
        const t = forced(1, 1, 1);
        const p1 = resolveIntelWar(input(), c, t);
        if (p1.status !== 'awaiting-response') throw new Error('第一次應停');
        const a1 = answerIntelWar(input(), c, p1, 'break', t);
        if (a1.outcome.status !== 'awaiting-response') throw new Error('第二次應停');
        const a2 = answerIntelWar(input(), a1.commands, a1.outcome, 'turn', t);
        assert.equals('foe,ally', `${p1.side},${a1.outcome.side}`);
        assert.equals('broken,turned', (a2.outcome as IntelWarResolved).results.map((r) => r.outcome).join());
    });

    test('暫停結果欄位順序被重排，仍可續算', () => {
        const c = { ally: cmd('none', 'ask'), foe: cmd(FIRE) };
        const t = forced(1, 1, 1);
        const paused = resolveIntelWar(input(), c, t);
        if (paused.status !== 'awaiting-response') throw new Error('應停下來');
        const shuffled = Object.fromEntries(Object.entries(paused).reverse()) as unknown as typeof paused;
        assert.equals('resolved', answerIntelWar(input(), c, shuffled, 'turn', t).outcome.status);
    });
    test('改結果裡的使用紀錄，不會改到傳進來的資料', () => {
        const usage = { ally: { used: 0, spent: [] as SchemeId[] } };
        const out = resolved(input({ usage }), cmd('none'), cmd(FIRE));
        (out.usage.ally.spent as SchemeId[]).push(SIEGE);
        assert.equals(0, usage.ally.spent.length);
    });
    test('雙方都不用計、或情報 0 時，壞的格數與種子一樣丟錯', () => {
        const bad = field({ terrain: { [TerrainType.Plain]: -1 } });
        assert.throws(() => resolveIntelWar(input({ field: bad }), { ally: cmd('none'), foe: cmd('none') }));
        const base = { seed: 7, viewer: 'ally' as const, viewerIntel: 0, field: field(), opponentIntel: 0 };
        assert.throws(() => strategistWarning({ ...base, field: bad }));
        assert.throws(() => strategistWarning({ ...base, seed: -1 }));
    });

    // ── 壞資料 ──
    const broken: [string, unknown][] = [
        ['世界基本值是 NaN', { world: { base: NaN, median: 70 } }], ['世界中位數缺漏', { world: { base: 73 } }],
        ['已用計數是 NaN', { usage: { ally: { used: NaN, spent: [] } } }], ['已用計數是負的', { usage: { ally: { used: -5, spent: [] } } }],
        ['已用計數是 null', { usage: { foe: { used: null, spent: [] } } }], ['作廢清單有怪計', { usage: { ally: { used: 1, spent: ['tea'] } } }],
        ['作廢清單比已用次數多', { usage: { ally: { used: 0, spent: [FIRE] } } }],
        ['舊的小寫天氣碼', { field: { ...field(), weather: 'rain' } }], ['地形代碼打錯', { field: { ...field(), terrain: { sea: 1 } } }],
        ['兵種代碼打錯', { field: { ...field(), troops: { ally: { ninja: 1 }, foe: {} } } }], ['攻方打錯', { field: { ...field(), attacker: 'enemy' } }],
    ];
    for (const [name, over] of broken) test(`壞資料要丟錯，不可變成必成：${name}`, () => {
        let message = '';
        try { resolveIntelWar({ ...input(), ...(over as object) } as IntelWarInput, { ally: cmd(FIRE), foe: cmd('none') }); } catch (e) { message = (e as Error).message; }
        assert.contains(message, '[IntelWar]');
    });
    test('錯誤訊息不會說出是軍師的資料壞掉', () => {
        let message = '';
        try { resolveIntelWar(input({ foe: { commanderInt: 60, strategistInt: NaN, intel: 0 } }), { ally: cmd(FIRE), foe: cmd('none') }); } catch (e) { message = (e as Error).message; }
        assert.contains(message, '[IntelWar]'); assert.notContains(message, '軍師'); assert.notContains(message, 'NaN');
    });

    // ── 重演 ──
    function vary(seed: number): IntelWarInput { return input({
        seed,
        field: field({ weather: Object.values(Weather)[seed % 8], attacker: seed % 2 ? 'ally' : 'foe', terrain: { [TerrainType.River]: seed % 5, [TerrainType.Forest]: seed % 3, [TerrainType.Plain]: 9 } }),
        ally: { commanderInt: 60 + (seed % 40), intel: seed % 101 }, foe: { commanderInt: 99 - (seed % 40), strategistInt: seed % 3 ? null : 90, intel: (seed * 7) % 101 },
    }); }
    test('同種子重跑 2,000 場，結果逐字相同', () => {
        for (let seed = 0; seed < 2000; seed++) {
            const i = vary(seed);
            const again = JSON.parse(json(i)) as IntelWarInput;
            assert.equals(json(resolveIntelWar(i, { ally: AUTO_COMMAND, foe: AUTO_COMMAND })), json(resolveIntelWar(again, { ally: AUTO_COMMAND, foe: AUTO_COMMAND })));
        }
    });
    test('固定答案：規則或亂數一變就會紅（改規則時請一起更新）', () => {
        const got = [1, 2, 3, 4, 5, 6].map((seed) => resolved(input({ seed }), cmd(FIRE, 'turn'), cmd(FIRE, 'turn')).results.map((r) => r.outcome).join('+')).join(' ');
        assert.equals(GOLDEN, got);
    });
    test('不同種子會有不同結果', () => {
        const seen: Record<string, true> = {};
        for (let seed = 0; seed < 200; seed++) seen[json(resolved(input({ seed }), cmd(FIRE), cmd(FIRE)).results.map((r) => r.outcome))] = true;
        assert.isTrue(Object.keys(seen).length >= 8);
    });
    test('擲骰夠平均：連號種子 10 萬次，十等份各約一成', () => {
        const bins = new Array<number>(10).fill(0);
        for (let seed = 0; seed < 100000; seed++) bins[Math.floor(createIntelWarRoll(seed)('ally.0.success') * 10)]++;
        for (const n of bins) assert.inRange(n, 9600, 10400);
    });
    test('不同名稱的骰子互不相關', () => {
        let both = 0;
        for (let seed = 0; seed < 40000; seed++) {
            const roll = createIntelWarRoll(seed);
            if (roll('foe.0.success') < 0.5 && roll('foe.0.detect') < 0.5) both++;
        }
        assert.inRange(both / 40000, 0.24, 0.26);
    });
    test('程式沒有 Math.random、Math.round、時間、cc 或存檔', () => {
        const files = fs.readdirSync(INTEL_DIR).filter((f) => f.endsWith('.ts'));
        assert.isTrue(files.length >= 7);
        for (const f of files) {
            const src = fs.readFileSync(path.join(INTEL_DIR, f), 'utf8');
            for (const word of ['Math.random', 'Math.round', 'Date.now', 'new Date', "from 'cc'", 'localStorage', 'SAVE_VERSION']) assert.notContains(src, word, `${f} 有 ${word}`);
        }
    });

    // ── 不可透露對方有沒有軍師 ──
    test('應對方式相同時，「主將 90」和「主將 60 配軍師 90」結果逐字相同', () => {
        for (let seed = 0; seed < 2000; seed++) {
            const base = vary(seed);
            const plain = { ...base, foe: { commanderInt: 90, intel: base.foe.intel } };
            const hidden = { ...base, foe: { commanderInt: 60, strategistInt: 90, intel: base.foe.intel } };
            for (const [mine, theirs] of [['ask', 'break'], ['turn', 'turn'], ['break', 'turn']] as const) {
                const c = { ally: cmd('auto', mine), foe: cmd('auto', theirs) };
                assert.equals(json(resolveIntelWar(plain, c)), json(resolveIntelWar(hidden, c)));
            }
        }
    });
    test('結果裡沒有任何洩密欄位', () => {
        const allowed = ['status', 'tuningVersion', 'locked', 'results', 'usage', 'ally', 'foe', 'used', 'spent', 'by', 'scheme', 'outcome', 'victim', 'strength', 'moraleGain', 'side', 'amount', 'reason'];
        const walk = (v: unknown): void => {
            if (Array.isArray(v)) { v.forEach(walk); return; }
            if (!v || typeof v !== 'object') return;
            for (const k of Object.keys(v)) { assert.isTrue(allowed.indexOf(k) >= 0, `多了欄位 ${k}`); walk((v as Record<string, unknown>)[k]); }
        };
        for (let seed = 0; seed < 300; seed++) walk(resolveIntelWar(vary(seed), { ally: cmd('auto', 'ask'), foe: AUTO_COMMAND }));
    });
    test('敵方打算用什麼計，不受智力和軍師影響', () => {
        for (let seed = 0; seed < 500; seed++) {
            const base = vary(seed);
            const picks = [40, 70, 100].map((int) => {
                const out = resolved({ ...base, foe: { commanderInt: 40, strategistInt: int, intel: 60 } }, cmd('none', 'break'), AUTO_COMMAND);
                return out.results.map((r) => r.scheme).join();
            });
            assert.isTrue(picks[0] === picks[1] && picks[1] === picks[2]);
        }
    });
    test('玩家開自動時的應對，不受對方軍師影響', () => {
        const t = unchecked((x) => { Object.assign(x.success, { baseRate: 1, maxRate: 1, belowThresholdRate: 1 }); Object.assign(x.detect, { minRate: 1, maxRate: 1 }); });
        for (const mine of [60, 74, 76, 95]) {
            const kinds = [null, 100].map((strategistInt) => {
                const seen: Record<string, true> = {};
                for (let seed = 0; seed < 60; seed++) {
                    const o = resolved(input({ seed, ally: { commanderInt: mine, intel: 60 }, foe: { commanderInt: 50, strategistInt, intel: 60 } }), cmd('none'), cmd(FIRE), t).results[0].outcome;
                    seen[o === 'broken' ? 'break' : 'turn'] = true;
                }
                return Object.keys(seen).join();
            });
            assert.equals(kinds[0], kinds[1]);
        }
    });

    test('同一個敵方主將，有沒有軍師會出現的結局種類都一樣', () => {
        for (const [mine, foe] of [[90, 60], [70, 90], [60, 60], [80, 80], [100, 40]]) {
            const kinds = [null, 75, 90, 100].map((strategistInt) => {
                const seen: Record<string, true> = {};
                for (let seed = 0; seed < 4000; seed++) {
                    for (const r of resolved(input({ seed, ally: { commanderInt: mine, intel: 60 }, foe: { commanderInt: foe, strategistInt, intel: 60 } }), cmd(FIRE), cmd(FIRE)).results) seen[`${r.by}.${r.outcome}`] = true;
                }
                return Object.keys(seen).sort().join();
            });
            for (const k of kinds) assert.equals(kinds[0], k, `${mine} 對 ${foe}`);
        }
    });

    // ── 軍師提醒 ──
    const warn = (over: Partial<WarningInput> = {}): WarningInput => ({ seed: 7, viewer: 'ally', viewerIntel: 60, field: field({ weather: Weather.Windy }), opponentIntel: 0, ...over });
    test('情報 29：虛實不明', () => { assert.equals(json({ code: 'intelwar.warn.unclear' }), json(strategistWarning(warn({ viewerIntel: 29 })))); });
    test('情報 30～59：只說可能有計，不說哪一計', () => {
        for (const viewerIntel of [30, 59]) assert.equals(json({ code: 'intelwar.warn.maybeScheme' }), json(strategistWarning(warn({ viewerIntel }))));
    });
    test('情報 60：說出可能用火計', () => { assert.equals(json({ code: 'intelwar.warn.likelyScheme', scheme: FIRE }), json(strategistWarning(warn()))); });
    test('敵方真的沒計可用：看不出有計', () => {
        assert.equals('intelwar.warn.noSign', strategistWarning(warn({ opponentUsage: { used: 1, spent: [FIRE] } })).code);
    });
    test('沒情報時，不論敵方有沒有計都說虛實不明', () => {
        assert.equals('intelwar.warn.unclear', strategistWarning(warn({ viewerIntel: 0, opponentUsage: { used: 1, spent: [FIRE] } })).code);
    });
    test('提醒的計就是電腦等一下要用的計', () => {
        for (let seed = 0; seed < 500; seed++) {
            const i = vary(seed);
            const w = strategistWarning({ seed, viewer: 'ally', viewerIntel: 100, field: i.field, opponentIntel: i.foe.intel });
            const used = resolved(i, cmd('none', 'break'), AUTO_COMMAND).results[0];
            assert.equals(used ? used.scheme : undefined, w.scheme);
        }
    });
    test('有把握／沒把握只看對方主將', () => {
        assert.equals('intelwar.confidence.sure', schemeConfidence(FIRE, { commanderInt: 85 }, 75, SIM_WORLD));
        assert.equals('intelwar.confidence.unsure', schemeConfidence(FIRE, { commanderInt: 60 }, 75, SIM_WORLD));
    });
    test('自己的軍師會讓這計變有把握', () => { assert.equals('intelwar.confidence.sure', schemeConfidence(FIRE, { commanderInt: 60, strategistInt: 90 }, 75, SIM_WORLD)); });

    // ── 傳記紀錄 ──
    const ctx = (over: Partial<ChronicleContext> = {}): ChronicleContext => ({
        battleId: 'b1', season: 12, viewer: 'ally', own: { commanderId: 'liu-bei', commanderInt: 75, strategistId: 'zhuge-liang', strategistInt: 100 }, opponentCommanderId: 'cao-cao', ...over,
    });
    const result = (by: 'ally' | 'foe', outcome: SchemeOutcome): SchemeResult => ({ by, scheme: FIRE, outcome, victim: null, strength: 0, moraleGain: null });
    test('功勞記給出主意的人；一樣聰明算主將的', () => {
        assert.equals('zhuge-liang', mastermindOf(ctx().own));
        assert.equals('a', mastermindOf({ commanderId: 'a', commanderInt: 80, strategistId: 'b', strategistInt: 80 }));
        assert.equals('a', mastermindOf({ commanderId: 'a', commanderInt: 80 }));
    });
    test('對方一律只記主將', () => {
        const [mine, theirs] = intelWarRecords([result('ally', 'landed'), result('foe', 'broken')], ctx());
        assert.equals('zhuge-liang>cao-cao', `${mine.schemerId}>${mine.targetId}`); assert.equals('cao-cao>zhuge-liang', `${theirs.schemerId}>${theirs.targetId}`);
    });
    test('好壞從看的人角度算，十種情況全對', () => {
        const want: Record<SchemeOutcome, [boolean, boolean]> = { failed: [false, true], landed: [true, false], broken: [false, true], turned: [false, true], turnFailed: [true, false] };
        for (const o of SCHEME_OUTCOMES) {
            const [mine, theirs] = intelWarRecords([result('ally', o), result('foe', o)], ctx());
            assert.equals(json(want[o]), json([mine.favorable, theirs.favorable]), o);
        }
    });
    test('換另一方來看，好壞相反、原因代號對調', () => {
        const mine = intelWarRecords([result('ally', 'landed')], ctx())[0];
        const theirs = intelWarRecords([result('ally', 'landed')], ctx({ viewer: 'foe' }))[0];
        assert.equals('intelwar.result.own.landed', mine.reason); assert.equals('intelwar.result.opponent.landed', theirs.reason); assert.isTrue(mine.favorable && !theirs.favorable);
    });
    test('紀錄編號固定、不重複，可以接續前面的筆數', () => {
        const rs = [result('ally', 'failed'), result('foe', 'failed')];
        assert.equals('b1#intel-war#ally#0,b1#intel-war#ally#1', intelWarRecords(rs, ctx()).map((r) => r.id).join());
        assert.equals('b1#intel-war#ally#2,b1#intel-war#ally#3', intelWarRecords(rs, ctx(), 2).map((r) => r.id).join());
    });
    test('所有訊息代號都有翻譯申請，且沒有提到軍師', () => {
        const keys = requestKeys();
        for (const o of SCHEME_OUTCOMES) for (const who of ['own', 'opponent']) assert.isTrue(keys.indexOf(`intelwar.result.${who}.${o}`) >= 0, `${who}.${o}`);
        for (const k of ['warn.unclear', 'warn.maybeScheme', 'warn.likelyScheme', 'warn.noSign', 'confidence.sure', 'confidence.unsure']) assert.isTrue(keys.indexOf(`intelwar.${k}`) >= 0, k);
        for (const r of requests()) assert.notContains(r.zhTW, '軍師');
    });
    test('otherSide 對調兩方', () => { assert.equals('foe,ally', [otherSide('ally'), otherSide('foe')].join()); });

    // ── 抽樣 ──
    test('抽樣 5 組各 2 萬場：高智隊有優勢，換算勝率不超過 62%', () => {
        const rows = SIM_CASES.slice(0, 5).map((c, i) => simulateIntelWar(c, 20000, 20261226 + i));
        const rates = rows.map((r) => r.winRate);
        assert.inRange(rates[0], 0.495, 0.505, `實力相同應五五波：${rates[0]}`);
        for (let i = 1; i < rates.length; i++) assert.isTrue(rates[i] > rates[i - 1], '智力差越大優勢應越大');
        assert.inRange(rates[2], 0.55, 0.60, `95 對 75：${rates[2]}`);
        assert.inRange(rates[4], 0.58, 0.62, `100 對 60：${rates[4]}`);
        assert.contains(simTable(rows), '95／75');
    });
    test('多一點智力不會反而吃虧（對手 95，智力 60～100 逐點）', () => {
        let last = 0;
        for (let ally = 60; ally <= 100; ally++) {
            const now = simulateIntelWar({ ally, foe: 95, allyIntel: 60, foeIntel: 60 }, 5000, 9).winRate;
            assert.isTrue(now >= last - 0.003, `智力 ${ally}：${now}，前一點 ${last}`);
            last = now;
        }
    });
    test('抽樣左右對稱：95 對 75 與 75 對 95 加起來是 100%', () => {
        const a = simulateIntelWar(SIM_CASES[2], 20000, 5).winRate;
        const b = simulateIntelWar(SIM_CASES[5], 20000, 6).winRate;
        near(1, a + b, 0.006);
    });
    test('抽樣結果的比例和公式一致（85 對 85、敵方用火計）', () => {
        const count: Record<SchemeOutcome, number> = { failed: 0, landed: 0, broken: 0, turned: 0, turnFailed: 0 };
        for (let seed = 0; seed < 40000; seed++) count[resolved(input({ seed }), cmd('none', 'turn'), cmd(FIRE)).results[0].outcome]++;
        near(1 - 0.6125, count.failed / 40000, 0.01); near(0.6125 * 0.6, count.landed / 40000, 0.01);
        near(0.6125 * 0.4 * 0.4, count.turned / 40000, 0.01); near(0.6125 * 0.4 * 0.6, count.turnFailed / 40000, 0.01);
    });
    test('用公式重算規格第五節 ④：59% 與 42% 對得上，85 對 85 是 50.9%（規格寫 50%）', () => {
        const t = unchecked((x) => { x.success.belowThresholdRate = 0; });
        // 規格沒寫敵方情報；三列都用同一組前提最接近的是：我方情報 60、敵方情報 0、識破後都將計就計、不到門檻不能用
        const value = (by: number, target: number, targetIntel: number): number => {
            const ok = schemeSuccessRate(by, schemeThreshold(target, SIM_WORLD, t), t);
            const seen = detectRate(target, by, targetIntel, t);
            const turn = counterRate(target, by, t);
            return ok * ((1 - seen) + seen * ((1 - turn) * t.counter.failStrength - turn * t.counter.successStrength));
        };
        const win = (a: number, b: number, foeIntel: number): number => 0.5 + WIN_POINTS_PER_STRENGTH * (value(a, b, foeIntel) - value(b, a, 60));
        near(0.59, win(95, 75, 0), 0.006); near(0.509, win(85, 85, 0), 0.001); near(0.42, win(75, 95, 0), 0.006);
    });
    return suite;
}

/** 種子 1～6、雙方智力 85、都用火計、識破後都將計就計 */
const GOLDEN = 'turnFailed+turnFailed landed+landed turnFailed+turnFailed failed+landed failed+landed failed+landed';

function requests(): { key: string; zhTW: string }[] {
    return (JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/cloud-B-intel-1226.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] }).requests;
}
function requestKeys(): string[] { return requests().map((r) => r.key); }
