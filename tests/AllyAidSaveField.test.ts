/**
 * AllyAidSaveField.test.ts — 盟軍援兵存檔欄位 allyAid（PROG-2-12150）
 *
 * 鎖住：空狀態判斷、存檔快照往返保留 allyAid、舊檔缺欄位讀回後 normalize 補預設。
 */
import { TestSuite, assert } from './TestRunner';
import {
    createDefaultAllyAidSave,
    isAllyAidSaveEmpty,
    normalizeAllyAidSave,
} from '../assets/scripts/core/systems/AllyAidDecision';
import { createPlayerSaveSnapshot, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';

export function createAllyAidSaveFieldSuite(): TestSuite {
    const suite = new TestSuite('AllyAidSaveField (盟軍援兵存檔欄位 PROG-2-12150)');

    suite.test('預設存檔判為空；有冷卻或歷史就不空', () => {
        const save = createDefaultAllyAidSave();
        assert.isTrue(isAllyAidSaveEmpty(save), '預設應為空');
        save.generalCooldowns.g1 = { nationId: 'wu', lastAidSeason: 3, count: 1 };
        assert.isFalse(isAllyAidSaveEmpty(save), '有冷卻不該判空');
    });

    suite.test('存檔快照往返後 allyAid 保留；缺欄位的舊檔讀回無 allyAid 並補預設', () => {
        const snapshot = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0));
        const withAid = { ...snapshot, allyAid: { ...createDefaultAllyAidSave(), generalCooldowns: { g1: { nationId: 'wu', lastAidSeason: 3, count: 2 } } } };
        const restored = validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(withAid)));
        assert.equals(2, normalizeAllyAidSave(restored.allyAid, 12).save.generalCooldowns.g1.count);

        const old = validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(snapshot)));
        assert.isTrue(old.allyAid === undefined, '舊檔不應憑空多出 allyAid');
        assert.isTrue(isAllyAidSaveEmpty(normalizeAllyAidSave(old.allyAid, 12).save), '缺值補預設');
    });

    return suite;
}
