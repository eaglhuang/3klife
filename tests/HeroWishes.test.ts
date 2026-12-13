/**
 * HeroWishes.test.ts — 武將年度願望（PROG-2-10380，doc_spec_1541）
 * 資料驗證（8～10 種、禁用詞、台詞雙性別）、年初三選一（可注入亂數、排除去年）、進度計算、年末結算（沒達成不扣）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    drawHeroWishChoices,
    evaluateHeroWish,
    guideText,
    heroWishCopy,
    loadHeroWishTable,
    settleHeroWish,
    validateHeroWishTable,
    type HeroWishDef,
    type HeroWishSnapshot,
    type HeroWishTable,
} from '../assets/scripts/core/systems/HeroWishes';
import wishData from '../assets/resources/data/master/hero-wishes.json';

const table = (): HeroWishTable => loadHeroWishTable(wishData);
const wish = (id: string): HeroWishDef => {
    const found = table().wishes.find(w => w.id === id);
    if (!found) throw new Error(`找不到願望 ${id}`);
    return found;
};
const snap = (counters: HeroWishSnapshot['counters'] = {}, yearEndRank: number | null = null): HeroWishSnapshot => ({ counters, yearEndRank });

/** 固定序列亂數，讓抽籤可重現 */
function seqRng(values: number[]): () => number {
    let i = 0;
    return () => values[i++ % values.length];
}

function allStrings(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(allStrings);
    if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>).flatMap(allStrings);
    return [];
}

