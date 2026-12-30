/**
 * PlayWorkOutput.test.ts — 專屬玩法成品換算與入「我的作品」（PROG-2-12179）
 */
import { TestSuite, assert } from './TestRunner';
import { playWorkOutput } from '../assets/scripts/core/life/skillplay/PlayWorkOutput';
import { LifeWorksLedger } from '../assets/scripts/core/life/LifeWorks';

export function createPlayWorkOutputSuite(): TestSuite {
    const suite = new TestSuite('PlayWorkOutput 專屬玩法成品 (PROG-2-12179)');

    suite.test('失敗沒有成品；沒成品表的技能回 null', () => {
        assert.isTrue(playWorkOutput('smithing', { outcome: 'fail', bonusRatio: 0.2 }, 3) === null);
        assert.isTrue(playWorkOutput('no_such_skill', { outcome: 'success', bonusRatio: 1 }, 3) === null);
    });

    suite.test('平手只做第 1 階；成功隨等級取階；加成越高分數越高', () => {
        const d = playWorkOutput('smithing', { outcome: 'draw', bonusRatio: 0.7 }, 4)!;
        assert.equals(1, d.tier);
        const lo = playWorkOutput('smithing', { outcome: 'success', bonusRatio: 0.5 }, 3)!;
        const hi = playWorkOutput('smithing', { outcome: 'success', bonusRatio: 1 }, 3)!;
        assert.equals(2, lo.tier);
        assert.isTrue(hi.score > lo.score);
        assert.equals(3, playWorkOutput('smithing', { outcome: 'success', bonusRatio: 1 }, 4)!.tier);
    });

    suite.test('成品入作品帳本：帶名稱、製作者，存檔快照可還原', () => {
        const ledger = new LifeWorksLedger();
        const p = playWorkOutput('smithing', { outcome: 'success', bonusRatio: 1 }, 3)!;
        const w = ledger.addPracticeWork({ recipeId: p.workId, name: p.name, score: p.score, generalId: 'zhang-fei', skillId: 'smithing', lv: 3, familyName: '', year: 1, season: 1 });
        assert.equals(1, ledger.worksCount);
        assert.equals(p.name, w.customName);
        assert.equals('zhang-fei', w.ownerId);
        const back = new LifeWorksLedger(undefined, undefined, undefined, ledger.snapshot());
        assert.equals(1, back.worksCount);
    });

    return suite;
}
