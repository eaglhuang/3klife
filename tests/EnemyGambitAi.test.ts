/**
 * EnemyGambitAi.test.ts — 敵方用計 AI（雲端 B 線）
 */
import { TestSuite, assert } from './TestRunner';
import { BattleTactic, TerrainType, TroopType, Weather } from '../assets/scripts/shared/CommonEnums';
import { loadIntelWarTuning, type SchemeId } from '../assets/scripts/core/systems/intel/IntelWarConfig';
import {
    assumedOpponentInt, enemyAiViewOf, enemyAiWarning, loadEnemyAiTuning, planEnemyGambit, resolveAgainstEnemyAi, validateEnemyAiTuning, type EnemyAiView,
} from '../assets/scripts/core/systems/intel/EnemyGambitAi';
import { AUTO_COMMAND, type IntelWarCommand, type IntelWarInput } from '../assets/scripts/core/systems/intel/IntelWar';
import { listSchemes, type BattlefieldView } from '../assets/scripts/core/systems/intel/SchemePicker';

const AI = loadEnemyAiTuning();
const T = loadIntelWarTuning();
const FIRE = BattleTactic.FireAttack;
const FLOOD = BattleTactic.FloodAttack;
const STYLES = ['cautious', 'steady', 'bold'];
const WEATHERS = Object.values(Weather);
const TERRAINS = Object.values(TerrainType);
const TROOPS = Object.values(TroopType);
const WORLD = { base: 73, median: 70 };

function field(over: Partial<BattlefieldView> = {}): BattlefieldView {
    return {
        weather: Weather.Clear, terrain: { [TerrainType.Plain]: 40 }, attacker: 'ally',
        troops: { ally: { [TroopType.Pikeman]: 2 }, foe: { [TroopType.Pikeman]: 2 } }, ...over,
    };
}
function input(over: Partial<IntelWarInput> = {}): IntelWarInput {
    return { seed: 1, world: WORLD, field: field(), ally: { commanderInt: 80, intel: 60 }, foe: { commanderInt: 80, intel: 60 }, ...over };
}
function vary(seed: number): IntelWarInput {
    return input({
        seed,
        field: field({
            weather: WEATHERS[seed % WEATHERS.length], attacker: seed % 2 ? 'ally' : 'foe',
            terrain: { [TERRAINS[seed % TERRAINS.length]]: 10, [TERRAINS[(seed >> 3) % TERRAINS.length]]: 5 },
            troops: { ally: { [TROOPS[seed % TROOPS.length]]: 2 }, foe: { [TROOPS[(seed >> 2) % TROOPS.length]]: 2 } },
        }),
        ally: { commanderInt: 40 + (seed % 61), intel: seed % 101 },
        foe: { commanderInt: 100 - (seed % 59), intel: (seed * 7) % 101 },
    });
}
const view = (i: IntelWarInput): EnemyAiView => enemyAiViewOf(i, 'foe');
/** 1000 個種子裡敵方各種決定的次數 */
function tally(over: Partial<IntelWarInput>, style = 'steady'): Record<string, number> {
    const out: Record<string, number> = {};
    for (let seed = 0; seed < 1000; seed++) {
        const s = planEnemyGambit(view(input({ ...over, seed })), style).scheme;
        out[s] = (out[s] ?? 0) + 1;
    }
    return out;
}
const json = (v: unknown): string => JSON.stringify(v);

