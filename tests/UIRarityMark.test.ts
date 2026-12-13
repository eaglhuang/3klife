/**
 * UIRarityMark.test.ts — 武將詳情稀有度徽章與轉蛋結果卡共用同一套標籤（PROG-2-10488）
 *
 * 鎖住：核心 tier 對照規格（common=N、rare=R、epic=SR、legendary=SSR、mythic=UR），
 * 且武將詳情徽章與轉蛋結果卡對同一 rarityTier 給出相同標籤。
 */
import { assert, TestSuite } from './TestRunner';
import { getUIRarityMarkLabel } from '../assets/scripts/ui/core/UIRarityMark';
import { toGachaCardTier } from '../assets/scripts/ui/core/GachaResultCardTheme';

const CORE_TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'] as const;
const SPEC_LABEL: Record<(typeof CORE_TIERS)[number], string> = {
    common: 'N',
    rare: 'R',
    epic: 'SR',
    legendary: 'SSR',
    mythic: 'UR',
};

export function createUIRarityMarkSuite(): TestSuite {
    const suite = new TestSuite('UIRarityMark (PROG-2-10488 稀有度標籤統一)');

    suite.test('核心 tier 的徽章標籤對照規格 N/R/SR/SSR/UR', () => {
        for (const tier of CORE_TIERS) {
            assert.equals(SPEC_LABEL[tier], getUIRarityMarkLabel(tier), `${tier} 標籤`);
        }
    });

    suite.test('同一 epic 在武將詳情與抽卡結果卡都顯示 SR', () => {
        assert.equals('SR', getUIRarityMarkLabel('epic'));
        assert.equals('SR', toGachaCardTier('epic'));
    });

    suite.test('每個核心 tier：武將詳情徽章標籤與轉蛋結果卡標籤一致', () => {
        for (const tier of CORE_TIERS) {
            const card = toGachaCardTier(tier);
            assert.equals(card, getUIRarityMarkLabel(tier), `${tier} 兩處標籤不一致`);
        }
    });

    return suite;
}
