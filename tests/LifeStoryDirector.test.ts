/**
 * LifeStoryDirector 測試 — 小事／大事節拍：只在看時計時、凍結不補發、大事無東西可演會重試、
 * 同一對不連續、同一人冷卻、設定正規化。
 */
import { assert, TestSuite } from './TestRunner';
import {
    LifeStoryDirector,
    LIFE_STORY_DIRECTOR_DEFAULTS,
    normalizeLifeStoryDirectorConfig,
    type LifeStoryDirectorConfig,
} from '../assets/scripts/core/life/LifeStoryDirector';
import type { LifeHappeningWeight } from '../assets/scripts/core/life/LifeHappening';

/** 固定種子的線性同餘亂數，回傳 [0,1) */
function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
/** 常數亂數 0.5：間隔剛好等於基準，方便算秒數 */
const MID = (): number => 0.5;

const NAMES = ['zhang-fei', 'guan-yu', 'liu-bei', 'zhao-yun', 'zhou-yu', 'lu-su'];
/** 6 人共 15 對，足夠輪替 */
const PAIRS: Array<[string, string]> = [];
for (let i = 0; i < NAMES.length; i++) {
    for (let j = i + 1; j < NAMES.length; j++) PAIRS.push([NAMES[i], NAMES[j]]);
}

interface Hit { t: number; weight: LifeHappeningWeight; pair: [string, string] | null; }

type Pick = (w: LifeHappeningWeight, t: number) => [string, string] | null;

/**
 * 模擬觀看：每秒 tick 一次（dt=1）。t 為 tick 序號（從 0 起），經過秒數 = t + 1。
 * pick 回 null 表示沒東西可演；只記錄成功的事件。
 */
function run(d: LifeStoryDirector, fromT: number, toT: number, pick: Pick): Hit[] {
    const hits: Hit[] = [];
    for (let t = fromT; t < toT; t++) {
        const w = d.tick(1, true);
        if (!w) continue;
        const pair = pick(w, t);
        if (pair) {
            hits.push({ t, weight: w, pair });
            d.done(w, { actorId: pair[0], targetId: pair[1] }, t);
        } else {
            d.done(w, null, t);
        }
    }
    return hits;
}

/** 隨機起點挑第一個不被冷卻擋住的配對（兩人都不在 actor 冷卻內）；都擋住回 null */
function pickFree(d: LifeStoryDirector, r: () => number): Pick {
    return (_w, t) => {
        const start = Math.floor(r() * PAIRS.length);
        for (let i = 0; i < PAIRS.length; i++) {
            const [a, b] = PAIRS[(start + i) % PAIRS.length];
            if (d.pairBlocked(a, b, t) || d.actorBlocked(a, t) || d.actorBlocked(b, t)) continue;
            return [a, b];
        }
        return null;
    };
}

/** 逐秒 tick n 秒，回傳期間第一個出現的 weight（沒有則空字串）；tick 之後就停 */
function secs(d: LifeStoryDirector, n: number): string {
    for (let i = 0; i < n; i++) {
        const w = d.tick(1, true);
        if (w) return w;
    }
    return '';
}

const cfgOf = (over: Partial<LifeStoryDirectorConfig> = {}): Partial<LifeStoryDirectorConfig> => ({ ...over });

