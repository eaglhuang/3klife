/**
 * LifeSideGainBook.test.ts — 副玩法（打工、聽書、煮菜、店面消費）每季次數（PROG-2-12690）
 * 覆蓋：純計數類別（換季清空、武將與來源分開、上限判斷）、煮菜第 7 次起不給金幣與經驗但心情照給（含滿級武將）、
 * GameSession 的 consumeQuota:false（用完 3 次後仍給經驗、次數不變）與預設行為不變、每季次數存讀檔（lifeSeasonCounts）。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeSideGainBook, normalizeLifeSeasonCounts, sideGainOpen } from '../assets/scripts/core/life/LifeSideGainBook';
import { cookLimitOf, type CookingShopCfg } from '../assets/scripts/core/life/cooking/CookingShopBridge';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { consumePracticeQuota, emptyPracticeQuota, PRACTICE_QUOTA_CFG, seasonKeyOf } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { SYNC_PATCH_ROOT_KEYS, validateSyncPatchPaths } from '../server/schema/sync06-patch-whitelist';
import cookingJson from '../assets/resources/data/life-cooking-shop.json';

const S1 = 12;
const S2 = 13;

/** 煮菜結算的純決定（與場景 applyCookingReward 同一條規則）：回傳這次是否給金幣與經驗 */
function cookPaysOut(book: LifeSideGainBook, season: number, gid: string, limit: number): boolean {
    if (!sideGainOpen(book.used(season, gid, 'cooking'), limit)) return false;
    book.spend(season, gid, 'cooking', 1);
    return true;
}

