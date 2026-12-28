/**
 * CityScoutService.test.ts — 大地圖打探介面層（scoutCity）的測試。
 * 本輪只寫不跑（派工單規定）。
 */
import { assert, TestSuite } from './TestRunner';
import { setIntelOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { listIntelTiers } from '../assets/scripts/core/systems/IntelService';
import {
    cloudScoutSource,
    createFakeScoutSource,
    scoutCity,
    setScoutSourceForTest,
    type ScoutSource,
} from '../assets/scripts/core/economy/CityScoutService';

const CITIES = {
    enemy: { own: false },
    mine: { own: true },
} as const;

export function createCityScoutServiceSuite(): TestSuite {
    const suite = new TestSuite('CityScoutService');

    suite.test('開關關閉：回 flag-off，且不呼叫來源', () => {
        setIntelOnForTest(false);
        let calls = 0;
        const spy: ScoutSource = { kind: 'fake', scout: () => { calls++; return { ok: false, reason: 'not-available' }; } };
        setScoutSourceForTest(spy);
        try {
            const r = scoutCity('enemy', 1);
            assert.isFalse(r.ok, '開關關：應為 false');
            assert.equals('flag-off', r.ok ? '' : r.reason);
            assert.equals(0, calls, '開關關：來源不可被呼叫');
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('假來源：價格來自來源（取情報檔位表，不是寫死）', () => {
        setIntelOnForTest(true);
        const fake = createFakeScoutSource({ silver: 1000, cities: CITIES });
        setScoutSourceForTest(fake);
        try {
            const tiers = listIntelTiers();
            const r = scoutCity('enemy', 2);
            assert.isTrue(r.ok, '假來源有錢：應成功');
            if (!r.ok) return;
            assert.equals(tiers[1].cost, r.cost, '2 檔價格＝來源的檔位價');
            assert.equals(1000 - tiers[1].cost, fake.silver(), '銀兩扣掉來源回的價');
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('來源回什麼價就是什麼價（服務不另外算）', () => {
        setIntelOnForTest(true);
        const custom: ScoutSource = { kind: 'fake', scout: (_c, level) => ({ ok: true, level, cost: 7, accuracy: 0.5, count: 1 }) };
        setScoutSourceForTest(custom);
        try {
            const r = scoutCity('enemy', 1);
            assert.isTrue(r.ok, '應成功');
            assert.equals(7, r.ok ? r.cost : -1, '價格以來源為準');
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('銀兩不足：回 no-silver，銀兩與次數都不動', () => {
        setIntelOnForTest(true);
        const fake = createFakeScoutSource({ silver: 10, cities: CITIES });
        setScoutSourceForTest(fake);
        try {
            const r = scoutCity('enemy', 1);
            assert.isFalse(r.ok, '10 銀買 1 檔（25）：應失敗');
            assert.equals('no-silver', r.ok ? '' : r.reason);
            assert.equals(10, fake.silver(), '銀兩不變');
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('同季次數用完：第 4 次回 season-limit；resetSeason 後可再買', () => {
        setIntelOnForTest(true);
        const fake = createFakeScoutSource({ silver: 10000, cities: CITIES });
        setScoutSourceForTest(fake);
        try {
            for (let i = 0; i < 3; i++) assert.isTrue(scoutCity('enemy', 1).ok, `第 ${i + 1} 次應成功`);
            const r = scoutCity('enemy', 1);
            assert.equals('season-limit', r.ok ? '' : r.reason, '第 4 次：已達上限');
            fake.resetSeason();
            assert.isTrue(scoutCity('enemy', 1).ok, '換季後應可再打探');
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('自己的城／不存在的城／檔位不對：各自回對應理由', () => {
        setIntelOnForTest(true);
        setScoutSourceForTest(createFakeScoutSource({ silver: 10000, cities: CITIES }));
        try {
            const own = scoutCity('mine', 1);
            assert.equals('own-city', own.ok ? '' : own.reason);
            const unknown = scoutCity('nowhere', 1);
            assert.equals('unknown-city', unknown.ok ? '' : unknown.reason);
            const bad = scoutCity('enemy', 4);
            assert.equals('bad-level', bad.ok ? '' : bad.reason);
        } finally {
            setScoutSourceForTest(null);
            setIntelOnForTest(null);
        }
    });

    suite.test('無雲端函式（預設來源）：回 not-available', () => {
        setIntelOnForTest(true);
        setScoutSourceForTest(null);
        try {
            const r = scoutCity('enemy', 1);
            assert.equals('not-available', r.ok ? '' : r.reason, '沒有真函式：not-available');
            assert.equals('cloud', cloudScoutSource.kind);
        } finally {
            setIntelOnForTest(null);
        }
    });

    return suite;
}
