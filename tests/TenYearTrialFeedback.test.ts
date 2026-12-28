/**
 * TenYearTrialFeedback.test.ts — 十歲歷練的回饋文字、選項風險字樣、盤面排版與五維讀值（純邏輯）
 *
 * 涵蓋：抽籤結果句含步數與格名、事件搏勝敗句、試煉成功率句、岔路與事件選項的機率數字來自設定檔、
 * 蛇形盤面排列、已走過的格變暗與目前格標記、分岔段底色、五維缺欄回報 null、引擎事件搏會回傳勝敗效果。
 */
import { TestSuite, assert } from './TestRunner';
import { loadTrialConfig, deriveTrialSeed, TenYearTrialConfig, TrialRouteId } from '../assets/scripts/core/systems/TenYearTrialConfig';
import {
    createTrial, takeTurn, chooseFork, resolveEvent, TrialActionResult, TrialState, TrialEffect,
} from '../assets/scripts/core/systems/TenYearTrialEngine';
import {
    trialFormat, describeRoll, describeEffect, describeForkOption, describeEventOptions,
    describeEventResult, describeEndingResult, boardSlot, boardMaxCells, tileStyle, readTrialStatsFrom, TrialTr,
} from '../assets/scripts/core/systems/TenYearTrialFeedback';
import { TRIAL_COPY_ZH } from '../assets/scripts/core/systems/TenYearTrialCopy';
import rawConfig from '../assets/resources/data/ten-year-trial.json';

function loadConfig(): TenYearTrialConfig {
    const r = loadTrialConfig(rawConfig);
    if (!r.ok) throw new Error('ten-year-trial.json 驗證失敗: ' + r.errors.join('; '));
    return r.config;
}

const CHILD = { str: 60, int: 40, lea: 50, cha: 30, pol: 20 };
const tr: TrialTr = (key, args) => trialFormat(TRIAL_COPY_ZH[key] ?? key, args ?? []);

function trip(cfg: TenYearTrialConfig, path: TrialRouteId, n: number): TrialState {
    const seed = deriveTrialSeed('world-seed-test', 'clan-uuid-test', 'child-' + n, 1);
    const r = createTrial(cfg, { path, seedHex: seed, childStats: CHILD });
    if (!r.ok) throw new Error('createTrial failed: ' + r.reason);
    return r.state;
}

/** 走到第一個事件格（沿途岔路走穩路）；回傳事件前的 state；找不到則拋錯 */
function reachEvent(cfg: TenYearTrialConfig, path: TrialRouteId): TrialState {
    for (let n = 0; n < 40; n++) {
        let s = trip(cfg, path, n);
        for (let guard = 0; guard < 120 && s.phase !== 'ending' && s.phase !== 'done'; guard++) {
            if (s.phase === 'roll') {
                const r = takeTurn(cfg, s);
                if (!r.ok) break;
                s = r.state;
            } else if (s.phase === 'fork') {
                s = chooseFork(cfg, s, 'safe').state;
            } else if (s.phase === 'event') {
                return s;
            } else {
                break;
            }
        }
    }
    throw new Error('找不到事件格');
}

export function createTenYearTrialFeedbackSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialFeedback');

    suite.test('抽籤結果句含步數與停點格名，停在事件格會提示選擇', () => {
        const cfg = loadConfig();
        const st = reachEvent(cfg, 'martial');
        const r: TrialActionResult = { ok: true, state: st, roll: 4, cellType: 'event', effects: [] };
        const lines = describeRoll(cfg, 'martial', r, tr);
        assert.contains(lines[0], '抽到 4 步');
        assert.contains(lines[0], '事件格');
        assert.equals(2, lines.length);
    });

    suite.test('寶物格的抽籤句會接上得到的寶物名（效果來自引擎）', () => {
        const cfg = loadConfig();
        const st = trip(cfg, 'leader', 1);
        const treasure = cfg.paths.leader.treasures[0];
        const effects: TrialEffect[] = [{ kind: 'treasure', id: treasure.id, rarity: treasure.rarity }];
        const r: TrialActionResult = { ok: true, state: { ...st, phase: 'roll' }, roll: 4, cellType: 'treasure', effects };
        const line = describeRoll(cfg, 'leader', r, tr)[0];
        assert.contains(line, '停在寶物格');
        assert.contains(line, '得到' + treasure.name);
    });

    suite.test('事件搏勝與敗各有句子，數字來自效果（統率 +7 / +1）', () => {
        const cfg = loadConfig();
        const st = reachEvent(cfg, 'martial');
        const won: TrialActionResult = { ok: true, state: st, effects: [{ kind: 'eventGamble', won: true }, { kind: 'attr', route: 'martial', points: cfg.event.gambleWinPoints }] };
        const lost: TrialActionResult = { ok: true, state: st, effects: [{ kind: 'eventGamble', won: false }, { kind: 'attr', route: 'martial', points: cfg.event.gambleLosePoints }] };
        const a = describeEventResult(cfg, 'martial', 'gamble', won, tr)[0];
        const b = describeEventResult(cfg, 'martial', 'gamble', lost, tr)[0];
        assert.contains(a, '事件搏成功');
        assert.contains(a, `+${cfg.event.gambleWinPoints}`);
        assert.contains(b, '事件搏失敗');
        assert.contains(b, `+${cfg.event.gambleLosePoints}`);
        const steady: TrialActionResult = { ok: true, state: st, effects: [{ kind: 'attr', route: 'martial', points: cfg.event.steadyPoints }] };
        assert.contains(describeEventResult(cfg, 'martial', 'steady', steady, tr)[0], `+${cfg.event.steadyPoints}`);
    });

    suite.test('試煉句給成功率百分比與過／沒過', () => {
        const cfg = loadConfig();
        const ok: TrialEffect = { kind: 'trialResult', success: true, checkNumerator: 165, denominator: 300 };
        const bad: TrialEffect = { kind: 'trialResult', success: false, checkNumerator: 165, denominator: 300 };
        assert.equals('試煉成功率 55%，過了', describeEffect(cfg, 'martial', ok, tr) as string);
        assert.equals('試煉成功率 55%，沒過', describeEffect(cfg, 'martial', bad, tr) as string);
    });

    suite.test('岔路與事件選項的機率與加點都來自設定檔（險路用 riskyLoseWeight）', () => {
        const cfg = loadConfig();
        const risky = describeForkOption(cfg, 'risky', tr);
        const safe = describeForkOption(cfg, 'safe', tr);
        assert.contains(risky, `險路（${cfg.board.fork.riskyLength} 格）`);
        assert.contains(risky, `${cfg.event.riskyLoseWeight}%`);
        assert.contains(safe, `${cfg.event.gambleLoseWeight}%`);

        const normal = describeEventOptions(cfg, false, tr);
        assert.contains(normal.steady, `+${cfg.event.steadyPoints}`);
        assert.contains(normal.gamble, `${cfg.event.gambleWinWeight}% +${cfg.event.gambleWinPoints}`);
        assert.contains(normal.gamble, `${cfg.event.gambleLoseWeight}% +${cfg.event.gambleLosePoints}`);
        assert.equals(0, normal.notes.filter((n) => n.indexOf('險路') >= 0).length);

        const riskyEv = describeEventOptions(cfg, true, tr);
        assert.contains(riskyEv.gamble, `${cfg.event.riskyWinWeight}%`);
        assert.contains(riskyEv.notes.join('\n'), `${cfg.event.riskyLoseWeight}%`);
    });

    suite.test('終點選項字樣帶出點數，結算句帶評級名', () => {
        const cfg = loadConfig();
        const st = reachEvent(cfg, 'civil');
        const opt = cfg.paths.civil.ending.options[1];
        const done: TrialActionResult = { ok: true, state: { ...st, grade: 'S' }, effects: [{ kind: 'attr', route: 'civil', points: opt.points }] };
        const lines = describeEndingResult(cfg, 'civil', done, tr);
        assert.contains(lines[0], cfg.grades[0].name);
        assert.contains(lines[lines.length - 1], `+${opt.points}`);
    });

    suite.test('蛇形盤面：第 6 格換到下一列並反向，格位不重疊', () => {
        assert.equals(0, boardSlot(0, 6).row);
        assert.equals(5, boardSlot(5, 6).col);
        assert.equals(1, boardSlot(6, 6).row);
        assert.equals(5, boardSlot(6, 6).col);
        assert.equals(4, boardSlot(7, 6).col);
        const seen = new Set<string>();
        for (let i = 0; i < 34; i++) {
            const s = boardSlot(i, 6);
            seen.add(s.row + ':' + s.col);
        }
        assert.equals(34, seen.size);
        assert.equals(34, boardMaxCells(loadConfig()));
    });

    suite.test('底色：已走過的格變暗、目前格標記、岔路段用險紅／穩藍', () => {
        const cfg = loadConfig();
        const st = trip(cfg, 'mentor', 3);
        const past = tileStyle(st.track[0], 0, 2);
        const cur = tileStyle(st.track[2], 2, 2);
        const ahead = tileStyle(st.track[3], 3, 2);
        assert.equals(0.35, past.alpha);
        assert.isTrue(cur.current);
        assert.equals(1, cur.alpha);
        assert.isFalse(ahead.current);
        const riskyCell = { type: 'attr' as const, trunk: null, branch: 'risky' as const };
        const safeCell = { type: 'attr' as const, trunk: null, branch: 'safe' as const };
        assert.equals('#B0413E', tileStyle(riskyCell, 9, 0).fill);
        assert.equals('#3A6E8F', tileStyle(safeCell, 9, 0).fill);
    });

    suite.test('五維讀值：缺任一維回傳 null；有值取整且不為負', () => {
        const full = readTrialStatsFrom({ str: 60, int: 40, lea: 50, cha: 30, pol: 20, luk: 9 });
        assert.equals(60, full ? full.str : -1);
        assert.equals(20, full ? full.pol : -1);
        assert.equals(null, readTrialStatsFrom({ str: 60, int: 40 }));
        assert.equals(null, readTrialStatsFrom(undefined));
        assert.equals(null, readTrialStatsFrom({ str: 1, int: 1, lea: NaN, cha: 1, pol: 1 }));
        const neg = readTrialStatsFrom({ str: -4.4, int: 2.6, lea: 0, cha: 0, pol: 0 });
        assert.equals(0, neg ? neg.str : -1);
        assert.equals(3, neg ? neg.int : -1);
    });

    suite.test('引擎：事件搏會回傳勝或敗的效果；穩取不會有', () => {
        const cfg = loadConfig();
        const st = reachEvent(cfg, 'mentor');
        const g = resolveEvent(cfg, st, 'gamble');
        assert.isTrue(g.ok);
        const gambleFx = (g.effects ?? []).filter((e) => e.kind === 'eventGamble');
        assert.equals(1, gambleFx.length);
        const s = resolveEvent(cfg, st, 'steady');
        assert.equals(0, (s.effects ?? []).filter((e) => e.kind === 'eventGamble').length);
    });

    suite.test('describeEffect 不認得的效果不產生句子（eventGamble 由事件句統一說明）', () => {
        const cfg = loadConfig();
        assert.equals(null, describeEffect(cfg, 'martial', { kind: 'eventGamble', won: true }, tr));
        assert.equals('得到回補券', describeEffect(cfg, 'martial', { kind: 'refundToken' }, tr) as string);
    });

    return suite;
}