export function createEnemyGambitAiSuite(): TestSuite {
    const suite = new TestSuite('EnemyGambitAi (敵方用計)');
    const test = (name: string, fn: () => void): void => { suite.test(name, fn); };

    test('設定檔通過檢查，三種性格都在', () => { assert.equals('bold,cautious,steady', Object.keys(AI.styles).sort().join()); });
    test('壞設定要丟錯', () => {
        const copy = (): any => JSON.parse(json(AI));
        for (const edit of [
            (t: any) => { t.defaultStyle = 'toString'; }, (t: any) => { delete t.styles.bold.holdRate; },
            (t: any) => { t.styles.bold.holdRate = 2; }, (t: any) => { t.styles.steady.minValue = NaN; }, (t: any) => { delete t.styles; },
        ]) { const t = copy(); edit(t); assert.throws(() => validateEnemyAiTuning(t)); }
    });
    test('不認得的性格要丟錯', () => {
        for (const bad of ['reckless', 'toString']) assert.throws(() => planEnemyGambit(view(input()), bad));
    });
    test('壞戰場資料與壞智力要丟錯', () => {
        const v = view(input());
        assert.throws(() => planEnemyGambit({ ...v, ownCommanderInt: NaN }));
        assert.throws(() => planEnemyGambit({ ...v, usage: { used: -1, spent: [] } }));
        assert.throws(() => planEnemyGambit({ ...v, field: { ...v.field, weather: 'rain' as Weather } }));
        assert.throws(() => planEnemyGambit({ ...v, seed: -1 }));
    });
    test('同樣資料重跑 3000 次，決定逐字相同', () => {
        for (let seed = 0; seed < 3000; seed++) {
            const i = vary(seed);
            const again = JSON.parse(json(i)) as IntelWarInput;
            assert.equals(json(resolveAgainstEnemyAi(i, 'foe', AUTO_COMMAND, 'unseen')), json(resolveAgainstEnemyAi(again, 'foe', AUTO_COMMAND, 'unseen')));
        }
    });
    test('AI 看得到的資料裡沒有軍師', () => {
        const v = view(input({ foe: { commanderInt: 60, strategistInt: 100, intel: 50 }, ally: { commanderInt: 70, strategistInt: 99, intel: 0 } }));
        assert.notContains(json(v), 'strategist'); assert.notContains(json(v), '100'); assert.notContains(json(v), '99');
    });
    test('雙方有沒有軍師，敵方的決定和提醒完全一樣', () => {
        for (let seed = 0; seed < 2000; seed++) {
            const i = vary(seed);
            const hidden = { ...i, ally: { ...i.ally, strategistInt: 100 }, foe: { ...i.foe, strategistInt: 100 } };
            for (const style of STYLES) assert.equals(json(planEnemyGambit(view(i), style)), json(planEnemyGambit(view(hidden), style)));
            assert.equals(json(enemyAiWarning(i, 'foe', 'unseen')), json(enemyAiWarning(hidden, 'foe', 'unseen')));
        }
    });
    test('沒交手過：換掉玩家軍師，AI 的決定、指令、提醒完全相同', () => {
        for (let seed = 0; seed < 2000; seed++) {
            const base = vary(seed);
            const withStrategist = (strategistInt: number | null | undefined): IntelWarInput => ({ ...base, ally: { ...base.ally, strategistInt } });
            for (const style of STYLES) {
                const plain = resolveAgainstEnemyAi(withStrategist(undefined), 'foe', AUTO_COMMAND, 'unseen', style).commands.foe;
                const warning = enemyAiWarning(withStrategist(undefined), 'foe', 'unseen', style);
                for (const s of [null, 0, 40, 75, 95, 100, 150]) {
                    assert.equals(json(plain), json(resolveAgainstEnemyAi(withStrategist(s), 'foe', AUTO_COMMAND, 'unseen', style).commands.foe));
                    assert.equals(json(warning), json(enemyAiWarning(withStrategist(s), 'foe', 'unseen', style)));
                }
            }
        }
    });
    test('沒看過假設中位數；看過照看到的；看過沒有軍師只算主將', () => {
        const v = view(input({ ally: { commanderInt: 50, strategistInt: 99, intel: 0 } }));
        assert.equals(70, assumedOpponentInt(v));
        assert.equals(95, assumedOpponentInt({ ...v, observedOpponent: { strategistInt: 95 } }));
        assert.equals(50, assumedOpponentInt({ ...v, observedOpponent: { strategistInt: null } }));
        assert.equals(50, assumedOpponentInt({ ...v, observedOpponent: { strategistInt: 30 } }));
        assert.equals(90, assumedOpponentInt({ ...v, opponentCommanderInt: 90 }));
    });
    test('看過玩家有高智軍師，AI 就改變打法', () => {
        const i = input({ ally: { commanderInt: 60, intel: 60 }, foe: { commanderInt: 75, intel: 60 } });
        let unseen = 0; let seen = 0;
        for (let seed = 0; seed < 500; seed++) {
            const s = { ...i, seed };
            if (planEnemyGambit(enemyAiViewOf(s, 'foe')).scheme !== 'none') unseen++;
            if (planEnemyGambit(enemyAiViewOf(s, 'foe', { strategistInt: 95 })).scheme !== 'none') seen++;
        }
        assert.isTrue(unseen > 400, String(unseen)); assert.equals(0, seen);
    });
    test('有舊紀錄時也不看當下軍師；提醒和指令講同一件事', () => {
        let changed = 0;
        for (let seed = 0; seed < 1500; seed++) {
            const base = vary(seed);
            const i = { ...base, ally: { ...base.ally, intel: 100 } };
            const observed = { strategistInt: seed % 2 ? 95 : null };
            const run = (strategistInt: number | null) => {
                const now = { ...i, ally: { ...i.ally, strategistInt } };
                const foe = resolveAgainstEnemyAi(now, 'foe', AUTO_COMMAND, observed, 'steady').commands.foe;
                return { foe, warning: enemyAiWarning(now, 'foe', observed, 'steady') };
            };
            const first = run(null);
            for (const s of [40, 75, 100, 150]) assert.equals(json(first), json(run(s)));
            assert.equals(json(planEnemyGambit(enemyAiViewOf(i, 'foe', observed), 'steady')), json(first.foe));
            assert.equals(first.foe.scheme === 'none' ? undefined : first.foe.scheme, first.warning.scheme);
            if (json(first.foe) !== json(resolveAgainstEnemyAi(i, 'foe', AUTO_COMMAND, 'unseen', 'steady').commands.foe)) changed++;
        }
        assert.isTrue(changed > 30, `舊紀錄幾乎沒影響決定：${changed}`);
    });
    test('observed 一定要給：漏傳、null、亂填都丟錯', () => {
        for (const bad of [undefined, null, 'none']) {
            assert.throws(() => resolveAgainstEnemyAi(input(), 'foe', AUTO_COMMAND, bad as never));
            assert.throws(() => enemyAiWarning(input(), 'foe', bad as never));
        }
    });
    test('看到的資料是壞的要丟錯', () => {
        for (const bad of [NaN, -1]) assert.throws(() => planEnemyGambit(enemyAiViewOf(input(), 'foe', { strategistInt: bad })));
    });
    test('AI 挑的計一定合規則：5000 場沒有一次被拒', () => {
        for (let seed = 0; seed < 5000; seed++) {
            const i = vary(seed);
            const style = STYLES[seed % 3];
            const plan = planEnemyGambit(view(i), style);
            if (plan.scheme !== 'none') assert.isTrue(listSchemes('foe', i.field, i.foe.intel, 0, [], T).some((c) => c.scheme === plan.scheme));
            assert.notEquals('rejected', resolveAgainstEnemyAi(i, 'foe', AUTO_COMMAND, 'unseen', style).outcome.status);
        }
    });
    test('敵我相同：把兩方整個對調，AI 做一樣的決定', () => {
        for (let seed = 0; seed < 1000; seed++) {
            const i = vary(seed);
            const swapped: IntelWarInput = {
                ...i, ally: i.foe, foe: i.ally,
                field: { ...i.field, attacker: i.field.attacker === 'ally' ? 'foe' : 'ally', troops: { ally: i.field.troops.foe, foe: i.field.troops.ally } },
            };
            const a = enemyAiViewOf(i, 'foe');
            const b = enemyAiViewOf(swapped, 'ally');
            assert.equals(a.ownCommanderInt, b.ownCommanderInt); assert.equals(a.ownIntel, b.ownIntel);
            const [pa, pb] = [planEnemyGambit(a, 'bold'), planEnemyGambit(b, 'bold')];
            assert.equals(pa.response, pb.response);
            assert.equals(pa.scheme === 'none', pb.scheme === 'none');
        }
    });
    test('已用過一次就不再出手', () => {
        assert.equals(1000, tally({ usage: { foe: { used: 1, spent: [] } } }).none);
    });
    test('下雨不放火，改用水計', () => {
        const got = tally({ field: field({ weather: Weather.Rain, terrain: { [TerrainType.River]: 10, [TerrainType.Plain]: 30 } }) });
        assert.equals(undefined, got[FIRE]); assert.isTrue(got[FLOOD] > 800, json(got));
    });
    test('大風天比晴天愛放火', () => {
        const f = { terrain: { [TerrainType.River]: 10, [TerrainType.Plain]: 30 } };
        assert.isTrue((tally({ field: field({ ...f, weather: Weather.Windy }) })[FIRE] ?? 0) > (tally({ field: field(f) })[FIRE] ?? 0));
    });
    test('沒有勝算就不出手，膽大的例外', () => {
        const hopeless = { foe: { commanderInt: 40, intel: 60 }, ally: { commanderInt: 100, intel: 60 } };
        assert.equals(1000, tally(hopeless, 'steady').none); assert.equals(1000, tally(hopeless, 'cautious').none);
        assert.equals(undefined, tally(hopeless, 'bold').none);
    });
    test('出手次數：膽大多於穩健，穩健多於謹慎', () => {
        const used = STYLES.map((style) => {
            let n = 0;
            for (let seed = 0; seed < 5000; seed++) if (planEnemyGambit(view(vary(seed)), style).scheme !== 'none') n++;
            return n;
        });
        assert.isTrue(used[0] < used[1] && used[1] < used[2], used.join());
    });
    test('穩健性格偶爾按兵不動（約一成）', () => { const none = tally({}).none ?? 0; assert.inRange(none, 60, 140, String(none)); });
    test('勝算看的是對手主將與世界基準，不是只看自己', () => {
        const at = (ally: number, world = WORLD): number => tally({ world, ally: { commanderInt: ally, intel: 60 } }).none ?? 0;
        assert.equals(1000, at(100)); assert.isTrue(at(40) < 200);
        assert.equals(1000, at(80, { base: 100, median: 70 })); assert.isTrue(at(80, { base: 50, median: 70 }) < 200);
    });
    test('某一計難度調高，AI 就不選它', () => {
        const hard = JSON.parse(json(T)); hard.schemes[FIRE].thresholdOffset = 100;
        for (let seed = 0; seed < 500; seed++) assert.isTrue(planEnemyGambit(view(input({ seed })), 'steady', hard).scheme !== FIRE);
    });
    test('兩方、第一次與第二次各用自己的骰子', () => {
        const two = JSON.parse(json(T)); two.limits.maxSchemesPerSide = 2;
        let side = 0; let turn = 0;
        for (let seed = 0; seed < 500; seed++) {
            const v = view(input({ seed }));
            const base = planEnemyGambit(v, 'steady', two).scheme;
            if (planEnemyGambit({ ...v, side: 'ally' }, 'steady', two).scheme !== base) side++;
            if (planEnemyGambit({ ...v, usage: { used: 1, spent: [] } }, 'steady', two).scheme !== base) turn++;
        }
        assert.isTrue(side > 100 && turn > 100, `${side}, ${turn}`);
    });
    test('穩健性格在主將差太多時，任何天氣地形兵種都不出手', () => {
        for (let seed = 0; seed < 3000; seed++) {
            const i = vary(seed);
            const weak = { ...view(i), ownCommanderInt: 40, opponentCommanderInt: 100, ownIntel: 100 };
            assert.equals('none', planEnemyGambit(weak, 'steady').scheme);
        }
    });
    test('世界基準壞掉一定丟錯，即使這輪本來就不出手', () => {
        const v = view(input({ usage: { foe: { used: 1, spent: [] } } }));
        assert.throws(() => planEnemyGambit({ ...v, world: { base: NaN, median: 70 } }));
    });
    test('反制看雙方主將：高出夠多才將計就計', () => {
        const respond = (own: number, style: string): string => planEnemyGambit(view(input({ foe: { commanderInt: own, intel: 0 } })), style).response;
        assert.equals('turn', respond(90, 'steady')); assert.equals('break', respond(89, 'steady'));
        assert.equals('turn', respond(85, 'bold')); assert.equals('break', respond(95, 'cautious')); assert.equals('turn', respond(100, 'cautious'));
    });
    test('提醒講的就是 AI 真的要用的計', () => {
        for (let seed = 0; seed < 3000; seed++) {
            const base = vary(seed);
            const i = { ...base, ally: { ...base.ally, intel: 100 } };
            const w = enemyAiWarning(i, 'foe', 'unseen');
            const scheme: SchemeId | 'none' = planEnemyGambit(view(i)).scheme;
            assert.equals(scheme === 'none' ? 'intelwar.warn.noSign' : 'intelwar.warn.likelyScheme', w.code);
            assert.equals(scheme === 'none' ? undefined : scheme, w.scheme);
        }
    });
    test('提醒依我方情報分三級', () => {
        const at = (intel: number): string => enemyAiWarning(input({ ally: { commanderInt: 80, intel }, field: field({ weather: Weather.Windy }) }), 'foe', 'unseen', 'bold').code;
        assert.equals('intelwar.warn.unclear', at(29)); assert.equals('intelwar.warn.maybeScheme', at(30)); assert.equals('intelwar.warn.likelyScheme', at(60));
    });
    test('對手指令照常生效，AI 指令填在自己那一側', () => {
        const mine: IntelWarCommand = { scheme: 'none', response: 'break' };
        const { commands } = resolveAgainstEnemyAi(input(), 'foe', mine, 'unseen');
        assert.equals(mine, commands.ally); assert.equals(json(planEnemyGambit(view(input()))), json(commands.foe));
    });
    test('不改動傳進來的資料', () => {
        const i = vary(17);
        const before = json(i);
        resolveAgainstEnemyAi(i, 'foe', AUTO_COMMAND, 'unseen'); enemyAiWarning(i, 'foe', 'unseen');
        assert.equals(before, json(i));
    });
    return suite;
}
