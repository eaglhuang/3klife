/**
 * LifeMishapEvents.test.ts — 意外小劇場（武將間隨機事件）純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    rollMishap, validateMishapData, mishapSeedKey, MISHAP_EVENTS_SCHEMA,
} from '../assets/scripts/core/life/LifeMishapEvents';
import type { MishapEventData, MishapEvent } from '../assets/scripts/core/life/LifeMishapEvents';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const data = JSON.parse(fs.readFileSync(path.join(RES, 'data', 'life-mishap-events.json'), 'utf8')) as MishapEventData;

/** 產生連續日期 key（固定起點，確定可重現） */
function dayKeys(n: number): string[] {
    const out: string[] = [];
    const base = Date.UTC(2026, 0, 1);
    for (let i = 0; i < n; i++) {
        const d = new Date(base + i * 86400000);
        out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`);
    }
    return out;
}

const idOf = (ev: MishapEvent | null): string => ev?.id ?? 'none';

export function createLifeMishapEventsSuite(): TestSuite {
    const suite = new TestSuite('LifeMishapEvents (意外小劇場)');

    suite.test('資料：結構合法、4 件、id 為 quarrel/duel/drunk/wrongShop', () => {
        const errs = validateMishapData(data);
        assert.equals(0, errs.length, errs.join(';'));
        assert.equals(MISHAP_EVENTS_SCHEMA, data.schema);
        assert.equals(4, data.events.length);
        assert.equals('quarrel,duel,drunk,wrongShop', data.events.map((e) => e.id).join(','));
    });

    suite.test('同種子同結果：同日同對武將重複呼叫恆定', () => {
        for (const day of dayKeys(60)) {
            const first = idOf(rollMishap(day, '鍾離', '黃忠', data));
            for (let i = 0; i < 3; i++) {
                assert.equals(first, idOf(rollMishap(day, '鍾離', '黃忠', data)), day);
            }
        }
    });

    suite.test('不同日可不同：同一對武將跨日結果有變化', () => {
        const seen = new Set<string>();
        for (const day of dayKeys(60)) seen.add(idOf(rollMishap(day, 'a', 'b', data)));
        assert.isTrue(seen.size >= 2, `結果只有 ${[...seen].join(',')}`);
    });

    suite.test('A/B 順序對調：結果與種子 key 都相同', () => {
        assert.equals(mishapSeedKey('2026-03-05', 'x', 'y'), mishapSeedKey('2026-03-05', 'y', 'x'));
        for (const day of dayKeys(60)) {
            assert.equals(idOf(rollMishap(day, 'alpha', 'beta', data)), idOf(rollMishap(day, 'beta', 'alpha', data)), day);
        }
    });

    suite.test('不同武將對：同日結果可以不同（種子含武將）', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 80; i++) seen.add(idOf(rollMishap('2026-06-01', `g${i}`, 'z', data)));
        assert.isTrue(seen.size >= 2, `結果只有 ${[...seen].join(',')}`);
    });

    suite.test('機率邊界：chance=0 永不發生', () => {
        for (const day of dayKeys(300)) {
            assert.equals(null, rollMishap(day, 'p', 'q', data, 0), day);
        }
    });

    suite.test('機率邊界：chance=1 必發生，且結果都來自資料表', () => {
        const ids = new Set(data.events.map((e) => e.id));
        for (const day of dayKeys(100)) {
            const ev = rollMishap(day, 'p', 'q', data, 1);
            assert.isTrue(!!ev, day);
            assert.isTrue(ids.has(ev!.id), ev!.id);
        }
    });

    suite.test('機率 chanceBase 超出 0..1 會被夾住', () => {
        assert.equals(null, rollMishap('2026-01-01', 'p', 'q', data, -5));
        assert.isTrue(!!rollMishap('2026-01-01', 'p', 'q', data, 9));
    });

    suite.test('空資料表回 null', () => {
        assert.equals(null, rollMishap('2026-01-01', 'p', 'q', { schema: MISHAP_EVENTS_SCHEMA, events: [] }, 1));
    });

    suite.test('驗證：schema 錯誤、id 重複、好感超界、銀兩非 0、icon 錯、權重非正、lineKey 前綴錯都會報錯', () => {
        const base = data.events[0];
        const bad: MishapEventData = {
            schema: 'wrong.v0',
            events: [
                base,
                { ...base },
                { ...data.events[1], id: 'bad1', effect: { friendship: 3, silver: 0 } },
                { ...data.events[2], id: 'bad2', effect: { friendship: 0, silver: 5 } },
                { ...data.events[3], id: 'bad3', icon: '?' },
                { ...data.events[3], id: 'bad4', weight: 0 },
                { ...data.events[3], id: 'bad5', lineKey: 'street.x' },
            ],
        };
        const errs = validateMishapData(bad).join(';');
        for (const needle of ['unexpected schema', 'duplicate event quarrel', 'bad1 friendship', 'bad2 silver', 'bad3 bad icon', 'bad4 weight', 'bad5 bad lineKey']) {
            assert.isTrue(errs.includes(needle), `缺少錯誤：${needle}；實際：${errs}`);
        }
    });

    suite.test('驗證：空事件表報錯', () => {
        assert.isTrue(validateMishapData({ schema: MISHAP_EVENTS_SCHEMA, events: [] }).length > 0);
    });

    return suite;
}

if (require.main === module) {
    void createLifeMishapEventsSuite().run().then((results) => {
        for (const result of results) process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} ${result.caseName}${result.error ? ': ' + result.error : ''}\n`);
        if (results.some((result) => !result.passed)) process.exitCode = 1;
    });
}
