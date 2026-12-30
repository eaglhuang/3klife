// @spec-source → 轉蛋系統.md §雙池定位導覽、§死亡傳承提示（PROG-2-0563）
/**
 * GachaPoolGuide — 雙池定位與死亡傳承提示文案 headless 測試（PROG-2-0563）
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEATH_LEGACY_HINT,
    GENERAL_POOL_GUIDE,
    SUPPORT_POOL_GUIDE,
    destinyProgressLine,
    gachaPityTargetKey,
    pityProgressLine,
} from '../assets/scripts/core/systems/GachaPoolGuide';
import { gachaApiView } from '../assets/scripts/ui/core/GachaApiTexts';
import { GACHA_POOLS, GACHA_POOL_INDEX } from '../assets/scripts/ui/core/GachaScreenNodes';
import type { GachaPoolDto } from '../assets/scripts/core/gacha/GachaApi';

export function createGachaPoolGuideSuite(): TestSuite {
    const suite = new TestSuite('GachaPoolGuide (雙池定位與死亡傳承提示 GCH-10)');

    suite.test('名將池明示血統種子，支援卡池明示培育深度', () => {
        assert.isTrue(GENERAL_POOL_GUIDE.includes('血統種子'));
        assert.isTrue(SUPPORT_POOL_GUIDE.includes('培育深度'));
    });

    suite.test('支援卡池文案明示不可上陣，避免新手誤認', () => {
        assert.isTrue(SUPPORT_POOL_GUIDE.includes('不可上陣'));
    });

    suite.test('死亡傳承提示提到英靈卡與虎符卡，且說明不在抽卡結果掉落', () => {
        assert.isTrue(DEATH_LEGACY_HINT.includes('英靈卡'));
        assert.isTrue(DEATH_LEGACY_HINT.includes('虎符卡'));
        assert.isTrue(DEATH_LEGACY_HINT.includes('不會在抽卡結果中掉落'));
    });

    suite.test('保底進度四種狀態：中途、臨界、歸零文字與進度值', () => {
        const ssr = gachaPityTargetKey('SSR 保底進度');
        assert.equals('保底進度 0 / 80：再抽 80 次必出 SSR', pityProgressLine({ current: 0, max: 80, targetKey: ssr }));
        assert.equals('保底進度 35 / 80：再抽 45 次必出 SSR', pityProgressLine({ current: 35, max: 80, targetKey: ssr }));
        assert.equals('保底進度 79 / 80：下一抽必出 SSR', pityProgressLine({ current: 79, max: 80, targetKey: ssr }));
        assert.equals('已出 SSR，保底進度歸零：再抽 80 次必出 SSR', pityProgressLine({ current: 0, max: 80, targetKey: ssr, justHit: true }));
    });

    suite.test('保底目標：SR 系進度條寫 SR 以上，其餘寫 SSR；超出範圍夾在 0..max', () => {
        assert.equals('ui.gacha.pity.target.sr_up', gachaPityTargetKey('SR 保底進度'));
        assert.equals('ui.gacha.pity.target.ssr', gachaPityTargetKey('SSR 保底進度'));
        assert.equals('保底進度 10 / 10：下一抽必出 SSR', pityProgressLine({ current: 99, max: 10, targetKey: 'ui.gacha.pity.target.ssr' }));
        assert.equals('', pityProgressLine({ current: 1, max: 0, targetKey: 'ui.gacha.pity.target.ssr' }));
    });

    suite.test('查表有譯文時改用譯文，查不到回內建繁中', () => {
        const lookup = (key: string) => (key === 'ui.gacha.pity.next' ? 'Pity {0}/{1}, next {2}' : undefined);
        assert.equals('Pity 79/80, next SSR', pityProgressLine({ current: 79, max: 80, targetKey: 'ui.gacha.pity.target.ssr' }, lookup));
        assert.equals('保底進度 35 / 80：再抽 45 次必出 SSR', pityProgressLine({ current: 35, max: 80, targetKey: 'ui.gacha.pity.target.ssr' }, lookup));
    });

    suite.test('限定池天命值：未滿顯示差幾抽，滿額改寫可兌換', () => {
        assert.equals('👑 天命值 87 / 200：再抽 113 次可兌換限定 SSR（與小保底分開算）', destinyProgressLine(87, 200));
        assert.equals('👑 天命值已滿：可到天命商店兌換限定 SSR', destinyProgressLine(200, 200));
    });

    suite.test('三個池各自獨立計數（名將／紅顏天香／教官），互不影響', () => {
        const dto = (poolKey: string, current: number, label: string): GachaPoolDto => ({
            key: poolKey, poolId: poolKey, theme: 'black-gold', name: '測試池', sub: '', badge: '', series: '常設',
            brief: '說明', showcaseGeneralId: null, featuredGeneralIds: [], endsAtMs: null, currencies: ['gems'],
            singleCost: 150, tenCost: 1500, rates: [{ rarity: 'SSR', percent: 1 }], pity: { label, current, max: 80, destinyCurrent: 0, destinyMax: 200 },
        } as unknown as GachaPoolDto);
        const wallet = { gems: 0 } as any;
        const nameOf = () => '';
        const general = gachaApiView(GACHA_POOLS[GACHA_POOL_INDEX.general], dto('general', 12, 'SSR 保底進度'), wallet, nameOf, 0);
        const redFace = gachaApiView(GACHA_POOLS[GACHA_POOL_INDEX.redFace], dto('legendary', 79, 'SSR 保底進度'), wallet, nameOf, 0);
        const support = gachaApiView(GACHA_POOLS[GACHA_POOL_INDEX.support], dto('support', 0, 'SR 保底進度'), wallet, nameOf, 0);
        assert.equals('保底進度 12 / 80：再抽 68 次必出 SSR', general.texts[GACHA_POOLS[GACHA_POOL_INDEX.general].guarantee]);
        assert.equals('保底進度 79 / 80：下一抽必出 SSR', redFace.texts[GACHA_POOLS[GACHA_POOL_INDEX.redFace].guarantee]);
        assert.equals('保底進度 0 / 80：再抽 80 次必出 SR 以上', support.texts[GACHA_POOLS[GACHA_POOL_INDEX.support].guarantee]);
    });

    return suite;
}
