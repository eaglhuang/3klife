/**
 * BattleAtlasMiss.test.ts — 戰場圖集載入失敗的提示（每張圖只警告一次）。
 * 鎖住：純函式行為、非圖集路徑不警告、各載入點都接上回報器。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    battleAtlasMissLine,
    createBattleAtlasMissReporter,
    isBattleAtlasPath,
} from '../assets/scripts/ui/components/BattleAtlasMiss';

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createBattleAtlasMissSuite(): TestSuite {
    const suite = new TestSuite('BattleAtlasMiss (戰場圖集缺圖警告)');

    suite.test('只認 ui/battle-atlas/ 底下的路徑', () => {
        assert.isTrue(isBattleAtlasPath('ui/battle-atlas/battle_px_white'));
        assert.isFalse(isBattleAtlasPath('ui/battle-atlas-old/x'));
        assert.isFalse(isBattleAtlasPath('sprites/battle/battle_unit_type_icon_cavalry'));
    });

    suite.test('同一張圖只送一行警告，多次失敗也不再送', () => {
        const lines: string[] = [];
        const report = createBattleAtlasMissReporter((line) => lines.push(line));
        assert.isTrue(report('ui/battle-atlas/battle_ring_white'));
        assert.isFalse(report('ui/battle-atlas/battle_ring_white'));
        assert.isFalse(report('ui/battle-atlas/battle_ring_white'));
        assert.equals(1, lines.length);
        assert.equals(battleAtlasMissLine('ui/battle-atlas/battle_ring_white'), lines[0]);
    });

    suite.test('不同圖各自警告一次；非圖集路徑完全不警告', () => {
        const lines: string[] = [];
        const report = createBattleAtlasMissReporter((line) => lines.push(line));
        assert.isTrue(report('ui/battle-atlas/battle_px_white'));
        assert.isTrue(report('ui/battle-atlas/battle_disc_white'));
        assert.isFalse(report('sprites/other/x'));
        assert.equals(2, lines.length);
        assert.isTrue(lines[0].includes('[battle-atlas]') && lines[0].includes('battle_px_white'));
    });

    suite.test('警告行只有一行（不含換行）', () => {
        assert.isFalse(battleAtlasMissLine('ui/battle-atlas/x').includes('\n'));
    });

    suite.test('載入點都接上回報器（BattleBoxSprite、BattleButtonStyle、TroopTypeBadge）', () => {
        const box = read('assets/scripts/ui/components/BattleBoxSprite.ts');
        assert.isTrue(box.includes("from './BattleAtlasMiss'"));
        assert.isTrue(box.split('reportBattleAtlasMiss(path)').length - 1 >= 3, 'peek 的 then/catch 與 loadBattleBoxFrame 都要報');
        const style = read('assets/scripts/ui/components/BattleButtonStyle.ts');
        assert.isTrue(style.includes('reportBattleAtlasMiss(key)'));
        const badge = read('assets/scripts/ui/shared/TroopTypeBadge.ts');
        assert.isTrue(badge.includes('reportBattleAtlasMiss(path)'));
    });

    return suite;
}
