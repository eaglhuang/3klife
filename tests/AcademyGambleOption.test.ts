/**
 * AcademyGambleOption 單元測試：學府「賭一把」事件選項（純函式，未接畫面）。
 * 1. 事件表 14 則，id 唯一，每則都有安全選項與賭一把選項，機率為 1～99 的整數
 * 2. 同事件＋同種子結果確定（重複呼叫一致）
 * 3. 種子涵蓋多筆時，大成功與失敗兩種結果都會出現
 * 4. 大量種子下，大成功比例接近 bigSuccessPercent（40% 事件落在 30%～50%）
 * 5. 安全選項不走亂數，每次回傳相同
 * 6. 格式錯誤（缺鍵、機率越界、id 重複、數值非整數）與非法種子直接丟錯
 * 7. GAMBLE 語系檔四語系鍵值完整，en 不含中日文字元
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    AcademyGambleEvent,
    getGambleEvent,
    listGambleEvents,
    parseGambleEvents,
    resolveGamble,
    resolveSafeOption,
} from '../assets/scripts/core/systems/nurture/AcademyGambleOption';

/** 第 n 個合法 64 字元小寫 hex 種子 */
function seedOf(n: number): string {
    return n.toString(16).padStart(64, '0');
}

function eventKeys(ev: AcademyGambleEvent): string[] {
    return [
        ev.titleKey,
        ev.lineKey,
        ev.safe.labelKey,
        ev.safe.resultKey,
        ev.gamble.labelKey,
        ev.gamble.bigSuccess.resultKey,
        ev.gamble.failure.resultKey,
    ];
}

/** 旁白池（賭贏／賭輸各 6 句）的文案鍵 */
function gambleNarrationKeys(): string[] {
    const pool = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-gamble-options.json'), 'utf8')) as {
        narration: { bigSuccess: string[]; failure: string[] };
    }).narration;
    return [...pool.bigSuccess, ...pool.failure];
}

function rawEvents(): { events: Array<Record<string, unknown>> } {
    return JSON.parse(JSON.stringify({
        events: listGambleEvents(),
    })) as { events: Array<Record<string, unknown>> };
}

