/**
 * 學府技能提示折扣（PROG-2-12505）：提示 Lv1–5 每級 -10%，Lv5 封頂 -50%；
 * 商店列顯示提示等級、原價（不含提示）與折後價，預覽價＝實扣價；提示存在既有 academyHintCounts。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { hintDiscountPct, discountedPrice } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { hintLevelFor } from '../assets/scripts/core/systems/nurture/AcademyHintSource';
import { purchaseTacticWithKnowledge, type AcademyKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import {
    KNOWLEDGE_SHOP_FALLBACK_ZH_TW,
    academyKnowledgeShopView,
    buildKnowledgeShopModel,
    type KnowledgeShopViewModel,
} from '../assets/scripts/ui/core/AcademyKnowledgeShopView';

const ledgerOf = (balance: number): AcademyKnowledgeLedger => ({ balance, earned: balance, spent: 0, entries: [] });
const identity = (key: string): string => key;

const vm = (hintLevel: number, facilityLevel = 0): KnowledgeShopViewModel => ({
    tab: 'tactic',
    page: 0,
    ledger: ledgerOf(200),
    facilityLevel,
    tactics: [{ id: 'tactic-fire-scheme', tier: 'medium', hintLevel }],
    purchasesThisSeason: 0,
    spentThisSeason: 0,
});

export function createAcademySkillHintDiscountSuite(): TestSuite {
    const suite = new TestSuite('AcademySkillHintDiscount (技能提示折扣)');

    suite.test('提示 Lv1–5 每級 -10%，Lv5 封頂 -50%，未提示 0%', () => {
        assert.equals(0, hintDiscountPct(0), '未提示');
        [10, 20, 30, 40, 50].forEach((pct, i) => assert.equals(pct, hintDiscountPct(i + 1), `Lv${i + 1}`));
        assert.equals(50, hintDiscountPct(9), '超過 5 封頂');
        assert.equals(15, discountedPrice(30, 5), '30 點 Lv5 → 15 點');
    });

    suite.test('提示次數存在 academyHintCounts，次數即等級，封頂 5', () => {
        assert.equals(3, hintLevelFor({ a: 3 }, 'a'), '3 次 = Lv3');
        assert.equals(5, hintLevelFor({ a: 8 }, 'a'), '8 次封頂 Lv5');
        assert.equals(0, hintLevelFor({}, 'a'), '沒提示 = 0');
    });

    suite.test('商店列：原價不含提示，折後價＝實扣價', () => {
        const row = buildKnowledgeShopModel(vm(3)).rows[0];
        assert.equals(30, row.originalPrice, '中檔原價 30');
        assert.equals(21, row.price, 'Lv3 折 30% → 21');
        assert.equals(3, row.hintLevel, '列帶提示等級');
        const paid = purchaseTacticWithKnowledge(ledgerOf(200), 'tactic-fire-scheme', 'medium', {
            purchasesThisSeason: 0, spentThisSeason: 0, hintLevel: 3, seasonDiscountPct: 0,
        });
        assert.isTrue(paid.ok, '可成交');
        assert.equals(row.price, paid.price, '預覽價＝實扣價');
    });

    suite.test('畫面看得到提示等級、原價與折後價', () => {
        const view = academyKnowledgeShopView(vm(5), identity);
        assert.isTrue(view.actives.shopRowOrig0, '有提示就顯示原價');
        const zh = academyKnowledgeShopView(vm(5), (key) => KNOWLEDGE_SHOP_FALLBACK_ZH_TW[key] ?? key);
        assert.equals('提示 Lv5（-50%）', zh.texts.shopRowNote0, '繁中提示字');
        assert.equals('15 點', zh.texts.shopRowPrice0, '折後 15 點');
        assert.equals('原價 30 點', zh.texts.shopRowOrig0, '原價 30 點');
    });

    suite.test('沒提示也沒季折扣：不顯示原價與提示', () => {
        const view = academyKnowledgeShopView(vm(0), identity);
        assert.isFalse(view.actives.shopRowOrig0, '原價隱藏');
        assert.equals('', view.texts.shopRowNote0, '備註空');
    });

    suite.test('hint_tag 四語鍵齊全且帶 {0}{1}', () => {
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const file = path.resolve(__dirname, '..', `assets/resources/i18n/parts/ACADSHOP.${loc}.json`);
            const v = (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>)['ui.academy.shop.hint_tag'];
            assert.isTrue(typeof v === 'string' && v.includes('{0}') && v.includes('{1}'), `${loc} hint_tag`);
        }
    });

    return suite;
}
