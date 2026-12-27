/**
 * GeneralDetailEquipSkin.test.ts — 裝備分頁的格子：直拿、橫拿都換寶藍琉璃格＋ic_gear（PROG-2-12783；12/25 橫拿補上）
 *
 * Unity 對照：對外觀表寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { equipCellLookOf, SKIN } from '../assets/scripts/ui/general-detail/GeneralDetailSkin';
import { EQUIP_TEXTS, equipCellShowsGearIcon } from '../assets/scripts/ui/general-detail/GeneralDetailEquipSkin';
import { buildDs3EquipCards } from '../assets/scripts/ui/components/character-ds3/EquipBindPathPolicy';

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

    suite.test('未解鎖格不放齒輪圖示，其餘狀態照舊', () => {
        assert.equals(false, equipCellShowsGearIcon('未解鎖'));
        assert.equals(true, equipCellShowsGearIcon('空'));
        assert.equals(true, equipCellShowsGearIcon('已裝備'));
        assert.equals(true, equipCellShowsGearIcon(''));
    });

    suite.test('裝備內容的字直拿至少 12 css；名字在版型裡都找得到', () => {
        const json = fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/fragments/layouts/character-ds3-equip-content.json'), 'utf8');
        const perCss = 0.617; // 直拿 375 寬：格子 167 單位量到 103 css
        for (const text of EQUIP_TEXTS) {
            assert.isTrue(text.size * perCss >= 12, `${text.name} 太小`);
            assert.isTrue(json.includes(`"${text.name}${text.name.endsWith('_') ? '' : '"'}`), `${text.name} 不在版型`);
        }
    });

    suite.test('資料層的未解鎖名字與皮的判斷一致（第 5、6 格未解鎖時無圖示）', () => {
        const slots = [5, 6].map((i) => ({ slot: `slot${i}`, state: 'LOCKED' }));
        const cards = buildDs3EquipCards(slots as unknown as Parameters<typeof buildDs3EquipCards>[0]);
        for (const card of cards) assert.equals(false, equipCellShowsGearIcon(card.name));
    });

    return suite;
}
