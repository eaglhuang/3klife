/**
 * DelegateTactics.test.ts — 委任 AI 選路、放招目標、主將出陣判斷（PROG-2-9712）
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_DELEGATE_SORTIE,
    DELEGATE_GENERAL_SORTIE_MIN_HP_RATE,
    delegateSortieReason,
    parseDelegateSortieConfig,
    shouldDelegateSortieNow,
    pickDelegateLaneSmart,
    pickDelegateSkillTarget,
    shouldDelegateGeneralSortie,
} from '../assets/scripts/core/systems/DelegateTactics';

export function createDelegateTacticsSuite(): TestSuite {
    const suite = new TestSuite('DelegateTactics (委任 AI 補強 PROG-2-9712)');

    suite.test('選路：我方最少的路，同數取較小路號', () => {
        assert.equals(0, pickDelegateLaneSmart({ deployBlocked: [false, false, false, false, false], ownByLane: [0, 0, 0, 0, 0] }));
        assert.equals(3, pickDelegateLaneSmart({ deployBlocked: [false, false, false, false, false], ownByLane: [2, 1, 1, 0, 0] }));
    });

    suite.test('選路：出兵口被堵的路排除，即使那路我方最少；全堵住回 -1', () => {
        assert.equals(1, pickDelegateLaneSmart({ deployBlocked: [true, false, false, false, false], ownByLane: [0, 1, 2, 2, 2] }));
        assert.equals(-1, pickDelegateLaneSmart({ deployBlocked: [true, true, true, true, true], ownByLane: [0, 0, 0, 0, 0] }));
    });

    suite.test('放招目標：最逼近我方的敵軍，同距離挑血量多的；沒有敵軍回 null', () => {
        assert.equals(null, pickDelegateSkillTarget([]));
        assert.equals('near', pickDelegateSkillTarget([
            { id: 'far', depth: 6, currentHp: 900 },
            { id: 'near', depth: 2, currentHp: 100 },
        ]));
        assert.equals('tough', pickDelegateSkillTarget([
            { id: 'weak', depth: 3, currentHp: 100 },
            { id: 'tough', depth: 3, currentHp: 500 },
        ]));
    });

    suite.test('主將出陣：可出陣且血量達門檻才上場', () => {
        assert.isTrue(shouldDelegateGeneralSortie({ canSortie: true, hp: 1000, maxHp: 1000 }));
        assert.isFalse(shouldDelegateGeneralSortie({ canSortie: false, hp: 1000, maxHp: 1000 }), '出兵口全滿');
        const below = Math.floor(1000 * DELEGATE_GENERAL_SORTIE_MIN_HP_RATE) - 1;
        assert.isFalse(shouldDelegateGeneralSortie({ canSortie: true, hp: below, maxHp: 1000 }), '血量不足');
        assert.isFalse(shouldDelegateGeneralSortie({ canSortie: true, hp: 0, maxHp: 0 }));
    });

    suite.test('出陣時機（PROG-2-10579）：開戰初期雙方滿血不出陣', () => {
        const full = { current: 1000, peak: 1000 };
        assert.equals(null, delegateSortieReason(full, full));
        assert.isFalse(shouldDelegateSortieNow({ canSortie: true, hp: 1000, maxHp: 1000, own: full, enemy: full }));
        // 第一回合敵方還沒部署：不算我方快輸
        assert.isFalse(shouldDelegateSortieNow({ canSortie: true, hp: 1000, maxHp: 1000, own: full, enemy: { current: 0, peak: 0 } }));
    });

    suite.test('出陣時機：小兵交戰過半（雙方血量損失 >= 50%）才出陣', () => {
        const own = { current: 600, peak: 1000 }, enemy = { current: 300, peak: 1000 };
        assert.equals('clash', delegateSortieReason(own, enemy));
        assert.isTrue(shouldDelegateSortieNow({ canSortie: true, hp: 1000, maxHp: 1000, own, enemy }));
        assert.equals(null, delegateSortieReason({ current: 800, peak: 1000 }, { current: 800, peak: 1000 }));
    });

    suite.test('出陣時機：我方快輸（我方佔現存 <= 35%）出陣；我方佔優不因此出陣', () => {
        assert.equals('losing', delegateSortieReason({ current: 200, peak: 200 }, { current: 800, peak: 800 }));
        assert.equals(null, delegateSortieReason({ current: 800, peak: 800 }, { current: 200, peak: 200 }));
    });

    suite.test('出陣時機：舊門檻仍適用（血量不足、出兵口滿不出陣）；功能關閉退回舊行為', () => {
        const own = { current: 100, peak: 1000 }, enemy = { current: 100, peak: 1000 };
        assert.isFalse(shouldDelegateSortieNow({ canSortie: true, hp: 100, maxHp: 1000, own, enemy }), '主將血量不足');
        assert.isFalse(shouldDelegateSortieNow({ canSortie: false, hp: 1000, maxHp: 1000, own, enemy }), '出兵口滿');
        const full = { current: 1000, peak: 1000 };
        assert.isTrue(shouldDelegateSortieNow({ canSortie: true, hp: 1000, maxHp: 1000, own: full, enemy: full }, { ...DEFAULT_DELEGATE_SORTIE, enabled: false }));
    });

    suite.test('出陣時機設定：資料檔與預設一致、壞欄位退回預設', () => {
        const fs = require('fs');
        const json = JSON.parse(fs.readFileSync(require('path').resolve(__dirname, '../assets/resources/data/delegate-sortie.json'), 'utf8'));
        assert.equals(JSON.stringify(DEFAULT_DELEGATE_SORTIE), JSON.stringify(parseDelegateSortieConfig(json)));
        assert.equals(JSON.stringify(DEFAULT_DELEGATE_SORTIE), JSON.stringify(parseDelegateSortieConfig(null)));
        assert.equals(1, parseDelegateSortieConfig({ clashAttritionRate: 9 }).clashAttritionRate);
    });

    return suite;
}