export function createHeroWishesSuite(): TestSuite {
    const suite = new TestSuite('HeroWishes (年度願望 PROG-2-10380)');

    suite.test('資料驗證：現有資料合格，8～10 種、id 不重複、依 order 排序', () => {
        assert.equals(0, validateHeroWishTable(wishData).length);
        const t = table();
        assert.inRange(t.wishes.length, 8, 10);
        assert.equals(t.wishes.length, new Set(t.wishes.map(w => w.id)).size);
        const orders = t.wishes.map(w => w.order);
        assert.equals(orders.join(','), [...orders].sort((a, b) => a - b).join(','));
        assert.equals('阿米', guideText());
    });

    suite.test('資料驗證：玩家可見文字不含禁用詞（AI／系統／血統／遺傳）', () => {
        const texts = allStrings(wishData);
        for (const text of texts) {
            for (const bad of ['AI', '系統', '血統', '遺傳']) {
                assert.isFalse(text.includes(bad), `「${text}」含禁用詞 ${bad}`);
            }
        }
    });

    suite.test('資料驗證：每種願望的台詞男女兩版都有，且達成時才給銀兩', () => {
        for (const w of table().wishes) {
            for (const kind of ['offer', 'win', 'miss'] as const) {
                assert.isTrue(heroWishCopy(w, kind, 'male').length > 0, `${w.id} ${kind} male`);
                assert.isTrue(heroWishCopy(w, kind, 'female').length > 0, `${w.id} ${kind} female`);
            }
            assert.isTrue(w.bundleId.startsWith('BUNDLE_HERO_WISH_'));
        }
        assert.equals('阿米說：今年把名字刻上榜單吧，前三名給妳留位子。', heroWishCopy(wish('best_work'), 'offer', 'female'));
    });

    suite.test('資料驗證：壞資料逐條報錯（數量不足、重複 id、未知計數器、缺台詞、禁用詞）', () => {
        const raw = JSON.parse(JSON.stringify(wishData));
        raw.wishes = raw.wishes.slice(0, 5);
        assert.isTrue(validateHeroWishTable(raw).some(e => e.includes('數量')));

        const dup = JSON.parse(JSON.stringify(wishData));
        dup.wishes[1].id = dup.wishes[0].id;
        assert.isTrue(validateHeroWishTable(dup).some(e => e.includes('重複')));

        const badCounter = JSON.parse(JSON.stringify(wishData));
        badCounter.wishes[2].requirements[0].counter = 'unknownCounter';
        assert.isTrue(validateHeroWishTable(badCounter).some(e => e.includes('未知計數器')));

        const noFemale = JSON.parse(JSON.stringify(wishData));
        delete noFemale.wishes[0].copy.win.female;
        assert.isTrue(validateHeroWishTable(noFemale).some(e => e.includes('male 與 female')));

        const banned = JSON.parse(JSON.stringify(wishData));
        banned.wishes[0].desc = '這是 AI 給的建議';
        assert.isTrue(validateHeroWishTable(banned).some(e => e.includes('禁用詞')));

        assert.throws(() => loadHeroWishTable(raw));
    });

    suite.test('年初抽選：固定亂數回傳三個不重複的願望，同樣亂數同樣結果', () => {
        const t = table();
        const a = drawHeroWishChoices(t, seqRng([0.1, 0.7, 0.3, 0.9]));
        const b = drawHeroWishChoices(t, seqRng([0.1, 0.7, 0.3, 0.9]));
        assert.equals(3, a.length);
        assert.equals(3, new Set(a.map(w => w.id)).size);
        assert.equals(a.map(w => w.id).join(','), b.map(w => w.id).join(','));
    });

    suite.test('年初抽選：排除去年的願望；排除後不夠時才補回，數量仍為三', () => {
        const t = table();
        const excluded = t.wishes.slice(0, 6).map(w => w.id);
        const picks = drawHeroWishChoices(t, seqRng([0.2, 0.5, 0.8]), { exclude: excluded });
        assert.equals(3, picks.length);
        for (const p of picks) assert.isFalse(excluded.includes(p.id), `${p.id} 不該出現`);

        const everything = t.wishes.map(w => w.id);
        assert.equals(3, drawHeroWishChoices(t, seqRng([0.4]), { exclude: everything }).length);
    });

    suite.test('進度：計數器達標即達成；未達標顯示目前數與目標', () => {
        const p = evaluateHeroWish(wish('hundred_battles'), snap({ battleWins: 4 }));
        assert.isFalse(p.achieved);
        assert.equals(4, p.lines[0].current);
        assert.equals(10, p.lines[0].target);
        assert.greaterOrEqual(0.4, p.progress);
        assert.isTrue(evaluateHeroWish(wish('hundred_battles'), snap({ battleWins: 10 })).achieved);
    });

    suite.test('進度：屹立不搖需勝仗≥3 且敗仗為 0，有一次敗仗就不算', () => {
        assert.isTrue(evaluateHeroWish(wish('unbeaten'), snap({ battleWins: 3, defeats: 0 })).achieved);
        assert.isFalse(evaluateHeroWish(wish('unbeaten'), snap({ battleWins: 5, defeats: 1 })).achieved);
    });

    suite.test('進度：名次未揭曉時排名條件為 0、不提前達成；揭曉後依名次判定', () => {
        const before = evaluateHeroWish(wish('best_work'), snap({}, null));
        assert.isFalse(before.achieved);
        assert.equals(0, before.progress);
        assert.isTrue(before.lines[0].current === null);

        assert.isTrue(evaluateHeroWish(wish('best_work'), snap({}, 3)).achieved);
        assert.isFalse(evaluateHeroWish(wish('best_work'), snap({}, 4)).achieved);
        assert.isFalse(evaluateHeroWish(wish('top_spot'), snap({}, 2)).achieved);
        assert.isTrue(evaluateHeroWish(wish('top_spot'), snap({}, 1)).achieved);
    });

    suite.test('結算：達成給銀兩與套件、grantKey 以年份與願望 id 唯一；沒達成為 0、不扣', () => {
        const won = settleHeroWish(wish('good_recruiter'), snap({ recruits: 3 }), 2);
        assert.isTrue(won.achieved);
        assert.equals(150, won.silver);
        assert.equals('BUNDLE_HERO_WISH_GOOD_RECRUITER', won.bundleId ?? '');
        assert.equals('heroWish:2:good_recruiter', won.grantKey);

        const lost = settleHeroWish(wish('good_recruiter'), snap({ recruits: 2 }), 2);
        assert.isFalse(lost.achieved);
        assert.equals(0, lost.silver);
        assert.isTrue(lost.bundleId === null);
    });

    suite.test('結算：所有願望的獎勵都非負，達成時銀兩與資料一致', () => {
        for (const w of table().wishes) {
            assert.isTrue(w.rewardSilver >= 0);
            const s = settleHeroWish(w, snap({}, 1), 1);
            assert.equals(s.achieved ? w.rewardSilver : 0, s.silver);
        }
    });

    return suite;
}