export function createLifeStoryDirectorSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryDirector (生活圈小事／大事節拍)');

    suite.test('設定：預設值正確；缺值或不合法的欄位回預設，其他欄位保留', () => {
        const d = LIFE_STORY_DIRECTOR_DEFAULTS;
        assert.equals(30, d.smallSec);
        assert.equals(300, d.bigSec);
        assert.equals(0.2, d.jitter);
        assert.equals(5, d.retrySec);
        assert.equals(150, d.pairCooldownSec);
        assert.equals(20, d.actorCooldownSec);
        assert.equals(JSON.stringify(d), JSON.stringify(normalizeLifeStoryDirectorConfig({})));
        assert.equals(JSON.stringify(d), JSON.stringify(normalizeLifeStoryDirectorConfig(null)));
        const n = normalizeLifeStoryDirectorConfig({ smallSec: -1, bigSec: 0, jitter: 5, retrySec: NaN, pairCooldownSec: -3, actorCooldownSec: 7 });
        assert.equals(30, n.smallSec);
        assert.equals(300, n.bigSec);
        assert.equals(0.2, n.jitter);
        assert.equals(5, n.retrySec);
        assert.equals(150, n.pairCooldownSec);
        assert.equals(7, n.actorCooldownSec);
    });

    suite.test('開始看後 6～10 秒內就有第一件小事（多種種子）', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const d = new LifeStoryDirector(cfgOf(), seeded(seed));
            let first = -1;
            for (let t = 0; t < 30 && first < 0; t++) {
                if (d.tick(1, true) === 'small') first = t + 1;
            }
            assert.isTrue(first >= 6 && first <= 10, `seed ${seed} 第一件小事在 ${first} 秒`);
        }
    });

    suite.test('模擬連續觀看 10 分鐘：小事 16～24 件、大事 1～2 件（多種種子）', () => {
        for (let seed = 1; seed <= 30; seed++) {
            const d = new LifeStoryDirector(cfgOf(), seeded(seed));
            const hits = run(d, 0, 600, pickFree(d, seeded(seed + 1000)));
            const smalls = hits.filter((h) => h.weight === 'small').length;
            const bigs = hits.filter((h) => h.weight === 'big').length;
            assert.isTrue(smalls >= 16 && smalls <= 24, `seed ${seed} 小事 ${smalls} 件`);
            assert.isTrue(bigs >= 1 && bigs <= 2, `seed ${seed} 大事 ${bigs} 件`);
        }
    });

    suite.test('不看 10 分鐘完全不觸發；再看時不爆量（不補發）', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        for (let t = 0; t < 600; t++) assert.isTrue(d.tick(1, false) === null, `不看時第 ${t} 秒不該觸發`);
        const hits = run(d, 0, 60, pickFree(d, seeded(5)));
        assert.isTrue(hits.every((h) => h.weight === 'small'), '看回來前 60 秒不該有大事');
        assert.equals(2, hits.length, '看回來前 60 秒只有第 8 秒與第 38 秒兩件小事');
    });

    suite.test('計時凍結：看了 299 秒、不看 1000 秒、再看 1 秒，大事不提前也不補發', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        const hits = run(d, 0, 299, pickFree(d, seeded(6)));
        assert.isTrue(hits.every((h) => h.weight === 'small'), '299 秒內只有小事');
        for (let t = 0; t < 1000; t++) assert.isTrue(d.tick(1, false) === null);
        assert.isTrue(d.tick(0, true) === null, '看 0 秒不出大事');
        assert.isTrue(d.tick(1, true) === 'big', '累計看滿 300 秒才出大事');
    });

    suite.test('dt 夾在 0～1 秒：單次 tick(100) 只算 1 秒，負數與 NaN 不計時', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        for (let i = 0; i < 7; i++) assert.isTrue(d.tick(100, true) === null, `第 ${i + 1} 次 tick(100) 只算 1 秒，未到 8 秒`);
        assert.equals('small', d.tick(100, true) ?? '', '第 8 次才到第一件小事（8 秒）');
        d.done('small', null, 8);
        for (let i = 0; i < 50; i++) d.tick(-5, true);
        for (let i = 0; i < 50; i++) d.tick(NaN, true);
        assert.isTrue(d.tick(0, true) === null, '負數與 NaN 不推進時間');
    });

    suite.test('大事與小事同時到期：先給大事，小事延到 retrySec 後', () => {
        // 第一件小事 8 秒，之後每 30 秒；bigSec 308 讓大事與第 308 秒的小事同時到期
        const d = new LifeStoryDirector(cfgOf({ bigSec: 308 }), MID);
        const hits = run(d, 0, 330, pickFree(d, seeded(8)));
        const bigAt = hits.filter((h) => h.weight === 'big').map((h) => h.t);
        assert.equals('307', bigAt.join(','), '大事在第 308 秒（tick 序號 307）');
        const smallAfter = hits.filter((h) => h.weight === 'small' && h.t >= 307).map((h) => h.t);
        assert.equals('312', smallAfter[0] === undefined ? '' : String(smallAfter[0]), '小事延到大事後 5 秒（第 313 秒）');
    });

    suite.test('大事沒東西可演：retrySec 後會重試，大事不會消失', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        const r = pickFree(d, seeded(9));
        const bigTries: number[] = [];
        const hits = run(d, 0, 320, (w, t) => {
            if (w === 'big') {
                bigTries.push(t);
                return bigTries.length === 1 ? null : r(w, t);
            }
            return r(w, t);
        });
        assert.equals('299,304', bigTries.join(','), '第一次第 300 秒沒東西，5 秒後重試');
        assert.isTrue(hits.some((h) => h.weight === 'big' && h.t === 304), '第 305 秒大事成功');
    });

    suite.test('同一對不連續：連續兩件兩人事件不會是同一對（不分順序）', () => {
        const d = new LifeStoryDirector(cfgOf(), seeded(7));
        const hits = run(d, 0, 600, pickFree(d, seeded(10)));
        const two = hits.filter((h) => h.pair !== null);
        for (let i = 1; i < two.length; i++) {
            const p = two[i - 1].pair!;
            const q = two[i].pair!;
            const same = (p[0] === q[0] && p[1] === q[1]) || (p[0] === q[1] && p[1] === q[0]);
            assert.isFalse(same, `第 ${i} 與第 ${i + 1} 件同一對 ${p.join('/')}`);
        }
        assert.isTrue(two.length > 15, '配對有輪替');
    });

    suite.test('pairBlocked：同一對（不分順序）在冷卻內擋住；上一件兩人事件是同一對則擋到下一件兩人事件', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        d.done('small', { actorId: 'zhang-fei', targetId: 'guan-yu' }, 100);
        assert.isTrue(d.pairBlocked('guan-yu', 'zhang-fei', 101), '反過來也擋');
        assert.isTrue(d.pairBlocked('zhang-fei', 'guan-yu', 900), '上一件就是這一對，不受時間限制');
        assert.isFalse(d.pairBlocked('zhang-fei', 'liu-bei', 101), '別的對不擋');
        d.done('small', { actorId: 'liu-bei', targetId: 'guan-yu' }, 130);
        assert.isTrue(d.pairBlocked('zhang-fei', 'guan-yu', 200), '冷卻 150 秒內（100 秒後）仍擋');
        assert.isFalse(d.pairBlocked('zhang-fei', 'guan-yu', 250), '冷卻 150 秒過後放行');
    });

    suite.test('actorBlocked：同一人演過後 actorCooldownSec 內擋住', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        d.done('small', { actorId: 'zhang-fei', targetId: null }, 50);
        assert.isTrue(d.actorBlocked('zhang-fei', 60), '10 秒後仍擋住');
        assert.isFalse(d.actorBlocked('zhang-fei', 70), '20 秒冷卻過後放行');
        assert.isFalse(d.actorBlocked('guan-yu', 60), '別人不擋');
    });

    suite.test('done(null)：沒東西可演後 retrySec 才再試', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        assert.equals('small', secs(d, 8), '第一件小事 8 秒');
        d.done('small', null, 8);
        for (let i = 0; i < 4; i++) assert.isTrue(d.tick(1, true) === null, `retry 中第 ${i + 1} 秒`);
        assert.equals('small', secs(d, 5), '5 秒後再試小事');
    });

    suite.test('reset：回到開始狀態，冷卻紀錄清空', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        d.done('small', { actorId: 'zhang-fei', targetId: 'guan-yu' }, 10);
        d.reset();
        assert.isFalse(d.pairBlocked('zhang-fei', 'guan-yu', 11));
        assert.isFalse(d.actorBlocked('zhang-fei', 11));
        assert.equals('', secs(d, 7), '重置後仍要 8 秒才有第一件小事');
        assert.equals('small', secs(d, 1), '第 8 秒出第一件小事');
    });

    suite.test('吵完的一對：同一時段內不可再吵，隔一個時段後才可；其他對不受影響', () => {
        const d = new LifeStoryDirector(cfgOf(), MID);
        d.noteQuarrel('zhang-fei', 'guan-yu', 5);
        assert.isTrue(d.quarrelResting('zhang-fei', 'guan-yu', 5), '同一時段不可再吵');
        assert.isTrue(d.quarrelResting('guan-yu', 'zhang-fei', 6), '隔一個時段仍不可（順序無關）');
        assert.isFalse(d.quarrelResting('zhang-fei', 'guan-yu', 7), '隔一個時段後可再吵');
        assert.isFalse(d.quarrelResting('zhang-fei', 'liu-bei', 5), '其他對不受影響');
    });

    return suite;
}
