/** LifePracticeHint — 打工、聽書結算的經驗提示（以 applyLifeSkillPractice 實際回傳為準） */
import { assert, TestSuite } from './TestRunner';
import { listenCountsAfter, listenToast, practiceExpHint, workshopToast, type PracticeOutcomeLike } from '../assets/scripts/ui/life/cocos/LifePracticeHint';

/** 備用中文直接當翻譯；同時記下查過的鍵 */
function trRecorder(): { tr: (k: string, zh: string) => string; keys: string[] } {
    const keys: string[] = [];
    return { keys, tr: (k: string, zh: string) => { keys.push(k); return zh; } };
}

const ok = (gained: number, over: Partial<PracticeOutcomeLike> = {}): PracticeOutcomeLike => ({ ok: true, gained, ...over });
const refuse = (reason: string): PracticeOutcomeLike => ({ ok: false, reason, gained: 0 });

export function createLifePracticeHintSuite(): TestSuite {
    const suite = new TestSuite('LifePracticeHint（打工／聽書經驗提示）');

    suite.test('成功加到經驗：寫「經驗 +N」，N 用實際 gained；算入次數', () => {
        const { tr, keys } = trRecorder();
        const h = practiceExpHint(ok(6), tr);
        assert.isTrue(h.counted);
        assert.equals('經驗 +6', h.text);
        assert.equals('life.work.exp_gain', keys[0]);
    });

    suite.test('清貧打折：規則 exp 5，實際 gained 2，提示寫 +2 不寫 +5', () => {
        const h = practiceExpHint(ok(2), (_k, zh) => zh);
        assert.equals('經驗 +2', h.text);
        assert.isTrue(h.counted);
    });

    suite.test('接近上限只加一部分：照實寫實際 gained 並算入', () => {
        const h = practiceExpHint(ok(1, { capped: true }), (_k, zh) => zh);
        assert.equals('經驗 +1', h.text);
        assert.isTrue(h.counted);
    });

    suite.test('次數用完：不寫經驗，改寫「本季練習次數已滿」，不算入', () => {
        const { tr, keys } = trRecorder();
        const h = practiceExpHint(refuse('quotaExhausted'), tr);
        assert.equals('本季練習次數已滿', h.text);
        assert.isFalse(h.counted);
        assert.equals('life.work.quota_full', keys[0]);
    });

    suite.test('滿級：寫「已達等級上限」，不誤寫成次數已滿', () => {
        const h = practiceExpHint(ok(0, { capped: true }), (_k, zh) => zh);
        assert.equals('已達等級上限', h.text);
        assert.isFalse(h.counted);
        assert.isFalse(h.text.indexOf('次數') >= 0);
    });

    suite.test('技能不存在：不寫經驗、不寫次數已滿', () => {
        const h = practiceExpHint(refuse('invalidSkill'), (_k, zh) => zh);
        assert.equals('這次沒有加到經驗', h.text);
        assert.isFalse(h.counted);
        assert.isFalse(h.text.indexOf('次數') >= 0);
    });

    suite.test('打工：金幣句照寫，經驗結果接在後面（成功、次數用完各一）', () => {
        const tr = (_k: string, zh: string) => zh;
        assert.equals('打工完成：金 +3・經驗 +4', workshopToast(3, practiceExpHint(ok(4), tr), tr));
        assert.equals('打工完成：金 +3・本季練習次數已滿', workshopToast(3, practiceExpHint(refuse('quotaExhausted'), tr), tr));
    });

    suite.test('聽書：成功才扣該季次數；次數用完或技能不存在都不扣', () => {
        const tr = (_k: string, zh: string) => zh;
        assert.equals(3, listenCountsAfter(2, practiceExpHint(ok(3), tr)), '加到經驗：次數 +1');
        assert.equals(2, listenCountsAfter(2, practiceExpHint(refuse('quotaExhausted'), tr)), '次數用完：不扣');
        assert.equals(2, listenCountsAfter(2, practiceExpHint(refuse('invalidSkill'), tr)), '技能不存在：不扣');
        assert.equals(2, listenCountsAfter(2, practiceExpHint(ok(0, { capped: true }), tr)), '滿級：不扣');
    });

    suite.test('聽書提示：成功用既有「聽完書」句帶實際 gained；沒加到就顯示原因', () => {
        const tr = (_k: string, zh: string) => zh;
        assert.equals('聽完書，說書說唱經驗 +2', listenToast(2, practiceExpHint(ok(2), tr), tr));
        assert.equals('本季練習次數已滿', listenToast(0, practiceExpHint(refuse('quotaExhausted'), tr), tr));
    });

    return suite;
}
