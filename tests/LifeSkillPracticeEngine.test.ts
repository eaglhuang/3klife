/**
 * LifeSkillPracticeEngine.test.ts — 生活技能最小練習（包 5，PROG-2-10534）
 * 覆蓋：5 項技能的成功／平手／失敗邊界、經驗結算（倍率＋加成夾限）、種子可重現、資料驗證。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    parseLifeSkillPracticeConfig,
    judgePractice,
    computePracticeExp,
    resolvePractice,
    LifeSkillPracticeConfig,
} from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-skill-practice-mini.json');

function loadConfig(): LifeSkillPracticeConfig {
    return parseLifeSkillPracticeConfig(JSON.parse(fs.readFileSync(DATA, 'utf8')));
}

export function createLifeSkillPracticeEngineSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeEngine (PROG-2-10534)');
    const cfg = loadConfig();
    const fixedRng = (v: number) => () => v;

    suite.test('資料：JSON 通過驗證，七項技能齊全，時限 30 秒', () => {
        assert.equals('LIFE_SKILL_PRACTICE_MINI', cfg.id);
        assert.equals(30, cfg.durationSecMax);
        assert.equals(1.5, cfg.outcomeMultipliers.success);
        assert.equals(1.0, cfg.outcomeMultipliers.draw);
        assert.equals(0.5, cfg.outcomeMultipliers.fail);
        assert.equals(8, Object.keys(cfg.games).length);
        assert.equals(5, cfg.games.timing.taps);
    });

    suite.test('通用按時機：敲中 4 次為成功，2～3 次為平手，其餘失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'timing', hits: 5 }));
        assert.equals('success', judgePractice(cfg, { game: 'timing', hits: 4 }));
        assert.equals('draw', judgePractice(cfg, { game: 'timing', hits: 3 }));
        assert.equals('draw', judgePractice(cfg, { game: 'timing', hits: 2 }));
        assert.equals('fail', judgePractice(cfg, { game: 'timing', hits: 1 }));
    });

    // 鍛造：success ≥4、draw ≥2、其餘 fail
    suite.test('鍛造：5 次敲中 4 次為成功，2～3 次為平手，0～1 次為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'smithing', hits: 5 }));
        assert.equals('success', judgePractice(cfg, { game: 'smithing', hits: 4 }));
        assert.equals('draw', judgePractice(cfg, { game: 'smithing', hits: 3 }));
        assert.equals('draw', judgePractice(cfg, { game: 'smithing', hits: 2 }));
        assert.equals('fail', judgePractice(cfg, { game: 'smithing', hits: 1 }));
        assert.equals('fail', judgePractice(cfg, { game: 'smithing', hits: 0 }));
    });

    // 釣魚：斷線即失敗；進度 100 成功；50～99 平手；<50 失敗
    suite.test('釣魚：進度滿 100 且未斷線為成功，50～99 為平手，斷線或不足 50 為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'fishing', progress: 100, snapped: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'fishing', progress: 99, snapped: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'fishing', progress: 50, snapped: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'fishing', progress: 49, snapped: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'fishing', progress: 100, snapped: true }));
        assert.equals('fail', judgePractice(cfg, { game: 'fishing', progress: 80, snapped: true }));
    });

    // 烹飪：3 道全完成且 0 失誤成功；1 失誤平手；≥2 失誤或未完成失敗
    suite.test('烹飪：3 道全清且無失誤為成功，1 次失誤為平手，2 次以上或未清完為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'cooking', roundsCleared: 3, mistakes: 0 }));
        assert.equals('draw', judgePractice(cfg, { game: 'cooking', roundsCleared: 3, mistakes: 1 }));
        assert.equals('fail', judgePractice(cfg, { game: 'cooking', roundsCleared: 3, mistakes: 2 }));
        assert.equals('fail', judgePractice(cfg, { game: 'cooking', roundsCleared: 2, mistakes: 0 }));
        assert.equals('fail', judgePractice(cfg, { game: 'cooking', roundsCleared: 2, mistakes: 1 }));
    });

    // 醫術：2 味皆對成功；1 對 1 無害平手；選錯或超時失敗
    suite.test('醫術：2 味皆對為成功，1 對且另 1 味無害為平手，選錯或未配滿為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'medicine', picked: 2, correct: 2, harmful: 0 }));
        assert.equals('draw', judgePractice(cfg, { game: 'medicine', picked: 2, correct: 1, harmful: 0 }));
        assert.equals('fail', judgePractice(cfg, { game: 'medicine', picked: 2, correct: 1, harmful: 1 }));
        assert.equals('fail', judgePractice(cfg, { game: 'medicine', picked: 2, correct: 0, harmful: 2 }));
        // 超時只選了 1 味：不算平手
        assert.equals('fail', judgePractice(cfg, { game: 'medicine', picked: 1, correct: 1, harmful: 0 }));
    });

    // 書法：3 筆皆順且穩為成功；完成 ≥2 筆為平手；斷筆或不足 2 筆為失敗
    suite.test('書法：3 筆皆完成且無出格為成功，完成 2 筆以上為平手，斷筆或不足 2 筆為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'calligraphy', strokesDone: 3, strokesClean: 3, inkBroken: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'calligraphy', strokesDone: 3, strokesClean: 2, inkBroken: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'calligraphy', strokesDone: 2, strokesClean: 2, inkBroken: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'calligraphy', strokesDone: 1, strokesClean: 1, inkBroken: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'calligraphy', strokesDone: 3, strokesClean: 3, inkBroken: true }));
    });

    // 斟茶：好區段成功、可區段平手、溢出或超時失敗
    suite.test('斟茶：好區段為成功，可區段為平手，溢出或超時為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'tea', tier: 'good', spilled: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'tea', tier: 'ok', spilled: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'tea', tier: 'bad', spilled: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'tea', tier: 'good', spilled: true }));
    });

    suite.test('經驗：各技能 × 結果的倍率結算（baseExp × mul，加成為 0 時）', () => {
        // 鍛造 base 20：1.5→30、1.0→20、0.5→10
        assert.equals(30, computePracticeExp(cfg, 'smithing', 'success', 0));
        assert.equals(20, computePracticeExp(cfg, 'smithing', 'draw', 0));
        assert.equals(10, computePracticeExp(cfg, 'smithing', 'fail', 0));
        // 釣魚 base 18：27 / 18 / 9
        assert.equals(27, computePracticeExp(cfg, 'fishing', 'success', 0));
        assert.equals(9, computePracticeExp(cfg, 'fishing', 'fail', 0));
        // 醫術 base 22：33 / 22 / 11
        assert.equals(33, computePracticeExp(cfg, 'medicine', 'success', 0));
        assert.equals(11, computePracticeExp(cfg, 'medicine', 'fail', 0));
        // 書法 base 20、烹飪 base 18 的失敗檔
        assert.equals(10, computePracticeExp(cfg, 'calligraphy', 'fail', 0));
        assert.equals(9, computePracticeExp(cfg, 'cooking', 'fail', 0));
    });

    suite.test('經驗：加成比例滿檔等於 maxBonusExp，超出夾限到 1、負數夾到 0', () => {
        // 烹飪 maxBonusExp 8；鍛造 maxBonusExp 10
        assert.equals(18 + 8, computePracticeExp(cfg, 'cooking', 'draw', 1));
        assert.equals(18 + 8, computePracticeExp(cfg, 'cooking', 'draw', 5));
        assert.equals(18, computePracticeExp(cfg, 'cooking', 'draw', -3));
        assert.equals(20 + 5, computePracticeExp(cfg, 'smithing', 'draw', 0.5));
        assert.equals(20, computePracticeExp(cfg, 'smithing', 'draw', Number.NaN));
    });

    suite.test('經驗：失敗沒有加成，表現分再高也不會比平手多', () => {
        assert.equals(10, computePracticeExp(cfg, 'smithing', 'fail', 1));
        assert.isTrue(computePracticeExp(cfg, 'medicine', 'fail', 1) < computePracticeExp(cfg, 'medicine', 'draw', 0));
    });

    suite.test('resolvePractice：給定 bonusRatio 時不取用 rng，結果確定', () => {
        let called = false;
        const rng = () => { called = true; return 0; };
        const r = resolvePractice(cfg, { game: 'fishing', progress: 100, snapped: false, bonusRatio: 1 }, rng);
        assert.isTrue(!called, '不應取用 rng');
        assert.equals('success', r.outcome);
        assert.equals(27 + 8, r.exp);
    });

    suite.test('resolvePractice：未給 bonusRatio 時由注入 rng 抽取，同種子可重現', () => {
        const perf = { game: 'calligraphy' as const, strokesDone: 3, strokesClean: 3, inkBroken: false };
        const a = resolvePractice(cfg, perf, makeRng('seed-life-practice-1'));
        const b = resolvePractice(cfg, perf, makeRng('seed-life-practice-1'));
        assert.equals(a.exp, b.exp);
        assert.equals(a.bonusRatio, b.bonusRatio);
        const r0 = resolvePractice(cfg, perf, fixedRng(0));
        assert.equals(30 + 0, r0.exp);
        const r1 = resolvePractice(cfg, perf, fixedRng(0.999));
        assert.equals(30 + 10, r1.exp);
    });

    // 採買：好區段（最佳總值）成功、八成到九成五平手、超重失敗（與商店 mkt_grocery 同門檻）
    suite.test('採買：最佳總值為成功，八成以上為平手，超重為失敗', () => {
        assert.equals('success', judgePractice(cfg, { game: 'pack', tier: 'good', overweight: false }));
        assert.equals('draw', judgePractice(cfg, { game: 'pack', tier: 'ok', overweight: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'pack', tier: 'bad', overweight: false }));
        assert.equals('fail', judgePractice(cfg, { game: 'pack', tier: 'good', overweight: true }));
    });

    suite.test('resolvePractice：七項技能皆可跑通，結果落在 [fail base, success max]', () => {
        const rng = makeRng('seed-all-games');
        const perfs = [
            { game: 'smithing' as const, hits: 4 },
            { game: 'fishing' as const, progress: 60, snapped: false },
            { game: 'cooking' as const, roundsCleared: 3, mistakes: 1 },
            { game: 'medicine' as const, picked: 2, correct: 2, harmful: 0 },
            { game: 'calligraphy' as const, strokesDone: 3, strokesClean: 3, inkBroken: false },
            { game: 'tea' as const, tier: 'good' as const, spilled: false },
            { game: 'pack' as const, tier: 'ok' as const, overweight: false },
        ];
        const expected = ['success', 'draw', 'draw', 'success', 'success', 'success', 'draw'];
        perfs.forEach((p, i) => {
            const r = resolvePractice(cfg, p, rng);
            assert.equals(expected[i], r.outcome, `第 ${i} 項結果`);
            assert.isTrue(r.exp >= 0 && r.exp <= 40, `經驗越界：${r.exp}`);
        });
    });

    suite.test('資料驗證：缺欄位、錯 schema、缺技能都會丟出例外', () => {
        const raw = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        assert.throws(() => parseLifeSkillPracticeConfig({ ...raw, schema: 'other.v1' }));
        assert.throws(() => parseLifeSkillPracticeConfig({ ...raw, games: { ...raw.games, smithing: undefined } }));
        assert.throws(() => parseLifeSkillPracticeConfig({ ...raw, outcomeMultipliers: { success: 1.5, draw: 1 } }));
        assert.throws(() => parseLifeSkillPracticeConfig(null));
    });
    return suite;
}
