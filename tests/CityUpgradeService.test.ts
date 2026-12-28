/**
 * CityUpgradeService.test.ts — 城市升級介面層（getCityScale／checkUpgrade／performUpgrade）的測試。
 * 本輪只寫不跑（派工單規定）。
 */
import { assert, TestSuite } from './TestRunner';
import { setCityPagesOnForTest } from '../assets/scripts/core/economy/CityPagesFlag';
import {
    checkUpgrade,
    createTestSource,
    getCityScale,
    performUpgrade,
    setDataSourceForTest,
} from '../assets/scripts/core/economy/CityUpgradeService';
import { buildFakeCityStatus, type CityStatusFake } from '../assets/scripts/core/economy/CityStatusFake';

/** 可升的中城：經驗足、商業達 70 */
function readyMid(): CityStatusFake {
    const base = buildFakeCityStatus('mid');
    return { ...base, expCurrent: 200, stats: { ...base.stats, commerce: 80, order: 71 } };
}

export function createCityUpgradeServiceSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeService');

    suite.test('flag 關：getCityScale／checkUpgrade／performUpgrade 皆回 flag-off，不改狀態', () => {
        setCityPagesOnForTest(false);
        setDataSourceForTest(null);
        try {
            const s = getCityScale('xiangyang');
            assert.isFalse(s.ok, 'getCityScale 應為 false');
            const c = checkUpgrade('xiangyang');
            assert.isFalse(c.ok, 'checkUpgrade 應為 false');
            const p = performUpgrade('xiangyang');
            assert.isFalse(p.ok, 'performUpgrade 應為 false');
            assert.equals('flag-off', p.ok ? '' : p.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('flag 開＋FakeSource：performUpgrade 與 getCityScale 回 fake-source-blocked', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(null);
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(false, p.ok);
            assert.equals('fake-source-blocked', p.ok ? '' : p.reason);
            const s = getCityScale('xiangyang');
            assert.equals('fake-source-blocked', s.ok ? '' : s.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('flag 開＋FakeSource：checkUpgrade 同樣擋下（不讓假資料顯示「可升」）', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(null);
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(false, c.ok);
            assert.equals('fake-source-blocked', c.ok ? '' : c.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('checkUpgrade 條件不足：經驗 62／商業 55 時回 exp-short 與 cond-commerce', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(buildFakeCityStatus('mid')));
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(false, c.ok);
            if (!c.ok) {
                assert.isTrue(c.reasons.indexOf('exp-short') >= 0, '應含 exp-short');
                assert.isTrue(c.reasons.indexOf('cond-commerce') >= 0, '應含 cond-commerce');
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('checkUpgrade 條件足：回 ok、下一階為大城、費用為 2000／800', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(readyMid()));
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(true, c.ok);
            if (c.ok) {
                assert.equals('large', c.next.scale);
                assert.equals(2000, c.cost.silver);
                assert.equals(800, c.cost.grain);
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('performUpgrade 成功：回 before／after 與 gained，after 為大城', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(readyMid()));
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(true, p.ok);
            if (p.ok) {
                assert.equals('mid', p.before.scale);
                assert.equals('large', p.after.scale);
                assert.equals(3, p.after.tier);
                assert.isTrue(p.gained.length > 0, 'gained 不應為空');
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('performUpgrade 失敗不改狀態：條件不足時回 reasons，重讀仍為中城', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(buildFakeCityStatus('mid')));
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(false, p.ok);
            const again = getCityScale('xiangyang');
            assert.equals(true, again.ok);
            if (again.ok) assert.equals('mid', again.scale);
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    return suite;
}
