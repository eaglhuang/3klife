/**
 * TenYearTrialEngine.test.ts — 十歲歷練大富翁引擎（規格 §5、§6、§7、§4.4）
 *
 * 涵蓋：確定性（同種子同結果）、四條路都能走到終點、控骰道具上限與扣庫存順序、
 * 岔路（險路 3 格／穩路 5 格）、二選一事件效果、無效輸入不改動 state。
 */
import { TestSuite, assert } from './TestRunner';
import { loadTrialConfig, deriveTrialSeed, TenYearTrialConfig, TrialRouteId, TRIAL_ROUTE_IDS } from '../assets/scripts/core/systems/TenYearTrialConfig';
import {
    createTrial, takeTurn, chooseFork, resolveEvent, resolveEnding, TrialState, isTrialFinished,
} from '../assets/scripts/core/systems/TenYearTrialEngine';
import rawConfig from '../assets/resources/data/ten-year-trial.json';

function loadConfig(): TenYearTrialConfig {
    const r = loadTrialConfig(rawConfig);
    if (!r.ok) throw new Error('ten-year-trial.json 驗證失敗: ' + r.errors.join('; '));
    return r.config;
}

const CHILD = { str: 60, int: 40, lea: 50, cha: 30, pol: 20 };

function seedFor(n: number): string {
    return deriveTrialSeed('world-seed-test', 'clan-uuid-test', 'child-' + n, 1);
}

function startTrip(cfg: TenYearTrialConfig, path: TrialRouteId, seed: string, startItems?: Record<string, number>): TrialState {
    const r = createTrial(cfg, { path, seedHex: seed, childStats: CHILD, startItems });
    if (!r.ok) throw new Error('createTrial failed: ' + r.reason);
    return r.state;
}

/** 以固定策略玩完一趟：岔路一律穩路、事件一律搏、終點選第 2 項；回傳最後 state 與擲骰序列 */
function playTrip(cfg: TenYearTrialConfig, path: TrialRouteId, seed: string): { state: TrialState; rolls: number[] } {
    let st = startTrip(cfg, path, seed);
    const rolls: number[] = [];
    let guard = 0;
    while (!isTrialFinished(st) && guard < 500) {
        guard += 1;
        if (st.phase === 'roll') {
            const r = takeTurn(cfg, st);
            assert.isTrue(r.ok, 'takeTurn should succeed in roll phase');
            rolls.push(r.roll as number);
            st = r.state;
        } else if (st.phase === 'fork') {
            st = chooseFork(cfg, st, 'safe').state;
        } else if (st.phase === 'event') {
            st = resolveEvent(cfg, st, 'gamble').state;
        } else if (st.phase === 'ending') {
            const r = resolveEnding(cfg, st, 1);
            assert.isTrue(r.ok, 'resolveEnding should succeed');
            st = r.state;
        }
    }
    assert.isTrue(guard < 500, 'trip must terminate');
    return { state: st, rolls };
}

