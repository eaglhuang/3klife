/**
 * GeneralDetailEquipSkin.test.ts — 裝備分頁的格子：直拿換寶藍琉璃格＋ic_gear，橫拿不變（PROG-2-12783）
 *
 * Unity 對照：對外觀表寫 EditMode 測試，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { equipCellLookOf, SKIN } from '../assets/scripts/ui/general-detail/GeneralDetailSkin';

export function createGeneralDetailEquipSkinSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailEquipSkin');

    suite.test('橫拿不換皮（回傳 null，維持舊黑格）', () => {
        assert.equals(null, equipCellLookOf(false));
    });

    suite.test('直拿換成寶藍琉璃底與金框，不是黑色', () => {
        const look = equipCellLookOf(true);
        assert.equals(SKIN.equipCell.top, look?.top);
        assert.equals(SKIN.equipCell.bottom, look?.bottom);
        assert.equals(SKIN.color.card, look?.top);
        assert.equals(SKIN.color.cardDeep, look?.bottom);
        assert.equals(SKIN.color.edge, look?.edge);
        assert.equals(true, look!.top.startsWith('#') && (look!.top as string) !== '#000000');
    });

    suite.test('圖示指向已列入預載的 ic_gear 貼圖', () => {
        const look = equipCellLookOf(true);
        const gear = SKIN.art.find((item) => item.name === 'ic_gear');
        assert.equals(gear?.path, look?.icon);
    });

    return suite;
}
