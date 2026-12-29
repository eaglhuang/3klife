/**
 * AcademyOpenGate — 學府開放條件純邏輯測試（門檻來自 academy-open-gate.json）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_OPEN_GATE_CONFIG,
    evaluateAcademyOpenGate,
    type AcademyOpenGateConfig,
} from '../assets/scripts/core/systems/AcademyOpenGate';

const CFG = ACADEMY_OPEN_GATE_CONFIG;

export function createAcademyOpenGateSuite(): TestSuite {
    const suite = new TestSuite('AcademyOpenGate (學府開放條件)');

    suite.test('門檻表：聲望 0/40/100/150/200，城數 0/0/2/4/7，長度與最高級一致', () => {
        assert.equals(5, CFG.maxLevel, '最高級');
        assert.equals([0, 40, 100, 150, 200].join(','), CFG.reputation.join(','), '聲望門檻');
        assert.equals([0, 0, 2, 4, 7].join(','), CFG.cities.join(','), '城數門檻');
        assert.equals(CFG.maxLevel, CFG.reputation.length, '聲望表長度');
        assert.equals(CFG.maxLevel, CFG.cities.length, '城數表長度');
    });

    suite.test('初始（0 級、聲望 0、0 城）：第 1 級即開放，下一級缺 40 聲望', () => {
        const r = evaluateAcademyOpenGate({ reputation: 0, ownedCities: 0, currentLevel: 0 });
        assert.isTrue(r.ok, '應判定成功');
        if (r.ok) {
            assert.equals(1, r.level, '開到第 1 級');
            assert.equals('1', r.newlyOpened.join(','), '新開第 1 級');
            assert.isTrue(r.next !== null, '應有下一級');
            if (r.next) {
                assert.equals(2, r.next.level, '下一級為 2');
                assert.equals(40, r.next.reputationShort, '還差 40 聲望');
                assert.equals(0, r.next.citiesShort, '城數已足');
            }
        }
    });

    suite.test('兩條件都要達到：聲望夠但城不夠不開；城夠但聲望不夠也不開', () => {
        const onlyRep = evaluateAcademyOpenGate({ reputation: 100, ownedCities: 1, currentLevel: 2 });
        if (onlyRep.ok) {
            assert.equals(2, onlyRep.level, '城 1 < 2，第 3 級不開');
            if (onlyRep.next) assert.equals(1, onlyRep.next.citiesShort, '還差 1 城');
        }
        const onlyCity = evaluateAcademyOpenGate({ reputation: 99, ownedCities: 2, currentLevel: 2 });
        if (onlyCity.ok) {
            assert.equals(2, onlyCity.level, '聲望 99 < 100，第 3 級不開');
            if (onlyCity.next) assert.equals(1, onlyCity.next.reputationShort, '還差 1 聲望');
        }
    });

    suite.test('門檻正好相等即開放（≥）', () => {
        const r = evaluateAcademyOpenGate({ reputation: 150, ownedCities: 4, currentLevel: 3 });
        if (r.ok) {
            assert.equals(4, r.level, '聲望 150、城 4 正好達第 4 級');
            assert.equals('4', r.newlyOpened.join(','), '新開第 4 級');
        }
    });

    suite.test('依序開放：一次可連開多級，但不跳級', () => {
        // 聲望 300、城 7 → 一次開到第 5 級（1～5 依序）
        const r = evaluateAcademyOpenGate({ reputation: 300, ownedCities: 7, currentLevel: 0 });
        if (r.ok) {
            assert.equals(5, r.level, '應開到最高級');
            assert.equals('1,2,3,4,5', r.newlyOpened.join(','), '依序列出');
            assert.equals(null, r.next, '全開後 next 為 null');
        }
        // 聲望 150、城 3：第 1～3 級達標，第 4 級城 3 < 4 不足，停在 3 級
        const stop = evaluateAcademyOpenGate({ reputation: 150, ownedCities: 3, currentLevel: 0 });
        if (stop.ok) {
            assert.equals(3, stop.level, '第 4 級城數不足，停在 3 級');
            assert.equals('1,2,3', stop.newlyOpened.join(','), '依序列出 1～3');
            if (stop.next) assert.equals(1, stop.next.citiesShort, '第 4 級還差 1 城');
        }
    });

    suite.test('不回收：聲望或城數掉下來，等級不降', () => {
        const r = evaluateAcademyOpenGate({ reputation: 0, ownedCities: 0, currentLevel: 4 });
        if (r.ok) {
            assert.equals(4, r.level, '已開 4 級，即使條件不足也保留');
            assert.equals(0, r.newlyOpened.length, '沒有新開');
            assert.equals(4, r.previousLevel, '前一級為 4');
        }
    });

    suite.test('全開後不再新增，next 為 null', () => {
        const r = evaluateAcademyOpenGate({ reputation: 0, ownedCities: 0, currentLevel: 5 });
        if (r.ok) {
            assert.equals(5, r.level, '維持 5 級');
            assert.equals(0, r.newlyOpened.length, '沒有新開');
            assert.equals(null, r.next, '沒有下一級');
        }
    });

    suite.test('回傳缺口：聲望差與城差為非負，且已達的一項為 0', () => {
        const r = evaluateAcademyOpenGate({ reputation: 120, ownedCities: 0, currentLevel: 2 });
        if (r.ok && r.next) {
            assert.equals(3, r.next.level, '下一級 3');
            assert.equals(0, r.next.reputationShort, '聲望 120 ≥ 100，已達');
            assert.equals(2, r.next.citiesShort, '還差 2 城');
        }
        const over = evaluateAcademyOpenGate({ reputation: 9999, ownedCities: 99, currentLevel: 0 });
        if (over.ok) assert.equals(5, over.level, '超出門檻仍只開到最高級');
    });

    suite.test('非法輸入回 ok:false，不丟錯', () => {
        const bad: { reputation: number; ownedCities: number; currentLevel: number }[] = [
            { reputation: NaN, ownedCities: 0, currentLevel: 0 },
            { reputation: Infinity, ownedCities: 0, currentLevel: 0 },
            { reputation: -1, ownedCities: 0, currentLevel: 0 },
            { reputation: 0, ownedCities: NaN, currentLevel: 0 },
            { reputation: 0, ownedCities: 1.5, currentLevel: 0 },
            { reputation: 0, ownedCities: -1, currentLevel: 0 },
            { reputation: 0, ownedCities: 0, currentLevel: -1 },
            { reputation: 0, ownedCities: 0, currentLevel: 6 },
            { reputation: 0, ownedCities: 0, currentLevel: 2.5 },
            { reputation: 0, ownedCities: 0, currentLevel: NaN },
        ];
        for (const input of bad) {
            const r = evaluateAcademyOpenGate(input);
            assert.isFalse(r.ok, `應拒絕 ${JSON.stringify(input)}`);
        }
    });

    suite.test('可注入自訂門檻（判定與預設同一套規則）', () => {
        const custom: AcademyOpenGateConfig = { maxLevel: 2, reputation: [10, 20], cities: [0, 1] };
        const r = evaluateAcademyOpenGate({ reputation: 20, ownedCities: 1, currentLevel: 0 }, custom);
        if (r.ok) {
            assert.equals(2, r.level, '自訂門檻下開到 2 級');
            assert.equals(null, r.next, '自訂最高級 2 後無下一級');
        }
    });

    return suite;
}
