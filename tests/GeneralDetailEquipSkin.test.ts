/**
 * GeneralDetailEquipSkin.test.ts — 裝備分頁的格子：直拿、橫拿都換寶藍琉璃格＋ic_gear（PROG-2-12783；12/25 橫拿補上）
 *
 * Unity 對照：對外觀表寫 EditMode 測試，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { equipCellLookOf, SKIN } from '../assets/scripts/ui/general-detail/GeneralDetailSkin';

export function createGeneralDetailEquipSkinSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailEquipSkin');

    suite.test('直拿換成寶藍琉璃底與金框，不是黑色', () => {
        const look = equipCellLookOf();
        assert.equals(SKIN.equipCell.top, look?.top);
        assert.equals(SKIN.equipCell.bottom, look?.bottom);
        assert.equals(SKIN.color.card, look?.top);
        assert.equals(SKIN.color.cardDeep, look?.bottom);
        assert.equals(SKIN.color.edge, look?.edge);
        assert.equals(true, look!.top.startsWith('#') && (look!.top as string) !== '#000000');
    });

    suite.test('橫拿也換成同一組寶藍琉璃格（12/25 橫拿寶頁）', () => {
        assert.equals(SKIN.equipCell, equipCellLookOf());
        assert.equals(SKIN.color.card, equipCellLookOf()?.top);
    });

    suite.test('圖示指向已列入預載的 ic_gear 貼圖', () => {
        const look = equipCellLookOf();
        const gear = SKIN.art.find((item) => item.name === 'ic_gear');
        assert.equals(gear?.path, look?.icon);
    });

    return suite;
}
