/**
 * CityStatusLayout.test.ts — 城況頁與城市經驗升級卡（v66）的純邏輯測試
 */
import { assert, TestSuite } from './TestRunner';
import { setWorldTableOnForTest, worldTableOn } from '../assets/scripts/core/world/CityStartOwners';
import {
    buildFakeCityStatus,
    seasonGainSummary,
    stageOf,
    stageRule,
    statRows,
    statValue,
    topContributors,
    upgradeButton,
    upgradeChecklist,
    upgradeHeadline,
    type CityStatusFake,
    type CityTier,
} from '../assets/scripts/core/economy/CityStatusFake';

function withStats(city: CityStatusFake, patch: Partial<CityStatusFake['stats']>, exp?: number): CityStatusFake {
    return { ...city, stats: { ...city.stats, ...patch }, expCurrent: exp ?? city.expCurrent };
}

export function createCityStatusLayoutSuite(): TestSuite {
    const suite = new TestSuite('CityStatusLayout');

    suite.test('階段判定：小城→中城、中城→大城、大城→都城、都城為最高', () => {
        assert.equals('toMid', stageOf('small'));
        assert.equals('toLarge', stageOf('mid'));
        assert.equals('toCapital', stageOf('large'));
        assert.equals('max', stageOf('capital'));
        assert.equals(null, stageRule('capital'));
        assert.equals(0, stageRule('small')!.conditions.length, '小城→中城只有經驗條');
        assert.equals(1, stageRule('mid')!.conditions.length, '中城→大城：經驗＋專長一項');
        assert.equals(2, stageRule('large')!.conditions.length, '大城→都城：經驗＋兩項條件');
    });

    suite.test('達成打勾：經驗與條件各自判定，未達成者 gap 為差額', () => {
        const city = buildFakeCityStatus('mid');
        const cl = upgradeChecklist(city)!;
        assert.isFalse(cl.expDone, '經驗 62 < 200 未達成');
        const commerce = cl.conditions[0];
        assert.equals(55, commerce.have);
        assert.equals(70, commerce.need);
        assert.equals(15, commerce.gap, '商業 55／70，還差 15');
        assert.isFalse(commerce.done);

        const done = withStats(city, { commerce: 70 }, 200);
        const cl2 = upgradeChecklist(done)!;
        assert.isTrue(cl2.expDone);
        assert.isTrue(cl2.conditions[0].done);
        assert.equals(0, cl2.conditions[0].gap);
    });

    suite.test('升級卡標題：中城→大城還差 2 項（經驗＋商業）', () => {
        const city = buildFakeCityStatus('mid');
        assert.equals('升為大城還差 2 項', upgradeHeadline(city));
        assert.equals(2, upgradeChecklist(city)!.remaining);
    });

    suite.test('九項數字與卡片一致：同一來源，卡片條件值等於九項值', () => {
        const city = buildFakeCityStatus('mid');
        const rows = statRows(city);
        assert.equals(9, rows.length, '九項');
        rows.forEach((r) => assert.equals(statValue(city, r.key), r.value));
        const cl = upgradeChecklist(city)!;
        cl.conditions.forEach((c) => assert.equals(statValue(city, c.stat), c.have));
    });

    suite.test('最強標星、最弱標可加強；全部相等時都不標', () => {
        const city = buildFakeCityStatus('mid');
        const rows = statRows(city);
        const strong = rows.filter((r) => r.tag === 'strong');
        const weak = rows.filter((r) => r.tag === 'weak');
        assert.equals(1, strong.length);
        assert.equals(1, weak.length);
        assert.equals('order', strong[0].key, '治安 71 最強');
        assert.equals('fishing', weak[0].key, '漁業 44 最弱');

        const flat = { ...city, stats: Object.fromEntries(Object.keys(city.stats).map((k) => [k, 50])) as CityStatusFake['stats'] };
        assert.isTrue(statRows(flat).every((r) => r.tag === null), '全部相等不標');
    });

    suite.test('升級按鈕：只在全部達成時出現；未達成隱藏', () => {
        const city = buildFakeCityStatus('mid');
        assert.equals('hidden', upgradeButton(city));
        assert.equals('upgrade', upgradeButton(withStats(city, { commerce: 70 }, 200)));
        assert.equals('hidden', upgradeButton(withStats(city, { commerce: 70 }, 199)), '經驗差 1 仍不出現');
    });

    suite.test('被圍或治安太低：暫停成長，即使條件全達成也不出現升級鈕', () => {
        const city = buildFakeCityStatus('mid');
        const ready = withStats(city, { commerce: 70 }, 200);
        assert.equals('paused', upgradeButton({ ...ready, besieged: true }));
        assert.equals('paused', upgradeButton(withStats(ready, { order: 20 })));
    });

    suite.test('都城顯示最高規模：無升級卡標題、按鈕為 max', () => {
        const cap = buildFakeCityStatus('capital');
        assert.equals(null, upgradeChecklist(cap));
        assert.equals(null, upgradeHeadline(cap));
        assert.equals('max', upgradeButton(cap));
    });

    suite.test('本季加成摘要與做事人：總和與列表一致，最多 3 位依數量排序', () => {
        const city = buildFakeCityStatus('mid');
        assert.equals('本季 +18：務農 6、經商 7、建造 5', seasonGainSummary(city));
        const top = topContributors(city, 3);
        assert.equals(3, top.length);
        assert.equals('諸葛瑾', top[0].name);
    });

    suite.test('開關關閉：worldTableOn 為 false，城況頁入口應回 null', () => {
        setWorldTableOnForTest(false);
        try {
            assert.isFalse(worldTableOn(), '開關關閉');
        } finally {
            setWorldTableOnForTest(null);
        }
    });

    suite.test('假資料城為中城、城名中文、九項值皆在 0–100', () => {
        const city = buildFakeCityStatus();
        assert.equals('mid' as CityTier, city.tier);
        assert.equals('襄陽', city.name);
        statRows(city).forEach((r) => {
            assert.isTrue(r.value >= 0 && r.value <= 100, `${r.key} 應在 0–100`);
        });
    });

    return suite;
}
