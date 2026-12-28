/**
 * CityOfficials.test.ts — 城況頁官員分頁與五階規模（v66）的純邏輯測試
 */
import { assert, TestSuite } from './TestRunner';
import { setCityPagesOnForTest, cityPagesOn } from '../assets/scripts/core/economy/CityPagesFlag';
import { stageOf, stageRule, TIER_NAME_ZH, type CityTier } from '../assets/scripts/core/economy/CityStatusFake';
import { addedAt, OFFICES, officesOpenAt, officialsView } from '../assets/scripts/core/economy/CityOfficialsFake';
import { openCityStatus } from '../assets/scripts/ui/components/CityStatusPanel';
import { playUpgradeAnimation } from '../assets/scripts/ui/components/CityUpgradeAnimation';
import type { CityScaleInfo } from '../assets/scripts/core/economy/CityUpgradeService';

/** 派工單定案的官職與兩項屬性 */
const EXPECTED_ATTRS: Record<string, string> = {
    '太守': '人口・建設', '郡丞': '建設・商業', '功曹': '教育・治安', '戶曹': '人口・土地',
    '倉曹': '土地・餐飲', '金曹': '商業・工具', '鐵官': '工具・建設', '水官': '漁業・土地',
    '田曹': '土地・畜牧', '市掾': '餐飲・漁業', '文學掾': '教育・人口', '都尉': '治安・畜牧',
    '兵曹': '治安・人口', '賊曹': '治安・商業', '督郵': '治安・建設', '尉曹': '建設・畜牧',
};

const EXPECTED_COUNT: Record<CityTier, number> = { ruin: 1, small: 4, mid: 7, large: 10, capital: 16 };

export function createCityOfficialsSuite(): TestSuite {
    const suite = new TestSuite('CityOfficials');

    suite.test('五階定義：殘破小鎮 1 格、小城 4、中城 7、大城 10、都城 16', () => {
        for (const tier of Object.keys(EXPECTED_COUNT) as CityTier[]) {
            assert.equals(EXPECTED_COUNT[tier], officesOpenAt(tier).length, `${tier} 開放格數`);
        }
        assert.equals(16, OFFICES.length, '官職總數');
    });

    suite.test('殘破小鎮：名稱、升級階段為 toSmall、目標為小城', () => {
        assert.equals('殘破小鎮', TIER_NAME_ZH.ruin);
        assert.equals('toSmall', stageOf('ruin'));
        assert.equals('small', stageRule('ruin')!.target);
        assert.equals('太守', officesOpenAt('ruin')[0].title, '殘破小鎮只開太守');
    });

    suite.test('各職管兩項與派工單一致', () => {
        assert.equals(16, Object.keys(EXPECTED_ATTRS).length);
        for (const o of OFFICES) {
            assert.equals(EXPECTED_ATTRS[o.title], o.attrs, `${o.title} 的兩項屬性`);
        }
    });

    suite.test('武官為都尉、兵曹、賊曹、督郵、尉曹，其餘為文官', () => {
        const military = OFFICES.filter((o) => o.branch === 'military').map((o) => o.title).sort();
        assert.equals(['兵曹', '督郵', '尉曹', '賊曹', '都尉'].sort().join(','), military.join(','));
    });

    suite.test('下一階開放提示：中城只鎖大城新開的 3 格，並標「升為大城」', () => {
        const view = officialsView('mid');
        const locked = [...view.civil, ...view.military].filter((c) => c.state === 'locked');
        assert.equals(3, locked.length);
        assert.equals('郡丞,田曹,市掾', locked.map((c) => c.title).join(','));
        assert.isTrue(locked.every((c) => c.lockedBy === '大城'));
        assert.equals(7, [...view.civil, ...view.military].filter((c) => c.state === 'open').length);
    });

    suite.test('下一階提示：殘破小鎮鎖小城新開的 3 格，標「升為小城」', () => {
        const view = officialsView('ruin');
        const locked = [...view.civil, ...view.military].filter((c) => c.state === 'locked');
        assert.equals(3, locked.length);
        assert.isTrue(locked.every((c) => c.lockedBy === '小城'));
    });

    suite.test('可見格：殘破小鎮 4 格（1 開＋3 鎖），中城與都城的官位不顯示', () => {
        const view = officialsView('ruin');
        const all = [...view.civil, ...view.military];
        assert.equals(4, all.length, '1 開 + 小城新開 3 鎖');
        assert.equals(1, all.filter((c) => c.state === 'open').length);
        const titles = all.map((c) => c.title);
        assert.isFalse(titles.includes('功曹'), '中城的官位不顯示');
        assert.isFalse(titles.includes('鐵官'), '都城的官位不顯示');
    });

    suite.test('可見格：大城 16 格全顯示，其中 6 格鎖定（都城新開）', () => {
        const view = officialsView('large');
        const all = [...view.civil, ...view.military];
        assert.equals(16, all.length);
        const locked = all.filter((c) => c.state === 'locked');
        assert.equals(6, locked.length);
        assert.isTrue(locked.every((c) => c.lockedBy === '都城'));
    });

    suite.test('都城再開放 6 個：中城的收成行計算正確；其他階依階級計算', () => {
        assert.equals(6, addedAt('capital'));
        assert.equals('都城再開放 6 個', officialsView('mid').summary);
        assert.equals('中城再開放 3 個', officialsView('ruin').summary);
        assert.equals('大城再開放 3 個', officialsView('small').summary);
        assert.equals(null, officialsView('large').summary, '大城的下一階是都城，再上一階沒有');
        assert.equals(null, officialsView('capital').summary, '都城已全開');
    });

    suite.test('都城全開：16 格皆為已開放、無鎖定格', () => {
        const view = officialsView('capital');
        const all = [...view.civil, ...view.military];
        assert.equals(16, all.length);
        assert.isTrue(all.every((c) => c.state === 'open'));
    });

    suite.test('姓名：已任命顯示姓名；未任命為 null（畫面改顯示當地官吏）', () => {
        const view = officialsView('small', { taishou: '甲' });
        const taishou = view.civil.find((c) => c.id === 'taishou')!;
        const hucao = view.civil.find((c) => c.id === 'hucao')!;
        assert.equals('甲', taishou.name);
        assert.equals(null, hucao.name);
    });

    suite.test('升級動畫接口為 stub：回傳可完成的 Promise', async () => {
        // parent 傳 null：動畫直接 resolve、不建節點（與接口為 stub 的測試意圖一致）
        const mid: CityScaleInfo = { scale: 'mid', tier: 2, name: TIER_NAME_ZH.mid };
        const large: CityScaleInfo = { scale: 'large', tier: 3, name: TIER_NAME_ZH.large };
        await playUpgradeAnimation(mid, large, [], null);
        assert.isTrue(true);
    });

    suite.test('開關關閉：cityPagesOn 為 false，openCityStatus 回 null', () => {
        const prev = cityPagesOn();
        setCityPagesOnForTest(false);
        try {
            // 關閉時不會碰到 parent，故傳 null 即可
            assert.equals(null, openCityStatus(null as never));
        } finally {
            setCityPagesOnForTest(prev);
        }
    });

    return suite;
}
