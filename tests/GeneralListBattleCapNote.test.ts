/**
 * GeneralListBattleCapNote.test.ts — 名冊底部「* 超過戰場上限 362」說明（stat-legend-1225）。
 *
 * 鎖住：有人超過戰場上限 → 說明顯示；沒人超過 → 隱藏；上限數字來自 StatLayers 常數；
 * 名冊元件在重新填入列表時呼叫同步函式（排序、捲動、重開都會走 _repopulate）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { POWER_DISPLAY_CAP, anyStatCapped } from '../assets/scripts/core/systems/StatLayers';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..');

function general(str: number): object {
    return { statLayer: 'battle', str, int: 50, lea: 50, pol: 50, cha: 50 };
}

export function createGeneralListBattleCapNoteSuite(): TestSuite {
    const suite = new TestSuite('GeneralListBattleCapNote（名冊戰場上限說明 stat-legend-1225）');

    suite.test('戰場上限常數為 362', () => {
        assert.equals(362, POWER_DISPLAY_CAP);
    });

    suite.test('名冊有人超過戰場上限 → 說明顯示', () => {
        assert.isTrue(anyStatCapped([general(100), general(121)]), '武力 365 > 362 應顯示');
    });

    suite.test('名冊沒有人超過戰場上限 → 說明隱藏', () => {
        assert.isFalse(anyStatCapped([general(100), general(119)]), '全部 ≤ 362 應隱藏');
        assert.isFalse(anyStatCapped([]), '空名冊應隱藏');
    });

    suite.test('名冊元件在 _repopulate 呼叫說明同步，且用 StatLayers 上限', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/GeneralListComposite.ts'), 'utf8');
        assert.isTrue(src.includes('this._syncBattleCapNote();'), '_repopulate 要同步說明');
        assert.isTrue(src.includes('anyStatCapped(this._allGenerals)'), '判斷要看全部武將，不看篩選後列表');
        assert.isTrue(src.includes('BATTLE_CAP_DISPLAY'), '數字要來自 StatLayers 常數');
    });

    return suite;
}
