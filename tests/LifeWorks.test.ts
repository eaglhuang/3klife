/**
 * LifeWorks.test.ts — 生活技能深化第一批（QLIFE-05，doc_spec_1519）
 * 驗收：TC-LW-01～05、10（技能目錄、配方比對、剪影提示、詞條命名、傳家寶、紅線）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_LIFE_CATALOG, LifeSkillCatalog, validateLifeSkillCatalog, buildDefaultCatalogContext, type LifeSkillCatalogFile,
} from '../assets/scripts/core/life/LifeSkillCatalog';
import {
    DEFAULT_LIFE_RECIPES, LifeRecipeBook, LocalWorldFirstAdapter, validateLifeRecipes, matchSlots,
    type CraftInput, type CraftParticipant, type LifeRecipesConfig, type WorldFirstPort,
} from '../assets/scripts/core/life/LifeRecipes';
import {
    DEFAULT_LIFE_AFFIX, LifeWorksLedger, affixWeights, rollWork, mergeLifeSkillsSave, splitLifeSkillsSave, workDisplayName, engravingText,
} from '../assets/scripts/core/life/LifeWorks';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const BANNED = /AI|系統|血統|遺傳/;
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const cat = new LifeSkillCatalog();

const P = (id: string, levels: Record<string, number>, gender: 'male' | 'female' = 'male'): CraftParticipant => ({ generalId: id, name: id, gender, levels });
type TestInput = CraftInput & { ownerId?: string; tendencies?: Record<string, Record<string, number>> };
const input = (people: CraftParticipant[], extra: Partial<TestInput> = {}): TestInput => ({
    participants: people, seed: 's1', familyName: '劉家', year: 1, season: 1, ...extra,
});
const throws = (fn: () => unknown): boolean => { try { fn(); return false; } catch { return true; } };

export function createLifeWorksSuite(): TestSuite {
    const suite = new TestSuite('LifeWorks (QLIFE-05 第一批)');

    suite.test('TC-LW-01 技能目錄：分類、標籤 2～3 個且在標籤表、legacy 不重複經驗欄位', () => {
        assert.equals(50, DEFAULT_LIFE_CATALOG.skills.length);
        assert.equals(8, DEFAULT_LIFE_CATALOG.categories.length);
        assert.equals(6, cat.byBatch(1).length);
        assert.equals(14, cat.byBatch(2).length);
        assert.isTrue(cat.byTag('wit').length >= 3);
        assert.equals('鐵匠', cat.shortName('smithing'));
        const ctx = buildDefaultCatalogContext();
        const bad1 = clone(DEFAULT_LIFE_CATALOG);
        (bad1.skills[0] as unknown as Record<string, unknown>).baseExp = 5;
        assert.isTrue(throws(() => validateLifeSkillCatalog(bad1, ctx)), 'legacy 重複經驗欄位應報錯');
        const bad2 = clone(DEFAULT_LIFE_CATALOG);
        bad2.skills[0].tags = ['strength'];
        assert.isTrue(throws(() => validateLifeSkillCatalog(bad2, ctx)), '標籤數量不足應報錯');
    });

    suite.test('TC-LW-01 新增一項技能只改 JSON 即生效；第二批技能須有白因子（PM 裁決）', () => {
        const c: LifeSkillCatalogFile = clone(DEFAULT_LIFE_CATALOG);
        c.skills.push({
            id: 'tea_making', legacy: false, batch: 3, category: 'food', tags: ['patience', 'caring'], shortName: '製茶的', gain: { patience: 2 },
            quirks: [{ id: 'q', textKey: 'k', text: '嗅茶葉' }], nameKey: 'life.skill.tea_making', name: '製茶', scenes: ['out_field'], festivals: [],
            statWeights: { pol: 1 }, factorKey: 'life_tea_making', factorNameKey: 'x', factorEffect: { life: {}, combat: {} }, levelExp: [30, 120, 360, 900, 2000], baseExp: 4, hobbyMul: 1.5, energyMul: { fresh: 1, ok: 1, tired: 0.5, exhausted: 0 },
        });
        validateLifeSkillCatalog(c, buildDefaultCatalogContext());
        assert.equals('製茶的', new LifeSkillCatalog(c).shortName('tea_making'));
        for (const s of DEFAULT_LIFE_CATALOG.skills) if (!s.legacy) assert.isTrue(typeof s.factorKey === 'string' && s.factorKey.length > 0, `${s.id} 缺白因子`);
        const nof = clone(c);
        nof.skills[nof.skills.length - 1].factorKey = null;
        assert.isTrue(throws(() => validateLifeSkillCatalog(nof, buildDefaultCatalogContext())));
    });

    suite.test('作品表與配方表合併成一張：life-skill-works.json 含 recipes，life-recipes.json 不存在', () => {
        assert.isFalse(fs.existsSync(path.join(DATA, 'life-recipes.json')));
        const w = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-works.json'), 'utf8'));
        assert.isTrue(Array.isArray(w.recipes) && w.recipes.length >= 8);
        assert.isTrue(!!w.skills && !!w.signature);
    });

    suite.test('TC-LW-02 配方比對：技能集合無序、同一武將不重複佔位', () => {
        const a = P('a', { smithing: 2 }), b = P('b', { cooking_brew: 2 });
        assert.equals('success', new LifeRecipeBook().tryCraft(input([a, b])).kind);
        assert.equals('success', new LifeRecipeBook().tryCraft(input([b, a])).kind);
        const solo = matchSlots(DEFAULT_LIFE_RECIPES.recipes[0].participants, [P('x', { smithing: 3, cooking_brew: 3 })], true);
        assert.isTrue(solo === null);
        assert.equals('invalid', new LifeRecipeBook().tryCraft(input([P('x', { smithing: 3, cooking_brew: 3 }), P('x', { smithing: 3 })])).kind);
    });

    suite.test('TC-LW-02 等級不夠得「差一點」不扣料；不符得怪東西且只扣試錯料', () => {
        const book = new LifeRecipeBook();
        const r = book.tryCraft(input([P('a', { smithing: 1 }, 'female'), P('b', { cooking_brew: 2 })]));
        assert.equals('almost', r.kind);
        if (r.kind === 'almost') {
            assert.equals(0, r.plan.cost.length);
            assert.isTrue(r.lines[0].indexOf('鐵匠') >= 0);
            assert.equals('a', r.generalId);
        }
        const junk = book.tryCraft(input([P('c', { fishing: 1 }), P('d', { music_tea: 1 })], { inventory: id => (id === 'junk_scrap' ? 3 : 0) }));
        assert.equals('junk', junk.kind);
        if (junk.kind === 'junk') {
            assert.equals(1, junk.plan.cost.length);
            assert.equals('junk_scrap', junk.plan.cost[0].itemId);
            assert.equals(1, junk.plan.energyCostEach);
        }
        const none = book.tryCraft(input([P('c', { fishing: 1 }), P('d', { music_tea: 1 })], { inventory: () => 0, seed: 's2' }));
        assert.equals(0, (none as { plan: { cost: unknown[] } }).plan.cost.length, '沒料就不扣');
    });

    suite.test('TC-LW-02 台詞帶性別參數：女性用「她」、男性用「他」', () => {
        const f = new LifeRecipeBook().tryCraft(input([P('甄', { smithing: 2 }, 'female'), P('b', { cooking_brew: 2 })]));
        const m = new LifeRecipeBook().tryCraft(input([P('甄', { smithing: 2 }, 'male'), P('b', { cooking_brew: 2 })]));
        assert.isTrue((f as { lines: string[] }).lines[0].indexOf('她') >= 0);
        assert.isTrue((m as { lines: string[] }).lines[0].indexOf('他') >= 0);
    });

    suite.test('TC-LW-02 保底提示：選對 1 項技能連續失敗 3 次升級為直白提示，成功後重置', () => {
        const book = new LifeRecipeBook();
        let n = 0;
        const hit = (s: string) => book.tryCraft(input([P('a', { smithing: 2 }), P('b', { [s]: 1 })], { seed: `${s}${n++}` }));
        assert.equals(1, book.hintTier('r_wine_blade'));
        hit('fishing'); hit('fishing');
        assert.equals(1, book.hintTier('r_wine_blade'));
        hit('fishing');
        assert.equals(2, book.hintTier('r_wine_blade'));
        const v = book.getRecipeBookView().find(e => e.id === 'r_wine_blade')!;
        assert.equals(DEFAULT_LIFE_RECIPES.recipes[0].hint2, v.hint);
        assert.equals('success', book.tryCraft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })])).kind);
        assert.equals(1, book.hintTier('r_wine_blade'));
    });

    suite.test('TC-LW-03 剪影與提示：未解只露剪影＋提示＋人數＋分類圖示；提示句缺技能口語名即載入報錯', () => {
        const v = new LifeRecipeBook().getRecipeBookView();
        assert.isTrue(v.every(e => !e.found && e.name === undefined && e.silhouette.length > 0 && e.slotCategories.length === e.needPeople));
        assert.isTrue(v.every(e => e.id !== 'r_fishing_rod'), '需第二批技能的配方在第一批不開放');
        const bad: LifeRecipesConfig = clone(DEFAULT_LIFE_RECIPES);
        bad.recipes[0].hint = '做一把很特別的刀？';
        assert.isTrue(throws(() => validateLifeRecipes(bad, cat)));
        for (const r of DEFAULT_LIFE_RECIPES.recipes) for (const p of r.participants) assert.isTrue(r.hint.indexOf(cat.shortName(p.skillId)) >= 0);
    });

    suite.test('TC-LW-03 首位發現者記名不覆寫、存讀檔一致，並發獎勵意圖（走獎勵框架）', () => {
        const book = new LifeRecipeBook();
        const people = [P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })];
        const r1 = book.tryCraft(input(people, { familyName: '劉家', year: 1, season: 2 }));
        assert.equals('success', r1.kind);
        if (r1.kind === 'success') {
            assert.isTrue(r1.firstFind);
            assert.equals('BUNDLE_LIFE_FIRST_FIND', r1.rewards[0].bundleId);
            assert.equals('life_first_find:r_wine_blade', r1.rewards[0].grantKey);
        }
        const r2 = book.tryCraft(input(people, { familyName: '曹家', year: 3, season: 1 }));
        if (r2.kind === 'success') { assert.isFalse(r2.firstFind); assert.equals(0, r2.rewards.length); }
        assert.equals('劉家', book.firstFinderOf('r_wine_blade')!.familyName);
        const back = new LifeRecipeBook(undefined, undefined, undefined, JSON.parse(JSON.stringify(book.snapshot())));
        assert.equals('劉家', back.firstFinderOf('r_wine_blade')!.familyName);
        assert.isTrue(back.isFound('r_wine_blade'));
        assert.equals('酒香刀', back.getRecipeBookView().find(e => e.id === 'r_wine_blade')!.name);
    });

    suite.test('全服首發：單機 adapter 只記錄不發全服獎勵；伺服器權威端才發', () => {
        const local = new LocalWorldFirstAdapter();
        const book = new LifeRecipeBook(undefined, undefined, local);
        const people = [P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })];
        const r = book.tryCraft(input(people));
        if (r.kind === 'success') assert.equals(1, r.rewards.length);
        assert.equals('劉家', local.holderOf('r_wine_blade')!.familyName);
        assert.equals('劉家', book.getRecipeBookView().find(e => e.id === 'r_wine_blade')!.worldFirst!.familyName);
        const server: WorldFirstPort = { authoritative: true, claim: (_id, f) => ({ granted: true, holder: f }), holderOf: () => null };
        const r2 = new LifeRecipeBook(undefined, undefined, server).tryCraft(input(people));
        if (r2.kind === 'success') {
            assert.equals(2, r2.rewards.length);
            assert.equals('BUNDLE_LIFE_WORLD_FIRST', r2.rewards[1].bundleId);
        }
        assert.equals('劉家', JSON.parse(JSON.stringify(local.snapshot())).r_wine_blade.familyName);
    });

    suite.test('TC-LW-04 詞條數量依品質、同 seed 同結果、uid 唯一', () => {
        const ledger = new LifeWorksLedger();
        const mk = (lv: number, n: number) => {
            const ppl = n === 3 ? [P('a', { smithing: lv }), P('b', { cooking_brew: lv }), P('c', { music_tea: lv })] : [P('a', { smithing: lv }), P('b', { cooking_brew: lv })];
            return ledger.craft(input(ppl)).work!;
        };
        const good = mk(3, 2);
        assert.equals('good', good.quality);
        assert.equals(1, good.affixIds.length);
        const big = mk(5, 3);
        assert.equals('heirloom', big.quality);
        assert.equals(2, big.affixIds.length);
        assert.isTrue(good.uid !== big.uid);
        const recipe = DEFAULT_LIFE_RECIPES.recipes[0];
        const asg = [{ skillId: 'smithing', generalId: 'a', lv: 3 }, { skillId: 'cooking_brew', generalId: 'b', lv: 3 }];
        const ctx = { materialsUsed: 0, familyName: 'x', year: 1, season: 1, ownerId: 'a', uid: 'w_9', seed: 'zz' };
        assert.equals(JSON.stringify(rollWork(recipe, asg, ctx)), JSON.stringify(rollWork(recipe, asg, ctx)));
    });

    suite.test('雜貨鋪賣出：removeWork 移除一般作品；傳家寶與不存在的 uid 回 false 且不動帳本', () => {
        const ledger = new LifeWorksLedger();
        const a = ledger.craft(input([P('a', { smithing: 3 }), P('b', { cooking_brew: 3 })])).work!;
        const b = ledger.craft(input([P('a', { smithing: 3 }), P('b', { cooking_brew: 3 })], { seed: 's2' })).work!;
        assert.equals(2, ledger.worksCount);
        assert.isTrue(ledger.markHeirloom(b.uid, 1));
        assert.isFalse(ledger.removeWork(b.uid), '傳家寶不可移除');
        assert.isFalse(ledger.removeWork('w_none'), '不存在的 uid');
        assert.equals(2, ledger.worksCount);
        assert.isTrue(ledger.removeWork(a.uid));
        assert.isTrue(ledger.work(a.uid) === undefined);
        assert.equals(1, ledger.worksCount);
        assert.isFalse(ledger.removeWork(a.uid), '已移除不可重複移除');
    });

    suite.test('TC-LW-04 權重隨個性與等級變化；傳說詞條只在傳世品質；統計上偏好個性較常出現', () => {
        const recipe = DEFAULT_LIFE_RECIPES.recipes[0];
        const asg = [{ skillId: 'smithing', generalId: 'a', lv: 2 }, { skillId: 'cooking_brew', generalId: 'b', lv: 2 }];
        const wOf = (t: Record<string, Record<string, number>> | undefined, q: 'good' | 'heirloom', id: string) =>
            affixWeights(DEFAULT_LIFE_AFFIX, recipe, asg, q, t).find(x => x.affix.id === id)?.weight;
        assert.isTrue(wOf({ a: { patience: 80 } }, 'good', 'steady')! > wOf(undefined, 'good', 'steady')!);
        assert.isTrue(wOf(undefined, 'good', 'ancestral') === undefined);
        assert.isTrue(wOf(undefined, 'heirloom', 'ancestral')! > 0);
        const hi = affixWeights(DEFAULT_LIFE_AFFIX, recipe, asg.map(a => ({ ...a, lv: 5 })), 'good', undefined).find(x => x.affix.id === 'calming')!.weight;
        assert.isTrue(hi > wOf(undefined, 'good', 'calming')!, '高等級稀有詞條權重較高');
        let withP = 0, without = 0;
        for (let i = 0; i < 400; i++) {
            const base = { materialsUsed: 0, familyName: 'x', year: 1, season: 1, ownerId: 'a', uid: `w_${i}`, seed: 'stat' };
            if (rollWork(recipe, asg, { ...base, tendencies: { a: { patience: 100, calm: 100 }, b: { patience: 100, calm: 100 } } }).affixIds.includes('steady')) withP++;
            if (rollWork(recipe, asg, base).affixIds.includes('steady')) without++;
        }
        assert.isTrue(withP > without, `個性偏好應提高出現率 ${withP} vs ${without}`);
    });

    suite.test('TC-LW-04 改名一次、字數上限、不可空白；刻名作者最多 3 位；自動名含修飾字', () => {
        const ledger = new LifeWorksLedger();
        const w = ledger.craft(input([P('a', { smithing: 3 }), P('b', { cooking_brew: 3 })])).work!;
        assert.isTrue(workDisplayName(w).endsWith('酒香刀') && workDisplayName(w).length > 3);
        assert.equals('empty', (ledger.rename(w.uid, '   ') as { reason: string }).reason);
        assert.equals('tooLong', (ledger.rename(w.uid, '一二三四五六七八九') as { reason: string }).reason);
        assert.isTrue(ledger.rename(w.uid, '我的寶刀').ok);
        assert.equals('already', (ledger.rename(w.uid, '再改') as { reason: string }).reason);
        assert.equals('我的寶刀', workDisplayName(ledger.work(w.uid)!));
        assert.equals('tooLong', (ledger.engrave(w.uid, '一二三四五六七') as { reason: string }).reason);
        assert.isTrue(ledger.engrave(w.uid, '傳給孩子').ok);
        assert.isTrue(engravingText(ledger.work(w.uid)!, id => id).endsWith('傳給孩子'));
        const three = ledger.craft(input([P('a', { smithing: 3 }), P('b', { cooking_brew: 3 }), P('c', { music_tea: 3 })], { seed: 'k3' })).work!;
        three.makers.push({ generalId: 'zzz', skillId: 'x', lv: 1 });
        assert.isFalse(engravingText(three, id => id).indexOf('zzz') >= 0, '作者最多 3 位');
    });

    suite.test('TC-LW-05 傳家寶：上限、鎖定、傳承後轉移代數＋1、持有者最多顯示 5 位', () => {
        const ledger = new LifeWorksLedger();
        const mk = (seed: string) => ledger.craft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })], { seed, ownerId: 'father' })).work!;
        const w = mk('h1');
        assert.isTrue(ledger.canDissolve(w.uid));
        assert.isTrue(ledger.markHeirloom(w.uid, 1));
        assert.isFalse(ledger.canDissolve(w.uid));
        assert.equals(0, ledger.generations(w.uid));
        let holder = 'father';
        for (let i = 1; i <= 7; i++) {
            assert.equals(1, ledger.onSuccession({ fromGeneralId: holder, toGeneralIds: [`kid${i}`], year: 1 + i * 20 }).length);
            holder = `kid${i}`;
        }
        assert.equals(7, ledger.generations(w.uid));
        assert.equals(5, ledger.recentHolders(w.uid).length);
        assert.equals('kid7', ledger.recentHolders(w.uid)[0].holderId);
        assert.equals(0, ledger.onSuccession({ fromGeneralId: 'nobody', toGeneralIds: ['x'], year: 2 }).length);
        const ids: string[] = [];
        for (let i = 0; i < 8; i++) ids.push(mk(`hh${i}`).uid);
        assert.equals(4, ids.map(id => ledger.markHeirloom(id, 2)).filter(Boolean).length, '傳家寶上限 5（已有 1 件）');
    });

    suite.test('存檔：作品帳本併入既有 lifeSkills 欄位的 lifeWorks 鍵，存讀一致、空帳本省略', () => {
        const ledger = new LifeWorksLedger();
        assert.isTrue(mergeLifeSkillsSave({}, ledger) === undefined);
        const w = ledger.craft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })])).work!;
        ledger.markHeirloom(w.uid, 1);
        const saved = JSON.parse(JSON.stringify(mergeLifeSkillsSave({ g1: { fishing: 100 } }, ledger)));
        const sp = splitLifeSkillsSave(saved);
        assert.equals(100, sp.exp.g1.fishing);
        assert.isTrue(!sp.exp.lifeWorks);
        const back = new LifeWorksLedger(undefined, undefined, undefined, sp.works);
        assert.equals(workDisplayName(w), workDisplayName(back.work(w.uid)!));
        assert.isTrue(back.work(w.uid)!.heirloom);
        assert.isTrue(back.book.isFound('r_wine_blade'));
        const w2 = back.craft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })], { seed: 'again' })).work!;
        assert.isTrue(w2.uid !== w.uid, '讀檔後 uid 不重複');
        assert.isTrue(splitLifeSkillsSave(undefined).works === undefined);
    });

    suite.test('worksMax 壓縮：超過上限最舊的非傳家作品壓成紀錄，傳家寶保留', () => {
        const ledger = new LifeWorksLedger(undefined, undefined, { heirloomMax: 5, worksMax: 3, heirloomChainShow: 5 });
        const ids: string[] = [];
        for (let i = 0; i < 5; i++) ids.push(ledger.craft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })], { seed: `c${i}` })).work!.uid);
        ledger.markHeirloom(ids[4], 1);
        ledger.craft(input([P('a', { smithing: 2 }), P('b', { cooking_brew: 2 })], { seed: 'c9' }));
        assert.isTrue(ledger.worksCount <= 3);
        assert.isTrue(ledger.archive.length >= 3);
        assert.isTrue(!!ledger.work(ids[4]));
    });

    suite.test('TC-LW-10 紅線：玩家可見文字不含「AI」「系統」「血統」「遺傳」', () => {
        for (const f of ['life-skill-works.json', 'life-skill-catalog.json', 'life-work-affixes.json', 'life-showcase.json', 'life-tendency.json']) {
            const j = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as Record<string, unknown>;
            delete j._comment;
            assert.isFalse(BANNED.test(JSON.stringify(j)), `${f} 含禁用詞`);
        }
        const r = new LifeRecipeBook().tryCraft(input([P('a', { fishing: 1 }), P('b', { music_tea: 1 })]));
        assert.isFalse(BANNED.test((r as { lines: string[] }).lines.join('')));
    });

    return suite;
}
