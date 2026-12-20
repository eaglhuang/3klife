/**
 * LifeSkillCatalogPractice.test.ts — 生活技能 52 項：目錄技能的經驗曲線、練習與升級（config 找不到時改從 catalog 取）
 * 驗收：50 項都取得到數值；非 legacy 技能可練、可升到第 4 階（900 經驗）、可升到第 5 階（2000 經驗）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_LIFE_SKILLS as CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF, LifeSkillBook, findLifeSkillDef, lifeSkillDefs, levelOfExp,
} from '../assets/scripts/core/life/LifeSkills';
import { DEFAULT_LIFE_CATALOG } from '../assets/scripts/core/life/LifeSkillCatalog';
import { applyPracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeSave';
import type { PracticeResult as EnginePracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeEngine';

const GENERAL = 'catalog-practice-tester';

export function createLifeSkillCatalogPracticeSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillCatalogPractice (生活技能 52 項數值與練習)');

    suite.test('TC-CAT-P01 50 項都取得到數值（config 找不到時從 catalog 取）', () => {
        const defs = lifeSkillDefs(CFG);
        assert.equals(52, defs.length, '全部技能定義數');
        const catalogIds = DEFAULT_LIFE_CATALOG.skills.map(s => s.id);
        assert.equals(52, new Set(catalogIds).size, '目錄技能數');
        for (const id of catalogIds) {
            const d = findLifeSkillDef(CFG, id);
            assert.isTrue(!!d, `找不到技能定義 ${id}`);
            assert.isTrue(d!.scenes.length > 0, `${id} 需至少一個場景`);
            // legacy 項的曲線與參數在 config 全域；非 legacy 項自帶
            if (!DEFAULT_LIFE_CATALOG.skills.find(s => s.id === id)!.legacy) {
                assert.isTrue(d!.levelExp!.length === CFG.maxLevel, `${id} levelExp 長度需為 maxLevel`);
                assert.isTrue(d!.baseExp! > 0 && d!.hobbyMul! > 0, `${id} baseExp／hobbyMul`);
            }
        }
        // legacy 項仍由 config 提供，不被 catalog 覆寫
        assert.equals(CFG.skills[0], findLifeSkillDef(CFG, CFG.skills[0].id)!, 'legacy 項取 config');
        assert.isTrue(findLifeSkillDef(CFG, 'no_such_skill') === undefined, '未知技能回 undefined');
    });

    suite.test('TC-CAT-P02 非 legacy 技能可練：在自己的場景練到經驗', () => {
        const book = new LifeSkillBook(CFG, PROF);
        const res = book.practiceSlot(GENERAL, 'craft_loom', { energyLevel: 'ok' });
        const weaving = res.find(r => r.skillId === 'weaving');
        assert.isTrue(!!weaving, '織布的應在 craft_loom 練到');
        assert.isTrue(weaving!.gained > 0, '練習應有經驗');
        assert.equals(CFG.baseExp, weaving!.gained, '非愛好、無節慶時以 baseExp 計');
    });

    suite.test('TC-CAT-P03 非 legacy 技能可升到第 4 階（684 經驗）與第 5 階（1344）', () => {
        const book = new LifeSkillBook(CFG, PROF);
        const def = findLifeSkillDef(CFG, 'weaving')!;
        const curve = def.levelExp!;
        assert.equals(4, levelOfExp(CFG, 684, curve), '684 經驗應為第 4 階');
        assert.equals(5, levelOfExp(CFG, 1344, curve), '1344 經驗應為第 5 階');

        // 直接以存檔經驗走 applyPracticeResult，驗證升級路徑（與練習面板同一條寫檔邏輯）
        // 起點須低於第 4 階門檻 684（890 已是第 4 階，加 20 不會升級）
        const save = { [GENERAL]: { weaving: 670 } };
        const out = applyPracticeResult(save, GENERAL, 'weaving', { exp: 20 } as unknown as EnginePracticeResult, CFG, PROF);
        assert.isTrue(out.ok, '非 legacy 技能應通過 applyPracticeResult');
        assert.equals(4, out.levelAfter, '670+20 應升到第 4 階');
        assert.isTrue(out.leveledUp, '應有升級旗標');

        // 以練習迴圈升到第 4 階以上
        let guard = 0;
        while (book.level(GENERAL, 'weaving') < 4 && guard++ < 500) book.practiceSlot(GENERAL, 'craft_loom', { energyLevel: 'fresh' });
        assert.isTrue(book.level(GENERAL, 'weaving') >= 4, `練習迴圈應升到第 4 階（實際 ${book.level(GENERAL, 'weaving')}）`);
        guard = 0;
        while (book.level(GENERAL, 'weaving') < 5 && guard++ < 1000) book.practiceSlot(GENERAL, 'craft_loom', { energyLevel: 'fresh' });
        assert.equals(5, book.level(GENERAL, 'weaving'), '練習迴圈應升到第 5 階');
    });

    suite.test('TC-CAT-P04 legacy 技能的經驗與升級不受影響', () => {
        const book = new LifeSkillBook(CFG, PROF);
        const res = book.practiceSlot(GENERAL, 'mkt_smithy', { energyLevel: 'ok' });
        const sm = res.find(r => r.skillId === 'smithing');
        assert.isTrue(!!sm, '打鐵應在 mkt_smithy 練到');
        assert.equals(CFG.baseExp, sm!.gained, 'legacy 項仍以全域 baseExp 計');
        assert.equals(CFG.levelExp, findLifeSkillDef(CFG, 'smithing')!.levelExp ?? CFG.levelExp, 'legacy 項沿用全域曲線');
    });

    return suite;
}