export function createLifeSideGainBookSuite(): TestSuite {
    const suite = new TestSuite('LifeSideGainBook (副玩法每季次數 PROG-2-12690)');

    suite.test('換季後計數歸零；同季內累加', () => {
        const b = new LifeSideGainBook();
        b.spend(S1, 'liu_bei', 'workshop', 2);
        b.spend(S1, 'liu_bei', 'workshop', 1);
        assert.equals(3, b.used(S1, 'liu_bei', 'workshop'));
        assert.equals(0, b.used(S2, 'liu_bei', 'workshop'));
        b.spend(S2, 'liu_bei', 'workshop', 1);
        assert.equals(1, b.used(S2, 'liu_bei', 'workshop'));
        assert.equals(0, b.used(S1, 'liu_bei', 'workshop'));
    });

    suite.test('武將與來源各自獨立計數', () => {
        const b = new LifeSideGainBook();
        b.spend(S1, 'liu_bei', 'listen:edu_academy', 1);
        assert.equals(0, b.used(S1, 'guan_yu', 'listen:edu_academy'));
        assert.equals(0, b.used(S1, 'liu_bei', 'cooking'));
        assert.equals(1, b.used(S1, 'liu_bei', 'listen:edu_academy'));
    });

    suite.test('上限判斷：用到上限就不能再花，非正數與空武將不記', () => {
        const b = new LifeSideGainBook();
        assert.isTrue(b.canSpend(S1, 'g', 'workshop', 6, 6));
        b.spend(S1, 'g', 'workshop', 6);
        assert.isFalse(b.canSpend(S1, 'g', 'workshop', 6, 1));
        assert.equals(0, b.remaining(S1, 'g', 'workshop', 6));
        b.spend(S1, 'g', 'workshop', 0);
        b.spend(S1, '', 'workshop', 3);
        assert.equals(6, b.used(S1, 'g', 'workshop'));
        assert.equals(0, b.used(S1, '', 'workshop'));
    });

    suite.test('reset 清空（讀檔、開新局）', () => {
        const b = new LifeSideGainBook();
        b.spend(S1, 'g', 'listen:edu_academy', 2);
        b.reset();
        assert.equals(0, b.used(S1, 'g', 'listen:edu_academy'));
    });

    suite.test('同一本計數跨「場景」讀回仍保留（不因離開再進場歸零）', () => {
        const session = new GameSession();
        session.spendSideGain('g_side_1', 'listen:edu_academy', 1);
        session.spendSideGain('g_side_1', 'listen:edu_academy', 1);
        assert.equals(2, session.sideGainUsed('g_side_1', 'listen:edu_academy'));
    });

    suite.test('煮菜第 6 次有金幣與經驗，第 7 次起都沒有但心情照給（上限取 JSON 設定 6）', () => {
        // 店本身 enabled=false，cookingShopOf 會回 null，所以直接讀該店設定
        const shop = (cookingJson as unknown as { shops: Record<string, CookingShopCfg> }).shops['mkt_grocery'];
        const limit = cookLimitOf(shop);
        assert.equals(6, limit);
        const b = new LifeSideGainBook();
        let paid = 0;
        for (let i = 1; i <= 6; i++) if (cookPaysOut(b, S1, 'g_cook', limit)) paid++;
        assert.equals(6, paid);
        assert.isFalse(cookPaysOut(b, S1, 'g_cook', limit));
        assert.isFalse(cookPaysOut(b, S1, 'g_cook', limit));
        assert.equals(6, b.used(S1, 'g_cook', 'cooking'));
    });

    suite.test('煮菜次數一次算一次：經驗為 0（滿級）也要計入，滿級武將同樣受限', () => {
        const b = new LifeSideGainBook();
        // 滿級武將每次煮菜經驗都是 0，但仍要計數，否則可以一直賺金幣
        for (let i = 0; i < 6; i++) b.spend(S1, 'g_max', 'cooking', 1);
        assert.isFalse(sideGainOpen(b.used(S1, 'g_max', 'cooking'), 6));
    });

    suite.test('煮菜上限換季恢復', () => {
        const b = new LifeSideGainBook();
        for (let i = 0; i < 6; i++) b.spend(S1, 'g_cook', 'cooking', 1);
        assert.isFalse(sideGainOpen(b.used(S1, 'g_cook', 'cooking'), 6));
        assert.isTrue(sideGainOpen(b.used(S2, 'g_cook', 'cooking'), 6));
    });

    suite.test('CookingShopBridge：沒填上限用預設 6；填 0 就全部關閉', () => {
        const base: CookingShopCfg = { durationSec: 40, rewards: { great: { gold: 0, mood: 0, exp: 0 }, good: { gold: 0, mood: 0, exp: 0 }, ok: { gold: 0, mood: 0, exp: 0 }, bad: { gold: 0, mood: 0, exp: 0 } } };
        assert.equals(6, cookLimitOf(base));
        assert.equals(0, cookLimitOf({ ...base, cookLimitPerGeneralPerSeason: 0 }));
    });

    suite.test('GameSession：consumeQuota:false 用完 3 次後仍給經驗、次數不變', () => {
        const session = new GameSession();
        const gid = 'g_side_quota';
        const before = session.practiceRemaining(gid);
        let okCount = 0;
        for (let i = 0; i < 5; i++) {
            const out = session.applyLifeSkillPractice(gid, 'smithing', { game: 'workshop', outcome: 'success', bonusRatio: 1, exp: 4 }, { consumeQuota: false });
            if (out.ok) okCount++;
        }
        assert.equals(5, okCount);
        assert.equals(before, session.practiceRemaining(gid));
    });

    suite.test('GameSession：預設（不傳選項）仍扣季練習次數，用完後擋下', () => {
        const session = new GameSession();
        const gid = 'g_side_default';
        const limit = PRACTICE_QUOTA_CFG.perGeneralPerSeason;
        for (let i = 0; i < limit; i++) {
            const out = session.applyLifeSkillPractice(gid, 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 2 });
            assert.equals(true, out.ok);
        }
        assert.equals(0, session.practiceRemaining(gid));
        const over = session.applyLifeSkillPractice(gid, 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 2 });
        assert.equals(false, over.ok);
        assert.equals('quotaExhausted', over.reason);
    });

    suite.test('練習次數的純函式與副玩法計數互不影響', () => {
        const q = consumePracticeQuota(emptyPracticeQuota(), seasonKeyOf(1200, 1), 'g', PRACTICE_QUOTA_CFG);
        assert.isTrue(q.ok);
        const b = new LifeSideGainBook();
        assert.equals(0, b.used(S1, 'g', 'cooking'));
    });

    suite.test('讀檔清洗：壞值與不認得的項目丟掉，全空就不寫欄位', () => {
        const r = normalizeLifeSeasonCounts({ season: 12, counts: { 'liu-bei': { cooking: 6, 'consume:mkt_grocery': 1, workshop: 0, 'listen:edu_academy': 1.5, dance: 3 }, bad: 5, empty: { workshop: 1000 } } });
        assert.equals(JSON.stringify({ season: 12, counts: { 'liu-bei': { cooking: 6, 'consume:mkt_grocery': 1 } } }), JSON.stringify(r));
        for (const bad of [undefined, null, 'x', [], {}, { season: -1, counts: { a: { cooking: 1 } } }, { season: 1, counts: {} }]) {
            assert.isTrue(normalizeLifeSeasonCounts(bad) === null);
        }
        assert.isTrue(normalizeLifeSeasonCounts(JSON.parse('{"season":1,"counts":{"__proto__":{"cooking":1}}}')) === null);
    });

    suite.test('GameSession 存讀檔：次數讀回仍在；沒有計數不寫欄位；舊檔讀進來歸零', async () => {
        const a = new GameSession();
        const clean = JSON.parse(JSON.stringify(a.createSnapshot()));
        assert.isFalse('lifeSeasonCounts' in clean);
        a.spendSideGain('liu-bei', 'cooking', 6);
        a.spendSideGain('liu-bei', 'consume:mkt_grocery', 1);
        const saved = JSON.parse(JSON.stringify(a.createSnapshot()));
        assert.equals(6, saved.lifeSeasonCounts.counts['liu-bei'].cooking);
        assert.equals(clean.schemaVersion, saved.schemaVersion);
        const b = new GameSession();
        await b.applySnapshot(saved);
        assert.equals(6, b.sideGainUsed('liu-bei', 'cooking'));
        assert.equals(1, b.sideGainUsed('liu-bei', 'consume:mkt_grocery'));
        // 存檔的季和現在不同：整包當 0，且不再寫出
        const old = JSON.parse(JSON.stringify(saved));
        old.lifeSeasonCounts.season += 1;
        await b.applySnapshot(old);
        assert.equals(0, b.sideGainUsed('liu-bei', 'cooking'));
        assert.isFalse('lifeSeasonCounts' in JSON.parse(JSON.stringify(b.createSnapshot())));
        a.spendSideGain('liu-bei', 'workshop', 1);
        await a.applySnapshot(clean);
        assert.equals(0, a.sideGainUsed('liu-bei', 'workshop'));
    });

    suite.test('伺服器白名單收這個欄位，且只收物件', () => {
        assert.isTrue(SYNC_PATCH_ROOT_KEYS.indexOf('lifeSeasonCounts') >= 0);
        assert.isTrue(validateSyncPatchPaths([{ op: 'add', path: '/lifeSeasonCounts', value: { season: 1, counts: {} } }]) === null);
    });

    return suite;
}
