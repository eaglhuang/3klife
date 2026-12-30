/**
 * LifeSkillUltimateUse.test.ts — 絕招存檔切片、效果查詢、次數限制（PROG-2-12249）
 */
import { TestSuite, assert } from './TestRunner';
import { newProgress } from '../assets/scripts/core/life/LifeSkillUltimates';
import {
    newUltimateSave, normalizeUltimateSave, setProgress, isUltimateLearned, learnedUltimateIds, learnHidden,
    getLearnedEffect, shopPriceMultipliers, bondProgressStep, canUse, consumeUse, startBattle, pruneUses, UltimateSave,
} from '../assets/scripts/core/life/LifeSkillUltimateUse';

function learn(s: UltimateSave, skillId: string): UltimateSave {
    return setProgress(s, skillId, { ...newProgress(), hinted: true, learned: true });
}

export function createLifeSkillUltimateUseSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillUltimateUse (PROG-2-12249)');

    suite.test('新存檔空白；normalize 補齊缺欄位且不共用參照', () => {
        const s = newUltimateSave();
        assert.equals(false, isUltimateLearned(s, 'trading'));
        const n = normalizeUltimateSave({ progress: { trading: { ...newProgress(), learned: true } } });
        assert.equals(true, isUltimateLearned(n, 'trading'));
        assert.lengthEquals(0, n.hiddenLearned);
        assert.lengthEquals(0, normalizeUltimateSave(null).battleUsed);
    });

    suite.test('買賣折扣：未學無效，學會買九折賣加五', () => {
        let s = newUltimateSave();
        assert.equals(1, shopPriceMultipliers(s).buy);
        s = learn(s, 'trading');
        const m = shopPriceMultipliers(s);
        assert.isTrue(Math.abs(m.buy - 0.9) < 1e-9);
        assert.isTrue(Math.abs(m.sell - 1.05) < 1e-9);
        assert.isTrue(getLearnedEffect(s, 'trading')!.kind === 'shopDiscount');
        assert.equals(undefined, getLearnedEffect(s, 'smithing'));
    });

    suite.test('結義進度：義結金蘭學會且對飲才前進 2 格', () => {
        let s = newUltimateSave();
        assert.equals(1, bondProgressStep(s, true));
        s = learn(s, 'cooking_brew');
        assert.equals(2, bondProgressStep(s, true));
        assert.equals(1, bondProgressStep(s, false));
        assert.equals(1, learnedUltimateIds(s).length);
    });

    suite.test('未學不能用；每年 1 次用完拒絕、隔年恢復', () => {
        let s = newUltimateSave();
        assert.equals('notLearned', canUse(s, 'farming', { year: 1 }).reason);
        assert.equals('unknown', canUse(s, 'nope', { year: 1 }).reason);
        s = learn(s, 'farming');
        let r = consumeUse(s, 'farming', { year: 1 });
        assert.equals(true, r.check.ok);
        s = r.save;
        assert.equals('limitReached', canUse(s, 'farming', { year: 1 }).reason);
        assert.equals(true, canUse(s, 'farming', { year: 2 }).ok);
    });

    suite.test('每年 2 次（扎針）、每季、每人每年、每結義的窗口各自獨立', () => {
        let s = learn(learn(learn(newUltimateSave(), 'acupuncture'), 'music_tea'), 'cooking_brew');
        s = consumeUse(s, 'acupuncture', { year: 1 }).save;
        assert.equals(1, canUse(s, 'acupuncture', { year: 1 }).remaining as number);
        s = consumeUse(s, 'acupuncture', { year: 1 }).save;
        assert.equals(false, canUse(s, 'acupuncture', { year: 1 }).ok);
        s = consumeUse(s, 'music_tea', { year: 1, targetId: 'A' }).save;
        assert.equals(false, canUse(s, 'music_tea', { year: 1, targetId: 'A' }).ok);
        assert.equals(true, canUse(s, 'music_tea', { year: 1, targetId: 'B' }).ok);
        assert.equals('ctxMissing', canUse(s, 'music_tea', { year: 1 }).reason);
        s = consumeUse(s, 'cooking_brew', { year: 1, bondId: 'x' }).save;
        assert.equals(false, canUse(s, 'cooking_brew', { year: 5, bondId: 'x' }).ok);
        assert.equals(true, canUse(s, 'cooking_brew', { year: 5, bondId: 'y' }).ok);
    });

    suite.test('念佛修心 明心見性：每季 1 次，同年換季可再用', () => {
        let s = learn(newUltimateSave(), 'buddhist_mind');
        assert.equals('ctxMissing', canUse(s, 'buddhist_mind', { year: 1 }).reason);
        s = consumeUse(s, 'buddhist_mind', { year: 1, season: 1 }).save;
        assert.equals(false, canUse(s, 'buddhist_mind', { year: 1, season: 1 }).ok);
        assert.equals(true, canUse(s, 'buddhist_mind', { year: 1, season: 2 }).ok);
    });

    suite.test('般若清心：需先解鎖；每戰 1 次、每年 4 次；開戰重置每戰', () => {
        let s = newUltimateSave();
        assert.equals('notLearned', canUse(s, 'hid_buddhist_prajna', { year: 1 }).reason);
        s = learnHidden(learnHidden(s, 'hid_buddhist_prajna'), 'hid_buddhist_prajna');
        assert.lengthEquals(1, s.hiddenLearned);
        for (let i = 0; i < 4; i++) {
            const r = consumeUse(s, 'hid_buddhist_prajna', { year: 3 });
            assert.equals(true, r.check.ok);
            s = r.save;
            assert.equals('battleUsed', canUse(s, 'hid_buddhist_prajna', { year: 3 }).reason);
            s = startBattle(s);
        }
        assert.equals('limitReached', canUse(s, 'hid_buddhist_prajna', { year: 3 }).reason);
        assert.equals(true, canUse(s, 'hid_buddhist_prajna', { year: 4 }).ok);
    });

    suite.test('每戰 1 次絕招（吹笛）：一戰一次，不吃年限；被動不扣次數；失敗不改存檔', () => {
        let s = learn(learn(newUltimateSave(), 'flute'), 'trading');
        s = consumeUse(s, 'flute', { year: 1 }).save;
        const again = consumeUse(s, 'flute', { year: 1 });
        assert.equals(false, again.check.ok);
        assert.isTrue(again.save === s);
        s = startBattle(s);
        assert.equals(true, canUse(s, 'flute', { year: 1 }).ok);
        const p = consumeUse(s, 'trading', { year: 1 });
        assert.isTrue(p.check.ok && Object.keys(p.save.uses).length === 0);
    });

    suite.test('pruneUses 丟掉舊年帳本、保留當年與無年份鍵', () => {
        let s = learn(learn(newUltimateSave(), 'farming'), 'cooking_brew');
        s = consumeUse(s, 'farming', { year: 1 }).save;
        s = consumeUse(s, 'farming', { year: 5 }).save;
        s = consumeUse(s, 'cooking_brew', { year: 1, bondId: 'x' }).save;
        const p = pruneUses(s, 5);
        assert.lengthEquals(2, Object.keys(p.uses));
    });

    return suite;
}
