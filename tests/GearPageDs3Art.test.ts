/**
 * GearPageDs3Art.test.ts — 橫拿寶頁換材質的對照表（PROG-2-12783）
 *
 * Unity 對照：EditMode 檢查換皮表的名稱和貼圖都找得到。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GEAR_PAGE_ART, gearPageSurfaces, lockedGearSlots, wantsGearPageSkin } from '../assets/scripts/ui/general-detail/GearPageDs3Art';

export function createGearPageDs3ArtSuite(): TestSuite {
    const suite = new TestSuite('GearPageDs3Art');
    const res = path.resolve(__dirname, '../assets/resources');

    suite.test('每張貼圖都在 resources 裡', () => {
        for (const art of Object.values(GEAR_PAGE_ART)) {
            const base = path.join(res, art.path.replace(/\/texture$/, ''));
            assert.equals(true, fs.existsSync(`${base}.png`) || fs.existsSync(`${base}.jpg`), art.path);
        }
    });

    suite.test('表上的節點名在版型裡找得到', () => {
        const layouts = ['ui-spec/fragments/layouts/character-ds3-equip-content.json', 'ui-spec/layouts/character-ds3-main.json']
            .map((file) => fs.readFileSync(path.join(res, file), 'utf8')).join('');
        for (const surface of gearPageSurfaces()) assert.equals(true, layouts.includes(`"${surface.node}"`), surface.node);
    });

    suite.test('未解鎖格用停用琉璃，其餘寶藍琉璃', () => {
        const locked = lockedGearSlots((slot) => (slot === 'TOME' ? '未解鎖' : '空'));
        const surfaces = gearPageSurfaces(locked);
        assert.equals('sapphireOff', surfaces.find((s) => s.node === 'EquipCard_TOME')?.art);
        assert.equals('sapphire', surfaces.find((s) => s.node === 'EquipCard_WEAPON')?.art);
    });

    suite.test('只有橫拿的寶頁才換', () => {
        assert.equals(true, wantsGearPageSkin('Equip', 1920, 1080));
        assert.equals(false, wantsGearPageSkin('Equip', 1080, 1920));
        assert.equals(false, wantsGearPageSkin('Stats', 1920, 1080));
    });

    return suite;
}
