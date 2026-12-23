/**
 * InstructorGachaRules.test.ts — 教官卡統一資料與抽卡規則模型（PROG-2-12615）
 * 覆蓋：別名解析、稀有度對映、費用（券足／靈玉補／靈玉也不足）、天井第 50 抽必出、升星與轉碎片、機率加總=1。
 */
import { assert, TestSuite } from './TestRunner';
import {
    resolveInstructorCardId, resolveCardIdByMentorGeneral, normalizeInstructorRarity, validateInstructorCatalog, cardsInPool,
    type InstructorAliasFile, type InstructorCardsFile,
} from '../assets/scripts/core/gacha/InstructorCardCatalog';
import {
    planPullCost, jadePriceOf, pullOnce, pullMany, pullsUntilPity, applyPulledCard, getPublicRateView, validateInstructorGachaRules,
    type InstructorGachaRules,
} from '../assets/scripts/core/gacha/InstructorGachaRules';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
const DATA = path.resolve(__dirname, '../assets/resources/data');
function readJson<T>(f: string): T { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as T; }

function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export function createInstructorGachaRulesSuite(): TestSuite {
    const suite = new TestSuite('InstructorGachaRules');
    const cards = readJson<InstructorCardsFile>('instructor-cards.json');
    const aliases = readJson<InstructorAliasFile>('instructor-card-aliases.json');
    const rules = readJson<InstructorGachaRules>('instructor-gacha-rules.json');
    const pool = cardsInPool('instructor', cards);

    suite.test('目錄自檢通過，且舊三套資料的每個 id 都能解析', () => {
        assert.equals(0, validateInstructorCatalog(cards, aliases).length);
        const academy = readJson<{ cards: Array<{ cardId: string; itemId: string }> }>('academy-support-cards.json').cards;
        for (const a of academy) {
            assert.isTrue(resolveInstructorCardId(a.cardId, cards, aliases) !== null, a.cardId);
            assert.equals(resolveInstructorCardId(a.cardId, cards, aliases), resolveInstructorCardId(a.itemId, cards, aliases));
        }
        for (const m of readJson<Array<{ General_ID: string; Support: { Support_ID: string } }>>('mentor-support-cards.json')) {
            const byId = resolveInstructorCardId(m.Support.Support_ID, cards, aliases);
            assert.isTrue(byId !== null, m.Support.Support_ID);
            assert.equals(byId, resolveCardIdByMentorGeneral(m.General_ID, aliases));
        }
        for (const h of readJson<Array<{ id: string }>>('support-cards.json')) {
            assert.isTrue(resolveInstructorCardId(h.id, cards, aliases) !== null, h.id);
        }
    });

    suite.test('別名解析：舊 id 一對一指到自己那張；同一人多張共用 personId', () => {
        assert.equals('ICARD_ZHAO_YUN', resolveInstructorCardId('SUP_ZHAO_YUN', cards, aliases));
        assert.equals('ICARD_ZHAO_YUN_MENTOR', resolveInstructorCardId('SUP_ZHAO_SSR_01', cards, aliases));
        assert.equals('ICARD_ZHAO_YUN_MENTOR', resolveInstructorCardId('ICARD_ZHAO_YUN_MENTOR', cards, aliases));
        assert.equals('ICARD_ZHOU_YU_MENTOR', resolveInstructorCardId('SUP_ZHOUYU_SR_01', cards, aliases));
        assert.equals('ICARD_ZHEN_MI_HEROINE', resolveInstructorCardId('zhen-mi', cards, aliases));
        assert.equals('ICARD_ZHEN_MI', resolveInstructorCardId('SUP_ZHEN_MI', cards, aliases));
        assert.equals('ICARD_LU_BU_MENTOR', resolveCardIdByMentorGeneral('lu-bu', aliases));
        assert.equals('ICARD_ZHAO_YUN_MENTOR', resolveCardIdByMentorGeneral('zhao-yun', aliases));
        assert.isTrue(resolveInstructorCardId('NOPE', cards, aliases) === null);
        assert.isTrue(resolveInstructorCardId(null, cards, aliases) === null);
        const zy = cards.cards.filter((c) => c.personId === 'zhao-yun');
        assert.isTrue(zy.length >= 2);
        // 舊 id 不可兩張卡共用（別名值的反查：每張卡的 legacy 鍵只屬自己）
        const owner = new Map<string, string>();
        for (const c of cards.cards) for (const v of Object.values(c.legacy ?? {})) {
            if (c.legacy && v === c.legacy.mentorGeneralId) continue;
            assert.isFalse(owner.has(v) && owner.get(v) !== c.cardId, `舊 id ${v} 重複`);
            owner.set(v, c.cardId);
        }
    });

    suite.test('稀有度對映：epic/legendary/rare 轉 SR/SSR/R；每張卡稀有度等於來源稀有度', () => {
        assert.equals('SSR', normalizeInstructorRarity('legendary', aliases));
        assert.equals('SR', normalizeInstructorRarity('epic', aliases));
        assert.equals('R', normalizeInstructorRarity('rare', aliases));
        assert.equals('SSR', normalizeInstructorRarity('SSR', aliases));
        assert.isTrue(normalizeInstructorRarity('mythic', aliases) === null);
        const find = (id: string) => cards.cards.find((c) => c.cardId === id)!;
        assert.equals('R', find('ICARD_ZHAO_YUN').rarity);
        assert.equals('SSR', find('ICARD_ZHAO_YUN_MENTOR').rarity);
        for (const a of readJson<{ cards: Array<{ cardId: string; rarity: string }> }>('academy-support-cards.json').cards) {
            assert.equals(a.rarity, find(resolveInstructorCardId(a.cardId, cards, aliases)!).rarity, a.cardId);
        }
        for (const m of readJson<Array<{ Support: { Support_ID: string; Rarity: string } }>>('mentor-support-cards.json')) {
            assert.equals(m.Support.Rarity, find(resolveInstructorCardId(m.Support.Support_ID, cards, aliases)!).rarity, m.Support.Support_ID);
        }
        for (const h of readJson<Array<{ id: string; rarity: string }>>('support-cards.json')) {
            assert.equals(normalizeInstructorRarity(h.rarity, aliases), find(resolveInstructorCardId(h.id, cards, aliases)!).rarity, h.id);
        }
    });

    suite.test('教官池每個稀有度都有卡可抽', () => {
        for (const r of ['SSR', 'SR', 'R']) assert.isTrue(pool.some((c) => c.rarity === r), r);
        assert.isTrue(pool.every((c) => !c.pools.includes('heroine')), '紅顏卡不進教官池');
    });

    suite.test('費用：券足只扣券', () => {
        const p = planPullCost(10, 12, 0, rules);
        assert.equals(10, p.ticketsUsed); assert.equals(0, p.jadeUsed); assert.isTrue(p.affordable);
    });

    suite.test('費用：十連混券每抽 135（暫定），k 張券收 (10−k)×135；靈玉不夠回報缺口且不扣', () => {
        const j = rules.cost.jadeTen / rules.pullCount.ten;
        const mix = planPullCost(10, 4, 6 * j, rules);
        assert.equals(4, mix.ticketsUsed); assert.equals(6, mix.jadePulls); assert.equals(6 * j, mix.jadeUsed); assert.isTrue(mix.affordable);
        const short = planPullCost(10, 4, 6 * j - 1, rules);
        assert.isFalse(short.affordable); assert.equals(1, short.jadeShortage); assert.equals(0, short.jadeUsed); assert.equals(0, short.ticketsUsed);
        const none = planPullCost(1, 0, 0, rules);
        assert.isFalse(none.affordable); assert.equals(150, none.jadeShortage);
    });

    suite.test('十連 0～10 張券的每一種混付金額：(10−k)×135，整數、不為負、不高於 1350；單抽 150', () => {
        assert.equals(1350, rules.cost.jadeTen);
        assert.equals(0, rules.cost.jadeTen % 10);
        const per = rules.cost.jadeTen / 10;
        for (let k = 0; k <= 10; k++) {
            const p = planPullCost(10, k, 100000, rules);
            assert.equals(k, p.ticketsUsed);
            assert.equals((10 - k) * per, p.jadeUsed);
            assert.isTrue(Number.isInteger(p.jadeUsed));
            assert.isTrue(p.jadeUsed >= 0 && p.jadeUsed <= rules.cost.jadeTen);
        }
        assert.equals(1350, planPullCost(10, 0, 100000, rules).jadeUsed);
        assert.equals(1215, planPullCost(10, 1, 100000, rules).jadeUsed);
        assert.equals(135, planPullCost(10, 9, 100000, rules).jadeUsed);
        assert.equals(0, planPullCost(10, 10, 0, rules).jadeUsed);
        assert.equals(150, planPullCost(1, 0, 100000, rules).jadeUsed);
        assert.equals(0, planPullCost(1, 1, 0, rules).jadeUsed);
    });

    suite.test('報價：單抽 150、十連 1350；剛好夠與差 1 靈玉', () => {
        assert.equals(150, jadePriceOf(1, rules));
        assert.equals(1350, jadePriceOf(10, rules));
        assert.isTrue(planPullCost(10, 0, 1350, rules).affordable);
        const short = planPullCost(10, 0, 1349, rules);
        assert.isFalse(short.affordable); assert.equals(1, short.jadeShortage); assert.equals(0, short.jadeUsed);
    });

    suite.test('天井：第 50 抽必出 SSR 並歸零；自然出 SSR 也歸零', () => {
        const hardest = (): number => 0.999999; // 永遠抽最低稀有度
        let st = { pullsSinceTop: 0 };
        for (let i = 1; i < rules.pity.hardPity; i++) {
            const r = pullOnce(st, pool, rules, hardest);
            assert.isFalse(r.result.rarity === 'SSR', `第 ${i} 抽不該出 SSR`);
            st = r.next;
        }
        assert.equals(1, pullsUntilPity(st, rules));
        const last = pullOnce(st, pool, rules, hardest);
        assert.equals('SSR', last.result.rarity); assert.isTrue(last.result.byPity); assert.equals(0, last.next.pullsSinceTop);
        const natural = pullOnce({ pullsSinceTop: 10 }, pool, rules, () => 0);
        assert.equals('SSR', natural.result.rarity); assert.isFalse(natural.result.byPity); assert.equals(0, natural.next.pullsSinceTop);
    });

    suite.test('十連：至少一張 SR 以上；計數跨十連累計', () => {
        const low = pullMany(10, { pullsSinceTop: 0 }, pool, rules, () => 0.999999);
        assert.equals(10, low.results.length);
        assert.isTrue(low.results.some((r) => r.rarity === 'SR' || r.rarity === 'SSR'));
        assert.equals(10, low.next.pullsSinceTop);
        const big = pullMany(10, { pullsSinceTop: 45 }, pool, rules, seeded(7));
        assert.isTrue(big.results.some((r) => r.byPity));
    });

    suite.test('升星與轉碎片邊界：新卡 0 星、重複 +1、第 5 星封頂、滿星轉碎片', () => {
        assert.isTrue(applyPulledCard(null, 'SR', rules).isNew);
        assert.equals(1, applyPulledCard({ star: 0 }, 'SR', rules).star);
        const toMax = applyPulledCard({ star: rules.star.maxStar - 1 }, 'SSR', rules);
        assert.equals(rules.star.maxStar, toMax.star); assert.equals(0, toMax.shardsGained);
        const full = applyPulledCard({ star: rules.star.maxStar }, 'SSR', rules);
        assert.equals(rules.star.maxStar, full.star); assert.equals(0, full.starGained);
        assert.equals(rules.star.shardsOnMaxDuplicate.SSR, full.shardsGained);
        assert.equals(rules.star.shardsOnMaxDuplicate.R, applyPulledCard({ star: 5 }, 'R', rules).shardsGained);
    });

    suite.test('機率公開：加總 = 1、由高到低、含天井文字鍵與參數；規則自檢通過', () => {
        assert.equals(0, validateInstructorGachaRules(rules).length);
        const v = getPublicRateView(rules, pool);
        assert.isTrue(Math.abs(v.totalRate - 1) < 1e-9);
        assert.equals('SSR,SR,R', v.rows.map((r) => r.rarity).join(','));
        assert.equals('base-no-pity', v.basis);
        for (const row of v.rows) {
            const n = pool.filter((c) => c.rarity === row.rarity).length;
            assert.equals(n, row.cardCount);
            assert.isTrue(Math.abs(row.perCardRate * n - row.rate) < 1e-9);
        }
        assert.equals(rules.rates.SSR / pool.filter((c) => c.rarity === 'SSR').length, v.rows[0].perCardRate);
        assert.equals(rules.pity.hardPity, v.pityRule.params[0]);
        assert.isTrue(v.pityRule.key.startsWith('instructor.gacha.'));
        assert.isTrue(validateInstructorGachaRules({ ...rules, rates: { SSR: 0.5, SR: 0.5, R: 0.5 } }).length > 0);
    });

    suite.test('大量模擬：自然機率落在設定值附近', () => {
        const rng = seeded(2024);
        let st = { pullsSinceTop: 0 }; let ssr = 0; const n = 20000;
        for (let i = 0; i < n; i++) { const r = pullOnce(st, pool, rules, rng); st = r.next; if (r.result.rarity === 'SSR') ssr++; }
        const rate = ssr / n;
        assert.isTrue(rate >= rules.rates.SSR * 0.9 && rate <= rules.rates.SSR * 1.8, `SSR 實測 ${rate}`);
    });

    return suite;
}
