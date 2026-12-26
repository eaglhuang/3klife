// @spec-source → 派工單 2026-12-27：街坊陳伯、阿米改用正式頭像（GeneralArt 頭像目錄）
import { TestSuite, assert } from './TestRunner';
import { residentHeadPath } from '../assets/scripts/ui/life/StreetResidents';
import manifest from '../assets/resources/data/general-art-manifest.json';

export function createStreetResidentHeadArtSuite(): TestSuite {
    const suite = new TestSuite('StreetResidentHeadArt（陳伯、阿米正式頭像）');

    suite.test('陳伯、阿米走正式頭像目錄（texture 子資源）', () => {
        assert.equals('sprites/generals/avatars/npc_01_avatar/texture', residentHeadPath('npc_01'));
        assert.equals('sprites/generals/avatars/npc_02_avatar/texture', residentHeadPath('npc_02'));
    });

    suite.test('其他街坊仍用職業大頭，不受影響', () => {
        assert.isTrue(residentHeadPath('npc_05')?.indexOf('life/street/npc_qheads/') === 0);
        assert.isTrue(residentHeadPath('npc_20')?.indexOf('npc_qheads/scholar') >= 0);
    });

    suite.test('正式頭像已登錄在武將圖清單（avatar 種類）', () => {
        const avatar: string[] = (manifest as any).kinds.avatar;
        assert.isTrue(avatar.indexOf('npc_01') >= 0);
        assert.isTrue(avatar.indexOf('npc_02') >= 0);
    });

    return suite;
}
