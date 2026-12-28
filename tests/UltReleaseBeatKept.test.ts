import { TestSuite, assert } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';

/** 奧義特寫結束後的頓幀、微震、白閃曾在搬移補丁時被誤刪，全套沒抓到；這裡鎖住順序 */
export function createUltReleaseBeatKeptSuite(): TestSuite {
    const suite = new TestSuite('UltReleaseBeatKept (奧義收尾演出不可被刪)');
    suite.test('特寫結束後先播頓幀，再放傷害飄字與受擊', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        const from = src.indexOf('_enqueueCombatVisual(`ult-cutin:');
        assert.isTrue(from > 0, '找得到奧義特寫佇列');
        const part = src.slice(from, src.indexOf('data.castBatchId);', from));
        const beat = part.indexOf('await this._playUltReleaseBeat();');
        assert.isTrue(beat > part.indexOf('} finally {'), '特寫收尾後有頓幀');
        assert.isTrue(beat < part.indexOf('this._presentGeneralSkillUsed(data);'), '頓幀在飄字之前');
        assert.isTrue(part.indexOf('_playUltBurstHits') > beat, '受擊在頓幀之後');
    });
    return suite;
}