export function createAcademyGambleOptionSuite(): TestSuite {
    const suite = new TestSuite('AcademyGambleOption');

    suite.test('數值護欄：大成功成長 ≤5，賭的成長期望不高於安全選項（無安全成長者 ≤1）', () => {
        for (const ev of listGambleEvents()) {
            const p = ev.gamble.bigSuccessPercent / 100;
            const ev1 = p * ev.gamble.bigSuccess.effects.growth + (1 - p) * ev.gamble.failure.effects.growth;
            assert.isTrue(ev.gamble.bigSuccess.effects.growth <= 5, `${ev.id} 大成功成長需 ≤5`);
            assert.isTrue(ev1 <= Math.max(ev.safe.effects.growth, 1), `${ev.id} 賭的成長期望 ${ev1} 不可高於安全選項`);
        }
    });

    suite.test('事件表 14 則，id 唯一，每則有安全與賭一把兩個選項，機率合法', () => {
        const events = listGambleEvents();
        assert.equals(14, events.length, '應有 14 則事件');
        const ids = new Set(events.map((e) => e.id));
        assert.equals(events.length, ids.size, 'id 應全域唯一');
        for (const ev of events) {
            assert.isTrue(ev.safe.labelKey.length > 0, `${ev.id} 安全選項要有文案`);
            assert.isTrue(ev.gamble.labelKey.length > 0, `${ev.id} 賭一把選項要有文案`);
            assert.isTrue(Number.isInteger(ev.gamble.bigSuccessPercent), `${ev.id} 機率要是整數`);
            assert.isTrue(ev.gamble.bigSuccessPercent >= 1 && ev.gamble.bigSuccessPercent <= 99, `${ev.id} 機率需在 1～99`);
        }
    });

    suite.test('新增六則事件存在，機率落在 30%～50% 區間（#4075 界線）', () => {
        const newIds = ['lost_umbrella', 'night_bell', 'chess_bet', 'pot_fire', 'old_scroll', 'wall_climb'];
        for (const id of newIds) {
            const ev = getGambleEvent(id);
            assert.isTrue(ev.gamble.bigSuccessPercent >= 30 && ev.gamble.bigSuccessPercent <= 50, `${id} 機率需在 30～50`);
        }
    });

    suite.test('同事件＋同種子結果確定', () => {
        for (const ev of listGambleEvents()) {
            for (let n = 0; n < 16; n++) {
                const a = resolveGamble(ev, seedOf(n));
                const b = resolveGamble(ev, seedOf(n));
                assert.equals(a.outcome, b.outcome, `${ev.id} seed ${n} 結果應一致`);
                assert.equals(a.resultKey, b.resultKey, `${ev.id} seed ${n} 文案應一致`);
            }
        }
    });

    suite.test('大成功與失敗兩種結果都會出現，結果文案來自對應分支', () => {
        const ev = getGambleEvent('cram');
        let big = 0;
        let fail = 0;
        for (let n = 0; n < 200; n++) {
            const r = resolveGamble(ev, seedOf(n));
            if (r.outcome === 'bigSuccess') {
                big++;
                assert.equals(ev.gamble.bigSuccess.resultKey, r.resultKey, '大成功應回傳大成功文案');
                assert.equals(ev.gamble.bigSuccess.effects.growth, r.effects.growth, '大成功應回傳大成功效果');
            } else {
                fail++;
                assert.equals(ev.gamble.failure.resultKey, r.resultKey, '失敗應回傳失敗文案');
                assert.equals(ev.gamble.failure.effects.injured, r.effects.injured, '失敗應回傳失敗效果');
            }
        }
        assert.isTrue(big > 0, '200 個種子內應出現大成功');
        assert.isTrue(fail > 0, '200 個種子內應出現失敗');
    });

    suite.test('大量種子下大成功比例接近機率（40% 事件落在 30%～50%）', () => {
        const ev = getGambleEvent('cram');
        assert.equals(40, ev.gamble.bigSuccessPercent, 'cram 機率應為 40%');
        let big = 0;
        const total = 1000;
        for (let n = 0; n < total; n++) {
            if (resolveGamble(ev, seedOf(n)).outcome === 'bigSuccess') big++;
        }
        const rate = big / total;
        assert.isTrue(rate >= 0.3 && rate <= 0.5, `大成功比例應在 30%～50%，實際 ${rate}`);
    });

    suite.test('安全選項不走亂數，每次回傳相同', () => {
        for (const ev of listGambleEvents()) {
            const a = resolveSafeOption(ev);
            const b = resolveSafeOption(ev);
            assert.equals(a.resultKey, b.resultKey, `${ev.id} 安全選項文案應固定`);
            assert.equals(a.effects.growth, b.effects.growth, `${ev.id} 安全選項效果應固定`);
            assert.isTrue(a.effects.injured === false, `${ev.id} 安全選項不應受傷`);
        }
    });

    suite.test('格式錯誤直接丟錯（缺鍵、機率越界、id 重複、數值非整數、缺選項）', () => {
        const base = rawEvents();

        const noSafe = rawEvents();
        delete (noSafe.events[0] as Record<string, unknown>).safe;
        assert.throws(() => parseGambleEvents(noSafe), '缺安全選項應丟錯');

        const badPercent = rawEvents();
        ((badPercent.events[0].gamble) as Record<string, unknown>).bigSuccessPercent = 100;
        assert.throws(() => parseGambleEvents(badPercent), '機率 100 應丟錯');

        const zeroPercent = rawEvents();
        ((zeroPercent.events[0].gamble) as Record<string, unknown>).bigSuccessPercent = 0;
        assert.throws(() => parseGambleEvents(zeroPercent), '機率 0 應丟錯');

        const dupId = rawEvents();
        dupId.events[1].id = dupId.events[0].id;
        assert.throws(() => parseGambleEvents(dupId), 'id 重複應丟錯');

        const fracMood = rawEvents();
        (((fracMood.events[0].safe) as Record<string, unknown>).effects as Record<string, unknown>).mood = 1.5;
        assert.throws(() => parseGambleEvents(fracMood), '心情非整數應丟錯');

        const noKey = rawEvents();
        delete noKey.events[2].titleKey;
        assert.throws(() => parseGambleEvents(noKey), '缺 titleKey 應丟錯');

        assert.throws(() => parseGambleEvents({ events: [] }), '空事件表應丟錯');
        assert.equals(14, parseGambleEvents(base).length, '未改動的原始表應通過');
    });

    suite.test('賭贏與賭輸旁白各 6 句，鍵不重複', () => {
        const pool = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-gamble-options.json'), 'utf8')) as {
            narration: { bigSuccess: string[]; failure: string[] };
        }).narration;
        assert.equals(6, pool.bigSuccess.length, '賭贏旁白應為 6 句');
        assert.equals(6, pool.failure.length, '賭輸旁白應為 6 句');
        const all = [...pool.bigSuccess, ...pool.failure];
        assert.equals(all.length, new Set(all).size, '旁白鍵應全域唯一');
    });

    suite.test('非法種子與未知事件 id 直接丟錯', () => {
        const ev = getGambleEvent('cram');
        assert.throws(() => resolveGamble(ev, 'not-hex'), '非 hex 種子應丟錯');
        assert.throws(() => getGambleEvent('no_such_event'), '未知事件應丟錯');
    });

    suite.test('GAMBLE 語系檔四語系鍵值完整，en 不含中日文字元', () => {
        const keys: string[] = [];
        for (const ev of listGambleEvents()) keys.push(...eventKeys(ev));
        keys.push(...gambleNarrationKeys());
        const cjk = /[぀-ヿ㐀-鿿]/;
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const file = path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `GAMBLE.${loc}.json`);
            const table = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && table[k].length > 0, `${loc} 缺鍵 ${k}`);
                if (loc === 'en') {
                    assert.isTrue(!cjk.test(table[k]), `en 不應含中日文字元：${k}`);
                }
            }
            assert.equals(keys.length, Object.keys(table).length, `${loc} 鍵數應與事件表相同`);
        }
    });

    return suite;
}
