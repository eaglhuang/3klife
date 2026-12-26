/**
 * GeneralDetailEquipSkin.test.ts — 裝備分頁的格子：寶藍琉璃底方格金邊、真的裝備圖、圖示縮在格內（PROG-2-12783；1227-b 統一）
 *
 * Unity 對照：對外觀表寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { equipCellLookOf, SKIN } from '../assets/scripts/ui/general-detail/GeneralDetailSkin';
import { EQUIP_TEXTS } from '../assets/scripts/ui/general-detail/GeneralDetailEquipSkin';
import { EQUIP_ICON, buildDs3EquipCards, equipCellIconOf, equipIconY } from '../assets/scripts/ui/components/character-ds3/EquipBindPathPolicy';

export function createGeneralDetailEquipSkinSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailEquipSkin');

    suite.test('六格在版型資料裡都是寶藍琉璃底＋方格金邊（1227-b）', () => {
        const look = equipCellLookOf();
        assert.equals(SKIN.color.card, look.top);
        assert.equals(SKIN.color.cardDeep, look.bottom);
        assert.equals(SKIN.color.edge, look.edge);
        const json = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/skins/character-ds3-main.skin.json'), 'utf8')) as Record<string, unknown>;
        const slots = JSON.stringify(json);
        for (const slot of ['weapon', 'armor', 'accessory', 'mount', 'tome', 'treasure']) {
            const from = slots.indexOf(`"auto.character-ds3-tab-equip.equipcard_${slot}":`);
            const block = slots.slice(from, slots.indexOf('"borderColor"', from) + 40);
            assert.isTrue(block.includes(`"cornerRadius":${look.radius},"borderWidth":${look.line},"borderColor":"${look.edge}"`), slot);
            const at = block.lastIndexOf('"gradient":{"type"');
            const fill = block.slice(at);
            assert.isTrue(fill.includes(`"color":"${look.top}"`) && fill.includes(`"color":"${look.bottom}"`), `${slot} 底色`);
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

    suite.test('圖示 56：嵌入與舊版頁都不壓裝備名的字，也不壓右上角格位字', () => {
        assert.equals(56, EQUIP_ICON.size);
        // 格子 167、垂直置中：字 28、間距 4、名字框；[名字框高, 字行高, 格位字下緣]
        for (const [nameH, line, titleBottom] of [[52, 24, 167 / 2 - 5 - 24], [13, 13, 167 / 2 - 5 - 13]]) {
            const glyphCentre = (28 + 4 + nameH) / 2 - 14;
            const textTop = glyphCentre - 14 - 4 - (nameH - line) / 2;
            const bottom = glyphCentre + equipIconY(nameH) - EQUIP_ICON.size / 2;
            assert.isTrue(bottom >= textTop, `壓到裝備名 ${bottom} < ${textTop}`);
            assert.isTrue(bottom + EQUIP_ICON.size <= titleBottom, '壓到格位字');
        }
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
