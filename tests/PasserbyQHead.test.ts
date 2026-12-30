/**
 * PasserbyQHead.test.ts — 路人職業 → Q 頭素材對照（16:30 派工）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PASSERBY_QHEAD_BY_OCCUPATION, passerbyQHeadPath } from '../assets/scripts/ui/civilian/PasserbyQHead';

const NPC_DIR = path.join(__dirname, '..', 'assets', 'resources', 'life', 'street', 'npc_qheads');

export function createPasserbyQHeadSuite(): TestSuite {
    const suite = new TestSuite('PasserbyQHead（路人 Q 頭對照；16:30）');

    suite.test('對照表照派工：6 組，songstress／drunkard 不接', () => {
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.street_vendor, 'street_peddler');
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.teahouse_keeper, 'teahouse_owner');
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.blacksmith, 'blacksmith');
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.student, 'scholar');
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.herb_shop, 'apothecary_apprentice');
        assert.equals(PASSERBY_QHEAD_BY_OCCUPATION.patrol_soldier, 'yamen_constable');
        assert.equals(Object.keys(PASSERBY_QHEAD_BY_OCCUPATION).length, 6);
        assert.isTrue(!Object.values(PASSERBY_QHEAD_BY_OCCUPATION).includes('songstress'));
        assert.isTrue(!Object.values(PASSERBY_QHEAD_BY_OCCUPATION).includes('drunkard'));
    });

    suite.test('沒有對應的職業回傳 null（維持圓牌字）', () => {
        assert.isTrue(passerbyQHeadPath('farmer') === null);
        assert.isTrue(passerbyQHeadPath('') === null);
        assert.isTrue(passerbyQHeadPath('toString') === null);
    });

    suite.test('路徑格式：life/street/npc_qheads/<檔名>/texture', () => {
        assert.equals(passerbyQHeadPath('blacksmith'), 'life/street/npc_qheads/blacksmith/texture');
    });

    suite.test('對應的素材檔存在（資源路徑可讀）', () => {
        for (const name of Object.values(PASSERBY_QHEAD_BY_OCCUPATION)) {
            const file = path.join(NPC_DIR, `${name}.png`);
            assert.isTrue(fs.existsSync(file), `缺少素材 ${name}.png`);
        }
    });

    return suite;
}