export function createTenYearTrialEngineSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialEngine');

    suite.test('同一種子與同一操作序列，結果逐欄位相同（防 SL）', () => {
        const cfg = loadConfig();
        const a = playTrip(cfg, 'martial', seedFor(1));
        const b = playTrip(cfg, 'martial', seedFor(1));
        assert.equals(JSON.stringify(a.state), JSON.stringify(b.state));
        assert.equals(a.rolls.join(','), b.rolls.join(','));
    });

    suite.test('不同種子會得到不同的擲骰序列', () => {
        const cfg = loadConfig();
        const a = playTrip(cfg, 'leader', seedFor(1));
        const b = playTrip(cfg, 'leader', seedFor(2));
        assert.notEquals(a.rolls.join(','), b.rolls.join(','));
    });

    suite.test('四條路都能走到終點，回合不超過 maxTurns（§6.3）', () => {
        const cfg = loadConfig();
        for (const route of TRIAL_ROUTE_IDS) {
            for (let n = 0; n < 40; n++) {
                const { state } = playTrip(cfg, route, seedFor(n));
                assert.isTrue(isTrialFinished(state), `${route} seed ${n} did not finish`);
                assert.isTrue(state.turn <= cfg.board.maxTurns, `${route} seed ${n} exceeded maxTurns: ${state.turn}`);
                assert.isTrue(state.grade !== null, `${route} seed ${n} has no grade`);
            }
        }
    });

    suite.test('開局盤面為 24 格，起點在 0、終點在最後一格（§6.1）', () => {
        const cfg = loadConfig();
        const st = startTrip(cfg, 'civil', seedFor(7));
        assert.equals(24, st.track.length);
        assert.equals(0, st.pos);
        assert.equals('start', st.track[0].type);
        assert.equals('end', st.track[23].type);
        assert.equals('roll', st.phase);
    });

    suite.test('一般擲骰落在 1~6 之間，且只在 roll 階段可擲', () => {
        const cfg = loadConfig();
        const st = startTrip(cfg, 'mentor', seedFor(3));
        const r = takeTurn(cfg, st);
        assert.isTrue(r.ok);
        assert.inRange(r.roll as number, 1, 6);
        assert.equals(1, r.state.turn);
        if (r.state.phase === 'roll') {
            const again = takeTurn(cfg, r.state);
            assert.isTrue(again.ok);
        } else {
            const blocked = takeTurn(cfg, r.state);
            assert.isFalse(blocked.ok);
            assert.equals('wrong-phase', blocked.reason as string);
        }
    });

    suite.test('控骰道具：先扣庫存再擲骰，定骰符擲出指定點數', () => {
        const cfg = loadConfig();
        const st = startTrip(cfg, 'martial', seedFor(4), { ITEM_DICE_FIX: 1 });
        const r = takeTurn(cfg, st, { item: 'ITEM_DICE_FIX', fixValue: 4 });
        assert.isTrue(r.ok);
        assert.equals(4, r.roll as number);
        assert.equals(0, r.state.controlStock.ITEM_DICE_FIX);
        assert.equals(1, r.state.controlUsed);
    });

    suite.test('控骰道具：每趟最多使用 maxPerTrip 次（§6.4 每趟 3 次）', () => {
        const cfg = loadConfig();
        let st = startTrip(cfg, 'leader', seedFor(5), { ITEM_DICE_STEADY: 5 });
        for (let i = 0; i < cfg.controlItems.maxPerTrip; i++) {
            const r = takeTurn(cfg, st, { item: 'ITEM_DICE_STEADY' });
            assert.isTrue(r.ok, `use ${i + 1} should succeed`);
            assert.inRange(r.roll as number, 1, 3);
            st = r.state;
            if (st.phase !== 'roll') {
                // 落在非 roll 階段時先處理互動，確保後續仍在 roll
                st = st.phase === 'fork' ? chooseFork(cfg, st, 'safe').state
                    : st.phase === 'event' ? resolveEvent(cfg, st, 'steady').state
                    : st;
            }
            if (isTrialFinished(st) || st.phase !== 'roll') break;
        }
        assert.isTrue(st.controlUsed <= cfg.controlItems.maxPerTrip, 'used count must not exceed limit');
        if (st.phase === 'roll' && st.controlUsed >= cfg.controlItems.maxPerTrip) {
            const over = takeTurn(cfg, st, { item: 'ITEM_DICE_STEADY' });
            assert.isFalse(over.ok);
            assert.equals('item-limit', over.reason as string);
            assert.equals(JSON.stringify(st), JSON.stringify(over.state), 'rejected action must not change state');
        }
    });

    suite.test('控骰道具：庫存不足或定骰點數不合法時拒絕，且不改動 state', () => {
        const cfg = loadConfig();
        const st = startTrip(cfg, 'civil', seedFor(6));
        const noStock = takeTurn(cfg, st, { item: 'ITEM_DICE_DOUBLE' });
        assert.isFalse(noStock.ok);
        assert.equals('no-stock', noStock.reason as string);
        assert.equals(JSON.stringify(st), JSON.stringify(noStock.state));

        const withItem = startTrip(cfg, 'civil', seedFor(6), { ITEM_DICE_FIX: 2 });
        const bad = takeTurn(cfg, withItem, { item: 'ITEM_DICE_FIX', fixValue: 9 });
        assert.isFalse(bad.ok);
        assert.equals('bad-fix-value', bad.reason as string);
        assert.equals(2, bad.state.controlStock.ITEM_DICE_FIX, 'stock must not be deducted on rejected action');
    });

    suite.test('岔路：落在岔路格後必須選擇，險路插入 3 格、穩路插入 5 格', () => {
        const cfg = loadConfig();
        const base = startTrip(cfg, 'martial', seedFor(8));
        // 直接構造：把位置放到第 8 格岔路（測試用，不經擲骰）
        const atFork: TrialState = { ...base, pos: 8, turn: 3, phase: 'fork', lastMove: null };
        const risky = chooseFork(cfg, atFork, 'risky');
        assert.isTrue(risky.ok);
        assert.equals(24 + 3, risky.state.track.length);
        assert.equals('roll', risky.state.phase);
        const safe = chooseFork(cfg, atFork, 'safe');
        assert.isTrue(safe.ok);
        assert.equals(24 + 5, safe.state.track.length);
        assert.equals('risky', risky.state.track[9].branch as string);
        assert.equals('safe', safe.state.track[9].branch as string);
        const wrong = chooseFork(cfg, base, 'safe');
        assert.isFalse(wrong.ok);
    });

    suite.test('二選一事件：穩＝必得屬性；搏＝依權重擇一並回傳效果；錯誤階段拒絕', () => {
        const cfg = loadConfig();
        const base = startTrip(cfg, 'leader', seedFor(9));
        const inEvent: TrialState = { ...base, phase: 'event', pendingEventId: cfg.paths.leader.events[0].id, pos: 2, turn: 1 };
        const steady = resolveEvent(cfg, inEvent, 'steady');
        assert.isTrue(steady.ok);
        assert.isTrue(steady.state.attr.leader >= cfg.event.steadyPoints, 'steady option must give at least steadyPoints');
        assert.isTrue(Array.isArray(steady.effects));
        const gamble = resolveEvent(cfg, inEvent, 'gamble');
        assert.isTrue(gamble.ok);
        assert.isTrue(gamble.state.attr.leader >= cfg.event.gambleLosePoints);
        const bad = resolveEvent(cfg, base, 'steady');
        assert.isFalse(bad.ok);
        assert.equals('wrong-phase', bad.reason as string);
    });

    suite.test('終點三選一：評級依累計屬性判定，結束後不可再操作', () => {
        const cfg = loadConfig();
        const base = startTrip(cfg, 'mentor', seedFor(10));
        const atEnd: TrialState = { ...base, phase: 'ending', pos: base.track.length - 1, attr: { martial: 0, leader: 0, civil: 0, mentor: 30 } as TrialState['attr'] };
        const r = resolveEnding(cfg, atEnd, 2);
        assert.isTrue(r.ok);
        assert.equals('done', r.state.phase);
        assert.equals('A', r.state.grade as string, '30 + 10 points should be grade A (>=35 and <45)');
        const again = resolveEnding(cfg, r.state, 0);
        assert.isFalse(again.ok);
        const badOpt = resolveEnding(cfg, atEnd, 5);
        assert.isFalse(badOpt.ok);
        assert.equals('bad-option', badOpt.reason as string);
    });

    suite.test('無效輸入：壞種子、壞路線、壞五維都回傳 ok:false，不產生 state', () => {
        const cfg = loadConfig();
        const badSeed = createTrial(cfg, { path: 'martial', seedHex: 'not-hex', childStats: CHILD });
        assert.isFalse(badSeed.ok);
        const badPath = createTrial(cfg, { path: 'nobody' as TrialRouteId, seedHex: seedFor(11), childStats: CHILD });
        assert.isFalse(badPath.ok);
        const badStat = createTrial(cfg, { path: 'martial', seedHex: seedFor(11), childStats: { ...CHILD, str: -1 } });
        assert.isFalse(badStat.ok);
    });

    suite.test('無效的 state（壞 rng 種子）不會被默默修正', () => {
        const cfg = loadConfig();
        const st = startTrip(cfg, 'civil', seedFor(12));
        const broken = { ...st, rng: { seedHex: 'zz', stepIndex: 0 } };
        let threw = false;
        try {
            takeTurn(cfg, broken);
        } catch (e) {
            threw = true;
        }
        assert.isTrue(threw, 'broken rng session must throw instead of silently continuing');
    });

    return suite;
}
