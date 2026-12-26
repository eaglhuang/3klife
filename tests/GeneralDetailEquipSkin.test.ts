/**
 * GeneralDetailEquipSkin.test.ts — 裝備分頁的格子：方格金邊、真的裝備圖、圖示縮在格內（PROG-2-12783；1227-b 統一）
 *
 * Unity 對照：對外觀表寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { equipCellLookOf, SKIN } from '../assets/scripts/ui/general-detail/GeneralDetailSkin';
import { EQUIP_TEXTS } from '../assets/scripts/ui/general-detail/GeneralDetailEquipSkin';
import { EQUIP_ICON, buildDs3EquipCards, equipCellIconOf } from '../assets/scripts/ui/components/character-ds3/EquipBindPathPolicy';

export function createGeneralDetailEquipSkinSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailEquipSkin');

    suite.test('六格外框在版型資料裡都是同一個方格金邊（1227-b）', () => {
        const look = equipCellLookOf();
        const json = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/skins/character-ds3-main.skin.json'), 'utf8')) as Record<string, unknown>;
        const slots = JSON.stringify(json);
        for (const slot of ['weapon', 'armor', 'accessory', 'mount', 'tome', 'treasure']) {
            const from = slots.indexOf(`"auto.character-ds3-tab-equip.equipcard_${slot}":`);
            const block = slots.slice(from, slots.indexOf('"borderColor"', from) + 40);
            assert.isTrue(block.includes(`"cornerRadius":${look.radius},"borderWidth":${look.line},"borderColor":"${look.edge}"`), slot);
        }
    });

    suite.test('首次開、切走切回、換人：圖示規格只由資料決定，外觀不被嵌入程式改掉', () => {
        const fallback = equipCellLookOf().icon;
        const saber = { name: '環首刀', icon: 'sprites/items/gear_ring_saber' };
        const first = equipCellIconOf(saber, fallback);
        assert.equals(JSON.stringify(first), JSON.stringify(equipCellIconOf({ ...saber }, fallback)));
        assert.equals('sprites/items/gear_ring_saber', first.path ?? '');
        assert.equals(fallback, equipCellIconOf({ name: '空', icon: null }, fallback).path ?? '');
        const locked = equipCellIconOf({ name: '未解鎖', icon: null }, fallback);
        assert.isTrue(locked.path === null && !locked.glyph);
        // 嵌入程式只改字：不畫圖示、不改底色外框（兩邊都畫就會搶圖）
        const skin = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/general-detail/GeneralDetailEquipSkin.ts'), 'utf8');
        assert.isTrue(!/ds3Icon|GradientBackground|setLinearGradient/.test(skin));
        const child = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/components/character-ds3/CharacterDs3EquipChild.ts'), 'utf8');
        assert.isTrue(!/setBorderColor|borderColor/.test(child));
    });

    suite.test('圖示縮在格內：不壓下面的裝備名，也不壓右上角格位字', () => {
        // 放大後的版面（格子 167，垂直置中：字 28、間距 4、名字框 52）
        const glyphCentre = (28 + 4 + 52) / 2 - 14;
        const nameTop = glyphCentre - 14 - 4;
        const titleBottom = 167 / 2 - 5 - 24;
        assert.isTrue(glyphCentre + EQUIP_ICON.y - EQUIP_ICON.size / 2 >= nameTop, '壓到裝備名');
        assert.isTrue(glyphCentre + EQUIP_ICON.y + EQUIP_ICON.size / 2 <= titleBottom, '壓到格位字');
    });

    suite.test('圖示指向已列入預載的 ic_gear 貼圖', () => {
        const look = equipCellLookOf();
        const gear = SKIN.art.find((item) => item.name === 'ic_gear');
        assert.equals(gear?.path, look?.icon);
    });

    suite.test('裝備內容的字直拿至少 12 css；名字在版型裡都找得到', () => {
        const json = fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/fragments/layouts/character-ds3-equip-content.json'), 'utf8');
        const perCss = 0.617; // 直拿 375 寬：格子 167 單位量到 103 css
        for (const text of EQUIP_TEXTS) {
            assert.isTrue(text.size * perCss >= 12, `${text.name} 太小`);
            assert.isTrue(json.includes(`"${text.name}${text.name.endsWith('_') ? '' : '"'}`), `${text.name} 不在版型`);
        }
    });

    suite.test('資料層的未解鎖名字對得上：第 5、6 格未解鎖時無圖示', () => {
        const slots = [5, 6].map((i) => ({ slot: `slot${i}`, state: 'LOCKED' }));
        const cards = buildDs3EquipCards(slots as unknown as Parameters<typeof buildDs3EquipCards>[0]);
        for (const card of cards) assert.equals(null, equipCellIconOf(card, 'x').path);
    });

    return suite;
}
