/**
 * LordDwellTimer.test.ts — 主公與武將停留計時（只算前景、上限、少於 3 秒不記）與 visit 合併入明細
 */
import { assert, TestSuite } from './TestRunner';
import { LordDwellTimer } from '../assets/scripts/shared/LordDwellTimer';
import { record, recent, summary, type LordDeedState } from '../assets/scripts/shared/LordDeedsStore';

function clock() {
    let t = 0;
    return { now: () => t, advance: (sec: number) => { t += sec * 1000; }, set: (sec: number) => { t = sec * 1000; } };
}

export function createLordDwellTimerSuite(): TestSuite {
    const suite = new TestSuite('LordDwellTimer 停留計時與 visit 明細（PROG-2-12772 停留）');

    suite.test('開始到停止：結算秒數正確', () => {
        const c = clock();
        const got: Array<[string, number]> = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (id, sec) => got.push([id, sec]) });
        timer.start('g1');
        c.advance(10);
        timer.stop();
        assert.equals(1, got.length, '結算一次');
        assert.equals('g1', got[0][0], '武將 id');
        assert.equals(10, got[0][1], '秒數');
    });

    suite.test('少於 3 秒不記', () => {
        const c = clock();
        const got: number[] = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (_id, sec) => got.push(sec) });
        timer.start('g1');
        c.advance(2.9);
        timer.stop();
        assert.equals(0, got.length, '2.9 秒不記');
    });

    suite.test('背景立刻停止累計，回前景再續', () => {
        const c = clock();
        const got: number[] = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (_id, sec) => got.push(sec) });
        timer.start('g1');
        c.advance(5);
        timer.setForeground(false);
        c.advance(100);
        timer.setForeground(true);
        c.advance(7);
        timer.stop();
        assert.equals(12, got[0], '背景那 100 秒不算');
    });

    suite.test('背景中開始的計時，回前景才開始算', () => {
        const c = clock();
        const got: number[] = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (_id, sec) => got.push(sec) });
        timer.setForeground(false);
        timer.start('g1');
        c.advance(50);
        timer.setForeground(true);
        c.advance(4);
        timer.stop();
        assert.equals(4, got[0], '背景中的 50 秒不算');
    });

    suite.test('單次上限 600 秒', () => {
        const c = clock();
        const got: number[] = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (_id, sec) => got.push(sec) });
        timer.start('g1');
        c.advance(5000);
        timer.stop();
        assert.equals(600, got[0], '上限 600');
    });

    suite.test('換人：先結算前一位，再從零開始計新的一位', () => {
        const c = clock();
        const got: Array<[string, number]> = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (id, sec) => got.push([id, sec]) });
        timer.start('g1');
        c.advance(20);
        timer.start('g2');
        c.advance(8);
        timer.stop();
        assert.equals(2, got.length, '兩次結算');
        assert.equals('g1', got[0][0], '先結算 g1');
        assert.equals(20, got[0][1], 'g1 20 秒');
        assert.equals('g2', got[1][0], '再結算 g2');
        assert.equals(8, got[1][1], 'g2 8 秒');
    });

    suite.test('同一人重複 start 不重算；沒在計時時 stop 無動作', () => {
        const c = clock();
        const got: number[] = [];
        const timer = new LordDwellTimer({ now: c.now, commit: (_id, sec) => got.push(sec) });
        timer.stop();
        timer.start('g1');
        c.advance(5);
        timer.start('g1');
        c.advance(5);
        timer.stop();
        timer.stop();
        assert.equals(1, got.length, '只結算一次');
        assert.equals(10, got[0], '累計不被重設');
    });

    suite.test('commit 出錯不拋到呼叫端', () => {
        const c = clock();
        const timer = new LordDwellTimer({ now: c.now, commit: () => { throw new Error('boom'); } });
        timer.start('g1');
        c.advance(10);
        let threw = false;
        try { timer.stop(); } catch { threw = true; }
        assert.isTrue(!threw, 'stop 不丟例外');
    });

    suite.test('visit 連續合併：次數與停留秒累加，不多佔明細格', () => {
        const state: LordDeedState = {};
        const at = 20 * 86400;
        record(state, 'g1', { kind: 'gift', target: 'item-a', result: 'success', season: 3, atSec: at });
        record(state, 'g1', { kind: 'visit', season: 3, atSec: at + 60, staySec: 30 });
        record(state, 'g1', { kind: 'visit', season: 3, atSec: at + 120, staySec: 45 });
        const rs = recent(state, 'g1', 10);
        assert.equals(2, rs.length, '兩筆：一筆送禮、一筆合併後的 visit');
        assert.equals('visit', rs[0].kind, '最新在前');
        assert.equals(2, rs[0].count, 'visit 次數 2');
        assert.equals(75, rs[0].stay, '停留秒累加');
        assert.equals(75, summary(state, 'g1').stayTotalSec, '總結停留秒累加');
    });

    suite.test('visit 不影響喜愛度推算（權重 0）', () => {
        const state: LordDeedState = {};
        record(state, 'g1', { kind: 'visit', season: 1, atSec: 86400, staySec: 600 });
        assert.equals(0, summary(state, 'g1').favor, 'visit 不加喜愛度');
        assert.equals(10, summary(state, 'g1').stayMinutes, '停留分鐘');
    });

    return suite;
}
