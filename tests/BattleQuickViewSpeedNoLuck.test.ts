// @spec-source → 主戰場UI規格補充_v3.md (doc_ui_0003) §v3-5 主將屬性戰法快覽小窗；PROG-2-1864
/**
 * BattleQuickViewSpeedNoLuck — 戰場快覽「🐎 速」列不可把武將運氣（luk）當速度顯示
 *
 * 速度欄目前沒有對應的戰場速度來源；沒有值時該列必須留白（敵我皆然），
 * 不能拿 luk 填進去，也不能顯示成「🐎 速：???」。
 */
import { TestSuite, assert } from './TestRunner';
import { generalQuickViewTexts } from '../assets/scripts/ui/components/GeneralQuickViewTexts';
const { quickViewSpeedFor } = require('../assets/scripts/battle/views/BattleUIBridge');

const base = { name: '關羽', title: '我方主將', faction: '玩家', hp: 1200, maxHp: 1500, atk: 970, def: 880 };

export function createBattleQuickViewSpeedNoLuckSuite(): TestSuite {
    const suite = new TestSuite('BattleQuickViewSpeedNoLuck (快覽速度不取運氣)');

    suite.test('任何帶 luk 的單位，快覽速度來源都回傳 undefined', () => {
        for (const luk of [0, 1, 50, 99]) {
            assert.equals(undefined, quickViewSpeedFor({ luk }));
        }
    });

    suite.test('我方：luk 不進「🐎 速」列，gqSpd 為空字串', () => {
        const unit = { luk: 77 };
        const t = generalQuickViewTexts({ ...base, spd: quickViewSpeedFor(unit), isEnemy: false });
        assert.equals('', t.gqSpd);
    });

    suite.test('敵方：速度沒值時 gqSpd 為空字串，不剩「🐎 速：???」', () => {
        const unit = { luk: 77 };
        const t = generalQuickViewTexts({ ...base, name: '呂布', title: '敵方主將', faction: '敵方', spd: quickViewSpeedFor(unit), isEnemy: true });
        assert.equals('', t.gqSpd);
    });

    return suite;
}
